// Conector Mercado Livre. Reaproveita a autorização OAuth que já existe no
// Painel de Vendas (tabela public.mercadolivre_credentials, mesmo app do ML),
// então não precisa logar de novo. A renovação do token usa trava de linha
// para os dois sistemas nunca gastarem o mesmo refresh_token.
import { pool, q, one, many } from '../db.js';
import { evento, estadoAgente, statusConexao, getConfig, sleep } from '../core.js';

const API = process.env.ML_API_BASE || 'https://api.mercadolibre.com';
const BUFFER_MS = 5 * 60 * 1000;
const cacheNick = new Map(); // mlUserId -> nickname real do ML

async function credencialPorConta(conta) {
  const rows = await many('SELECT id, ml_user_id, nickname, access_token, refresh_token, expires_at FROM public.mercadolivre_credentials ORDER BY created_at');
  if (!rows.length) throw new Error('Nenhuma conta do Mercado Livre autorizada no Painel de Vendas');
  if (!conta) return rows[0];
  const alvo = conta.toLowerCase().replace(/\s+/g, '');
  const norm = (s) => (s || '').toLowerCase().replace(/\s+/g, '');
  let row = rows.find((r) => r.ml_user_id === String(conta) || norm(r.nickname) === alvo || norm(r.nickname).includes(alvo));
  if (!row) {
    for (const r of rows) {
      const nick = await nicknameReal(r).catch(() => null);
      if (nick && (norm(nick) === alvo || norm(nick).includes(alvo))) { row = r; break; }
    }
  }
  if (!row) throw new Error(`Conta "${conta}" não encontrada entre as autorizadas no Painel de Vendas`);
  return row;
}

async function nicknameReal(row) {
  if (cacheNick.has(row.ml_user_id)) return cacheNick.get(row.ml_user_id);
  const token = await tokenValido(row);
  const r = await fetch(`${API}/users/me`, { headers: { Authorization: `Bearer ${token}` } });
  const j = await r.json();
  if (j.nickname) cacheNick.set(row.ml_user_id, j.nickname);
  return j.nickname;
}

async function tokenValido(row) {
  if (new Date(row.expires_at).getTime() - BUFFER_MS > Date.now()) return row.access_token;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query('SELECT * FROM public.mercadolivre_credentials WHERE id = $1 FOR UPDATE', [row.id]);
    const atual = rows[0];
    if (new Date(atual.expires_at).getTime() - BUFFER_MS > Date.now()) {
      await client.query('COMMIT');
      return atual.access_token;
    }
    const id = process.env.MERCADOLIVRE_CLIENT_ID; const secret = process.env.MERCADOLIVRE_CLIENT_SECRET;
    if (!id || !secret) throw new Error('MERCADOLIVRE_CLIENT_ID/SECRET não configurados na Sede');
    const res = await fetch(`${API}/oauth/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body: new URLSearchParams({ grant_type: 'refresh_token', client_id: id, client_secret: secret, refresh_token: atual.refresh_token }),
    });
    const tk = await res.json();
    if (!res.ok) throw new Error(`Renovação do token ML falhou (${res.status}): ${JSON.stringify(tk).slice(0, 200)}`);
    await client.query(
      `UPDATE public.mercadolivre_credentials SET access_token=$1, refresh_token=COALESCE($2, refresh_token), expires_at=$3, scope=$4, updated_at=now() WHERE id=$5`,
      [tk.access_token, tk.refresh_token || null, new Date(Date.now() + tk.expires_in * 1000), tk.scope, row.id]
    );
    await client.query('COMMIT');
    return tk.access_token;
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

export async function mlApi(path, { conta, method = 'GET', body, headers = {}, raw = false } = {}) {
  const cfg = await getConfig();
  const row = await credencialPorConta(conta || cfg.ml_conta_principal);
  const token = await tokenValido(row);
  const res = await fetch(path.startsWith('http') ? path : `${API}${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json', ...(body && !(body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}), ...headers },
    body: body ? (body instanceof FormData ? body : JSON.stringify(body)) : undefined,
  });
  if (raw) return res;
  const text = await res.text();
  let json; try { json = JSON.parse(text); } catch { json = { raw: text.slice(0, 500) }; }
  if (!res.ok) {
    const err = new Error(`ML ${method} ${path.split('?')[0]} → ${res.status}: ${json.message || json.error || text.slice(0, 200)}`);
    err.status = res.status; err.body = json;
    throw err;
  }
  return json;
}

export async function contaPrincipal() {
  const cfg = await getConfig();
  const row = await credencialPorConta(cfg.ml_conta_principal);
  return { sellerId: row.ml_user_id, apelido: row.nickname || cfg.ml_conta_principal, nickname: await nicknameReal(row).catch(() => null) };
}

