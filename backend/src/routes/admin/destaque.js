const { Router } = require('express');
const pool = require('../../db');
const autenticarAdmin = require('../../middlewares/autenticarAdmin');

const router = Router();
router.use(autenticarAdmin);

// Última promoção em destaque cadastrada (ativa ou não), pro painel mostrar o status atual.
router.get('/', async (req, res) => {
  const { rows } = await pool.query(
    `SELECT destaque_promocao.*, produtos.nome AS produto_nome
     FROM destaque_promocao
     JOIN produtos ON produtos.id = destaque_promocao.produto_id
     ORDER BY destaque_promocao.id DESC
     LIMIT 1`
  );

  res.json(rows[0] || null);
});

// Ativa uma nova promoção em destaque. Desativa automaticamente qualquer uma que já
// estivesse ativa -- só existe uma por vez.
router.post('/', async (req, res) => {
  const { produto_id, duracao_horas } = req.body;

  if (!produto_id) {
    return res.status(400).json({ erro: 'Selecione um produto.' });
  }

  const horas = Number(duracao_horas);
  if (!horas || horas <= 0) {
    return res.status(400).json({ erro: 'Informe uma duração válida, em horas.' });
  }

  const produto = await pool.query('SELECT id FROM produtos WHERE id = $1', [produto_id]);
  if (produto.rows.length === 0) {
    return res.status(404).json({ erro: 'Produto não encontrado.' });
  }

  await pool.query('UPDATE destaque_promocao SET ativo = false WHERE ativo = true');

  const { rows } = await pool.query(
    `INSERT INTO destaque_promocao (produto_id, ativo, termina_em)
     VALUES ($1, true, now() + ($2 || ' hours')::interval)
     RETURNING *`,
    [produto_id, horas]
  );

  res.json(rows[0]);
});

// Encerra a promoção em destaque ativa antes do tempo, se o admin quiser.
router.put('/desativar', async (req, res) => {
  await pool.query('UPDATE destaque_promocao SET ativo = false WHERE ativo = true');
  res.json({ ok: true });
});

module.exports = router;
