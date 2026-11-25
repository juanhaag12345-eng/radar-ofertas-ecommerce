// Simulação real de venda no Mercado Livre (regras do handoff, seção 5):
// lucro = preço − tarifa ML − frete − embalagem − imposto − custo Müller.
// Tarifa e frete vêm da API do ML (listing_prices / shipping_options);
// o frete médio do histórico real de vendas é usado como calibração/fallback.
import { getConfig } from '../core.js';
import { tarifaVenda, simularFreteML, freteHistorico, preverCategoria } from '../connectors/ml.js';
import { produtoMuller } from '../connectors/muller.js';
import { custoEfetivo } from '../estoque.js';

function dimsCaixa(txt) {
  const p = String(txt || '').split(/x/i).map((v) => parseFloat(String(v).replace(',', '.'))).filter((v) => v > 0);
  return p.length === 3 ? p : null;
}

// Estima peso/dimensões do pacote do anúncio a partir da caixa master da Müller
export function pacoteAnuncio(prod, unidades) {
  const porCaixa = Number(prod.unidades_caixa) || 1;
  const pesoCaixaKg = Number(prod.peso_bruto_kg) || null;
  const pesoUnitG = pesoCaixaKg ? (pesoCaixaKg * 1000) / porCaixa : 250;
  const caixa = dimsCaixa(prod.dimensoes);
  const fracao = Math.min(1, unidades / porCaixa);
  let dims;
  if (caixa && fracao >= 0.999) dims = caixa;
  else if (caixa) {
    const vol = caixa[0] * caixa[1] * caixa[2] * fracao * 1.15; // folga de embalagem
    const lado = Math.cbrt(vol);
    dims = [Math.max(4, lado * 0.7), Math.max(10, lado * 1.1), Math.max(14, lado * 1.3)];
  } else dims = [10, 15, 20];
  const pesoG = pesoUnitG * unidades + 60; // + embalagem
  const pesoCubicoG = (dims[0] * dims[1] * dims[2]) / 6000 * 1000;
  return { peso_g: Math.round(pesoG), peso_cubico_g: Math.round(pesoCubicoG), altura_cm: +dims[0].toFixed(1), largura_cm: +dims[1].toFixed(1), comprimento_cm: +dims[2].toFixed(1) };
}

