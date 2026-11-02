const { Router } = require('express');
const pool = require('../../db');
const autenticarAdmin = require('../../middlewares/autenticarAdmin');

const router = Router();
router.use(autenticarAdmin);

router.get('/', async (req, res) => {
  const { rows } = await pool.query(`
    SELECT pedidos.*, usuarios.nome AS cliente_nome, usuarios.telefone AS cliente_telefone,
      (SELECT COUNT(*) FROM itens_pedido WHERE itens_pedido.pedido_id = pedidos.id)::int AS total_itens
    FROM pedidos
    JOIN usuarios ON usuarios.id = pedidos.usuario_id
    ORDER BY pedidos.criado_em DESC
  `);
  res.json(rows);
});

router.get('/:id', async (req, res) => {
  const { rows } = await pool.query(
    `SELECT pedidos.*, usuarios.nome AS cliente_nome, usuarios.telefone AS cliente_telefone, usuarios.email AS cliente_email
     FROM pedidos
     JOIN usuarios ON usuarios.id = pedidos.usuario_id
     WHERE pedidos.id = $1`,
    [req.params.id]
  );

  if (rows.length === 0) {
    return res.status(404).json({ erro: 'Pedido não encontrado.' });
  }

  const itens = await pool.query(
    `SELECT itens_pedido.*,
      CASE
        WHEN itens_pedido.tipo_venda = 'unidade' AND produtos.nome_unidade_avulsa IS NOT NULL AND produtos.nome_unidade_avulsa <> ''
          THEN produtos.nome_unidade_avulsa
        WHEN itens_pedido.tipo_venda = 'conjunto' AND produtos.nome_conjunto IS NOT NULL AND produtos.nome_conjunto <> ''
          THEN produtos.nome_conjunto
        WHEN itens_pedido.tipo_venda = 'caixa_fechada' AND produtos.nome_caixa IS NOT NULL AND produtos.nome_caixa <> ''
          THEN produtos.nome_caixa
        ELSE produtos.nome
      END AS produto_nome
     FROM itens_pedido
     JOIN produtos ON produtos.id = itens_pedido.produto_id
     WHERE pedido_id = $1`,
    [req.params.id]
  );

  const endereco = await pool.query('SELECT * FROM enderecos WHERE id = $1', [rows[0].endereco_entrega_id]);

  res.json({ ...rows[0], itens: itens.rows, endereco: endereco.rows[0] });
});

const STATUS_VALIDOS = ['pagamento_pendente', 'pago', 'em_preparacao', 'enviado', 'entregue', 'cancelado'];

router.put('/:id/status', async (req, res) => {
  const { status } = req.body;

  if (!STATUS_VALIDOS.includes(status)) {
    return res.status(400).json({ erro: 'Status inválido.' });
  }

  const { rows } = await pool.query(
    'UPDATE pedidos SET status = $1, atualizado_em = now() WHERE id = $2 RETURNING *',
    [status, req.params.id]
  );

  if (rows.length === 0) {
    return res.status(404).json({ erro: 'Pedido não encontrado.' });
  }

  res.json(rows[0]);
});

router.delete('/:id', async (req, res) => {
  try {
    const { rowCount } = await pool.query('DELETE FROM pedidos WHERE id = $1', [req.params.id]);
    if (rowCount === 0) {
      return res.status(404).json({ erro: 'Pedido não encontrado.' });
    }
    return res.status(204).send();
  } catch (err) {
    if (err.code === '23503') {
      return res.status(400).json({
        erro: 'Este pedido tem uma avaliação de produto associada, então não pode ser excluído. Você pode marcá-lo como "Cancelado" em vez disso.',
      });
    }
    throw err;
  }
});

module.exports = router;
