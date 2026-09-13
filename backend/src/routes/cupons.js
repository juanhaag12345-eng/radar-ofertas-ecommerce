const { Router } = require('express');
const pool = require('../db');

const router = Router();

router.get('/destaque', async (req, res) => {
  const hoje = new Date().toISOString().slice(0, 10);
  const { rows } = await pool.query(
    `SELECT * FROM cupons
     WHERE mostrar_home = true AND status = 'ativo' AND $1 BETWEEN data_inicio AND data_validade
     ORDER BY data_validade ASC LIMIT 1`,
    [hoje]
  );

  res.json(rows[0] || null);
});

router.post('/validar', async (req, res) => {
  const { codigo, subtotal } = req.body;

  if (!codigo) {
    return res.status(400).json({ erro: 'Informe o código do cupom.' });
  }

  const { rows } = await pool.query('SELECT * FROM cupons WHERE codigo = $1', [codigo.toUpperCase()]);
  const cupom = rows[0];

  if (!cupom) {
    return res.status(404).json({ erro: 'Cupom não encontrado.' });
  }

  const hoje = new Date().toISOString().slice(0, 10);

  if (cupom.status !== 'ativo' || hoje < cupom.data_inicio || hoje > cupom.data_validade) {
    return res.status(400).json({ erro: 'Este cupom não está mais válido.' });
  }

  if (cupom.limite_uso_total != null && cupom.usos_atuais >= cupom.limite_uso_total) {
    return res.status(400).json({ erro: 'Este cupom atingiu o limite de usos.' });
  }

  if (cupom.valor_minimo_pedido != null && Number(subtotal) < Number(cupom.valor_minimo_pedido)) {
    return res.status(400).json({
      erro: `Este cupom exige um pedido mínimo de R$ ${Number(cupom.valor_minimo_pedido).toFixed(2)}.`,
    });
  }

  let desconto = 0;
  if (cupom.tipo === 'percentual') {
    desconto = (Number(subtotal) * Number(cupom.valor)) / 100;
  } else if (cupom.tipo === 'valor_fixo') {
    desconto = Number(cupom.valor);
  }

  res.json({
    codigo: cupom.codigo,
    tipo: cupom.tipo,
    desconto: Math.min(desconto, Number(subtotal)),
    frete_gratis: cupom.tipo === 'frete_gratis',
  });
});

module.exports = router;
