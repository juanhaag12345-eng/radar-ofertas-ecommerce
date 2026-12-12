// Radar de oportunidades: os agentes varrem o Mercado Livre o tempo todo cruzando com o custo
// da Müller. Só entra oportunidade com margem líquida ≥ 10% (ou a mínima das Regras, se maior),
// com produto disponível na Müller (sumiu do site = provável falta de estoque → sai do radar)
// e que ainda não é anúncio da conta principal.
import { q, one, many } from '../db.js';
import { getConfig, evento, estadoAgente, transmitir } from '../core.js';
import { garimparCatalogo } from './garimpo.js';
import { similaridade, criarProposta } from './ferramentas.js';
import { simularVendaML } from '../calc/simulacao.js';

export const MARGEM_PISO = 10;
const LOTE = 18;

export async function margemMinima() {
  const cfg = await getConfig();
  return Math.max(MARGEM_PISO, Number(cfg.margem_minima_pct) || 0);
}

// pontuação: lucro em R$ por venda, puxado pela posição no ranking do ML (demanda)
const pontuar = (o) => Number(o.lucro || 0) * (o.ranking_ml ? 1 + (21 - Math.min(20, o.ranking_ml)) / 10 : 1) * (1 + Math.min(30, Number(o.margem_pct || 0)) / 100);

let rodando = false;
export async function cicloRadar({ lote = LOTE } = {}) {
  if (rodando) return { ocupado: true };
  rodando = true;
  try {
    const cfg = await getConfig();
    const margemMin = await margemMinima();
    // 1) limpeza: produto sumiu da Müller (sem preço = sem estoque) ou já virou anúncio nosso
    const sumiram = await many(`UPDATE sede.oportunidades o SET ativa=false, motivo_saida='Sumiu do site da Müller (provável falta de estoque)', atualizada_em=now()
      FROM sede.muller_produtos m WHERE o.ativa AND m.id_erp=o.id_erp AND NOT m.com_preco RETURNING o.produto`);
    for (const s of sumiram.slice(0, 10)) await evento('oportunidade_saiu', `Saiu do radar: ${s.produto} — sumiu da Müller (provável falta de estoque)`, { agente: 'analista_muller' });
    const anunciados = (await many(`SELECT titulo FROM sede.ml_anuncios WHERE status IN ('active','paused')`).catch(() => [])).map((r) => r.titulo);
    // 2) próximos produtos a analisar: com preço na Müller, os menos analisados recentemente, mais vendidos primeiro
    const excluidas = (cfg.ml_marcas_excluidas || []).map((m) => String(m).toLowerCase());
    const cands = (await many(`SELECT m.id_erp, m.nome, m.marca, m.ean_unidade, m.preco_unitario, m.unidades_caixa
      FROM sede.muller_produtos m LEFT JOIN sede.radar_varredura v ON v.id_erp=m.id_erp
      WHERE m.com_preco ORDER BY v.analisado_em NULLS FIRST, m.ranking_vendas NULLS LAST LIMIT $1`, [lote * 2]))
      .filter((c) => !excluidas.some((x) => `${c.nome} ${c.marca}`.toLowerCase().includes(x)))
      .filter((c) => !anunciados.some((t) => similaridade(t, c.nome) >= 0.8))
      .slice(0, lote);
    if (!cands.length) return { analisados: 0 };
    await estadoAgente('pesquisador_ml', 'trabalhando', `Radar: analisando ${cands.length} produtos da Müller no ML`).catch(() => {});
    const avisos = new Set(); let novas = 0; let analisados = 0;
    for (const prod of cands) {
      let achados = [];
      try { achados = await garimparCatalogo(prod, { margemMin, avisos, exigirRanking: true }); } catch { /* segue */ }
      analisados++;
      await q(`INSERT INTO sede.radar_varredura (id_erp, analisado_em) VALUES ($1, now()) ON CONFLICT (id_erp) DO UPDATE SET analisado_em=now()`, [prod.id_erp]);
      const chaves = [];
      for (const a of achados) {
        if (!(a.margem_pct >= margemMin - 0.05)) continue;
        // kits absurdos (ex.: 380 unidades) não são oportunidade real
        const maxUn = Math.max(2, (Number(prod.unidades_caixa) || 1) * 3);
        if (a.unidades_anuncio > maxUn) continue;
        const chave = `${a.id_erp}|${a.unidades_anuncio}`; chaves.push(chave);
        const cat = (String(a.link_ref || '').match(/\/p\/(MLB\d+)/) || [])[1] || null;
        a.catalogo = cat;
        const r = await one(`INSERT INTO sede.oportunidades (chave, id_erp, produto, unidades, preco, lucro, margem_pct, ranking_ml, pontuacao, dados, ativa, achada_em, atualizada_em, motivo_saida)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,false,now(),now(),'Aguardando o preço do anúncio ganhador (coletor)')
          ON CONFLICT (chave) DO UPDATE SET produto=$3, ranking_ml=$8, dados = sede.oportunidades.dados || jsonb_build_object('base', $10::jsonb, 'catalogo', $11::text), atualizada_em=now()
          RETURNING (xmax = 0) AS nova, id, ativa`,
          [chave, a.id_erp, a.produto, a.unidades_anuncio, a.preco_para_margem_alvo, a.lucro, a.margem_pct, a.ranking_ml, pontuar(a), { ...a, base: a }, cat]);
        // se já existe preço coletado recente, reavalia na hora
        if (cat) await reavaliarCatalogo(cat).catch(() => {});
        if (r.nova) novas++;
      }
      // o que antes era oportunidade desse produto e agora não fecha mais a margem sai do radar
      await q(`UPDATE sede.oportunidades SET ativa=false, motivo_saida='Saiu do ranking do ML ou o custo subiu (última análise)', atualizada_em=now()
        WHERE id_erp=$1 AND NOT (chave = ANY($2)) AND (ativa OR motivo_saida LIKE 'Aguardando%')`, [prod.id_erp, chaves]);
    }
    await estadoAgente('pesquisador_ml', 'ocioso', `Radar: ${analisados} produtos analisados, ${novas} novas oportunidades`).catch(() => {});
    if (novas) transmitir({ tipo: 'oportunidades' });
    return { analisados, novas };
  } finally { rodando = false; }
}

