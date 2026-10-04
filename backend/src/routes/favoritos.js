const { Router } = require('express');
const pool = require('../db');
const autenticar = require('../middlewares/auth');

const router = Router();
router.use(autenticar);

router.get('/', async (req, res) => {
  const { rows } = await pool.query(
    `SELECT favoritos.id AS favorito_id, produtos.*,
       (SELECT url FROM produto_imagens
        WHERE produto_imagens.produto_id = produtos.id AND produto_imagens.tipo = 'caixa'
        ORDER BY principal DESC, ordem ASC LIMIT 1) AS imagem_capa
     FROM favoritos
     JOIN produtos ON produtos.id = favoritos.produto_id
     WHERE favoritos.usuario_id = $1
     ORDER BY favoritos.criado_em DESC`,
    [req.usuarioId]
  );
  res.json(rows);
});

router.get('/:produtoId', async (req, res) => {
  const { rows } = await pool.query(
    'SELECT id FROM favoritos WHERE usuario_id = $1 AND produto_id = $2',
    [req.usuarioId, req.params.produtoId]
  );
  res.json({ favoritado: rows.length > 0 });
});

router.post('/', async (req, res) => {
  const { produtoId } = req.body;

  if (!produtoId) {
    return res.status(400).json({ erro: 'Informe o produto.' });
  }

  const { rows } = await pool.query(
    `INSERT INTO favoritos (usuario_id, produto_id) VALUES ($1, $2)
     ON CONFLICT (usuario_id, produto_id) DO NOTHING RETURNING *`,
    [req.usuarioId, produtoId]
  );

  res.status(201).json({ favoritado: true, id: rows[0]?.id });
});

router.delete('/:produtoId', async (req, res) => {
  await pool.query('DELETE FROM favoritos WHERE usuario_id = $1 AND produto_id = $2', [
    req.usuarioId,
    req.params.produtoId,
  ]);
  res.status(204).send();
});

module.exports = router;
