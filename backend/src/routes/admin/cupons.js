const { Router } = require('express');
const pool = require('../../db');
const autenticarAdmin = require('../../middlewares/autenticarAdmin');

const router = Router();
router.use(autenticarAdmin);

router.get('/', async (req, res) => {
  const { rows } = await pool.query('SELECT * FROM cupons ORDER BY data_validade DESC');
  res.json(rows);
});

router.post('/', async (req, res) => {
  const {
    codigo, tipo, valor, valor_minimo_pedido,
    data_inicio, data_validade, limite_uso_total, limite_uso_por_cliente, status, mostrar_home,
  } = req.body;

  if (!codigo || !tipo || valor == null || !data_inicio || !data_validade) {
    return res.status(400).json({ erro: 'Código, tipo, valor e datas são obrigatórios.' });
  }

  const { rows } = await pool.query(
    `INSERT INTO cupons (
      codigo, tipo, valor, valor_minimo_pedido, data_inicio, data_validade,
      limite_uso_total, limite_uso_por_cliente, status, mostrar_home
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
    [
      codigo.toUpperCase(), tipo, valor, valor_minimo_pedido || null,
      data_inicio, data_validade, limite_uso_total || null, limite_uso_por_cliente || null,
      status || 'ativo', !!mostrar_home,
    ]
  );

  res.status(201).json(rows[0]);
});

router.put('/:id', async (req, res) => {
  const {
    codigo, tipo, valor, valor_minimo_pedido,
    data_inicio, data_validade, limite_uso_total, limite_uso_por_cliente, status, mostrar_home,
  } = req.body;

  const { rows } = await pool.query(
    `UPDATE cupons SET
      codigo = $1, tipo = $2, valor = $3, valor_minimo_pedido = $4,
      data_inicio = $5, data_validade = $6, limite_uso_total = $7,
      limite_uso_por_cliente = $8, status = $9, mostrar_home = $10
    WHERE id = $11 RETURNING *`,
    [
      codigo.toUpperCase(), tipo, valor, valor_minimo_pedido || null,
      data_inicio, data_validade, limite_uso_total || null, limite_uso_por_cliente || null,
      status, !!mostrar_home, req.params.id,
    ]
  );

  if (rows.length === 0) {
    return res.status(404).json({ erro: 'Cupom não encontrado.' });
  }

  res.json(rows[0]);
});

module.exports = router;
