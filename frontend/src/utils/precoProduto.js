// Regras de preço e modo de venda do produto, compartilhadas entre a página do produto,
// o card de catálogo e o carrinho. Um produto pode vender por unidade avulsa, em conjunto
// (kit com uma quantidade fixa de unidades) e/ou em caixa fechada -- qualquer combinação das
// 3 é permitida. Conjunto e caixa fechada usam o mesmo mecanismo: uma quantidade de unidades
// embaladas junto e um desconto percentual próprio sobre o preço normal da unidade.

export function modoVendaEfetivo(produto, tipoVenda) {
  if (tipoVenda === 'conjunto' && produto.vende_conjunto) return 'conjunto'
  if (tipoVenda === 'caixa_fechada' && produto.vende_caixa) return 'caixa_fechada'
  return 'unidade'
}

// Modo de venda "padrão" de um produto, usado pro card de catálogo (sem abas) e como aba
// inicial selecionada na página do produto. Prioriza o maior pacote disponível -- caixa
// fechada primeiro, depois conjunto, por último unidade avulsa.
export function modoVendaPadrao(produto) {
  if (produto.vende_caixa) return 'caixa_fechada'
  if (produto.vende_conjunto) return 'conjunto'
  return 'unidade'
}

// Preço normal da unidade, antes de qualquer desconto de conjunto/caixa -- é a referência usada
// pra calcular o preço dos 3 modos de venda. Usa o preço promocional quando cadastrado.
export function precoBaseUnidade(produto) {
  return Number(produto.preco_promocional ?? produto.preco_original)
}

// Preço por unidade a usar como base, antes de multiplicar pela quantidade de unidades do
// conjunto/caixa. Conjunto e caixa fechada aplicam o desconto percentual próprio sobre o preço
// normal da unidade -- ou, se o admin preencheu um preço fixo, usam esse preço direto (ele já
// é o preço por unidade; quem multiplica pela quantidade do pacote pra chegar no preço total
// é precoItem, não esse valor cadastrado). Unidade avulsa usa o preço específico de unidade
// avulsa cadastrado (se houver), pra poder cobrar mais caro por unidade avulsa e incentivar a
// compra do conjunto ou da caixa fechada.
export function precoUnitarioFixo(produto, modoEfetivo) {
  const campo = modoEfetivo === 'conjunto' ? produto.preco_fixo_conjunto
    : modoEfetivo === 'caixa_fechada' ? produto.preco_fixo_caixa
    : null
  const valor = Number(campo)
  return campo !== null && campo !== undefined && campo !== '' && valor > 0 ? valor : null
}

export function precoUnitarioBase(produto, modoEfetivo) {
  if (modoEfetivo === 'conjunto') {
    const fixo = precoUnitarioFixo(produto, modoEfetivo)
    if (fixo !== null) return fixo
    const desconto = Number(produto.desconto_conjunto_percentual) || 0
    return precoBaseUnidade(produto) * (1 - desconto / 100)
  }
  if (modoEfetivo === 'caixa_fechada') {
    const fixo = precoUnitarioFixo(produto, modoEfetivo)
    if (fixo !== null) return fixo
    const desconto = Number(produto.desconto_caixa_percentual) || 0
    return precoBaseUnidade(produto) * (1 - desconto / 100)
  }
  const temPrecoAvulsa =
    produto.preco_unidade_avulsa !== null &&
    produto.preco_unidade_avulsa !== undefined &&
    produto.preco_unidade_avulsa !== ''
  if (temPrecoAvulsa) return Number(produto.preco_unidade_avulsa)
  return precoBaseUnidade(produto)
}

// Quantas unidades reais vêm dentro do conjunto ou da caixa fechada. Unidade avulsa é sempre 1.
export function multiplicadorCaixa(produto, modoEfetivo) {
  if (modoEfetivo === 'conjunto') return Number(produto.quantidade_conjunto) || 1
  if (modoEfetivo === 'caixa_fechada') return Number(produto.unidades_por_caixa) || 1
  return 1
}

export function precoItem(produto, tipoVenda, quantidade) {
  const modoEfetivo = modoVendaEfetivo(produto, tipoVenda)
  return precoUnitarioBase(produto, modoEfetivo) * multiplicadorCaixa(produto, modoEfetivo)
}