export async function listarOportunidades({ limite = 40 } = {}) {
  const rows = await many(`SELECT o.*, m.imagem, m.preco_unitario AS custo_unit_atual FROM sede.oportunidades o LEFT JOIN sede.muller_produtos m ON m.id_erp=o.id_erp
    WHERE o.ativa ORDER BY o.pontuacao DESC NULLS LAST LIMIT $1`, [limite]);
  const tot = await one(`SELECT count(*) FILTER (WHERE ativa)::int ativas, count(*) FILTER (WHERE NOT ativa AND motivo_saida LIKE 'Aguardando%')::int aguardando_preco,
      (SELECT count(*)::int FROM sede.concorrencia_coletas WHERE criado_em > now() - interval '24 hours') coletas_24h, (SELECT count(*)::int FROM sede.radar_varredura) analisados,
      (SELECT count(*)::int FROM sede.radar_varredura WHERE analisado_em > now() - interval '24 hours') analisados_24h,
      (SELECT max(analisado_em) FROM sede.radar_varredura) ultima FROM sede.oportunidades`);
  return { margem_minima: await margemMinima(), ...tot, itens: rows.map(formatar) };
}

export async function lerOportunidade(id) {
  const r = await one(`SELECT o.*, m.imagem, m.preco_unitario AS custo_unit_atual, m.com_preco FROM sede.oportunidades o LEFT JOIN sede.muller_produtos m ON m.id_erp=o.id_erp WHERE o.id=$1`, [id]);
  return r ? formatar(r) : null;
}

