const { Router } = require('express');
const pool = require('../db');
const autenticar = require('../middlewares/auth');

const router = Router();
router.use(autenticar);

router.get('/', async (req, res) => {
  const { rows } = await pool.query(
    `SELECT pedidos.*,
      (SELECT COUNT(*) FROM itens_pedido WHERE itens_pedido.pedido_id = pedidos.id)::int AS total_itens
     FROM pedidos
     WHERE usuario_id = $1
     ORDER BY criado_em DESC`,
    [req.usuarioId]
  );
  res.json(rows);
});

router.get('/:id', async (req, res) => {
  const { rows } = await pool.query(
    'SELECT * FROM pedidos WHERE id = $1 AND usuario_id = $2',
    [req.params.id, req.usuarioId]
  );

  if (rows.length === 0) {
    return res.status(404).json({ erro: 'Pedido não encontrado.' });
  }

  const itens = await pool.query(
    `SELECT itens_pedido.produto_id, itens_pedido.quantidade, itens_pedido.preco_unitario, itens_pedido.subtotal_item,
      CASE
        WHEN itens_pedido.tipo_venda = 'unidade' AND produtos.nome_unidade_avulsa IS NOT NULL AND produtos.nome_unidade_avulsa <> ''
          THEN produtos.nome_unidade_avulsa
        WHEN itens_pedido.tipo_venda = 'conjunto' AND produtos.nome_conjunto IS NOT NULL AND produtos.nome_conjunto <> ''
          THEN produtos.nome_conjunto
        WHEN itens_pedido.tipo_venda = 'caixa_fechada' AND produtos.nome_caixa IS NOT NULL AND produtos.nome_caixa <> ''
          THEN produtos.nome_caixa
        ELSE produtos.nome
      END AS produto_nome,
      (SELECT url FROM produto_imagens
        WHERE produto_imagens.produto_id = produtos.id
        ORDER BY
          CASE produto_imagens.tipo WHEN 'unidade' THEN 0 WHEN 'caixa' THEN 1 ELSE 2 END,
          principal DESC, ordem ASC
        LIMIT 1) AS produto_imagem
     FROM itens_pedido
     JOIN produtos ON produtos.id = itens_pedido.produto_id
     WHERE pedido_id = $1`,
    [req.params.id]
  );

  const endereco = await pool.query('SELECT * FROM enderecos WHERE id = $1', [rows[0].endereco_entrega_id]);

  res.json({ ...rows[0], itens: itens.rows, endereco: endereco.rows[0] });
});

module.exports = router;
