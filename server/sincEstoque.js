// Anúncios do ML ligados ao estoque físico: sem estoque → pausa; entrou mercadoria (NF) → reativa com a quantidade que dá para vender.
// REGRA DA DIRETORIA (29/12): anúncio só fica liberado se o produto está no estoque físico, com o saldo igual ao estoque.
// Anúncio que não casa com nenhum produto do estoque = não temos → pausa (ML) / estoque 0 (Shopee). Nunca mexe no Full nem nos marcados "ignorar".
// Reativa só o que ela mesma pausou (ou o que o ML pausou por falta de estoque) — pausa manual da Diretoria fica como está.
import { q, one, many } from './db.js';
import { getConfig, evento } from './core.js';
import { mlApi, listarContas } from './connectors/ml.js';
import { produtoDoTitulo, unidadesDoTitulo } from './estoque.js';

export async function migrarSincEstoque() {
  await q(`CREATE TABLE IF NOT EXISTS sede.estoque_pausas (
    item_id text PRIMARY KEY, canal text NOT NULL DEFAULT 'ml', conta text, titulo text, produto_id integer,
    pausado_em timestamptz NOT NULL DEFAULT now())`);
}

// Unidades de estoque por venda: a variação manda (ex.: "Kit C/10 Unidades" num anúncio "Caixa C/30un"); sem número na variação, vale o título
export function unidadesAnuncio(titulo, variacao, prod) {
  const v = String(variacao || '').trim();
  if (v && /\d/.test(v)) {
    const u = unidadesDoTitulo(v, prod, null);
    if (u > 1) return u;
    const n = Number((v.match(/(\d{1,3})/) || [])[1]);
    if (n >= 1 && n <= 500) return n;
  }
  return unidadesDoTitulo(titulo, prod, null) || 1;
}

const saldos = async () => new Map((await many(`SELECT p.*, coalesce(sum(m.quantidade),0)::int saldo FROM sede.estoque_produtos p
  LEFT JOIN sede.estoque_movimentos m ON m.produto_id=p.id WHERE p.ativo GROUP BY p.id`)).map((p) => [p.id, p]));

async function anunciosDaConta(c) {
  const ids = [];
  for (const st of ['active', 'paused']) {
    for (let off = 0; off < 1000; off += 50) {
      const r = await mlApi(`/users/${c.sellerId}/items/search?status=${st}&limit=50&offset=${off}`, { conta: String(c.sellerId) });
      ids.push(...(r.results || []));
      if (!r.results?.length || off + 50 >= (r.paging?.total || 0)) break;
    }
  }
  // o multiget /items?ids= passou a responder 410: lê um a um
  const itens = [];
  for (const id of ids) {
    try {
      const it = await mlApi(`/items/${id}?attributes=id,title,status,sub_status,available_quantity,shipping,variations`, { conta: String(c.sellerId) });
      if (it?.id) itens.push(it);
    } catch (e) { console.error('[estoque-sync] item', id, e.message.slice(0, 80)); }
  }
  return itens;
}

