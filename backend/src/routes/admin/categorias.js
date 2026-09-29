const { Router } = require('express');
const pool = require('../../db');
const autenticarAdmin = require('../../middlewares/autenticarAdmin');

const router = Router();
router.use(autenticarAdmin);

router.get('/', async (req, res) => {
  const { rows } = await pool.query(`
    SELECT categorias.*, COUNT(produtos.id)::int AS total_produtos
    FROM categorias
    LEFT JOIN produtos ON produtos.categoria_id = categorias.id
    GROUP BY categorias.id
    ORDER BY categorias.ordem_exibicao
  `);
  res.json(rows);
});

router.post('/', async (req, res) => {
  const { nome, icone, status, ordem_exibicao } = req.body;

  if (!nome) {
    return res.status(400).json({ erro: 'Nome da categoria é obrigatório.' });
  }

  const { rows } = await pool.query(
    `INSERT INTO categorias (nome, icone, status, ordem_exibicao)
     VALUES ($1, $2, $3, $4) RETURNING *`,
    [nome, icone || null, status || 'ativa', ordem_exibicao || 0]
  );
  res.status(201).json(rows[0]);
});

router.put('/:id', async (req, res) => {
  const { nome, icone, status, ordem_exibicao } = req.body;

  const { rows } = await pool.query(
    `UPDATE categorias SET nome = $1, icone = $2, status = $3, ordem_exibicao = $4
     WHERE id = $5 RETURNING *`,
    [nome, icone || null, status, ordem_exibicao || 0, req.params.id]
  );

  if (rows.length === 0) {
    return res.status(404).json({ erro: 'Categoria não encontrada.' });
  }

  res.json(rows[0]);
});

router.delete('/:id', async (req, res) => {
try {
const { rowCount } = await pool.query('DELETE FROM categorias WHERE id = $1', [req.params.id]);
if (rowCount === 0) {
return res.status(404).json({ erro: 'Categoria não encontrada.' });
}
return res.status(204).send();
} catch (err) {
if (err.code === '23503') {
const { rows } = await pool.query(
"UPDATE categorias SET status = 'pausada' WHERE id = $1 RETURNING *",
[req.params.id]
);
if (rows.length === 0) {
return res.status(404).json({ erro: 'Categoria não encontrada.' });
}
return res.json({
excluida: false,
pausada: true,
aviso: 'Esta categoria tem produtos cadastrados, então não pode ser excluída — ela foi pausada e não aparece mais na loja.',
categoria: rows[0],
});
}
throw err;
}
});

module.exports = router;