export async function listarContas() {
  const rows = await many('SELECT ml_user_id, nickname, expires_at, updated_at FROM public.mercadolivre_credentials ORDER BY created_at').catch(() => []);
  const out = [];
  for (const r of rows) {
    let apelido = r.nickname;
    if (!apelido) {
      // conta sem apelido no Painel: usa o nome de usuário do ML
      if (!cacheNick.has(r.ml_user_id)) {
        try { const me = await mlApi('/users/me', { conta: String(r.ml_user_id) }); cacheNick.set(r.ml_user_id, me.nickname || null); } catch { cacheNick.set(r.ml_user_id, null); }
      }
      apelido = cacheNick.get(r.ml_user_id) || `Conta ${r.ml_user_id}`;
    }
    out.push({ sellerId: r.ml_user_id, apelido, nickname: cacheNick.get(r.ml_user_id) || null, token_expira: r.expires_at });
  }
  return out;
}

// ---------------- Pedidos (caixas do depósito) ----------------
// Pendente de envio = o que o ML mostra como "para despachar": envio em
// preparação/pronto para enviar e ainda NÃO entregue à transportadora/agência.
const ENVIO_PENDENTE = new Set(['pending', 'handling', 'ready_to_ship']); // pending:buffered = etiqueta liberada só amanhã (o ML mostra como 'para amanhã')
const JA_ENTREGUE_AO_ML = new Set(['dropped_off', 'picked_up', 'in_hub', 'in_warehouse', 'shipped', 'in_transit', 'out_for_delivery', 'delivered', 'authorized_by_carrier', 'in_packing_list', 'in_packing_list_for_shipment', 'cost_exceeded', 'under_review']);

// Ciclo de vida da venda (igual ao painel do ML): pendente → despachada (entregue ao ML) → em trânsito → finalizada
export function faseEnvio({ st, sub, logistica, pago, cancelado }) {
  if (cancelado || st === 'cancelled') return 'cancelada';
  if (st === 'delivered') return 'finalizada';
  if (st === 'not_delivered') return 'nao_entregue';
  if (logistica === 'fulfillment') return 'full';
  if (st === 'shipped') return 'em_transito';
  if (ENVIO_PENDENTE.has(st) && JA_ENTREGUE_AO_ML.has(sub)) return 'despachada';
  if (!pago) return 'aguardando_pagamento';
  if (ENVIO_PENDENTE.has(st)) return 'pendente';
  return st ? 'em_transito' : 'pendente';
}
const FASE_TXT = { despachada: 'despachada (entregue ao ML)', em_transito: 'em trânsito', finalizada: 'finalizada (entregue ao comprador)', nao_entregue: 'não entregue', cancelada: 'cancelada' };

function datasEnvio(envio) {
  const h = envio?.status_history || {};
  return {
    despachado: h.date_shipped || h.date_handling_finished || null,
    entregue: h.date_delivered || null,
  };
}

// Registra mudança de fase e avisa os agentes (a caixa sai do depósito na hora)
// Junta registros antigos da mesma venda (gravados sem envio) no registro do envio: aviso, baixa de estoque e
// "já despachei" passam para o novo id e o antigo é apagado — senão a venda conta duas vezes.
export async function absorverRegistrosSemEnvio(novoId, idsAntigos) {
  const velhos = await many(`SELECT id, raw FROM sede.pedidos WHERE id = ANY($1) AND id <> $2`, [[...new Set(idsAntigos)], novoId]);
  for (const v of velhos) {
    await q(`UPDATE sede.avisos_venda SET pedido_id=$2 WHERE pedido_id=$1 AND NOT EXISTS (SELECT 1 FROM sede.avisos_venda WHERE pedido_id=$2)`, [v.id, novoId]);
    await q(`DELETE FROM sede.avisos_venda WHERE pedido_id=$1`, [v.id]);
    await q(`UPDATE sede.estoque_movimentos SET origem=$2 WHERE origem=$1 AND tipo='saida_venda' AND NOT EXISTS (SELECT 1 FROM sede.estoque_movimentos WHERE origem=$2 AND tipo='saida_venda')`, [v.id, novoId]);
    await q(`DELETE FROM sede.estoque_movimentos WHERE origem=$1 AND tipo='saida_venda'`, [v.id]);
    if (v.raw?.despacho_manual) await q(`UPDATE sede.pedidos SET raw = coalesce(raw,'{}'::jsonb) || jsonb_build_object('despacho_manual', $2::text) WHERE id=$1`, [novoId, v.raw.despacho_manual]);
    await q(`DELETE FROM sede.pedidos WHERE id=$1`, [v.id]);
    console.log('[pedidos-ml] venda sem envio juntada ao envio:', v.id, '→', novoId);
  }
}