// Plano: o que fazer com cada anúncio
export async function planejarSincEstoque() {
  const prods = await saldos();
  const lista = [...prods.values()];
  const vinc = new Map((await many('SELECT * FROM sede.estoque_vinculos')).map((v) => [v.chave, v]));
  const nossas = new Set((await many(`SELECT item_id FROM sede.estoque_pausas WHERE canal='ml'`)).map((r) => r.item_id));
  const acoes = []; const semVinculo = [];
  for (const c of await listarContas()) {
    let itens;
    try { itens = await anunciosDaConta(c); } catch (e) { acoes.push({ conta: c.apelido, erro: e.message.slice(0, 120) }); continue; }
    for (const it of itens) {
      if (it.shipping?.logistic_type === 'fulfillment') continue; // Full: estoque fica no ML
      const casar = (titulo, chave) => {
        const v = vinc.get(chave) || vinc.get(it.id);
        if (v?.ignorar) return 'ignorar';
        const prod = v?.produto_id ? prods.get(v.produto_id) : produtoDoTitulo(titulo, lista);
        if (!prod) return null;
        return { prod, un: v?.unidades || unidadesAnuncio(it.title, titulo === it.title ? '' : titulo.slice(it.title.length), prod) };
      };
      const base = { conta: c.apelido, sellerId: String(c.sellerId), item_id: it.id, titulo: it.title, status: it.status, sub: it.sub_status || [] };
      const pausadoPorFalta = nossas.has(it.id) || (it.status === 'paused' && (it.sub_status || []).includes('out_of_stock'));
      if (it.variations?.length) {
        const vars = it.variations.map((v) => {
          const nomeVar = (v.attribute_combinations || []).map((a) => a.value_name).join(' ');
          const m = casar(`${it.title} ${nomeVar}`, `${it.id}:${v.id}`) ;
          if (m === 'ignorar') return 'ignorar';
          return m ? { id: v.id, nome: nomeVar, atual: v.available_quantity, alvo: Math.max(0, Math.floor(m.prod.saldo / m.un)), prod: m.prod, un: m.un } : null;
        });
        if (vars.some((v) => v === 'ignorar')) continue;
        if (vars.some((v) => !v)) {
          semVinculo.push({ ...base, motivo: 'variação sem produto' });
          if (it.status === 'active') acoes.push({ ...base, acao: 'pausar', produto: '(não está no estoque)', saldo: 0, produto_id: null });
          continue;
        }
        const total = vars.reduce((a, v) => a + v.alvo, 0);
        const mudar = vars.filter((v) => v.alvo > 0 && v.alvo !== v.atual);
        if (total === 0 && it.status === 'active') acoes.push({ ...base, acao: 'pausar', produto: vars[0].prod.nome, saldo: vars[0].prod.saldo, produto_id: vars[0].prod.id });
        else if (total > 0 && it.status === 'paused' && pausadoPorFalta) acoes.push({ ...base, acao: 'reativar', variacoes: vars.filter((v) => v.alvo > 0).map((v) => ({ id: v.id, available_quantity: v.alvo })), alvo: total, produto: vars[0].prod.nome, saldo: vars[0].prod.saldo });
        else if (total > 0 && it.status === 'active' && mudar.length) acoes.push({ ...base, acao: 'quantidade', variacoes: vars.filter((v) => v.alvo > 0).map((v) => ({ id: v.id, available_quantity: v.alvo })), de: vars.map((v) => v.atual).join('/'), alvo: vars.map((v) => v.alvo).join('/'), produto: vars[0].prod.nome, saldo: vars[0].prod.saldo });
        continue;
      }
      const m = casar(it.title, it.id);
      if (m === 'ignorar') continue;
      if (!m) {
        semVinculo.push({ ...base, motivo: 'sem produto no estoque' });
        if (it.status === 'active') acoes.push({ ...base, acao: 'pausar', produto: '(não está no estoque)', saldo: 0, produto_id: null, de: it.available_quantity, alvo: 0 });
        continue;
      }
      const alvo = Math.max(0, Math.floor(m.prod.saldo / m.un));
      const info = { ...base, produto: m.prod.nome, produto_id: m.prod.id, saldo: m.prod.saldo, un: m.un, de: it.available_quantity, alvo };
      if (alvo === 0 && it.status === 'active') acoes.push({ ...info, acao: 'pausar' });
      else if (alvo > 0 && it.status === 'paused' && pausadoPorFalta) acoes.push({ ...info, acao: 'reativar' });
      else if (alvo > 0 && it.status === 'active' && it.available_quantity !== alvo) acoes.push({ ...info, acao: 'quantidade' });
    }
  }
  return { acoes, semVinculo };
}

