// Garimpo de anúncios: cruza o catálogo da Müller (custo) com anúncios reais do
// Mercado Livre (preço praticado, vendas e visitas) e simula a venda com tarifa e
// frete reais da API do ML. Devolve os N itens que dão a margem pedida e têm a
// demanda pedida (vendas mínimas e/ou visitas mínimas).
// Roda em segundo plano (pode levar alguns minutos) e avisa no chat quando termina.
import { q, one, many } from '../db.js';
import { getConfig, evento, estadoAgente } from '../core.js';
import { mlApi } from '../connectors/ml.js';
import { simularVendaML } from '../calc/simulacao.js';
import { unidadesDoTitulo } from '../estoque.js';

const PARADA = new Set(['de', 'da', 'do', 'com', 'e', 'gr', 'g', 'ml', 'kg', 'un', 'und', 'unid', 'unidades', 'cx', 'c', 'para', 'sabor', 'pct', 'pacote']);
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]/g, ' ');
const palavras = (s) => norm(s).split(/\s+/).filter((w) => w.length > 2 && !PARADA.has(w) && !/^\d+$/.test(w));
const pesoDoNome = (s) => { const m = norm(s).match(/(\d+[.,]?\d*)\s*(g|gr|ml|kg|l)\b/); return m ? `${m[1].replace(',', '.')}${m[2][0]}` : null; };
const mediana = (a) => { const v = [...a].sort((x, y) => x - y); return v.length ? v[Math.floor((v.length - 1) / 2)] : null; };

async function emLotes(lista, n, fn) {
  const fila = [...lista];
  await Promise.all(Array.from({ length: n }, async () => { while (fila.length) { const x = fila.shift(); await fn(x); } }));
}

// Anúncios do ML que vendem o MESMO produto (marca/nome + gramatura)
function mesmoProduto(prod, titulo) {
  const chaves = palavras(prod.nome).slice(0, 4);
  const t = norm(titulo);
  const acertos = chaves.filter((w) => t.includes(w)).length;
  if (acertos < Math.min(2, chaves.length)) return false;
  const peso = pesoDoNome(prod.nome);
  if (peso && /\d+\s*(g|gr|ml|kg)\b/.test(t) && !t.replace(/\s/g, '').includes(peso.replace(/[a-z]$/, ''))) return false;
  return true;
}

async function buscarNoML(termo) {
  const r = await mlApi(`/sites/MLB/search?q=${encodeURIComponent(termo)}&limit=30`);
  return r.results || [];
}

function ordenarCatalogo(achados, quantidade) {
  const ord = [...achados].sort((a, b) => (a.ranking_ml ?? 999) - (b.ranking_ml ?? 999) || b.lucro - a.lucro);
  const vistos = new Set(); const finais = [];
  for (const a of ord) { const k = `${a.id_erp}:${a.unidades_anuncio}`; if (vistos.has(k)) continue; vistos.add(k); finais.push(a); if (finais.length >= quantidade) break; }
  return finais;
}

// ---- Modo catálogo (o ML fechou a busca de anúncios para apps não certificados) ----
const cacheCat = new Map(); const cacheHl = new Map();
async function categoriaDe(nome) {
  if (cacheCat.has(nome)) return cacheCat.get(nome);
  const r = await mlApi(`/sites/MLB/domain_discovery/search?limit=1&q=${encodeURIComponent(nome)}`).catch(() => []);
  const c = r?.[0] ? { id: r[0].category_id, nome: r[0].category_name } : null;
  cacheCat.set(nome, c); return c;
}
async function maisVendidos(catId) {
  if (!catId) return new Map();
  if (cacheHl.has(catId)) return cacheHl.get(catId);
  const r = await mlApi(`/highlights/MLB/category/${catId}`).catch(() => null);
  const m = new Map((r?.content || []).map((c, i) => [c.id, c.position || i + 1]));
  cacheHl.set(catId, m); return m;
}
async function catalogo(termo) {
  const r = await mlApi(`/products/search?status=active&site_id=MLB&q=${encodeURIComponent(termo)}&limit=20`).catch(() => null);
  return r?.results || [];
}
async function buscaLiberada() {
  try { await mlApi('/sites/MLB/search?q=chocolate&limit=1'); return true; } catch { return false; }
}

