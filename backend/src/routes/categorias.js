const { Router } = require('express');
const pool = require('../db');

const router = Router();

router.get('/', async (req, res) => {
  const { rows } = await pool.query(
    "SELECT * FROM categorias WHERE status = 'ativa' ORDER BY ordem_exibicao"
  );
  res.json(rows);
});

module.exports = router;