// Limpeza única: vendas que ficaram em dois registros (ml:<pedido> sem envio + ml:ship:<envio>)
export async function juntarVendasDuplicadas() {
  const pares = await many(`SELECT n.id novo, array_agg(DISTINCT v.id) velhos FROM sede.pedidos n
      JOIN sede.pedidos v ON v.canal='ml' AND v.id NOT LIKE 'ml:ship:%' AND v.conta = n.conta
        AND (v.numero = n.numero OR v.id IN (SELECT 'ml:' || x FROM jsonb_array_elements_text(coalesce(n.raw->'pedidos','[]'::jsonb)) x))
    WHERE n.canal='ml' AND n.id LIKE 'ml:ship:%' GROUP BY n.id`);
  for (const p of pares) await absorverRegistrosSemEnvio(p.novo, p.velhos);
  // baixas de estoque que ficaram de registros de venda já apagados (a venda tem a baixa no registro do envio)
  const orfas = await many(`DELETE FROM sede.estoque_movimentos m WHERE m.tipo='saida_venda' AND m.origem ~ '^ml:[0-9]+$'
      AND NOT EXISTS (SELECT 1 FROM sede.pedidos p WHERE p.id = m.origem) RETURNING m.origem, m.produto_id, m.quantidade`);
  if (orfas.length) console.log('[pedidos-ml] baixas de estoque duplicadas removidas:', JSON.stringify(orfas));
  return pares.length;
}

async function registrarFase(id, fase, antiga, envio, resumo) {
  const d = datasEnvio(envio);
  await q(`UPDATE sede.pedidos SET fase=$2, fase_em=CASE WHEN fase IS DISTINCT FROM $2 THEN now() ELSE fase_em END,
             despachado_em=COALESCE(despachado_em, $3::timestamptz, CASE WHEN $2 IN ('despachada','em_transito','finalizada') THEN now() END),
             entregue_em=COALESCE(entregue_em, $4::timestamptz, CASE WHEN $2='finalizada' THEN now() END)
           WHERE id=$1`, [id, fase, d.despachado, d.entregue]);
  if (!antiga || antiga === fase) return;
  if (['pendente'].includes(antiga) && ['despachada', 'em_transito', 'finalizada'].includes(fase)) {
    await evento('envio_despachado', `Envio despachado: ${resumo} — agora ${FASE_TXT[fase]}`, { agente: 'deposito', detalhe: { id, fase } });
  } else if (fase === 'finalizada') {
    await evento('venda_finalizada', `Venda finalizada (entregue): ${resumo}`, { agente: 'especialista_ml', detalhe: { id } });
  } else if (fase === 'nao_entregue' || (fase === 'cancelada' && antiga !== 'aguardando_pagamento')) {
    await evento('envio_problema', `Atenção: venda ${FASE_TXT[fase]} — ${resumo}`, { agente: 'especialista_ml', detalhe: { id, fase } });
  }
}

async function emLotes(lista, n, fn) {
  const out = [];
  for (let i = 0; i < lista.length; i += n) out.push(...(await Promise.all(lista.slice(i, i + n).map(fn))));
  return out;
}

const ultimaJanelaLonga = new Map();
// Todas as contas do ML conectadas no Painel entram no faturamento e na expedição (JD STORE, Ofertas dia a dia, Radar Ofertas…)
export let ultimaSyncML = null;
export async function sincronizarPedidosML() {
  const contas = await listarContas();
  const res = []; const erros = [];
  for (const c of contas) {
    try { res.push({ conta: c.apelido, ...(await sincronizarPedidosConta({ sellerId: c.sellerId, apelido: c.apelido })) }); }
    catch (e) { erros.push(`${c.apelido}: ${e.message}`); console.warn('[pedidos-ml]', c.apelido, e.message); }
  }
  if (!res.length) throw new Error(erros.join(' · ') || 'Nenhuma conta do ML conectada.');
  const total = (await one(`SELECT count(*)::int n FROM sede.pedidos WHERE canal='ml' AND aguardando_envio`)).n;
  await statusConexao('ml', 'conectado', `${res.map((r) => `${r.conta}: ${r.pedidos} pedidos`).join(' · ')} · ${total} envios para despachar${erros.length ? ` · ⚠️ ${erros.join(' · ')}` : ''}`);
  ultimaSyncML = new Date();
  return { contas: res, erros, aguardando: total, pedidos: res.reduce((a, r) => a + r.pedidos, 0), novosAguardando: res.reduce((a, r) => a + (r.novosAguardando || 0), 0) };
}