export async function simularVendaML({ id_erp, unidades = 1, preco, categoria, tipo, logistica, titulo, margem_alvo } = {}) {
  const cfg = await getConfig();
  const prod = await produtoMuller(id_erp);
  if (!prod) throw new Error(`Produto Müller ${id_erp} não encontrado no catálogo sincronizado`);
  tipo = tipo || cfg.ml_tipo_anuncio_padrao;
  const logisticaML = logistica || (cfg.ml_logistica === 'full' ? 'fulfillment' : cfg.ml_logistica === 'flex' ? 'self_service' : 'drop_off');
  if (!categoria) {
    const cats = await preverCategoria(titulo || prod.nome).catch(() => []);
    categoria = cats[0]?.category_id;
  }
  const ce = await custoEfetivo(prod);
  const custo = ce.custo * unidades;
  const pacote = pacoteAnuncio(prod, unidades);
  const avisos = [];

  async function calcular(p) {
    const tarifa = await tarifaVenda({ preco: p, categoria, tipo, logistica: logisticaML }).catch((e) => ({ erro: e.message }));
    let frete = 0; let fonteFrete = 'sem_frete';
    const sim = await simularFreteML({ preco: p, peso_g: Math.max(pacote.peso_g, pacote.peso_cubico_g), altura_cm: pacote.altura_cm, largura_cm: pacote.largura_cm, comprimento_cm: pacote.comprimento_cm, tipo, logistica: logisticaML });
    const hist = await freteHistorico({ preco: p, peso_kg: pacote.peso_g / 1000 });
    if (sim.fonte === 'api_ml') { frete = sim.custo_vendedor; fonteFrete = 'api_ml'; }
    else if (hist.media_por_pedido != null) { frete = hist.media_por_pedido; fonteFrete = `historico (${hist.amostras} vendas)`; }
    else if (p >= 79) { frete = 22; fonteFrete = 'estimativa'; avisos.push('Frete estimado — API e histórico indisponíveis'); }
    const tarifaValor = tarifa.erro ? p * (tipo === 'gold_pro' ? 0.165 : 0.12) : tarifa.tarifa_total;
    if (tarifa.erro) avisos.push(`Tarifa estimada (${tarifa.erro.slice(0, 80)})`);
    const imposto = p * (cfg.imposto_pct / 100);
    const lucro = p - tarifaValor - frete - cfg.embalagem_por_despacho - imposto - custo;
    return {
      preco: +p.toFixed(2), tarifa: +tarifaValor.toFixed(2), tarifa_pct: tarifa.percentual ?? null, custo_fixo: tarifa.custo_fixo ?? null,
      frete: +Number(frete).toFixed(2), fonte_frete: fonteFrete, frete_historico_medio: hist.media_por_pedido, embalagem: cfg.embalagem_por_despacho,
      imposto: +imposto.toFixed(2), custo_muller: +custo.toFixed(2), lucro: +lucro.toFixed(2), margem_pct: +((lucro / p) * 100).toFixed(2),
    };
  }

  // Preço sugerido: menor preço que entrega a margem mínima (iterativo, pois tarifa/frete dependem do preço)
  let sugerido = custo * 1.35 + 8;
  for (let i = 0; i < 4; i++) {
    const r = await calcular(sugerido);
    const custosVariaveisPct = r.tarifa / r.preco + cfg.imposto_pct / 100;
    const fixos = r.frete + r.embalagem + custo;
    const alvo = fixos / (1 - custosVariaveisPct - (margem_alvo ?? cfg.margem_minima_pct) / 100);
    if (Math.abs(alvo - sugerido) < 0.05) break;
    sugerido = alvo;
  }
  sugerido = Math.ceil(sugerido * 10) / 10 - 0.01;
  const noSugerido = await calcular(sugerido);
  const noInformado = preco ? await calcular(Number(preco)) : null;
  const base = noInformado || noSugerido;
  return {
    produto: { id_erp: prod.id_erp, nome: prod.nome, custo_unitario: ce.custo, fonte_custo: ce.fonte, preco_site: ce.site, unidades_caixa: prod.unidades_caixa, imagem: prod.imagem, ean: prod.ean_unidade },
    anuncio: { unidades, categoria, tipo, logistica: logisticaML, pacote },
    no_preco_informado: noInformado,
    no_preco_sugerido: noSugerido,
    margem_minima_pct: cfg.margem_minima_pct,
    viavel: base.margem_pct >= cfg.margem_minima_pct,
    avisos: [...new Set(avisos)],
  };
}

// Fração de venda: unidade × display × caixa. Aceita margem % menor se o lucro em R$ for maior.
export async function compararFracoes({ id_erp, precos = {}, display } = {}) {
  const prod = await produtoMuller(id_erp);
  if (!prod) throw new Error('Produto não encontrado');
  const porCaixa = Number(prod.unidades_caixa) || 1;
  const opcoes = [{ nome: 'unidade', unidades: 1 }];
  const disp = Number(display) || (porCaixa >= 12 ? Math.round(porCaixa / (porCaixa % 3 === 0 && porCaixa > 12 ? 3 : 2)) : null);
  if (disp && disp > 1 && disp < porCaixa) opcoes.push({ nome: `display (${disp} un)`, unidades: disp });
  if (porCaixa > 1) opcoes.push({ nome: `caixa (${porCaixa} un)`, unidades: porCaixa });
  const res = [];
  for (const o of opcoes) {
    const s = await simularVendaML({ id_erp, unidades: o.unidades, preco: precos[o.nome] });
    const r = s.no_preco_informado || s.no_preco_sugerido;
    res.push({ opcao: o.nome, unidades: o.unidades, ...r, lucro_por_unidade_produto: +(r.lucro / o.unidades).toFixed(2) });
  }
  const melhorReais = [...res].sort((a, b) => b.lucro - a.lucro)[0];
  return { produto: prod.nome, opcoes: res, melhor_lucro_em_reais: melhorReais?.opcao };
}
