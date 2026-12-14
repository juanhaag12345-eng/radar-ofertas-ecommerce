// Aviso de NOVA VENDA no grupo do WhatsApp: a cada pedido PAGO no Mercado Livre (contas da operação),
// gera o cartão (PNG) e envia com a legenda "Nova venda — pedido nº {id}". Nunca repete um pedido.
import { one, many, q } from './db.js';
import { getConfig, setConfig, evento } from './core.js';
import { imagemVenda } from './cartaoVenda.js';
import { enviarImagem, statusWhatsApp } from './connectors/whatsapp.js';
import { mlApi } from './connectors/ml.js';
import { similaridade } from './agents/ferramentas.js';

const TZ = 'America/Sao_Paulo';
const EMBALAGEM_UN = 0.35;
const r2 = (n) => Math.round(n * 100) / 100;
const dataHora = (d) => {
  const t = new Date(d);
  return `${t.toLocaleDateString('pt-BR', { timeZone: TZ })} · ${t.toLocaleTimeString('pt-BR', { timeZone: TZ, hour: '2-digit', minute: '2-digit' })}`;
};
const ENVIO = { fulfillment: 'Full', self_service: 'Flex', cross_docking: 'Coleta', xd_drop_off: 'Agência', drop_off: 'Agência' };
const unidadeTxt = (titulo, q) => {
  const t = String(titulo || '').toLowerCase();
  const k = unidadesKit(titulo);
  if (k > 1) return `${q} ${q === 1 ? 'kit' : 'kits'} (${q * k} un)`;
  if (/\bcaixa|\bcx\b/.test(t)) return `${q} ${q === 1 ? 'caixa' : 'caixas'}`;
  if (/display/.test(t)) return `${q} ${q === 1 ? 'display' : 'displays'}`;
  if (/\bkit\b/.test(t)) return `${q} ${q === 1 ? 'kit' : 'kits'}`;
  return `${q} ${q === 1 ? 'unidade' : 'unidades'}`;
};

