const { Router } = require('express');
const pool = require('../../db');
const autenticarAdmin = require('../../middlewares/autenticarAdmin');

const router = Router();
router.use(autenticarAdmin);

router.get('/', async (req, res) => {
  const { rows } = await pool.query('SELECT * FROM config_loja LIMIT 1');
  res.json(rows[0] || null);
});

router.put('/', async (req, res) => {
  const { margem_minima, margem_padrao, margem_ideal } = req.body;

  const { rows: existentes } = await pool.query('SELECT id FROM config_loja LIMIT 1');

  if (existentes.length === 0) {
    const { rows } = await pool.query(
      'INSERT INTO config_loja (margem_minima, margem_padrao, margem_ideal) VALUES ($1,$2,$3) RETURNING *',
      [margem_minima, margem_padrao, margem_ideal]
    );
    return res.json(rows[0]);
  }

  const { rows } = await pool.query(
    'UPDATE config_loja SET margem_minima = $1, margem_padrao = $2, margem_ideal = $3 WHERE id = $4 RETURNING *',
    [margem_minima, margem_padrao, margem_ideal, existentes[0].id]
  );
  res.json(rows[0]);
});

module.exports = router;