async function sincronizarPedidosConta(conta) {
  const api = (path, opts = {}) => mlApi(path, { ...opts, conta: String(conta.sellerId) });
  // Normal: últimos 30 dias. A cada 6 h (e na primeira vez) busca desde o 1º dia do mês passado, para o faturamento do mês anterior ficar completo
  let inicio = Date.now() - 30 * 86400000;
  if (Date.now() - (ultimaJanelaLonga.get(conta.sellerId) || 0) > 6 * 3600000) {
    const hoje = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
    const d = new Date(`${hoje.slice(0, 7)}-01T03:00:00Z`); d.setUTCMonth(d.getUTCMonth() - 1);
    inicio = Math.min(inicio, d.getTime()); ultimaJanelaLonga.set(conta.sellerId, Date.now());
  }
  const desde = new Date(inicio).toISOString().replace('Z', '-00:00');
  const pedidos = [];
  for (let offset = 0; offset < 900; offset += 50) {
    const r = await api(`/orders/search?seller=${conta.sellerId}&order.date_created.from=${encodeURIComponent(desde)}&sort=date_desc&limit=50&offset=${offset}`);
    pedidos.push(...(r.results || []));
    if (!r.results?.length || offset + 50 >= (r.paging?.total || 0)) break;
  }
  const conhecidosAguardando = new Set((await many(`SELECT id FROM sede.pedidos WHERE canal='ml' AND conta=$1 AND aguardando_envio`, [conta.apelido])).map((r) => r.id));
  const fasesAntigas = new Map((await many(`SELECT id, fase FROM sede.pedidos WHERE canal='ml'`)).map((r) => [r.id, r.fase]));

  // Agrupa por ENVIO (um pacote com vários pedidos = 1 entrega, igual ao ML)
  const grupos = new Map();
  for (const o of pedidos) {
    const chave = o.shipping?.id ? `ml:ship:${o.shipping.id}` : `ml:${o.pack_id || o.id}`;
    if (!grupos.has(chave)) grupos.set(chave, []);
    grupos.get(chave).push(o);
  }
  const vistos = new Set(); const contagem = {};
  const manuais = new Set((await many(`SELECT id FROM sede.pedidos WHERE canal='ml' AND raw ? 'despacho_manual'`)).map((r) => r.id));
  let novosAguardando = 0;
  await emLotes([...grupos.entries()], 6, async ([id, ords]) => {
    vistos.add(id);
    const o = ords[0];
    const envio = o.shipping?.id ? await api(`/shipments/${o.shipping.id}`, { headers: { 'x-format-new': 'true' } }).catch(() => null) : null;
    const st = envio?.status || null; const sub = envio?.substatus || null;
    const logistica = envio?.logistic?.type || envio?.logistic_type || o.shipping?.logistic_type || null;
    const pago = ords.some((x) => x.status === 'paid');
    const aguardando = pago && !!envio && ENVIO_PENDENTE.has(st) && !JA_ENTREGUE_AO_ML.has(sub) && logistica !== 'fulfillment';
    const k = `${st || 'sem_envio'}:${sub || '-'}:${logistica || '-'}${pago ? '' : ':nao_pago'}`; contagem[k] = (contagem[k] || 0) + 1;
    const itens = ords.flatMap((x) => (x.order_items || []).map((it) => ({
      titulo: it.item?.title, item_id: it.item?.id, sku: it.item?.seller_sku || it.item?.seller_custom_field,
      quantidade: it.quantity, preco_unitario: it.unit_price, tarifa: it.sale_fee, variacao: it.item?.variation_attributes?.map((v) => v.value_name).join(' / '),
    })));
    let prazo = envio?.lead_time?.estimated_schedule_limit?.date || envio?.shipping_option?.estimated_handling_limit?.date
      || envio?.lead_time?.estimated_handling_limit?.date || null;
    // agência/coleta: o prazo de despacho vem do SLA do envio
    if (!prazo && envio && pago && ENVIO_PENDENTE.has(st) && logistica !== 'fulfillment') {
      const sla = await api(`/shipments/${o.shipping.id}/sla`).catch(() => null);
      prazo = sla?.expected_date || null;
    }
    const end = envio?.destination?.shipping_address || envio?.receiver_address;
    const destino = end ? `${end.city?.name || ''}/${(end.state?.id || '').replace('BR-', '')}` : null;
    const total = ords.reduce((a, x) => a + Number(x.total_amount || 0), 0);
    const status = ords.every((x) => x.status === 'cancelled') ? 'cancelled' : pago ? 'paid' : o.status;
    // a venda pode ter sido gravada antes de o ML criar o envio (id ml:<pedido>); agora que tem envio, junta no mesmo registro
    if (id.startsWith('ml:ship:')) await absorverRegistrosSemEnvio(id, ords.flatMap((x) => [`ml:${x.id}`, x.pack_id ? `ml:${x.pack_id}` : null]).filter(Boolean));
    await q(
      `INSERT INTO sede.pedidos (id, canal, conta, numero, status, status_envio, aguardando_envio, total, itens, comprador, destino, logistica, prazo_despacho, emitido_em, raw, atualizado_em)
       VALUES ($1,'ml',$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,now())
       ON CONFLICT (id) DO UPDATE SET status=$4, status_envio=$5, aguardando_envio=$6, total=$7, itens=$8, comprador=$9, destino=$10,
         logistica=$11, prazo_despacho=$12, raw=$14::jsonb || CASE WHEN sede.pedidos.raw ? 'despacho_manual' THEN jsonb_build_object('despacho_manual', sede.pedidos.raw->'despacho_manual') ELSE '{}'::jsonb END, atualizado_em=now()`,
      [id, conta.apelido, String(o.pack_id || o.id), status, st ? `${st}${sub ? ':' + sub : ''}` : null, aguardando,
        total, JSON.stringify(itens), o.buyer?.nickname || null, destino, logistica, prazo, o.date_created,
        { pedidos: ords.map((x) => x.id), shipping_id: o.shipping?.id, seller_id: conta.sellerId,
          pago_em: ords.map((x) => (x.payments || []).map((pg) => pg.date_approved).filter(Boolean).sort()[0] || x.date_closed).filter(Boolean).sort()[0] || null }]
    );
    const resumo = `#${o.pack_id || o.id} ${itens.map((i) => `${i.quantidade}× ${i.titulo}`).join(', ').slice(0, 110)}`;
    let fase = faseEnvio({ st, sub, logistica, pago, cancelado: status === 'cancelled' });
    // "Já despachei" marcado na Sede: vale até o ML confirmar (a agência às vezes demora horas para bipar)
    if (fase === 'pendente' && manuais.has(id)) { fase = 'despachada'; await q('UPDATE sede.pedidos SET aguardando_envio=false WHERE id=$1', [id]); }
    await registrarFase(id, fase, fasesAntigas.get(id), envio, resumo);
    if (aguardando && !conhecidosAguardando.has(id) && conhecidosAguardando.size) {
      novosAguardando++;
      await evento('venda_ml', `Nova venda ML (${conta.apelido}): ${itens.map((i) => `${i.quantidade}× ${i.titulo}`).join(', ').slice(0, 140)}`, { agente: 'especialista_ml', detalhe: { id, total } });
    }
  });
  // tudo que estava aguardando e não apareceu agora (formato antigo, fora da janela, já resolvido) sai da expedição
  // Venda que "sumiu" da lista de pendentes: consulta o envio direto no ML para saber a fase real
  // (despachada / em trânsito / finalizada). Se não der para consultar, considera despachada.
  const sobras = (await many(`SELECT id, fase, raw, numero, itens FROM sede.pedidos WHERE canal='ml' AND conta=$2 AND (aguardando_envio OR fase IN ('pendente','despachada','em_transito')) AND NOT (id = ANY($1))`, [[...vistos], conta.apelido]));
  await emLotes(sobras, 6, async (p) => {
    const shipId = p.raw?.shipping_id || (p.id.startsWith('ml:ship:') ? p.id.slice(8) : null);
    const envio = shipId ? await api(`/shipments/${shipId}`, { headers: { 'x-format-new': 'true' } }).catch(() => null) : null;
    const resumo = `#${p.numero} ${(p.itens || []).map((i) => `${i.quantidade}× ${i.titulo}`).join(', ').slice(0, 110)}`;
    let fase;
    if (envio) {
      const logistica = envio.logistic?.type || envio.logistic_type || null;
      fase = faseEnvio({ st: envio.status, sub: envio.substatus, logistica, pago: true });
      if (fase === 'pendente' && p.raw?.despacho_manual) fase = 'despachada';
      await q(`UPDATE sede.pedidos SET status_envio=$2, aguardando_envio=$3, atualizado_em=now() WHERE id=$1`,
        [p.id, `${envio.status}${envio.substatus ? ':' + envio.substatus : ''}`, fase === 'pendente']);
    } else {
      fase = p.fase === 'pendente' || !p.fase ? 'despachada' : p.fase;
      await q(`UPDATE sede.pedidos SET aguardando_envio=false, atualizado_em=now() WHERE id=$1`, [p.id]);
    }
    await registrarFase(p.id, fase, p.fase || 'pendente', envio, resumo);
  });
  // Atrasadas: pendentes com o prazo de despacho vencido — alerta o depósito uma vez
  const atrasadas = await many(`SELECT id, numero, itens, prazo_despacho FROM sede.pedidos
    WHERE canal='ml' AND aguardando_envio AND prazo_despacho < now() AND NOT alerta_atraso`);
  for (const a of atrasadas) {
    await q(`UPDATE sede.pedidos SET alerta_atraso=true WHERE id=$1`, [a.id]);
    await evento('envio_atrasado', `ATRASADA: despachar já #${a.numero} — ${(a.itens || []).map((i) => `${i.quantidade}× ${i.titulo}`).join(', ').slice(0, 100)}`, { agente: 'deposito', detalhe: { id: a.id } });
  }
  // Frete pago pelo vendedor em cada envio (para o lucro líquido do relatório de vendas). Busca uma vez por envio.
  const semFrete = await many(`SELECT id, raw FROM sede.pedidos WHERE canal='ml' AND conta=$1 AND status='paid' AND frete_vendedor IS NULL
      AND raw->>'shipping_id' IS NOT NULL AND emitido_em > now() - interval '70 days' ORDER BY emitido_em DESC LIMIT 150`, [conta.apelido]);
  await emLotes(semFrete, 6, async (p) => {
    const c = await api(`/shipments/${p.raw.shipping_id}/costs`).catch(() => null);
    if (!c) return;
    const s = (c.senders || []).find((x) => String(x.user_id) === String(conta.sellerId)) || (c.senders || [])[0];
    await q(`UPDATE sede.pedidos SET frete_vendedor=$2 WHERE id=$1`, [p.id, Number(s?.cost || 0)]);
  });
  const total = (await one(`SELECT count(*)::int n FROM sede.pedidos WHERE canal='ml' AND conta=$1 AND aguardando_envio`, [conta.apelido])).n;
  console.log(`[pedidos-ml] ${conta.apelido} envios por status:`, JSON.stringify(contagem), '→ aguardando envio:', total);
  return { pedidos: pedidos.length, envios: grupos.size, aguardando: total, novosAguardando };
}