export async function garimparCatalogo(prod, ctx) {
  const cat = await categoriaDe(prod.nome);
  const top = await maisVendidos(cat?.id);
  let res = prod.ean_unidade ? await catalogo(prod.ean_unidade) : [];
  if (res.length < 3) res = [...res, ...(await catalogo(prod.nome))];
  const mesmos = [...new Map(res.filter((r) => mesmoProduto(prod, r.name)).map((r) => [r.id, r])).values()];
  if (!mesmos.length) return [];
  const comRank = mesmos.map((m) => ({ ...m, pos: top.get(m.id) ?? top.get(m.catalog_product_id) ?? null }));
  const out = [];
  const grupos = new Map();
  for (const m of comRank) {
    const u = unidadesDoTitulo(m.name, { unidades_por_display: Number(prod.unidades_caixa) || 1 }) || 1;
    const atual = grupos.get(u);
    if (!atual || (m.pos ?? 999) < (atual.pos ?? 999)) grupos.set(u, m);
  }
  for (const [unidades, ref] of grupos) {
    if (ctx.exigirRanking && ref.pos == null) continue;
    let sim;
    try { sim = await simularVendaML({ id_erp: prod.id_erp, unidades, categoria: cat?.id, tipo: 'gold_special', titulo: ref.name, margem_alvo: ctx.margemMin }); } catch { continue; }
    for (const a of sim.avisos || []) ctx.avisos.add(a);
    const r = sim.no_preco_sugerido;
    if (!r || r.margem_pct < ctx.margemMin - 0.05) continue;
    out.push({
      produto: prod.nome, id_erp: prod.id_erp, ean: prod.ean_unidade, un_caixa: Number(prod.unidades_caixa) || null, unidades_anuncio: unidades,
      custo_unitario: sim.produto.custo_unitario, fonte_custo: sim.produto.fonte_custo,
      preco_referencia: null, tarifa_ml: r.tarifa, frete: r.frete, fonte_frete: r.fonte_frete, embalagem: r.embalagem, imposto: r.imposto,
      custo_total: r.custo_muller, lucro: r.lucro, margem_pct: r.margem_pct, preco_para_margem_alvo: r.preco,
      ranking_ml: ref.pos, categoria_nome: cat?.nome || null, vendas_anuncio_ref: null, visitas_max: null, concorrentes: mesmos.length,
      anuncio_ref: ref.name, link_ref: `https://www.mercadolivre.com.br/p/${ref.catalog_product_id || ref.id}`, categoria: cat?.id,
    });
  }
  return out;
}

async function detalhesItens(ids) {
  const out = new Map();
  for (let i = 0; i < ids.length; i += 20) {
    const lote = ids.slice(i, i + 20);
    const r = await mlApi(`/items?ids=${lote.join(',')}&attributes=id,title,price,sold_quantity,category_id,listing_type_id,permalink,catalog_product_id,seller_id`).catch(() => []);
    for (const x of r || []) if (x?.body?.id) out.set(x.body.id, x.body);
  }
  const vis = await mlApi(`/visits/items?ids=${ids.slice(0, 50).join(',')}`).catch(() => null);
  if (vis && typeof vis === 'object') for (const [id, n] of Object.entries(vis)) { const it = out.get(id) || { id }; it.visitas = Number(n) || 0; out.set(id, it); }
  return out;
}