function formatar(r) {
  const d = r.dados || {};
  return {
    id: r.id, id_erp: r.id_erp, produto: r.produto, unidades: r.unidades, imagem: r.imagem || null, ativa: r.ativa, motivo_saida: r.motivo_saida,
    preco: Number(r.preco), lucro: Number(r.lucro), margem_pct: Number(r.margem_pct), ranking_ml: r.ranking_ml, categoria: d.categoria_nome || null,
    custo_unitario: Number(d.custo_unitario || 0), custo_produto: Number(d.custo_total || 0), fonte_custo: d.fonte_custo || null,
    tarifa_ml: Number(d.tarifa_ml || 0), frete: Number(d.frete || 0), fonte_frete: d.fonte_frete || null, embalagem: Number(d.embalagem || 0), imposto: Number(d.imposto || 0),
    preco_mercado: d.preco_mercado || null, preco_ganhador: d.preco_ganhador || null, preco_minimo_10: d.preco_minimo_10 || null, ofertas_mercado: d.ofertas_mercado || null, mercado_em: d.mercado_em || null,
    concorrentes: d.concorrentes || null, anuncio_ref: d.anuncio_ref || null, link: d.link_ref || null, un_caixa: d.un_caixa || null, ean: d.ean || null,
    vendidos_catalogo: d.vendidos_catalogo ?? null, vendidos_txt: d.vendidos_txt || null, vendas_mes_est: d.vendas_mes_est ?? null,
    retorno_mes_est: d.vendas_mes_est != null ? +(Number(r.lucro) * d.vendas_mes_est).toFixed(2) : null,
    achada_em: r.achada_em, atualizada_em: r.atualizada_em,
  };
}

// ---------------- Preço real do mercado (anúncio ganhador + outras ofertas) ----------------
// O Mercado Livre não libera esse preço para o app; quem coleta é o "Coletor automático" (extensão do Chrome
// da Diretoria) ou o favorito "Sede: concorrentes". Com o menor preço em mãos, simulamos a venda
// EMPATANDO com ele: só vira oportunidade se ainda der a margem mínima.
export async function reavaliarCatalogo(catalogo) {
  const col = await one(`SELECT ofertas, meta, criado_em FROM sede.concorrencia_coletas WHERE catalogo=$1 AND criado_em > now() - interval '36 hours' ORDER BY criado_em DESC LIMIT 1`, [catalogo]);
  if (!col) return null;
  const precos = (col.ofertas || []).map((o) => Number(o.preco)).filter((x) => x > 0).sort((x, y) => x - y);
  const ganhador = (col.ofertas || []).find((o) => o.ganhador)?.preco || null;
  const menor = precos[0];
  if (!menor) return null;
  const margemMin = await margemMinima();
  // vendas do catálogo: leitura mais recente + média mensal ESTIMADA pela variação entre leituras (o ML só informa faixas, então é aproximado)
  const vendidos = col.meta?.vendidos ?? null;
  let vendasMes = null;
  if (vendidos != null) {
    const ini = await one(`SELECT (meta->>'vendidos')::numeric v, criado_em FROM sede.concorrencia_coletas WHERE catalogo=$1 AND meta->>'vendidos' IS NOT NULL AND criado_em > now() - interval '45 days' ORDER BY criado_em LIMIT 1`, [catalogo]);
    const dias = ini ? (new Date(col.criado_em) - new Date(ini.criado_em)) / 86400000 : 0;
    if (ini && dias >= 3 && vendidos >= Number(ini.v)) vendasMes = Math.round(((vendidos - Number(ini.v)) / dias) * 30);
  }
  const ops = await many(`SELECT * FROM sede.oportunidades WHERE dados->>'catalogo'=$1 OR dados->>'link_ref' LIKE $2`, [catalogo, `%/p/${catalogo}`]);
  for (const o of ops) {
    const b = o.dados?.base || o.dados || {};
    let sim;
    try { sim = await simularVendaML({ id_erp: o.id_erp, unidades: o.unidades, preco: menor, categoria: b.categoria, tipo: 'gold_special', titulo: b.anuncio_ref }); } catch { continue; }
    const r = sim.no_preco_informado;
    if (!r) continue;
    const mercado = { preco_mercado: menor, preco_ganhador: ganhador, ofertas_mercado: precos.length, mercado_em: col.criado_em, preco_minimo_10: b.preco_para_margem_alvo, vendidos_catalogo: vendidos, vendidos_txt: col.meta?.vendidos_txt || null, vendas_mes_est: vendasMes };
    const dados = { ...b, ...mercado, base: b, catalogo, tarifa_ml: r.tarifa, frete: r.frete, embalagem: r.embalagem, imposto: r.imposto, custo_total: r.custo_muller, lucro: r.lucro, margem_pct: r.margem_pct, preco_para_margem_alvo: menor };
    const ok = r.margem_pct >= margemMin;
    const antes = o.ativa;
    await q(`UPDATE sede.oportunidades SET preco=$2, lucro=$3, margem_pct=$4, pontuacao=$5, dados=$6, ativa=$7, motivo_saida=$8, atualizada_em=now(),
        achada_em = CASE WHEN $7 AND NOT ativa THEN now() ELSE achada_em END WHERE id=$1`,
      [o.id, menor, r.lucro, r.margem_pct, pontuar({ lucro: r.lucro, margem_pct: r.margem_pct, ranking_ml: o.ranking_ml }), dados, ok,
        ok ? null : `No preço do mercado (R$ ${menor.toFixed(2)}${ganhador ? `, ganhador R$ ${Number(ganhador).toFixed(2)}` : ''}) a margem fica ${r.margem_pct.toFixed(1)}% — abaixo de ${margemMin}%`]);
    if (ok && !antes) await evento('oportunidade', `💡 Oportunidade ML: ${o.produto}${o.unidades > 1 ? ` (${o.unidades} un)` : ''} — no preço do mercado (R$ ${menor.toFixed(2)}) dá lucro R$ ${r.lucro.toFixed(2)} (${r.margem_pct.toFixed(1)}%)`, { agente: 'pesquisador_ml', detalhe: { id: o.id } });
  }
  transmitir({ tipo: 'oportunidades' });
  return { catalogo, menor, ganhador, avaliadas: ops.length };
}

