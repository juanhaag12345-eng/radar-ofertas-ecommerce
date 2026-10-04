// Regras de preço e modo de venda do produto, compartilhadas entre a página do produto,
// o card de catálogo e o carrinho. Produtos com modo_venda 'ambos' podem ser vendidos por
// unidade avulsa OU por caixa fechada -- o tipoVenda escolhido pelo cliente decide qual vale.

export function modoVendaEfetivo(produto, tipoVenda) {
  if (produto.modo_venda === 'ambos') {
    return tipoVenda === 'caixa_fechada' ? 'caixa_fechada' : 'unidade'
  }
  return produto.modo_venda
}

// Preço por unidade a usar como base, antes de multiplicar pela quantidade de unidades por
// caixa. Quando o produto vende dos dois jeitos e o cliente está comprando unidade avulsa,
// usa o preço específico de unidade avulsa (se o lojista cadastrou um).
export function precoUnitarioBase(produto, modoEfetivo, quantidade) {
  const temPrecoAvulsa =
    produto.preco_unidade_avulsa !== null &&
    produto.preco_unidade_avulsa !== undefined &&
    produto.preco_unidade_avulsa !== ''
  const unidadesPorCaixa = Number(produto.unidades_por_caixa) || 0
  const atingiuCaixaCompleta = unidadesPorCaixa > 0 && Number(quantidade) >= unidadesPorCaixa
  if (modoEfetivo === 'unidade' && produto.modo_venda === 'ambos' && temPrecoAvulsa && !atingiuCaixaCompleta) {
    return Number(produto.preco_unidade_avulsa)
  }
  return Number(produto.preco_promocional ?? produto.preco_original)
}

export function multiplicadorCaixa(produto, modoEfetivo) {
  return modoEfetivo === 'caixa_fechada' ? Number(produto.unidades_por_caixa) || 1 : 1
}

export function precoItem(produto, tipoVenda, quantidade) {
  const modoEfetivo = modoVendaEfetivo(produto, tipoVenda)
  return precoUnitarioBase(produto, modoEfetivo, quantidade) * multiplicadorCaixa(produto, modoEfetivo)
}

// Converte a quantidade comprada pra base de comparacao dos descontos por quantidade
// (produto_descontos_quantidade.quantidade_minima). Veja a explicacao completa na
// versao do backend (services/precificacao.js) -- essa e a mesma regra espelhada aqui.
export function quantidadeParaDesconto(produto, quantidade, modoEfetivo) {
  if (modoEfetivo === 'caixa_fechada') return quantidade
  if (produto.modo_venda === 'ambos') {
    const unidadesPorCaixa = Number(produto.unidades_por_caixa) || 0
    if (unidadesPorCaixa > 0) return Math.floor(quantidade / unidadesPorCaixa)
  }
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

