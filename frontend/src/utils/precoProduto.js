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