const semAcento = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const tamanho = (t) => { const m = semAcento(t).replace(',', '.').match(/(\d+(?:\.\d+)?)\s*(ml|l|lt|litros?|g|gr|gramas|kg)\b/); if (!m) return null; let v = Number(m[1]); const u = m[2]; if (/^l|lt|litro/.test(u)) v *= 1000; if (u === 'kg') v *= 1000; return Math.round(v); };
const unidadesKit = (t) => {
  const s0 = semAcento(t).replace(/\s+/g, ' ');
  const cxs = s0.match(/(\d{1,3})\s*(?:cx|caixas?|displays?)\s*(?:c\/|com|de)\s*(\d{1,3})/); // "4 cx c/10" = 40
  if (cxs) return Number(cxs[1]) * Number(cxs[2]);
  const m = s0.match(/(?:^|[\s\/x(])(\d{1,3})\s*(?:unid|unidades|un\b|und|u\b)/) || s0.match(/(?:c\/|com)\s*(\d{1,3})\b/) || s0.match(/kit\s*(?:c\/|com|de)?\s*(\d{1,3})/);
  return m ? Number(m[1]) : 1;
};
const PALAVRA_FRACA = new Set(['limpador', 'kit', 'caixa', 'unid', 'unidades', 'com', 'para', 'de', 'original', 'novo', 'promocao', 'atacado']);

// Custo Müller pelo título do anúncio (só quando a combinação é confiável: mesma marca/tamanho e nome parecido)
export async function custoMullerDoTitulo(titulo) {
  const ws = semAcento(titulo).replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter((w) => w.length > 2 && !/^\d/.test(w) && !PALAVRA_FRACA.has(w));
  if (!ws.length) return null;
  const tam = tamanho(titulo);
  const cands = await many(`SELECT id_erp, nome, preco_unitario, unidades_caixa FROM sede.muller_produtos
    WHERE com_preco AND preco_unitario > 0 AND (${ws.slice(0, 4).map((_, i) => `unaccent_nome ILIKE $${i + 1}`).join(' OR ')}) LIMIT 300`.replace(/unaccent_nome/g, "translate(lower(nome),'áàâãéêíóôõúç','aaaaeeiooouc')"),
    ws.slice(0, 4).map((w) => `%${w}%`)).catch(() => []);
  let melhor = null;
  for (const c of cands) {
    if (tam && tamanho(c.nome) !== tam) continue; // tamanho precisa bater (500 ml ≠ 1 L)
    const sim = similaridade(titulo.replace(/2\s*em\s*1/gi, '2em1'), c.nome.replace(/2\s*em\s*1/gi, '2em1'));
    if (!melhor || sim > melhor.sim) melhor = { ...c, sim };
  }
  if (!melhor || melhor.sim < 0.6) return null;
  const un = unidadesKit(titulo);
  // preço negociado à parte vale mais que o do site
  const neg = await one(`SELECT preco_unitario FROM sede.precos_negociados WHERE id_erp=$1 AND (validade IS NULL OR validade >= current_date) ORDER BY criado_em DESC LIMIT 1`, [melhor.id_erp]).catch(() => null);
  if (neg) melhor.preco_unitario = neg.preco_unitario;
  return { id_erp: melhor.id_erp, nome: melhor.nome, unidades: un, custo_un: Number(melhor.preco_unitario), custo: r2(Number(melhor.preco_unitario) * un), confianca: Math.round(melhor.sim * 100) };
}

// Custo dos produtos de um pedido: estoque da Sede → Painel de Vendas → catálogo Müller
export async function custoDoPedido(p) {
  const c = await one(`SELECT sum(-m.quantidade * pr.custo_unit)::numeric(14,2) custo, bool_and(pr.custo_unit > 0) ok, count(*)::int n
    FROM sede.estoque_movimentos m JOIN sede.estoque_produtos pr ON pr.id=m.produto_id WHERE m.tipo='saida_venda' AND m.origem=$1`, [p.id]);
  if (c?.n && c.ok) return { custo: Number(c.custo), fonte: 'estoque' };
  const ids = (p.raw?.pedidos || []).map(String);
  const painel = await one(`SELECT sum(coalesce(product_cost_snapshot, product_cost_manual_snapshot))::numeric(14,2) custo, bool_and(coalesce(product_cost_snapshot, product_cost_manual_snapshot) > 0) ok, count(*)::int n
    FROM public.sales WHERE ml_order_id::text = ANY($1)`, [ids]).catch(() => null);
  if (painel?.n && painel.ok) return { custo: Number(painel.custo), fonte: 'painel' };
  let total = 0; const det = [];
  for (const it of p.itens || []) {
    const q0 = Number(it.quantidade || 1);
    const pp = await one(`SELECT pr.product_cost, pr.is_kit, pr.kit_quantity FROM public.pending_sales ps JOIN public.products pr ON pr.id = ps.matched_product_id
      WHERE ps.ml_order_id::text = ANY($1) AND ps.title_snapshot = $2 AND pr.product_cost > 0 LIMIT 1`, [ids, it.titulo]).catch(() => null);
    if (pp) { total += Number(pp.product_cost) * q0; det.push('painel'); continue; }
    const mp = await one(`SELECT si.reference_cost_price, m.units_per_sale FROM public.ad_title_mappings m JOIN public.stock_items si ON si.id = m.stock_item_id
      WHERE lower(m.ad_title) = lower($1) AND si.reference_cost_price > 0 LIMIT 1`, [it.titulo]).catch(() => null);
    if (mp) { total += Number(mp.reference_cost_price) * Number(mp.units_per_sale || 1) * q0; det.push('painel'); continue; }
    const mu = await custoMullerDoTitulo(it.titulo);
    if (mu) { total += mu.custo * q0; det.push(`müller: ${mu.unidades}× ${mu.nome} (${mu.confianca}%)`); continue; }
    return { custo: null, fonte: null };
  }
  return { custo: r2(total), fonte: det.join(' · ') };
}

// monta os dados do cartão a partir do pedido gravado pela sincronização do ML
export async function dadosVenda(p, cfg) {
  const nomes = cfg.aviso_venda_nomes_contas || {};
  const itens = (p.itens || []).map((i) => ({ titulo: i.titulo, quantidade: Number(i.quantidade || 1), valor: r2(Number(i.preco_unitario || 0) * Number(i.quantidade || 1)), tarifa: Number(i.tarifa || 0) * Number(i.quantidade || 1) }));
  (p.itens || []).forEach((orig, k) => { if (orig.variacao && /kit|\d+\s*un/i.test(orig.variacao)) itens[k].titulo = `${String(itens[k].titulo).replace(/\s*caixa\s*c\/\s*\d+\s*un/i, '')} — ${orig.variacao}`; });
  (p.itens || []).forEach((orig, k) => { const v = String(orig.variacao || ''); itens[k].qtdTxt = /kit|\d+\s*un/i.test(v) ? unidadeTxt(v, itens[k].quantidade) : unidadeTxt(itens[k].titulo, itens[k].quantidade); });
  const valor = r2(itens.reduce((a, i) => a + i.valor, 0));
  const qtd = itens.reduce((a, i) => a + i.quantidade, 0);
  let tarifa = itens.reduce((a, i) => a + i.tarifa, 0);
  // logo após o pagamento o ML ainda manda a tarifa zerada: busca de novo no pedido
  if (p.canal === 'ml' && !tarifa && (p.raw?.pedidos || []).length) {
    try {
      let t = 0;
      for (const id of p.raw.pedidos) {
        const o = await mlApi(`/orders/${id}`, { conta: p.raw?.seller_id ? String(p.raw.seller_id) : undefined });
        t += (o.order_items || []).reduce((a, x) => a + Number(x.sale_fee || 0) * Number(x.quantity || 1), 0);
      }
      tarifa = t;
    } catch { /* segue com o que tem */ }
  }
  // frete pago pelo vendedor (busca na hora se a sincronização ainda não leu)
  let frete = p.frete_vendedor != null ? Number(p.frete_vendedor) : null;
  if (frete == null && p.canal === 'ml' && p.raw?.shipping_id) {
    try {
      const c = await mlApi(`/shipments/${p.raw.shipping_id}/costs`, { conta: p.raw?.seller_id ? String(p.raw.seller_id) : undefined });
      const s = (c.senders || []).find((x) => String(x.user_id) === String(p.raw?.seller_id)) || (c.senders || [])[0];
      if (s) { frete = Number(s.cost || 0); await q('UPDATE sede.pedidos SET frete_vendedor=$2 WHERE id=$1', [p.id, frete]); }
    } catch { /* fica não disponível */ }
  }
  if (p.canal === 'ml' && !p.raw?.shipping_id) frete = 0; // sem envio do ML (retirada/combinar)
  // custo dos produtos (estoque da Sede → Painel de Vendas → catálogo Müller)
  const cp = await custoDoPedido(p);
  const custo = cp.custo;
  let margem = null; let pct = null;
  if (custo != null && frete != null && valor > 0) {
    margem = r2(valor - custo - tarifa - frete - EMBALAGEM_UN * qtd);
    pct = Math.round((margem / valor) * 1000) / 10;
    // custo estimado pelo catálogo que dá margem absurda = combinação errada de unidades: melhor não mostrar
    // margem absurda = custo com unidade errada (caixa contada como unidade): não mostra número enganoso
    if (pct > 70 || pct < -60) {
      console.warn('[aviso-venda] margem fora do normal', p.numero, pct, cp.fonte);
      margem = null; pct = null;
    }
  }
  const full = p.logistica === 'fulfillment';
  if (p.canal === 'ml' && !full && !p.prazo_despacho && p.raw?.shipping_id) {
    try {
      const sla = await mlApi(`/shipments/${p.raw.shipping_id}/sla`, { conta: p.raw?.seller_id ? String(p.raw.seller_id) : undefined });
      if (sla?.expected_date) { p.prazo_despacho = sla.expected_date; await q('UPDATE sede.pedidos SET prazo_despacho=$2 WHERE id=$1', [p.id, sla.expected_date]); }
    } catch { /* fica não disponível */ }
  }
  const prazo = p.prazo_despacho ? new Date(p.prazo_despacho).toLocaleDateString('pt-BR', { timeZone: TZ }) : null;
  return {
    conta: nomes[p.conta] || p.conta, pedido: p.numero, data: dataHora(p.raw?.pago_em || p.emitido_em),
    itens, valor, margem, margem_pct: pct, comprador: p.comprador || null,
    envio: p.canal === 'shopee' ? (p.raw?.transportadora ? `Shopee · ${p.raw.transportadora}` : 'Shopee') : (ENVIO[p.logistica] || (p.logistica ? p.logistica : null)),
    despachar: full ? 'Full — envio pelo Mercado Livre' : prazo,
    detalhe: { custo, fonte_custo: cp.fonte, tarifa: r2(tarifa), frete, embalagem: r2(EMBALAGEM_UN * qtd) },
  };
}

let rodando = false;
export async function verificarNovasVendas() {
  if (rodando) return; rodando = true;
  try {
    const cfg = await getConfig();
    if (!cfg.aviso_venda_ativo || !cfg.whatsapp_grupo_id) return;
    // primeira vez: só vendas daqui para frente (não despeja o histórico no grupo)
    if (!cfg.aviso_venda_desde) { await setConfig({ aviso_venda_desde: new Date().toISOString() }); return; }
    if (statusWhatsApp().status !== 'conectado') return;
    const excl = cfg.aviso_venda_contas_excluidas || [];
    const pend = await many(`SELECT p.* FROM sede.pedidos p LEFT JOIN sede.avisos_venda a ON a.pedido_id = p.id
      WHERE p.canal IN ('ml','shopee') AND p.status='paid' AND NOT (p.conta = ANY($1))
        AND coalesce((p.raw->>'pago_em')::timestamptz, p.emitido_em) >= $2::timestamptz
        AND coalesce((p.raw->>'pago_em')::timestamptz, p.emitido_em) > now() - interval '24 hours'
        AND NOT (p.canal='ml' AND coalesce((p.raw->>'pago_em')::timestamptz, p.emitido_em) > now() - interval '15 minutes'
          AND (p.raw->>'shipping_id' IS NULL OR p.frete_vendedor IS NULL OR coalesce((SELECT sum((i->>'tarifa')::numeric) FROM jsonb_array_elements(p.itens) i), 0) = 0))
        AND (a.pedido_id IS NULL OR (a.status='falhou' AND a.tentativas < 3 AND a.proxima_tentativa <= now()))
      ORDER BY coalesce((p.raw->>'pago_em')::timestamptz, p.emitido_em) LIMIT 10`, [excl, cfg.aviso_venda_desde]);
    for (const p of pend) {
      // trava: reserva o pedido antes de enviar (evita envio duplo)
      const reserva = await one(`INSERT INTO sede.avisos_venda (pedido_id, numero, status, tentativas) VALUES ($1,$2,'enviando',0)
        ON CONFLICT (pedido_id) DO UPDATE SET status='enviando' WHERE sede.avisos_venda.status='falhou' RETURNING tentativas`, [p.id, p.numero]);
      if (!reserva) continue;
      try {
        const d = await dadosVenda(p, cfg);
        const png = imagemVenda(d);
        await enviarImagem(cfg.whatsapp_grupo_id, png, `Nova venda — pedido nº ${p.numero}`);
        await q(`UPDATE sede.avisos_venda SET status='enviado', enviado_em=now(), erro=NULL, dados=$2 WHERE pedido_id=$1`, [p.id, { ...d, itens: d.itens.map(({ titulo, quantidade, valor }) => ({ titulo, quantidade, valor })) }]);
      } catch (e) {
        const t = (reserva.tentativas || 0) + 1;
        await q(`UPDATE sede.avisos_venda SET status=$2, tentativas=$3, erro=$4, proxima_tentativa=now() + interval '5 minutes' WHERE pedido_id=$1`,
          [p.id, t >= 3 ? 'erro' : 'falhou', t, String(e.message).slice(0, 300)]);
        console.error('[aviso-venda]', p.numero, e.message);
        if (t >= 3) await evento('alerta', `Aviso de venda do pedido ${p.numero} não foi para o WhatsApp após 3 tentativas: ${e.message}`, { agente: 'gestor' });
      }
    }
  } finally { rodando = false; }
}