let rodando = false;
export async function sincronizarEstoqueAnuncios({ forcarModo } = {}) {
  const cfg = await getConfig();
  const modo = forcarModo || cfg.estoque_sync_modo || 'previa';
  if (modo === 'desligado' || rodando) return { pulado: true };
  rodando = true;
  try {
    const { acoes, semVinculo } = await planejarSincEstoque();
    if (modo === 'previa') {
      console.log('[estoque-sync] PRÉVIA', JSON.stringify({ acoes: acoes.map((a) => ({ c: a.conta, id: a.item_id, t: a.titulo?.slice(0, 60), acao: a.acao, de: a.de, alvo: a.alvo, prod: a.produto, saldo: a.saldo, un: a.un, erro: a.erro })), sem: semVinculo.map((s) => `${s.conta}|${s.item_id}|${s.status}|${s.titulo?.slice(0, 50)}`) }));
      return { previa: true, acoes, semVinculo };
    }
    const feitas = [];
    for (const a of acoes) {
      if (a.erro) continue;
      try {
        const conta = a.sellerId;
        if (a.acao === 'pausar') {
          await mlApi(`/items/${a.item_id}`, { method: 'PUT', body: { status: 'paused' }, conta });
          await q(`INSERT INTO sede.estoque_pausas (item_id, canal, conta, titulo, produto_id) VALUES ($1,'ml',$2,$3,$4) ON CONFLICT (item_id) DO NOTHING`, [a.item_id, a.conta, a.titulo, a.produto_id || null]);
        } else if (a.acao === 'reativar') {
          await mlApi(`/items/${a.item_id}`, { method: 'PUT', body: a.variacoes ? { variations: a.variacoes } : { available_quantity: a.alvo }, conta });
          await mlApi(`/items/${a.item_id}`, { method: 'PUT', body: { status: 'active' }, conta });
          await q('DELETE FROM sede.estoque_pausas WHERE item_id=$1', [a.item_id]);
        } else if (a.acao === 'quantidade') {
          await mlApi(`/items/${a.item_id}`, { method: 'PUT', body: a.variacoes ? { variations: a.variacoes } : { available_quantity: a.alvo }, conta });
        }
        await q('UPDATE sede.ml_anuncios SET status=$2, estoque=coalesce($3, estoque), atualizado_em=now() WHERE id=$1', [a.item_id, a.acao === 'pausar' ? 'paused' : 'active', typeof a.alvo === 'number' ? a.alvo : null]).catch(() => {});
        feitas.push(a);
        if (a.acao !== 'quantidade') {
          await evento('anuncio', `${a.acao === 'pausar' ? '⏸️ Pausado (sem estoque)' : '▶️ Reativado (entrou estoque)'} no ML ${a.conta}: ${a.titulo}${a.acao === 'reativar' ? ` — ${a.alvo} disponível` : ''}`, { agente: 'deposito', detalhe: { id: a.item_id, saldo: a.saldo } });
        }
      } catch (e) {
        console.error('[estoque-sync]', a.item_id, a.acao, e.message);
        await evento('erro', `Não consegui ${a.acao} o anúncio ${a.item_id} (${a.conta}): ${e.message.slice(0, 120)}`, { agente: 'deposito' });
      }
    }
    // aviso no grupo só quando pausa ou reativa
    const avisar = feitas.filter((a) => a.acao !== 'quantidade');
    if (avisar.length && cfg.whatsapp_grupo_id) {
      const { enviarTexto } = await import('./connectors/whatsapp.js');
      const linhas = avisar.map((a) => `${a.acao === 'pausar' ? '⏸️ Pausei' : '▶️ Reativei'} *${a.titulo}* (${a.conta})${a.acao === 'reativar' ? ` — ${a.alvo} disponível` : ' — sem estoque'}`);
      await enviarTexto(cfg.whatsapp_grupo_id, `📦 *Estoque × anúncios*\n${linhas.join('\n')}`).catch(() => {});
    }
    if (feitas.length) console.log('[estoque-sync]', JSON.stringify(feitas.map((a) => ({ id: a.item_id, acao: a.acao, alvo: a.alvo }))));
    return { feitas: feitas.length, semVinculo: semVinculo.length };
  } finally { rodando = false; }
}

