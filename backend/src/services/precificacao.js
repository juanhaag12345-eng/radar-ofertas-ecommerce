// Regras de preço e modo de venda compartilhadas entre frete, pedidos e cálculo de frete.
// Centraliza a lógica de produtos que vendem só por unidade, só por caixa fechada, ou dos
// dois jeitos ao mesmo tempo (modo_venda 'ambos').

// Resolve o modo de venda efetivo de um item do carrinho/pedido. Produtos com modo_venda
// 'ambos' podem ser comprados por unidade avulsa OU por caixa fechada -- o tipoVenda escolhido
// pelo cliente decide qual dos dois vale pra esse item. Produtos com modo_venda fixo
// ('unidade' ou 'caixa_fechada') ignoram o tipoVenda e sempre usam o próprio modo.
function modoVendaEfetivo(produto, tipoVenda) {
  if (produto.modo_venda === 'ambos') {
    return tipoVenda === 'caixa_fechada' ? 'caixa_fechada' : 'unidade';
  }
  return produto.modo_venda;
}

// Preço por unidade a usar como base do cálculo, antes de multiplicar pela quantidade de
// unidades por caixa. Quando o produto vende dos dois jeitos e o cliente está comprando
// unidade avulsa, usa o preço específico de unidade avulsa (se o lojista cadastrou um) --
// assim dá pra cobrar mais caro por unidade avulsa e incentivar a compra da caixa fechada.
function precoUnitarioBase(produto, modoEfetivo, quantidade) {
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

// Multiplicador aplicado ao preço unitário quando a venda é em caixa fechada (o preço
// cadastrado é por unidade; a caixa cobra o preço da unidade vezes a quantidade de unidades
// que ela tem).
function multiplicadorCaixa(produto, modoEfetivo) {
  return modoEfetivo === 'caixa_fechada' ? Number(produto.unidades_por_caixa) || 1 : 1
}

// Preço final do item (já multiplicado pela caixa quando for o caso), sem desconto por quantidade.
function precoItem(produto, tipoVenda, quantidade) {
  const modoEfetivo = modoVendaEfetivo(produto, tipoVenda)
  return precoUnitarioBase(produto, modoEfetivo, quantidade) * multiplicadorCaixa(produto, modoEfetivo)
}

// Converte a quantidade comprada pra base de comparacao dos descontos por quantidade
// (produto_descontos_quantidade.quantidade_minima). Quando o produto vende "ambos" e o
// cliente esta comprando unidade avulsa, a quantidade minima cadastrada e em CAIXAS --
// entao convertemos a quantidade de unidades avulsas pra caixas equivalentes (arredondando
// pra baixo: so caixas completas contam) antes de comparar. Em caixa fechada, ou em produtos
// que so vendem por unidade (sem "ambos"), a quantidade ja esta na base certa.
function quantidadeParaDesconto(produto, quantidade, modoEfetivo) {
  if (modoEfetivo === 'caixa_fechada') return quantidade
  if (produto.modo_venda === 'ambos') {
    const unidadesPorCaixa = Number(produto.unidades_por_caixa) || 0
    if (unidadesPorCaixa > 0) return Math.floor(quantidade / unidadesPorCaixa)
  }
  return quantidade
}

module.exports = { modoVendaEfetivo, precoUnitarioBase, multiplicadorCaixa, precoItem, quantidadeParaDesconto }
