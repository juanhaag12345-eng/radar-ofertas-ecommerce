// Radar de oportunidades: os agentes varrem o Mercado Livre o tempo todo cruzando com o custo
// da Müller. Só entra oportunidade com margem líquida ≥ 10% (ou a mínima das Regras, se maior),
// com produto disponível na Müller (sumiu do site = provável falta de estoque → sai do radar)
// e que ainda não é anúncio da conta principal.
import { q, one, many } from '../db.js';
import { getConfig, evento, estadoAgente, transmitir } from '../core.js';
import { garimparCatalogo } from './garimpo.js';
import { similaridade } from './ferramentas.js';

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
        // preço de mercado: só existe quando alguém coletou a página do produto com o favorito "Sede: concorrentes"
        const cat = (String(a.link_ref || '').match(/\/p\/(MLB\d+)/) || [])[1];
        const col = cat ? await one(`SELECT ofertas, criado_em FROM sede.concorrencia_coletas WHERE catalogo=$1 ORDER BY criado_em DESC LIMIT 1`, [cat]) : null;
        if (col) {
          const precos = (col.ofertas || []).map((o) => Number(o.preco)).filter((x) => x > 0).sort((x, y) => x - y);
          a.preco_mercado = precos[0] || null; a.ofertas_mercado = precos.length; a.mercado_em = col.criado_em;
          if (a.preco_mercado && a.preco_para_margem_alvo > a.preco_mercado * 1.03) continue; // acima do menor concorrente: não compete
        }
        const chave = `${a.id_erp}|${a.unidades_anuncio}`; chaves.push(chave);
        const r = await one(`INSERT INTO sede.oportunidades (chave, id_erp, produto, unidades, preco, lucro, margem_pct, ranking_ml, pontuacao, dados, ativa, achada_em, atualizada_em, motivo_saida)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,true,now(),now(),NULL)
          ON CONFLICT (chave) DO UPDATE SET produto=$3, preco=$5, lucro=$6, margem_pct=$7, ranking_ml=$8, pontuacao=$9, dados=$10, ativa=true, atualizada_em=now(), motivo_saida=NULL,
            achada_em = CASE WHEN sede.oportunidades.ativa THEN sede.oportunidades.achada_em ELSE now() END
          RETURNING (xmax = 0) AS nova, id`,
          [chave, a.id_erp, a.produto, a.unidades_anuncio, a.preco_para_margem_alvo, a.lucro, a.margem_pct, a.ranking_ml, pontuar(a), a]);
        if (r?.nova) {
          novas++;
          await evento('oportunidade', `💡 Oportunidade ML: ${a.produto}${a.unidades_anuncio > 1 ? ` (${a.unidades_anuncio} un)` : ''} — vender a R$ ${Number(a.preco_para_margem_alvo).toFixed(2)} dá lucro R$ ${Number(a.lucro).toFixed(2)} (${Number(a.margem_pct).toFixed(1)}%)`, { agente: 'pesquisador_ml', detalhe: { id: r.id } });
        }
      }
      // o que antes era oportunidade desse produto e agora não fecha mais a margem sai do radar
      await q(`UPDATE sede.oportunidades SET ativa=false, motivo_saida='Margem abaixo de ${margemMin}% na última análise', atualizada_em=now()
        WHERE ativa AND id_erp=$1 AND NOT (chave = ANY($2))`, [prod.id_erp, chaves]);
    }
    await estadoAgente('pesquisador_ml', 'ocioso', `Radar: ${analisados} produtos analisados, ${novas} novas oportunidades`).catch(() => {});
    if (novas) transmitir({ tipo: 'oportunidades' });
    return { analisados, novas };
  } finally { rodando = false; }
}

export async function listarOportunidades({ limite = 40 } = {}) {
  const rows = await many(`SELECT o.*, m.imagem, m.preco_unitario AS custo_unit_atual FROM sede.oportunidades o LEFT JOIN sede.muller_produtos m ON m.id_erp=o.id_erp
    WHERE o.ativa ORDER BY o.pontuacao DESC NULLS LAST LIMIT $1`, [limite]);
  const tot = await one(`SELECT count(*) FILTER (WHERE ativa)::int ativas, (SELECT count(*)::int FROM sede.radar_varredura) analisados,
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
    preco_mercado: d.preco_mercado || null, ofertas_mercado: d.ofertas_mercado || null, mercado_em: d.mercado_em || null,
    concorrentes: d.concorrentes || null, anuncio_ref: d.anuncio_ref || null, link: d.link_ref || null, un_caixa: d.un_caixa || null, ean: d.ean || null,
    achada_em: r.achada_em, atualizada_em: r.atualizada_em,
  };
}
