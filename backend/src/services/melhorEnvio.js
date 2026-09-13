const { estimarCaixaParcial } = require('./embalagem');

const BASE_URL = 'https://melhorenvio.com.br';
const SERVICOS = '1,2,3,4,15,16,17,22,31,32';

// Peso de uma caixa fechada cheia = peso da embalagem vazia + peso dos produtos que ela leva.
// caixa_peso_kg cadastrado no produto é só o peso da embalagem em si (vazia).
function pesoCaixaCheia(produto, unidadesPorCaixa) {
  return Number(produto.caixa_peso_kg || 0) + unidadesPorCaixa * Number(produto.peso_kg || 0);
}

// Monta os volumes (pacotes) que serão cotados no Melhor Envio a partir dos produtos do carrinho.
// Produtos sem embalagem fechada cadastrada mantêm o comportamento antigo: dimensão da unidade x quantidade.
function construirVolumes(produtos) {
  const volumes = [];

  produtos.forEach((produto) => {
    const precoUnitario = Number(produto.preco_promocional ?? produto.preco_original);
    const unidadesPorCaixa = Number(produto.unidades_por_caixa) || 0;
    const temEmbalagemFechada = unidadesPorCaixa > 0 && produto.caixa_altura_cm;

    if (produto.modo_venda === 'caixa_fechada' || !temEmbalagemFechada) {
      const dims = produto.modo_venda === 'caixa_fechada'
        ? {
            largura: produto.caixa_largura_cm,
            altura: produto.caixa_altura_cm,
            comprimento: produto.caixa_comprimento_cm,
            peso: pesoCaixaCheia(produto, unidadesPorCaixa),
            valor: precoUnitario * unidadesPorCaixa,
          }
        : {
            largura: produto.largura_cm,
            altura: produto.altura_cm,
            comprimento: produto.comprimento_cm,
            peso: produto.peso_kg,
            valor: precoUnitario,
          };

      volumes.push({
        id: produto.id,
        width: dims.largura,
        height: dims.altura,
        length: dims.comprimento,
        weight: Number(dims.peso),
        insurance_value: dims.valor,
        quantity: produto.quantidade,
      });
      return;
    }

    // Venda em unidade avulsa, mas o produto tem embalagem fechada cadastrada: separa em
    // caixas fechadas inteiras + uma caixa estimada para o restante de unidades avulsas.
    const caixasFechadas = Math.floor(produto.quantidade / unidadesPorCaixa);
    const resto = produto.quantidade % unidadesPorCaixa;

    if (caixasFechadas > 0) {
      volumes.push({
        id: `${produto.id}-caixa`,
        width: produto.caixa_largura_cm,
        height: produto.caixa_altura_cm,
        length: produto.caixa_comprimento_cm,
        weight: pesoCaixaCheia(produto, unidadesPorCaixa),
        insurance_value: precoUnitario * unidadesPorCaixa,
        quantity: caixasFechadas,
      });
    }

    if (resto > 0) {
      const caixaEstimada = estimarCaixaParcial(produto, resto, {
        altura: produto.caixa_altura_cm,
        largura: produto.caixa_largura_cm,
        comprimento: produto.caixa_comprimento_cm,
      });
      // Soma uma fração proporcional do peso da embalagem fechada, já que essa caixa
      // parcial leva menos unidades que a caixa cheia.
      const pesoEmbalagemProporcional = (resto / unidadesPorCaixa) * Number(produto.caixa_peso_kg || 0);
      volumes.push({
        id: `${produto.id}-parcial`,
        width: caixaEstimada.largura,
        height: caixaEstimada.altura,
        length: caixaEstimada.comprimento,
        weight: caixaEstimada.peso + pesoEmbalagemProporcional,
        insurance_value: precoUnitario * resto,
        quantity: 1,
      });
    }
  });

  return volumes;
}

async function calcularFrete({ cepDestino, produtos }) {
  const response = await fetch(`${BASE_URL}/api/v2/me/shipment/calculate`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Bearer ${process.env.MELHOR_ENVIO_ACCESS_TOKEN}`,
      'User-Agent': process.env.MELHOR_ENVIO_USER_AGENT,
    },
    body: JSON.stringify({
      from: { postal_code: process.env.MELHOR_ENVIO_CEP_ORIGEM.replace(/\D/g, '') },
      to: { postal_code: cepDestino.replace(/\D/g, '') },
      services: SERVICOS,
      products: construirVolumes(produtos),
    }),
  });

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.message || 'Erro ao calcular frete no Melhor Envio.');
  }

  return data
    .filter((opcao) => !opcao.error)
    .map((opcao) => ({
      id: String(opcao.id),
      transportadora: `${opcao.company.name} - ${opcao.name}`,
      prazo: `chega em até ${opcao.delivery_time} dias úteis`,
      valor: Number(opcao.price),
    }));
}

module.exports = { calcularFrete };