// Desconto percentual cadastrado pro modo de venda efetivo (0 se não houver). Usado pra
// evidenciar na página do produto quanto o cliente economiza escolhendo conjunto ou caixa
// fechada em vez de unidade avulsa.
export function descontoPercentualModo(produto, modoEfetivo) {
  const fixo = precoUnitarioFixo(produto, modoEfetivo)
  if (fixo !== null) {
    const base = precoBaseUnidade(produto)
    if (base > 0 && fixo < base) return Math.round((1 - fixo / base) * 100)
    return 0
  }
  if (modoEfetivo === 'conjunto') return Number(produto.desconto_conjunto_percentual) || 0
  if (modoEfetivo === 'caixa_fechada') return Number(produto.desconto_caixa_percentual) || 0
  return 0
}

// Nome de exibição do produto pro modo de venda efetivo -- cada modo pode ter um nome próprio
// cadastrado (ex.: "Ferrero Rocher 100g" pra unidade avulsa vs "Ferrero Rocher CX C/20" pra
// caixa fechada). Cai no nome padrão do produto quando não há um nome específico cadastrado.
export function nomeExibidoProduto(produto, modoEfetivo) {
  if (modoEfetivo === 'unidade' && produto.nome_unidade_avulsa) return produto.nome_unidade_avulsa
  if (modoEfetivo === 'conjunto' && produto.nome_conjunto) return produto.nome_conjunto
  if (modoEfetivo === 'caixa_fechada' && produto.nome_caixa) return produto.nome_caixa
  return produto.nome
}

// Fotos a mostrar pro tipo pedido ('unidade' | 'caixa' | 'conjunto' -- os valores de
// produto_imagens.tipo). Se o tipo pedido não tiver fotos próprias cadastradas, cai pra outro
// tipo que tenha, sempre priorizando a foto da unidade e, se não tiver, a da caixa.
export function fotosParaTipo(imagens, tipo) {
  const porTipo = (t) => (imagens || []).filter((img) => (t === 'caixa' ? img.tipo !== 'unidade' && img.tipo !== 'conjunto' : img.tipo === t))
  const doTipo = porTipo(tipo)
  if (doTipo.length > 0) return doTipo
  for (const t of ['unidade', 'caixa', 'conjunto']) {
    if (t === tipo) continue
    const fotos = porTipo(t)
    if (fotos.length > 0) return fotos
  }
  return []
}

// Converte o modo de venda efetivo ('unidade' | 'conjunto' | 'caixa_fechada') pro valor
// correspondente de produto_imagens.tipo ('unidade' | 'conjunto' | 'caixa').
export function tipoImagemParaModo(modoEfetivo) {
  if (modoEfetivo === 'caixa_fechada') return 'caixa'
  return modoEfetivo
}

// Converte a quantidade comprada pra base de comparacao dos descontos por quantidade
// (produto_descontos_quantidade.quantidade_minima). As faixas de desconto sao sempre
// configuradas na propria unidade de venda escolhida (quantidade de unidades avulsas, de
// conjuntos ou de caixas) -- nao precisa converter entre modos. Veja a versao do backend
// (services/precificacao.js) -- essa e a mesma regra espelhada aqui.
export function quantidadeParaDesconto(produto, quantidade) {
  return quantidade
}

// Taxa do Mercado Pago repassada ao cliente quando o pagamento e no cartao (a vista ou
// parcelado). O Pix e o boleto mantem o preco cheio -- essa taxa e assumida pela loja.
// Baseado na tabela publica de taxas do Mercado Pago para vendas online (loja virtual/link
// de pagamento): ~4,99% no cartao a vista (1x) e ~1,69% adicional por parcela a partir de 2x
// (ex.: 2x = 3,38%, 3x = 5,07%, ... 6x = 10,14%). Ajuste os dois valores abaixo se a taxa
// negociada na sua conta Mercado Pago for diferente.
export const TAXA_CARTAO_1X = 0.0499
export const TAXA_CARTAO_POR_PARCELA = 0.0169
export const PARCELAS_PADRAO_CARTAO = 6

export function taxaCartao(parcelas) {
const n = Math.max(1, Number(parcelas) || 1)
return n <= 1 ? TAXA_CARTAO_1X : n * TAXA_CARTAO_POR_PARCELA
}

// Aplica a taxa do cartao sobre um valor (unidade, caixa ou total). Usado pra exibir o preco
// com a taxa ja embutida em todo o site (pagina do produto, card, carrinho e checkout).
export function precoComTaxaCartao(valor, parcelas = PARCELAS_PADRAO_CARTAO) {
return Number(valor) * (1 + taxaCartao(parcelas))
}