// ---------------- Anúncios ativos ----------------
export async function sincronizarAnunciosML() {
  const conta = await contaPrincipal();
  const ids = [];
  for (let offset = 0; offset < 1000; offset += 50) {
    const r = await mlApi(`/users/${conta.sellerId}/items/search?limit=50&offset=${offset}`);
    ids.push(...(r.results || []));
    if (!r.results?.length || offset + 50 >= (r.paging?.total || 0)) break;
  }
  for (let i = 0; i < ids.length; i += 20) {
    const lote = await mlApi(`/items?ids=${ids.slice(i, i + 20).join(',')}&attributes=id,title,price,available_quantity,sold_quantity,status,listing_type_id,category_id,shipping,permalink,seller_custom_field,attributes`);
    for (const { body: it } of lote) {
      if (!it?.id) continue;
      const sku = it.seller_custom_field || (it.attributes || []).find((a) => a.id === 'SELLER_SKU')?.value_name || null;
      await q(
        `INSERT INTO sede.ml_anuncios (id, conta, titulo, preco, estoque, vendidos, status, tipo_anuncio, categoria, logistica, link, sku, atualizado_em)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,now())
         ON CONFLICT (id) DO UPDATE SET titulo=$3, preco=$4, estoque=$5, vendidos=$6, status=$7, tipo_anuncio=$8, categoria=$9, logistica=$10, link=$11, sku=$12, atualizado_em=now()`,
        [it.id, conta.apelido, it.title, it.price, it.available_quantity, it.sold_quantity, it.status, it.listing_type_id, it.category_id,
          it.shipping?.logistic_type, it.permalink, sku]
      );
    }
    await sleep(150);
  }
  return { anuncios: ids.length };
}

