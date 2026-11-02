const pool = require('../db');
const { enviarEmailConfirmacaoPedido } = require('./email');
const { modoVendaEfetivo, precoUnitarioBase, multiplicadorCaixa, quantidadeParaDesconto, taxaCartao } = require('./precificacao');
 
function melhorDesconto(descontos, quantidade) {
  const aplicaveis = descontos.filter((d) => quantidade >= Number(d.quantidade_minima));
  if (aplicaveis.length === 0) return 0;
  return Math.max(...aplicaveis.map((d) => Number(d.desconto_percentual)));
}
 
async function criarPedido({ usuarioId, itens, enderecoId, frete, cupomCodigo, formaPagamento, parcelas }) {
  const produtoIds = itens.map((i) => i.produtoId);
  const { rows: produtos } = await pool.query(
    'SELECT * FROM produtos WHERE id = ANY($1::uuid[])',
    [produtoIds]
  );
  const { rows: todosDescontos } = await pool.query(
    'SELECT * FROM produto_descontos_quantidade WHERE produto_id = ANY($1::uuid[])',
    [produtoIds]
  );
 
  const taxaCartaoAplicada = formaPagamento === 'cartao' ? taxaCartao(parcelas) : 0;

  let subtotal = 0;
  const itensDetalhados = itens.map((item) => {
    const produto = produtos.find((p) => p.id === item.produtoId);
    if (!produto) throw new Error(`Produto ${item.produtoId} não encontrado.`);
    const modoEfetivo = modoVendaEfetivo(produto, item.tipoVenda);
    const multiplicador = multiplicadorCaixa(produto, modoEfetivo);
    const precoBase = precoUnitarioBase(produto, modoEfetivo, item.quantidade) * multiplicador;
    const descontosProduto = todosDescontos.filter((d) => d.produto_id === produto.id);
    // Desconto por quantidade so vale pra compra em caixa fechada -- unidade avulsa e
    // conjunto nao entram nessas faixas.
    const desconto = modoEfetivo === 'caixa_fechada'
      ? melhorDesconto(descontosProduto, quantidadeParaDesconto(produto, item.quantidade, modoEfetivo))
      : 0;
    const precoUnitarioPix = precoBase * (1 - desconto / 100);
const precoUnitario = taxaCartaoAplicada > 0 ? precoUnitarioPix * (1 + taxaCartaoAplicada) : precoUnitarioPix;
    const precoCustoUnitario = produto.preco_custo != null ? Number(produto.preco_custo) * multiplicador : null;
    subtotal += precoUnitario * item.quantidade;
    return { produtoId: produto.id, quantidade: item.quantidade, precoUnitario, precoCustoUnitario, tipoVenda: modoEfetivo };
  });
 
  let desconto = 0;
  let cupomId = null;
  if (cupomCodigo) {
    const { rows } = await pool.query('SELECT * FROM cupons WHERE codigo = $1', [cupomCodigo.toUpperCase()]);
    const cupom = rows[0];
    const hoje = new Date().toISOString().slice(0, 10);
    const valido =
      cupom &&
      cupom.status === 'ativo' &&
      hoje >= cupom.data_inicio &&
      hoje <= cupom.data_validade &&
      (cupom.limite_uso_total == null || cupom.usos_atuais < cupom.limite_uso_total) &&
      (cupom.valor_minimo_pedido == null || subtotal >= Number(cupom.valor_minimo_pedido));
 
    if (valido) {
      cupomId = cupom.id;
      if (cupom.tipo === 'percentual') desconto = (subtotal * Number(cupom.valor)) / 100;
      else if (cupom.tipo === 'valor_fixo') desconto = Number(cupom.valor);
      desconto = Math.min(desconto, subtotal);
    }
  }
 
  const valorFrete = Number(frete?.valor || 0);
  const valorTotal = subtotal - desconto + valorFrete;
 
  const { rows: numeroRows } = await pool.query("SELECT 'RO-' || nextval('pedidos_numero_seq') AS numero");
  const numero = numeroRows[0].numero;
 
  const { rows: pedidoRows } = await pool.query(
    `INSERT INTO pedidos (numero, usuario_id, endereco_entrega_id, cupom_id, subtotal, valor_frete, valor_desconto, valor_total, status, forma_pagamento, frete_transportadora, frete_prazo)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'pagamento_pendente',$9,$10,$11) RETURNING *`,
    [numero, usuarioId, enderecoId, cupomId, subtotal, valorFrete, desconto, valorTotal, formaPagamento, frete?.transportadora || null, frete?.prazo || null]
  );
  const pedido = pedidoRows[0];
 
  for (const item of itensDetalhados) {
    await pool.query(
      `INSERT INTO itens_pedido (pedido_id, produto_id, quantidade, preco_unitario, preco_custo_unitario, subtotal_item, tipo_venda)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [pedido.id, item.produtoId, item.quantidade, item.precoUnitario, item.precoCustoUnitario, item.precoUnitario * item.quantidade, item.tipoVenda]
    );
  }
 
  if (cupomId) {
    await pool.query('UPDATE cupons SET usos_atuais = usos_atuais + 1 WHERE id = $1', [cupomId]);
  }
 
  return pedido;
}
 
const STATUS_MAP = {
  approved: 'pago',
  pending: 'pagamento_pendente',
  in_process: 'pagamento_pendente',
  rejected: 'cancelado',
  cancelled: 'cancelado',
};
 
async function atualizarPedidoComPagamento(pedidoId, resultado) {
  const status = STATUS_MAP[resultado.status] || 'pagamento_pendente';

  const { rows: antesRows } = await pool.query('SELECT status FROM pedidos WHERE id = $1', [pedidoId]);
  const statusAnterior = antesRows[0]?.status;

  const { rows } = await pool.query(
    `UPDATE pedidos SET status = $1, gateway_transacao_id = $2, gateway_status = $3, atualizado_em = now()
     WHERE id = $4 RETURNING *`,
    [status, String(resultado.id), resultado.status, pedidoId]
  );
  const pedido = rows[0];

  if (statusAnterior !== 'pago' && pedido && pedido.status === 'pago') {
    enviarConfirmacaoPedidoPago(pedido).catch((err) => {
      console.error('Erro ao preparar e-mail de confirmacao do pedido:', err.message);
    });
  }

  return pedido;
}

async function enviarConfirmacaoPedidoPago(pedido) {
  const [{ rows: usuarioRows }, { rows: enderecoRows }, { rows: itensRows }] = await Promise.all([
    pool.query('SELECT nome, email FROM usuarios WHERE id = $1', [pedido.usuario_id]),
    pool.query('SELECT * FROM enderecos WHERE id = $1', [pedido.endereco_entrega_id]),
    pool.query(
      `SELECT ip.quantidade, ip.preco_unitario, ip.subtotal_item,
         CASE
           WHEN ip.tipo_venda = 'unidade' AND p.nome_unidade_avulsa IS NOT NULL AND p.nome_unidade_avulsa <> ''
             THEN p.nome_unidade_avulsa
           WHEN ip.tipo_venda = 'conjunto' AND p.nome_conjunto IS NOT NULL AND p.nome_conjunto <> ''
             THEN p.nome_conjunto
           WHEN ip.tipo_venda = 'caixa_fechada' AND p.nome_caixa IS NOT NULL AND p.nome_caixa <> ''
             THEN p.nome_caixa
           ELSE p.nome
         END AS produto_nome
       FROM itens_pedido ip JOIN produtos p ON p.id = ip.produto_id
       WHERE ip.pedido_id = $1`,
      [pedido.id]
    ),
  ]);
  const usuario = usuarioRows[0];
  const endereco = enderecoRows[0];
  if (!usuario) return;
  await enviarEmailConfirmacaoPedido({ pedido, usuario, endereco, itens: itensRows });
}
 
module.exports = { criarPedido, atualizarPedidoComPagamento };
 