// Fila do coletor: catálogos que precisam de preço (sem coleta nas últimas 8 h), mais promissores primeiro
export async function filaColetor(limite = 12) {
  return many(`SELECT DISTINCT ON (cat) cat AS catalogo, produto FROM (
      SELECT coalesce(o.dados->>'catalogo', substring(o.dados->>'link_ref' from '/p/(MLB[0-9]+)')) cat, o.produto, o.pontuacao, o.ranking_ml
      FROM sede.oportunidades o
      WHERE (o.ativa OR o.motivo_saida LIKE 'Aguardando%' OR o.motivo_saida LIKE 'No preço do mercado%') ) x
    WHERE cat IS NOT NULL AND NOT EXISTS (SELECT 1 FROM sede.concorrencia_coletas c WHERE c.catalogo = x.cat AND c.criado_em > now() - interval '8 hours')
    ORDER BY cat, ranking_ml NULLS LAST LIMIT $1`, [limite]);
}

// Oportunidades do radar viram proposta de publicação em Aprovações: o Diretor só aprova (ou recusa).
// Só entram itens ativos (margem >= mínima, nunca abaixo de 10%), melhores primeiro; poucos por vez para não encher a fila.
const MAX_PENDENTES_OPORT = 8; const MAX_NOVAS_POR_RODADA = 3;
export async function proporOportunidades() {
  const pend = await one(`SELECT count(*)::int n FROM sede.propostas WHERE status='pendente' AND tipo='publicar_ml' AND dados ? 'oportunidade_id'`);
  let vagas = Math.min(MAX_NOVAS_POR_RODADA, MAX_PENDENTES_OPORT - (pend?.n || 0));
  if (vagas <= 0) return { criadas: 0 };
  const ops = await many(`SELECT * FROM sede.oportunidades o WHERE ativa AND preco > 0 AND margem_pct >= 10 AND dados ? 'preco_mercado'
      AND NOT EXISTS (SELECT 1 FROM sede.propostas p WHERE p.tipo='publicar_ml' AND p.dados->>'id_erp' = o.id_erp AND coalesce((p.dados->>'unidades')::int,1) = coalesce(o.unidades,1)
        AND (p.status IN ('pendente','aprovada','executando','executada') OR (p.status='recusada' AND coalesce(p.decidido_em, p.criado_em) > now() - interval '14 days')))
    ORDER BY pontuacao DESC NULLS LAST LIMIT 12`);
  let criadas = 0;
  for (const o of ops) {
    if (vagas <= 0) break;
    const d = o.dados || {};
    const un = o.unidades || 1;
    const resumo = `Oportunidade do radar no Mercado Livre${d.catalogo ? ` (catálogo ${d.catalogo})` : ''}. Menor preço do catálogo R$ ${Number(o.preco).toFixed(2)}${d.preco_ganhador ? `, ganhador R$ ${Number(d.preco_ganhador).toFixed(2)}` : ''}. `
      + `Lucro por venda R$ ${Number(o.lucro).toFixed(2)} (${Number(o.margem_pct).toFixed(1)}%)`
      + `${d.vendas_mes_est != null ? `; venda estimada ~${d.vendas_mes_est} un/mês ≈ R$ ${(Number(o.lucro) * d.vendas_mes_est).toFixed(2)}/mês de lucro` : '; sem estimativa de venda ainda'}`
      + `${d.vendidos_txt ? `; ML mostra ${d.vendidos_txt}` : ''}. Aprovar publica o anúncio.`;
    try {
      const r = await criarProposta({ tipo: 'publicar_ml', id_erp: o.id_erp, unidades: un, preco: Number(o.preco), titulo: `Publicar: ${o.produto}${un > 1 ? ` (${un} un)` : ''}`.slice(0, 140), resumo, oportunidade_id: o.id, pontuacao: o.pontuacao != null ? Number(o.pontuacao) : null }, { agente: 'especialista_ml' });
      if (r?.ok) { criadas++; vagas--; }
    } catch (e) { console.warn('[radar] proposta de oportunidade falhou', o.id, e.message); }
  }
  if (criadas) await evento('oportunidade', `📥 ${criadas} oportunidade(s) do radar enviada(s) para Aprovações`);
  return { criadas };
}