// ---------------- Taxas, frete, categoria e concorrência ----------------
export async function preverCategoria(titulo) {
  const r = await mlApi(`/sites/MLB/domain_discovery/search?limit=3&q=${encodeURIComponent(titulo)}`);
  return (r || []).map((c) => ({ category_id: c.category_id, category_name: c.category_name, domain_id: c.domain_id, domain_name: c.domain_name }));
}

export async function tarifaVenda({ preco, categoria, tipo = 'gold_special', logistica = 'drop_off' }) {
  const url = `/sites/MLB/listing_prices?price=${preco}&currency_id=BRL&listing_type_id=${tipo}${categoria ? `&category_id=${categoria}` : ''}&logistic_type=${logistica}&shipping_mode=me2`;
  const r = await mlApi(url);
  const x = Array.isArray(r) ? r[0] : r;
  return {
    tipo, preco, categoria,
    tarifa_total: Number(x.sale_fee_amount || 0),
    percentual: Number(x.sale_fee_details?.percentage_fee ?? x.sale_fee_details?.meli_percentage_fee ?? 0),
    custo_fixo: Number(x.sale_fee_details?.fixed_fee || 0),
    detalhes: x.sale_fee_details || null,
  };
}

export async function simularFreteML({ preco, peso_g, altura_cm, largura_cm, comprimento_cm, tipo = 'gold_special', logistica = 'drop_off' }) {
  const conta = await contaPrincipal();
  const dims = `${Math.ceil(altura_cm || 10)}x${Math.ceil(largura_cm || 15)}x${Math.ceil(comprimento_cm || 20)},${Math.ceil(peso_g || 300)}`;
  try {
    const r = await mlApi(`/users/${conta.sellerId}/shipping_options/free?dimensions=${dims}&item_price=${preco}&listing_type_id=${tipo}&mode=me2&condition=new&logistic_type=${logistica}&verbose=true`);
    const c = r.coverage?.all_country || {};
    return { fonte: 'api_ml', custo_vendedor: Number(c.list_cost ?? 0), custo_cheio: Number(c.billable_weight ? c.list_cost : c.list_cost ?? 0), peso_faturavel_g: c.billable_weight || null, dims, bruto: c };
  } catch (e) {
    return { fonte: 'indisponivel', erro: e.message, dims };
  }
}

