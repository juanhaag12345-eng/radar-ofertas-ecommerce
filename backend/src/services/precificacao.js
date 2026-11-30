// Regras de preço e modo de venda compartilhadas entre frete, pedidos e cálculo de frete.
// Centraliza a lógica de produtos que vendem por unidade avulsa, em conjunto (kit com uma
// quantidade fixa de unidades) e/ou em caixa fechada -- qualquer combinação das 3 é permitida,
// inclusive só uma delas. Conjunto e caixa fechada usam o mesmo mecanismo: uma quantidade de
// unidades embaladas junto e um desconto percentual próprio sobre o preço normal da unidade.

// Resolve o modo de venda efetivo de um item do carrinho/pedido a partir do que o cliente
// escolheu (tipoVenda) e do que o produto realmente vende. Se o cliente pediu um modo que o
// produto não vende (ou não pediu nada), cai pra unidade avulsa -- é sempre o modo mais seguro.
function modoVendaEfetivo(produto, tipoVenda) {
  if (tipoVenda === 'conjunto' && produto.vende_conjunto) return 'conjunto';
  if (tipoVenda === 'caixa_fechada' && produto.vende_caixa) return 'caixa_fechada';
  return 'unidade';
}

// Preço normal da unidade, antes de qualquer desconto de conjunto/caixa -- é a referência usada
// pra calcular o preço dos 3 modos de venda. Usa o preço promocional quando cadastrado.
function precoBaseUnidade(produto) {
  return Number(produto.preco_promocional ?? produto.preco_original);
}

// Preço por unidade a usar como base do cálculo, antes de multiplicar pela quantidade de
// unidades do conjunto/caixa. Conjunto e caixa fechada aplicam o desconto percentual próprio
// sobre o preço normal da unidade -- ou, se o admin preencheu um preço fixo, usam esse preço
// direto (ele já é o preço por unidade; quem multiplica pela quantidade do pacote é
// precoUnitarioBase/precoItem, não esse valor cadastrado). Unidade avulsa usa o preço
// específico de unidade avulsa cadastrado (se houver) -- útil pra cobrar mais caro por unidade
// avulsa e incentivar a compra do conjunto ou da caixa fechada.
function precoUnitarioFixo(produto, modoEfetivo) {
  const campo = modoEfetivo === 'conjunto' ? produto.preco_fixo_conjunto
    : modoEfetivo === 'caixa_fechada' ? produto.preco_fixo_caixa
    : null;
  const valor = Number(campo);
  return campo !== null && campo !== undefined && campo !== '' && valor > 0 ? valor : null;
}

function precoUnitarioBase(produto, modoEfetivo) {
  if (modoEfetivo === 'conjunto') {
    const fixo = precoUnitarioFixo(produto, modoEfetivo);
    if (fixo !== null) return fixo;
    const desconto = Number(produto.desconto_conjunto_percentual) || 0;
    return precoBaseUnidade(produto) * (1 - desconto / 100);
  }
  if (modoEfetivo === 'caixa_fechada') {
    const fixo = precoUnitarioFixo(produto, modoEfetivo);
    if (fixo !== null) return fixo;
    const desconto = Number(produto.desconto_caixa_percentual) || 0;
    return precoBaseUnidade(produto) * (1 - desconto / 100);
  }
  const temPrecoAvulsa =
    produto.preco_unidade_avulsa !== null &&
    produto.preco_unidade_avulsa !== undefined &&
    produto.preco_unidade_avulsa !== '';
  if (temPrecoAvulsa) return Number(produto.preco_unidade_avulsa);
  return precoBaseUnidade(produto);
}

// Multiplicador aplicado ao preço unitário: quantas unidades reais vêm dentro do conjunto ou
// da caixa fechada. Unidade avulsa é sempre 1 (o preço cadastrado já é por unidade).
function multiplicadorCaixa(produto, modoEfetivo) {
  if (modoEfetivo === 'conjunto') return Number(produto.quantidade_conjunto) || 1;
  if (modoEfetivo === 'caixa_fechada') return Number(produto.unidades_por_caixa) || 1;
  return 1;
}

// Preço final do item (já multiplicado pelo conjunto/caixa quando for o caso), sem desconto por quantidade.
function precoItem(produto, tipoVenda, quantidade) {
  const modoEfetivo = modoVendaEfetivo(produto, tipoVenda);
  return precoUnitarioBase(produto, modoEfetivo) * multiplicadorCaixa(produto, modoEfetivo);
}

// Converte a quantidade comprada pra base de comparação dos descontos por quantidade
// (produto_descontos_quantidade.quantidade_minima). As faixas de desconto são sempre
// configuradas na própria unidade de venda escolhida (quantidade de unidades avulsas, de
// conjuntos ou de caixas) -- não precisa converter entre modos.
function quantidadeParaDesconto(produto, quantidade) {
  return quantidade;
}


// Taxa do Mercado Pago repassada ao cliente quando o pagamento e no cartao (a vista ou
// parcelado). O Pix e o boleto mantem o preco cheio -- essa taxa e assumida pela loja.
// Baseado na tabela publica de taxas do Mercado Pago para vendas online (loja virtual/link
// de pagamento): ~4,99% no cartao a vista (1x) e ~1,69% adicional por parcela a partir de 2x
// (ex.: 2x = 3,38%, 3x = 5,07%, ... 6x = 10,14%). Ajuste os dois valores abaixo se a taxa
// negociada na sua conta Mercado Pago for diferente.
const TAXA_CARTAO_1X = 0.0499
const TAXA_CARTAO_POR_PARCELA = 0.0169
const PARCELAS_PADRAO_CARTAO = 6

function taxaCartao(parcelas) {
const n = Math.max(1, Number(parcelas) || 1)
return n <= 1 ? TAXA_CARTAO_1X : n * TAXA_CARTAO_POR_PARCELA
}

// Aplica a taxa do cartao sobre um valor (unidade, caixa ou total). Usado tanto para cobrar
// o valor correto no pedido quanto para exibir o preco com a taxa ja embutida no site.
function precoComTaxaCartao(valor, parcelas = PARCELAS_PADRAO_CARTAO) {
return Number(valor) * (1 + taxaCartao(parcelas))
}

module.exports = { modoVendaEfetivo, precoBaseUnidade, precoUnitarioFixo, precoUnitarioBase, multiplicadorCaixa, precoItem, quantidadeParaDesconto, taxaCartao, precoComTaxaCartao, PARCELAS_PADRAO_CARTAO }
