const { Router } = require('express');
const pool = require('../db');
const autenticar = require('../middlewares/auth');

const router = Router();

router.use(autenticar);

router.get('/', async (req, res) => {
  const { rows } = await pool.query(
    'SELECT * FROM enderecos WHERE usuario_id = $1 ORDER BY padrao DESC',
    [req.usuarioId]
  );
  res.json(rows);
});

router.post('/', async (req, res) => {
  const { apelido, cep, rua, numero, complemento, bairro, cidade, estado, padrao } = req.body;

  if (!cep || !rua || !numero || !bairro || !cidade || !estado) {
    return res.status(400).json({ erro: 'Preencha todos os campos obrigatórios do endereço.' });
  }

  if (padrao) {
    await pool.query('UPDATE enderecos SET padrao = false WHERE usuario_id = $1', [req.usuarioId]);
  }

  const { rows } = await pool.query(
    `INSERT INTO enderecos (usuario_id, apelido, cep, rua, numero, complemento, bairro, cidade, estado, padrao)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING *`,
    [req.usuarioId, apelido || null, cep, rua, numero, complemento || null, bairro, cidade, estado, !!padrao]
  );

  res.status(201).json(rows[0]);
});

module.exports = router;
