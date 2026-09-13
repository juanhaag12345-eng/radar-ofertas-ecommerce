// Tamanhos de caixa de papelão comuns à venda no mercado brasileiro (papelarias/embalagens de e-commerce).
const CAIXAS_PADRAO = [
  { altura: 6, largura: 11, comprimento: 16 },
  { altura: 8, largura: 14, comprimento: 20 },
  { altura: 10, largura: 16, comprimento: 24 },
  { altura: 10, largura: 20, comprimento: 27 },
  { altura: 15, largura: 20, comprimento: 30 },
  { altura: 20, largura: 25, comprimento: 35 },
  { altura: 25, largura: 30, comprimento: 40 },
  { altura: 30, largura: 40, comprimento: 50 },
  { altura: 40, largura: 50, comprimento: 60 },
].map((caixa) => ({ ...caixa, volume: caixa.altura * caixa.largura * caixa.comprimento }))
  .sort((a, b) => a.volume - b.volume);

// Margem de folga sobre o volume exato das unidades, pra cobrir espaço de embalagem/acomodação.
const FATOR_FOLGA = 1.3;

function cabeNaCaixa(dimsUnidade, caixa) {
  const unidadeOrdenada = [...dimsUnidade].sort((a, b) => a - b);
  const caixaOrdenada = [caixa.altura, caixa.largura, caixa.comprimento].sort((a, b) => a - b);
  return unidadeOrdenada.every((dim, i) => dim <= caixaOrdenada[i]);
}

// Estima a menor caixa padrão que comporta `quantidade` unidades do produto.
// Se nenhuma caixa padrão for grande o suficiente, usa a caixa fechada cadastrada como limite seguro.
function estimarCaixaParcial(produto, quantidade, caixaFechadaFallback) {
  const dimsUnidade = [Number(produto.altura_cm), Number(produto.largura_cm), Number(produto.comprimento_cm)];
  const volumeNecessario = dimsUnidade[0] * dimsUnidade[1] * dimsUnidade[2] * quantidade * FATOR_FOLGA;

  const caixaEncontrada = CAIXAS_PADRAO.find(
    (caixa) => cabeNaCaixa(dimsUnidade, caixa) && caixa.volume >= volumeNecessario
  );

  const caixa = caixaEncontrada || caixaFechadaFallback;

  return {
    altura: caixa.altura,
    largura: caixa.largura,
    comprimento: caixa.comprimento,
    peso: Number(produto.peso_kg) * quantidade,
  };
}

module.exports = { estimarCaixaParcial, CAIXAS_PADRAO };
