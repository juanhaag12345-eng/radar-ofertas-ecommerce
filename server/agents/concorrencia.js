// Análise de concorrência dos NOSSOS anúncios no Mercado Livre (o ML só libera esses dados
// para anúncios da própria conta): quem ganha a vitrine do catálogo, por quanto, com quais
// vantagens (frete grátis, parcelamento sem juros = Premium, Full…), preço sugerido pelo ML
// e preços dos concorrentes. Simula a margem em cada combinação (Clássico/Premium,
// preço atual/preço para ganhar) e recomenda a melhor para preço + exposição.
import { many } from '../db.js';
import { getConfig } from '../core.js';
import { mlApi, contaPrincipal, tarifaVenda, simularFreteML } from '../connectors/ml.js';
import { custoEfetivo, unidadesDoTitulo } from '../estoque.js';
import { pacoteAnuncio } from '../calc/simulacao.js';

const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]/g, ' ');
const PARADA = new Set(['de', 'da', 'do', 'com', 'caixa', 'fechada', 'unidades', 'unid', 'un', 'kit', 'atacado', 'chocolate', 'display', 'c', 'gr', 'g', 'ferrero']);
const BOOST = { free_shipping: 'Frete grátis', free_installments: 'Parcelamento sem juros (Premium)', fulfillment: 'Envios Full', same_day_shipping: 'Envio no mesmo dia', shipping_collect: 'Envio com coleta', lead_time: 'Prazo de entrega', shipping_cost: 'Custo de envio' };

async function produtoMullerDoTitulo(titulo) {
  const ws = norm(titulo).split(/\s+/).filter((w) => w.length > 2 && !PARADA.has(w) && !/^\d+$/.test(w));
  if (!ws.length) return null;
  const cands = await many(`SELECT * FROM sede.muller_produtos WHERE com_preco AND nome ILIKE $1 AND nome ILIKE $2 LIMIT 30`, [`%${ws[0]}%`, `%${ws[1] || ws[0]}%`]);
  const t = norm(titulo); const peso = (t.match(/(\d+)\s*(g|gr)\b/) || [])[1];
  const pont = (p) => norm(p.nome).split(/\s+/).filter((w) => w.length > 2 && t.includes(w)).length + (peso && norm(p.nome).includes(peso) ? 3 : 0) + (/white/.test(t) === /white/.test(norm(p.nome)) ? 2 : -5);
  return cands.sort((a, b) => pont(b) - pont(a))[0] || null;
}

async function cenario({ preco, tipo, freteGratis, categoria, pacote, custo, cfg, freteAtual }) {
  const tarifa = await tarifaVenda({ preco, categoria, tipo }).catch(() => null);
  let frete = 0; let obs = null;
  const sim = await simularFreteML({ preco, peso_g: Math.max(pacote.peso_g, pacote.peso_cubico_g), altura_cm: pacote.altura_cm, largura_cm: pacote.largura_cm, comprimento_cm: pacote.comprimento_cm, tipo }).catch(() => null);
  if (preco >= 79 || freteGratis) {
    // frete grátis (obrigatório a partir de R$ 79): usa o custo que o próprio ML calcula para o anúncio quando disponível
    frete = freteAtual ?? sim?.custo_vendedor ?? 0;
    if (preco < 79) obs = 'frete grátis abaixo de R$ 79 é opcional e sai caro';
  } else {
    frete = sim?.custo_vendedor ?? 0; obs = 'comprador paga o frete; você paga só a taxa de envio por peso';
  }
  const tar = tarifa ? tarifa.tarifa_total : preco * (tipo === 'gold_pro' ? 0.19 : 0.14);
  const imposto = preco * (cfg.imposto_pct / 100);
  const lucro = preco - tar - frete - cfg.embalagem_por_despacho - imposto - custo;
  return { preco: +preco.toFixed(2), tipo: tipo === 'gold_pro' ? 'Premium' : 'Clássico', frete_gratis: preco >= 79 ? true : !!freteGratis, tarifa: +tar.toFixed(2), tarifa_pct: tarifa?.percentual ?? null, frete: +Number(frete).toFixed(2), lucro: +lucro.toFixed(2), margem_pct: +((lucro / preco) * 100).toFixed(1), obs };
}