// ---------- Shopee (pela extensão do Chrome, com a sessão da Central do Vendedor) ----------
// Recebe os anúncios com as variações e o estoque atual; devolve o estoque que cada variação deve ter (0 = esgotado).
export async function planejarShopee(anuncios) {
  const cfg = await getConfig();
  const modo = cfg.estoque_sync_modo_shopee || 'previa';
  const prods = await saldos(); const lista = [...prods.values()];
  const vinc = new Map((await many('SELECT * FROM sede.estoque_vinculos')).map((v) => [v.chave, v]));
  const plano = []; const sem = [];
  for (const a of anuncios || []) {
    for (const m of a.models || []) {
      const chave = `shopee:${a.id}:${m.id}`;
      const v = vinc.get(chave) || vinc.get(`shopee:${a.id}`);
      if (v?.ignorar) continue;
      const nome = m.name ? `${a.name} ${m.name}` : a.name;
      const prod = v?.produto_id ? prods.get(v.produto_id) : produtoDoTitulo(nome, lista);
      if (!prod) { // não está no estoque físico = não temos: zera
        sem.push(`${a.id}|${a.name.slice(0, 50)}|${m.name || '-'}`);
        if (Number(m.stock) > 0) plano.push({ product_id: String(a.id), model_id: String(m.id), titulo: a.name, variacao: m.name || null, de: Number(m.stock), estoque: 0, produto: '(não está no estoque)', saldo: 0, un: 1 });
        continue;
      }
      const un = (vinc.get(chave) && v?.unidades) || unidadesAnuncio(a.name, m.name, prod); // vínculo do anúncio inteiro: unidades pela variação
      const alvo = Math.max(0, Math.floor(prod.saldo / un));
      if (alvo !== Number(m.stock)) plano.push({ product_id: String(a.id), model_id: String(m.id), titulo: a.name, variacao: m.name || null, de: Number(m.stock), estoque: alvo, produto: prod.nome, saldo: prod.saldo, un });
    }
  }
  if (modo !== 'auto') {
    console.log('[estoque-sync] PRÉVIA SHOPEE', JSON.stringify({ plano: plano.map((x) => `${x.product_id}:${x.model_id} ${x.titulo.slice(0, 45)} [${x.variacao || '-'}] ${x.de}→${x.estoque} (${x.produto} saldo ${x.saldo}/${x.un})`), sem }));
    return { modo, atualizar: [] };
  }
  return { modo, atualizar: plano };
}

export async function resultadoShopee(feitos) {
  const cfg = await getConfig();
  const ok = (feitos || []).filter((f) => f.ok);
  const zerou = ok.filter((f) => f.estoque === 0 && f.de > 0); const voltou = ok.filter((f) => f.estoque > 0 && f.de === 0);
  for (const f of [...zerou, ...voltou]) {
    await evento('anuncio', `${f.estoque === 0 ? '⏸️ Esgotado (sem estoque)' : '▶️ Estoque de volta'} na Shopee: ${f.titulo}${f.variacao ? ` — ${f.variacao}` : ''}${f.estoque ? ` (${f.estoque} disponível)` : ''}`, { agente: 'deposito' });
  }
  for (const f of (feitos || []).filter((x) => !x.ok)) await evento('erro', `Shopee: não consegui ajustar o estoque de ${f.titulo} (${String(f.erro || '').slice(0, 100)})`, { agente: 'deposito' });
  if ((zerou.length || voltou.length) && cfg.whatsapp_grupo_id) {
    const { enviarTexto } = await import('./connectors/whatsapp.js');
    const linhas = [...zerou, ...voltou].map((f) => `${f.estoque === 0 ? '⏸️ Zerei' : '▶️ Voltei'} *${f.titulo}*${f.variacao ? ` (${f.variacao})` : ''} na Shopee${f.estoque ? ` — ${f.estoque} disponível` : ' — sem estoque'}`);
    await enviarTexto(cfg.whatsapp_grupo_id, `📦 *Estoque × anúncios*\n${linhas.join('\n')}`).catch(() => {});
  }
  if (ok.length) console.log('[estoque-sync] shopee', JSON.stringify(ok.map((f) => `${f.model_id}:${f.de}→${f.estoque}`)));
  return { ok: ok.length };
}
