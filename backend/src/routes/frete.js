const { Router } = require('express');
const pool = require('../db');
const melhorEnvio = require('../services/melhorEnvio');

const router = Router();

function melhorDesconto(descontos, quantidade) {
  const aplicaveis = descontos.filter((d) => quantidade >= Number(d.quantidade_minima));
  if (aplicaveis.length === 0) return 0;
  return Math.max(...aplicaveis.map((d) => Number(d.desconto_percentual)));
}

function multiplicadorDescontoQtd(descontos, quantidade) {
  if (!descontos || descontos.length === 0) return 1;
  const ordenados = [...descontos].sort((a, b) => Number(a.quantidade_minima) - Number(b.quantidade_minima));
  let anteriorPercentual = 0;
  let multiplicador = 1;
  for (const d of ordenados) {
    if (quantidade >= Number(d.quantidade_minima)) {
      const incremento = Number(d.desconto_percentual) - anteriorPercentual;
      if (incremento > 0) multiplicador *= (1 - incremento / 100);
      anteriorPercentual = Number(d.desconto_percentual);
    }
  }
  return multiplicador;
}

router.post('/calcular', async (req, res) => {
  const { itens, cep } = req.body;

  if (!Array.isArray(itens) || itens.length === 0) {
    return res.status(400).json({ erro: 'Informe os itens do carrinho.' });
  }
  if (!cep) {
    return res.status(400).json({ erro: 'Informe o CEP de destino.' });
  }

  const produtoIds = itens.map((item) => item.produtoId);
  const { rows: produtos } = await pool.query(
    'SELECT * FROM produtos WHERE id = ANY($1::uuid[])',
    [produtoIds]
  );
  const { rows: todosDescontos } = await pool.query(
    'SELECT * FROM produto_descontos_quantidade WHERE produto_id = ANY($1::uuid[])',
    [produtoIds]
  );

  let subtotal = 0;
  let freteGratisElegivel = produtos.length > 0;
  let valorMinimoNecessario = 0;
  const produtosComQuantidade = [];

  for (const item of itens) {
    const produto = produtos.find((p) => p.id === item.produtoId);
    if (!produto) continue;

    const multiplicadorCaixa = produto.modo_venda === 'caixa_fechada' ? Number(produto.unidades_por_caixa) || 1 : 1;
    const descontosProduto = todosDescontos.filter((d) => d.produto_id === produto.id);
    const multiplicadorQtd = multiplicadorDescontoQtd(descontosProduto, item.quantidade);

    const preco = Number(produto.preco_promocional ?? produto.preco_original) * multiplicadorCaixa * multiplicadorQtd;
    subtotal += preco * item.quantidade;
    produtosComQuantidade.push({ ...produto, quantidade: item.quantidade });

    if (!produto.frete_gratis_ativo) {
      freteGratisElegivel = false;
    } else {
      valorMinimoNecessario = Math.max(valorMinimoNecessario, Number(produto.frete_gratis_valor_minimo || 0));
    }
  }

  if (freteGratisElegivel && subtotal < valorMinimoNecessario) {
    freteGratisElegivel = false;
  }

  if (freteGratisElegivel) {
    return res.json({
      freteGratisElegivel: true,
      opcoes: [
        { id: 'gratis', transportadora: 'Frete grátis', prazo: 'chega em até 5 dias úteis', valor: 0 },
      ],
    });
  }

  try {
    const opcoes = await melhorEnvio.calcularFrete({ cepDestino: cep, produtos: produtosComQuantidade });
    res.json({ freteGratisElegivel: false, opcoes });
  } catch (err) {
    res.status(400).json({ erro: err.message });
  }
});

module.exports = router;