export async function garimpar(params, aoProgresso = () => {}) {
  const cfg = await getConfig();
  const quantidade = Math.min(200, Math.max(1, Number(params.quantidade) || 20));
  const margemMin = Math.max(10, Number(params.margem_min ?? cfg.margem_minima_pct) || 0); // nunca abaixo de 10% (Diretoria)
  const vendasMin = Number(params.vendas_min) || 0;
  const visitasMin = Number(params.visitas_min) || 0;
  const excluidas = (cfg.ml_marcas_excluidas || []).map(norm);

  // 1) Candidatos: catálogo Müller com preço (mais vendidos primeiro), filtros opcionais
  const filtros = []; const ps = [];
  if (params.termo) { ps.push(`%${params.termo}%`); filtros.push(`(nome ILIKE $${ps.length} OR marca ILIKE $${ps.length} OR fornecedor ILIKE $${ps.length})`); }
  if (params.custo_max) { ps.push(Number(params.custo_max)); filtros.push(`preco_unitario <= $${ps.length}`); }
  ps.push(Math.min(600, quantidade * 8));
  let cands = await many(`SELECT id_erp, nome, marca, ean_unidade, preco_unitario, unidades_caixa FROM sede.muller_produtos
    WHERE com_preco ${filtros.length ? `AND ${filtros.join(' AND ')}` : ''} ORDER BY ranking_vendas NULLS LAST, preco_alterado_em DESC NULLS LAST LIMIT $${ps.length}`, ps);
  cands = cands.filter((c) => !excluidas.some((m) => norm(`${c.nome} ${c.marca}`).includes(m)));

  const achados = []; const avisos = new Set(); let semVendas = 0; let semVisitas = 0; let analisados = 0; let erroBusca = null;
  const modoBusca = await buscaLiberada();
  if (!modoBusca) {
    const ctx = { margemMin, avisos, exigirRanking: params.so_mais_vendidos !== false };
    avisos.add('O Mercado Livre não libera para o app a busca de anúncios de concorrentes (preço praticado e nº de vendas). A demanda foi medida pelo RANKING DOS MAIS VENDIDOS do ML na categoria, e o preço mostrado é o necessário para a margem pedida — confira se ele é competitivo.');
    if (vendasMin || visitasMin) avisos.add(`O filtro de ${vendasMin ? `${vendasMin} vendas` : `${visitasMin} visitas`} foi trocado por "estar entre os mais vendidos do ML na categoria".`);
    await emLotes(cands, 4, async (prod) => {
      if (achados.length >= quantidade * 2) return;
      analisados++;
      achados.push(...(await garimparCatalogo(prod, ctx).catch(() => [])));
      aoProgresso({ analisados, total: cands.length, achados: achados.length }, () => ordenarCatalogo(achados, quantidade));
    });
    return { itens: ordenarCatalogo(achados, quantidade), analisados, candidatos: cands.length, avisos: [...avisos], modo: 'catalogo' };
  }
  await emLotes(cands, 4, async (prod) => {
    if (achados.length >= quantidade * 1.5 || erroBusca) return;
    analisados++;
    aoProgresso({ analisados, total: cands.length, achados: achados.length });
    let res = [];
    try {
      if (prod.ean_unidade) res = await buscarNoML(prod.ean_unidade);
      if (res.length < 3) res = [...res, ...(await buscarNoML(prod.nome))];
    } catch (e) { erroBusca = e.message; return; }
    const mesmos = [...new Map(res.filter((r) => mesmoProduto(prod, r.title)).map((r) => [r.id, r])).values()];
    if (!mesmos.length) return;
    const det = await detalhesItens(mesmos.map((m) => m.id));
    // agrupa por tamanho do anúncio (1 un, kit 3, display 30…)
    const grupos = new Map();
    for (const m of mesmos) {
      const d = det.get(m.id) || {};
      const u = unidadesDoTitulo(m.title, { unidades_por_display: Number(prod.unidades_caixa) || 1 }) || 1;
      const reg = {
        id: m.id, titulo: m.title, preco: Number(d.price ?? m.price), link: d.permalink || m.permalink,
        vendas: d.sold_quantity ?? m.sold_quantity ?? null, visitas: d.visitas ?? null,
        categoria: d.category_id || m.category_id, tipo: d.listing_type_id || m.listing_type_id,
      };
      if (!grupos.has(u)) grupos.set(u, []);
      grupos.get(u).push(reg);
    }
    for (const [unidades, lista] of grupos) {
      const temVendas = lista.some((x) => x.vendas != null); const temVisitas = lista.some((x) => x.visitas != null);
      if (!temVendas) semVendas++; if (!temVisitas) semVisitas++;
      const ordenada = [...lista].sort((a, b) => (b.vendas ?? -1) - (a.vendas ?? -1) || (b.visitas ?? -1) - (a.visitas ?? -1));
      const ref = ordenada[0];
      if (vendasMin && !(ref.vendas >= vendasMin)) continue;
      if (visitasMin && !(Math.max(...lista.map((x) => x.visitas || 0)) >= visitasMin)) continue;
      const precoRef = mediana(ordenada.slice(0, 5).map((x) => x.preco).filter((v) => v > 0));
      if (!precoRef) continue;
      let sim;
      try { sim = await simularVendaML({ id_erp: prod.id_erp, unidades, preco: precoRef, categoria: ref.categoria, tipo: ref.tipo || 'gold_special', titulo: ref.titulo, margem_alvo: margemMin }); }
      catch { continue; }
      for (const a of sim.avisos || []) avisos.add(a);
      const r = sim.no_preco_informado;
      if (!r || r.margem_pct < margemMin) continue;
      achados.push({
        produto: prod.nome, id_erp: prod.id_erp, ean: prod.ean_unidade, un_caixa: Number(prod.unidades_caixa) || null, unidades_anuncio: unidades,
        custo_unitario: sim.produto.custo_unitario, fonte_custo: sim.produto.fonte_custo,
        preco_referencia: r.preco, tarifa_ml: r.tarifa, frete: r.frete, fonte_frete: r.fonte_frete, embalagem: r.embalagem, imposto: r.imposto,
        custo_total: r.custo_muller, lucro: r.lucro, margem_pct: r.margem_pct,
        preco_para_margem_alvo: sim.no_preco_sugerido?.preco ?? null,
        vendas_anuncio_ref: ref.vendas, visitas_max: Math.max(0, ...lista.map((x) => x.visitas || 0)) || null,
        concorrentes: lista.length, anuncio_ref: ref.titulo, link_ref: ref.link, categoria: ref.categoria,
      });
    }
  });
  if (erroBusca && !achados.length) throw new Error(`Busca do Mercado Livre indisponível: ${erroBusca}`);
  achados.sort((a, b) => (b.vendas_anuncio_ref ?? 0) - (a.vendas_anuncio_ref ?? 0) || b.margem_pct - a.margem_pct);
  // um item por produto+tamanho, no máximo a quantidade pedida
  const vistos = new Set(); const finais = [];
  for (const a of achados) { const k = `${a.id_erp}:${a.unidades_anuncio}`; if (vistos.has(k)) continue; vistos.add(k); finais.push(a); if (finais.length >= quantidade) break; }
  if (vendasMin && semVendas) avisos.add('Para alguns anúncios o ML não informou o nº de vendas; esses ficaram de fora do filtro de vendas mínimas.');
  if (visitasMin && semVisitas) avisos.add('Para alguns anúncios o ML não informou visitas; esses ficaram de fora do filtro de visitas mínimas.');
  if (erroBusca) avisos.add(`A busca do ML falhou no meio (${erroBusca.slice(0, 120)}) — resultado parcial.`);
  return { itens: finais, analisados, candidatos: cands.length, avisos: [...avisos], modo: 'busca' };
}