// Foto e link do catálogo do ML para cada proposta de publicação (para o Diretor conferir o anúncio antes de aprovar)
export async function referenciasCatalogo(props) {
  const out = new Map();
  for (const p of props) {
    if (p.tipo !== 'publicar_ml') continue;
    const d = p.dados || {};
    if (!d.id_erp) continue;
    const un = Number(d.unidades || 1);
    const o = await one(`SELECT dados, produto FROM sede.oportunidades WHERE id_erp=$1 ORDER BY (coalesce(unidades,1)=$2) DESC, atualizada_em DESC LIMIT 1`, [String(d.id_erp), un]).catch(() => null);
    const od = o?.dados || {};
    const cat = od.catalogo || (String(od.link_ref || '').match(/\/p\/(MLB\d+)/) || [])[1] || (String(d.link_ref || '').match(/\/p\/(MLB\d+)/) || [])[1] || null;
    const link = cat ? `https://www.mercadolivre.com.br/p/${cat}` : (od.link_ref || d.link_ref || null);
    let imagem = null; let fonte = null;
    if (cat) {
      const c = await one(`SELECT meta->>'imagem' img FROM sede.concorrencia_coletas WHERE catalogo=$1 AND meta->>'imagem' IS NOT NULL ORDER BY criado_em DESC LIMIT 1`, [cat]).catch(() => null);
      if (c?.img) { imagem = c.img; fonte = 'catálogo do ML'; }
    }
    if (!imagem) {
      const m = await one('SELECT imagem FROM sede.muller_produtos WHERE id_erp=$1', [String(d.id_erp)]).catch(() => null);
      if (m?.imagem) { imagem = m.imagem; fonte = 'foto do produto (Müller)'; }
    }
    if (link || imagem) out.set(p.id, { link, catalogo: cat, imagem, imagem_fonte: fonte, titulo_ref: od.anuncio_ref || null });
  }
  return out;
}