export async function concorrentesML(termo, limite = 30) {
  try {
    const r = await mlApi(`/sites/MLB/search?q=${encodeURIComponent(termo)}&limit=${Math.min(limite, 50)}`);
    return {
      fonte: 'busca',
      total: r.paging?.total,
      itens: (r.results || []).map((it) => ({
        id: it.id, titulo: it.title, preco: it.price, vendedor: it.seller?.nickname || it.seller?.id, frete_gratis: it.shipping?.free_shipping,
        logistica: it.shipping?.logistic_type, tipo: it.listing_type_id, catalogo: it.catalog_product_id || null, link: it.permalink,
        quantidade_vendida: it.sold_quantity ?? null,
      })),
    };
  } catch (e) {
    // Fallback: catálogo de produtos + ofertas do buy box
    try {
      const p = await mlApi(`/products/search?status=active&site_id=MLB&q=${encodeURIComponent(termo)}&limit=5`);
      const itens = [];
      for (const prod of (p.results || []).slice(0, 5)) {
        const ofs = await mlApi(`/products/${prod.id}/items?limit=20`).catch(() => ({ results: [] }));
        for (const it of ofs.results || []) itens.push({ id: it.item_id, titulo: prod.name, preco: it.price, vendedor: it.seller_id, frete_gratis: it.shipping?.free_shipping, logistica: it.shipping?.logistic_type, tipo: it.listing_type_id, catalogo: prod.id });
      }
      return { fonte: 'catalogo', itens, aviso: e.message };
    } catch (e2) {
      return { fonte: 'indisponivel', itens: [], erro: `${e.message} | ${e2.message}` };
    }
  }
}

export async function maisVendidosCategoria(categoria) {
  const r = await mlApi(`/highlights/MLB/category/${categoria}`);
  return (r.content || []).slice(0, 50).map((c, i) => ({ posicao: c.position || i + 1, id: c.id, tipo: c.type }));
}

export async function tendenciasML(categoria) {
  return mlApi(`/trends/MLB${categoria ? `/${categoria}` : ''}`);
}

// ---------------- Histórico real (Painel de Vendas) ----------------
export async function freteHistorico({ preco, peso_kg }) {
  // Média real do frete pago por faixa de preço (e, quando houver, faixa de peso cadastrada no estoque do painel)
  const faixa = (v, lim) => lim.findIndex((l) => v < l);
  const limitesPreco = [19, 29, 49, 79, 100, 150, 200, 300, 500, 1e9];
  const fx = faixa(Number(preco), limitesPreco);
  const min = fx > 0 ? limitesPreco[fx - 1] : 0; const max = limitesPreco[fx];
  const r = await one(
    `SELECT count(*)::int AS n, avg(s.ml_shipping_total_snapshot / NULLIF(s.quantity,0))::numeric(12,2) AS media_unidade,
            avg(s.ml_shipping_total_snapshot)::numeric(12,2) AS media_pedido
     FROM public.sales s
     WHERE s.source='mercadolivre' AND s.ml_shipping_total_snapshot IS NOT NULL
       AND s.unit_price_snapshot >= $1 AND s.unit_price_snapshot < $2 AND s.sale_date > now() - interval '120 days'`,
    [min, max]
  ).catch(() => null);
  return { faixa_preco: `${min}–${max === 1e9 ? '∞' : max}`, amostras: r?.n || 0, media_por_pedido: r?.media_pedido ? Number(r.media_pedido) : null, peso_kg };
}