export async function analisarConcorrencia({ item_id, margem_min } = {}) {
  const cfg = await getConfig();
  const margemMin = Number(margem_min ?? cfg.margem_minima_pct);
  const conta = await contaPrincipal();
  let ids = item_id ? [item_id] : [];
  if (!ids.length) {
    const r = await mlApi(`/users/${conta.sellerId}/items/search?status=active&limit=50`);
    ids = r.results || [];
  }
  const saida = [];
  for (const id of ids.slice(0, 30)) {
    const it = await mlApi(`/items/${id}`).catch((e) => ({ erro: e.message }));
    if (it.erro) { saida.push({ item_id: id, erro: it.erro }); continue; }
    const ptw = await mlApi(`/items/${id}/price_to_win?siteId=MLB&version=v2`).catch(() => null);
    const sug = await mlApi(`/suggestions/items/${id}/details`).catch(() => null);
    const vis = await mlApi(`/visits/items?ids=${id}`).catch(() => null);
    const prod = await produtoMullerDoTitulo(it.title);
    const unidades = unidadesDoTitulo(it.title, { unidades_por_display: Number(prod?.unidades_caixa) || 1 }) || 1;
    const ce = prod ? await custoEfetivo(prod) : null;
    const custo = ce ? ce.custo * unidades : null;
    const pacote = prod ? pacoteAnuncio(prod, unidades) : { peso_g: 500, peso_cubico_g: 500, altura_cm: 10, largura_cm: 15, comprimento_cm: 20 };
    const freteAtual = sug?.costs?.shipping_fees ?? null;

    const vencedor = ptw?.winner ? { item_id: ptw.winner.item_id, preco: ptw.winner.price, vantagens: (ptw.winner.boosts || []).filter((b) => b.status === 'boosted').map((b) => BOOST[b.id] || b.id) } : null;
    const nossasVantagens = (ptw?.boosts || []).filter((b) => b.status === 'boosted').map((b) => BOOST[b.id] || b.id);
    const faltam = (ptw?.boosts || []).filter((b) => b.status === 'opportunity').map((b) => BOOST[b.id] || b.id);
    const concorrentes = (sug?.metadata?.graph || []).slice(0, 12).map((g) => ({ preco: g.price?.amount, titulo: g.info?.title?.slice(0, 70), vendidos: g.info?.sold_quantity ?? null }));

    const cenarios = [];
    if (custo != null) {
      const precos = [...new Set([Number(it.price), Number(ptw?.price_to_win) || null, Number(sug?.suggested_price?.amount) || null].filter(Boolean))];
      for (const preco of precos) {
        for (const tipo of ['gold_special', 'gold_pro']) {
          for (const fg of preco >= 79 ? [true] : [false, true]) {
            cenarios.push({ ...(await cenario({ preco, tipo, freteGratis: fg, categoria: it.category_id, pacote, custo, cfg, freteAtual: fg && it.shipping?.free_shipping ? freteAtual : null })), referencia: preco === Number(it.price) ? 'preço atual' : preco === Number(ptw?.price_to_win) ? 'preço para ganhar a vitrine' : 'preço sugerido pelo ML' });
          }
        }
      }
    }
    // Recomendação: replica as vantagens do vencedor quando a margem aguenta; senão, maior lucro com margem mínima
    const vencedorPremium = vencedor?.vantagens?.some((v) => /Premium/.test(v));
    const vencedorFrete = vencedor?.vantagens?.some((v) => /Frete grátis/.test(v));
    const ok = cenarios.filter((c) => c.margem_pct >= margemMin);
    const ideal = ok.filter((c) => (!vencedorPremium || c.tipo === 'Premium') && (!vencedorFrete || c.frete_gratis))
      .sort((a, b) => a.preco - b.preco)[0];
    const melhorLucro = [...ok].sort((a, b) => b.lucro - a.lucro)[0];
    const recomendado = ideal || melhorLucro || null;

    saida.push({
      item_id: id, titulo: it.title, link: it.permalink, preco_atual: it.price, tipo_atual: it.listing_type_id === 'gold_pro' ? 'Premium' : 'Clássico', frete_gratis_atual: !!it.shipping?.free_shipping,
      vendidos: it.sold_quantity, visitas: vis?.[id] ?? null, status_vitrine: ptw?.status || null, participacao_visitas: ptw?.visit_share || null,
      preco_para_ganhar: ptw?.price_to_win ?? null, vencedor, nossas_vantagens: nossasVantagens, vantagens_que_faltam: faltam,
      ml_sugerido: sug?.suggested_price?.amount ?? null, menor_preco: sug?.lowest_price?.amount ?? null, preco_externo: sug?.external_price?.amount ?? null, concorrentes,
      produto_muller: prod ? { id_erp: prod.id_erp, nome: prod.nome } : null, unidades, custo_total: custo != null ? +custo.toFixed(2) : null, fonte_custo: ce?.fonte || null,
      cenarios, recomendado, motivo: recomendado ? (ideal ? 'copia as vantagens de quem ganha a vitrine mantendo a margem mínima' : 'é o maior lucro que respeita a margem mínima (copiar todas as vantagens do vencedor ficaria abaixo dela)') : 'nenhuma combinação atinge a margem mínima — rever custo ou não competir neste preço',
    });
  }
  return { margem_minima: margemMin, itens: saida, observacao: 'O ML só entrega dados de concorrência (vencedor da vitrine, preço para ganhar, preços dos concorrentes) para anúncios da nossa conta. Para avaliar um produto novo, ele precisa estar anunciado (pode ser pausado).' };
}