// ---------------- Execução em segundo plano + entrega no chat ----------------
export async function iniciarGarimpo(params, { canal = 'geral', agente = 'pesquisador_ml', usuarioId } = {}) {
  const r = await one(`INSERT INTO sede.garimpos (params, status, canal, agente, criado_por) VALUES ($1,'rodando',$2,$3,$4) RETURNING id`, [JSON.stringify(params), canal, agente, usuarioId || null]);
  const id = r.id;
  (async () => {
    await estadoAgente(agente, 'trabalhando', `Garimpando ${params.quantidade || 20} itens no ML`).catch(() => {});
    let ultimo = 0;
    try {
      const out = await garimpar(params, async (p, parciais) => {
        if (Date.now() - ultimo < 4000) return; ultimo = Date.now();
        const itens = parciais ? parciais() : null;
        await q(`UPDATE sede.garimpos SET progresso=$2, resultado = CASE WHEN $3::jsonb IS NULL THEN resultado ELSE jsonb_build_object('itens', $3::jsonb, 'parcial', true, 'analisados', ($2::jsonb->>'analisados')::int, 'avisos', '[]'::jsonb, 'modo', 'catalogo') END, atualizado_em=now() WHERE id=$1 AND status='rodando'`,
          [id, JSON.stringify({ ...p, atualizado: new Date().toISOString() }), itens ? JSON.stringify(itens) : null]).catch(() => {});
      });
      const st = await one('SELECT status FROM sede.garimpos WHERE id=$1', [id]);
      if (st?.status !== 'rodando') return; // foi finalizado manualmente com o parcial
      await q(`UPDATE sede.garimpos SET status='pronto', resultado=$2, concluido_em=now() WHERE id=$1`, [id, JSON.stringify(out)]);
      const top = out.itens.slice(0, 15);
      const brl = (v) => (v == null ? '—' : `R$ ${Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
      const tabela = !top.length ? '' : out.modo === 'catalogo'
        ? `| # | Produto | Anúncio | Preço p/ ${params.margem_min}% | Custo | Tarifa | Frete | Lucro | Ranking ML |\n|---|---|---|---|---|---|---|---|---|\n${top.map((a, i) => `| ${i + 1} | ${a.produto} | ${a.unidades_anuncio} un | ${brl(a.preco_para_margem_alvo)} | ${brl(a.custo_total)} | ${brl(a.tarifa_ml)} | ${brl(a.frete)} | ${brl(a.lucro)} | ${a.ranking_ml ? `${a.ranking_ml}º em ${a.categoria_nome || 'categoria'}` : '—'} |`).join('\n')}`
        : `| # | Produto | Anúncio | Preço ML | Margem | Lucro | Vendas |\n|---|---|---|---|---|---|---|\n${top.map((a, i) => `| ${i + 1} | ${a.produto} | ${a.unidades_anuncio} un | ${brl(a.preco_referencia)} | ${a.margem_pct.toFixed(1)}% | ${brl(a.lucro)} | ${a.vendas_anuncio_ref ?? '—'} |`).join('\n')}`;
      const msg = `🔎 **Garimpo #${id} pronto** — ${out.itens.length} de ${params.quantidade} oportunidades (margem ≥ ${params.margem_min}%${params.vendas_min ? `, ≥ ${params.vendas_min} vendas` : ''}${params.visitas_min ? `, ≥ ${params.visitas_min} visitas` : ''}). Analisei ${out.analisados} produtos da Müller.\n\n${tabela}${out.itens.length > 15 ? `\n\n…e mais ${out.itens.length - 15} na planilha.` : ''}\n\n📥 [Baixar Excel](/api/garimpos/${id}.xlsx) · [Abrir PDF](/api/garimpos/${id}.pdf)${out.avisos.length ? `\n\n⚠️ ${out.avisos.join(' · ')}` : ''}`;
      await q('INSERT INTO sede.mensagens (canal, papel, autor, conteudo) VALUES ($1,$2,$3,$4)', [canal, 'assistant', 'Garimpo', msg]);
      await evento('garimpo', `Garimpo #${id}: ${out.itens.length} itens com margem ≥ ${params.margem_min}%`, { agente, detalhe: { id, canal } });
    } catch (e) {
      await q(`UPDATE sede.garimpos SET status='erro', erro=$2, concluido_em=now() WHERE id=$1`, [id, e.message]);
      await q('INSERT INTO sede.mensagens (canal, papel, autor, conteudo) VALUES ($1,$2,$3,$4)', [canal, 'assistant', 'Garimpo', `⚠️ **Garimpo #${id} não terminou:** ${e.message}`]);
      await evento('garimpo', `Garimpo #${id} falhou: ${e.message.slice(0, 120)}`, { agente, detalhe: { id, canal } });
    } finally {
      await estadoAgente(agente, 'ocioso', null).catch(() => {});
    }
  })();
  return { id, status: 'rodando', aviso: 'Rodando em segundo plano. O resultado aparece aqui no chat com links para Excel e PDF quando terminar (alguns minutos).' };
}

// Encerra um garimpo (rodando ou interrompido) e entrega no chat o que já foi encontrado
export async function finalizarGarimpo(id, { canal } = {}) {
  const g = await one('SELECT * FROM sede.garimpos WHERE id=$1', [id]);
  if (!g) throw new Error(`Garimpo #${id} não existe`);
  if (g.status === 'pronto') return { id, status: 'pronto', itens: g.resultado?.itens?.length || 0, excel: `/api/garimpos/${id}.xlsx`, pdf: `/api/garimpos/${id}.pdf`, aviso: 'Este garimpo já estava pronto.' };
  const itens = g.resultado?.itens || [];
  const res = { ...(g.resultado || {}), itens, parcial: true, analisados: g.resultado?.analisados ?? g.progresso?.analisados ?? null,
    avisos: [...(g.resultado?.avisos || []), `Resultado parcial: o garimpo foi encerrado com ${g.progresso?.analisados ?? '?'} de ${g.progresso?.total ?? '?'} produtos analisados.`] };
  await q(`UPDATE sede.garimpos SET status='pronto', resultado=$2, concluido_em=now() WHERE id=$1`, [id, JSON.stringify(res)]);
  const brl = (v) => (v == null ? '—' : `R$ ${Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
  const tabela = itens.length ? `| # | Produto | Anúncio | Preço p/ ${g.params.margem_min}% | Lucro | Ranking ML |\n|---|---|---|---|---|---|\n${itens.slice(0, 20).map((a, i) => `| ${i + 1} | ${a.produto} | ${a.unidades_anuncio} un | ${brl(a.preco_para_margem_alvo ?? a.preco_referencia)} | ${brl(a.lucro)} | ${a.ranking_ml ? `${a.ranking_ml}º ${a.categoria_nome || ''}` : '—'} |`).join('\n')}` : '';
  const msg = itens.length
    ? `🔎 **Garimpo #${id} — o que já tinha sido encontrado** (${itens.length} itens, margem ≥ ${g.params.margem_min}%)\n\n${tabela}\n\n📥 [Baixar Excel](/api/garimpos/${id}.xlsx) · [Abrir PDF](/api/garimpos/${id}.pdf)`
    : `🔎 **Garimpo #${id}** foi encerrado, mas não tinha itens salvos (ele foi interrompido antes desta versão guardar o parcial).`;
  await q('INSERT INTO sede.mensagens (canal, papel, autor, conteudo) VALUES ($1,$2,$3,$4)', [canal || g.canal || 'geral', 'assistant', 'Garimpo', msg]);
  await evento('garimpo', `Garimpo #${id} encerrado com ${itens.length} itens (parcial)`, { agente: g.agente || 'pesquisador_ml', detalhe: { id, canal: canal || g.canal } });
  return { id, status: 'pronto', itens: itens.length, excel: `/api/garimpos/${id}.xlsx`, pdf: `/api/garimpos/${id}.pdf` };
}

// Garimpos que estavam rodando quando o servidor reiniciou ficam "interrompidos" (com o parcial salvo)
export async function marcarGarimposInterrompidos() {
  await q(`UPDATE sede.garimpos SET status='interrompido', erro='O servidor reiniciou (atualização) enquanto o garimpo rodava.' WHERE status='rodando'`);
}

export async function lerGarimpo(id) {
  return one('SELECT * FROM sede.garimpos WHERE id=$1', [id]);
}