export async function vendasHistoricas({ termo, dias = 60 } = {}) {
  const params = [dias];
  let filtro = '';
  if (termo) { params.push(`%${termo}%`); filtro = `AND s.product_name_snapshot ILIKE $2`; }
  return many(
    `SELECT s.product_name_snapshot AS titulo, sum(s.quantity)::int AS unidades, count(*)::int AS pedidos,
            round(sum(s.quantity)::numeric / $1, 2) AS media_dia,
            avg(s.unit_price_snapshot)::numeric(12,2) AS preco_medio,
            avg(s.ml_sale_fee_total_snapshot)::numeric(12,2) AS tarifa_media,
            avg(s.ml_shipping_total_snapshot)::numeric(12,2) AS frete_medio,
            avg(s.product_cost_manual_snapshot / NULLIF(s.quantity,0))::numeric(12,2) AS custo_medio_unid,
            max(s.sale_date) AS ultima_venda
     FROM public.sales s
     WHERE s.source='mercadolivre' AND s.sale_date > now() - ($1 || ' days')::interval ${filtro}
     GROUP BY 1 ORDER BY unidades DESC LIMIT 100`,
    params
  ).catch((e) => [{ erro: e.message }]);
}

// ---------------- Publicação ----------------
export async function enviarImagemML(urlImagem) {
  const sharp = (await import('sharp')).default;
  const res = await fetch(urlImagem);
  if (!res.ok) throw new Error(`Imagem indisponível (${res.status})`);
  const buf = Buffer.from(await res.arrayBuffer());
  const jpg = await sharp(buf).flatten({ background: '#ffffff' }).resize(1200, 1200, { fit: 'contain', background: '#ffffff' }).jpeg({ quality: 90 }).toBuffer();
  const fd = new FormData();
  fd.append('file', new Blob([jpg], { type: 'image/jpeg' }), 'produto.jpg');
  const r = await mlApi('/pictures/items/upload', { method: 'POST', body: fd });
  return r.id;
}

export async function publicarAnuncioML(d) {
  // d: { titulo, categoria, preco, estoque, tipo, imagem, marca, ean, sku, peso_g, dims:{a,l,c}, descricao, unidades_por_anuncio }
  const imagemId = d.imagem ? await enviarImagemML(d.imagem).catch(() => null) : null;
  const atributos = [
    d.marca && { id: 'BRAND', value_name: d.marca },
    d.ean && { id: 'GTIN', value_name: d.ean },
    !d.ean && { id: 'EMPTY_GTIN_REASON', value_id: '17055161' },
    d.sku && { id: 'SELLER_SKU', value_name: d.sku },
    d.unidades_por_anuncio > 1 && { id: 'UNITS_PER_PACK', value_name: String(d.unidades_por_anuncio) },
    d.peso_g && { id: 'PACKAGE_WEIGHT', value_name: `${Math.ceil(d.peso_g)} g` },
    d.dims?.a && { id: 'PACKAGE_HEIGHT', value_name: `${Math.ceil(d.dims.a)} cm` },
    d.dims?.l && { id: 'PACKAGE_WIDTH', value_name: `${Math.ceil(d.dims.l)} cm` },
    d.dims?.c && { id: 'PACKAGE_LENGTH', value_name: `${Math.ceil(d.dims.c)} cm` },
  ].filter(Boolean);
  const corpo = {
    title: d.titulo.slice(0, 60),
    category_id: d.categoria,
    price: Number(d.preco),
    currency_id: 'BRL',
    available_quantity: Number(d.estoque || 1),
    buying_mode: 'buy_it_now',
    condition: 'new',
    listing_type_id: d.tipo || 'gold_special',
    pictures: imagemId ? [{ id: imagemId }] : d.imagem ? [{ source: d.imagem }] : [],
    attributes: atributos,
    shipping: { mode: 'me2', local_pick_up: false, free_shipping: Number(d.preco) >= 79 },
  };
  let item;
  try {
    item = await mlApi('/items', { method: 'POST', body: corpo });
  } catch (e) {
    const msg = JSON.stringify(e.body || {});
    if (/family_name/i.test(msg)) {
      const { title, ...semTitulo } = corpo;
      item = await mlApi('/items', { method: 'POST', body: { ...semTitulo, family_name: title } });
    } else throw e;
  }
  if (d.descricao) {
    await mlApi(`/items/${item.id}/description`, { method: 'POST', body: { plain_text: d.descricao } }).catch(() => null);
  }
  return { id: item.id, link: item.permalink, status: item.status, sub_status: item.sub_status };
}

// Pausa ou reativa um anúncio do ML na conta dona dele
export async function mudarStatusAnuncioML(itemId, status, conta) {
  const r = await mlApi(`/items/${itemId}`, { method: 'PUT', body: { status }, conta: conta || undefined });
  await q('UPDATE sede.ml_anuncios SET status=$2, atualizado_em=now() WHERE id=$1', [itemId, r.status || status]).catch(() => {});
  return { id: r.id, status: r.status, titulo: r.title };
}

export async function alterarPrecoML(itemId, preco) {
  const r = await mlApi(`/items/${itemId}`, { method: 'PUT', body: { price: Number(preco) } });
  return { id: r.id, preco: r.price };
}
