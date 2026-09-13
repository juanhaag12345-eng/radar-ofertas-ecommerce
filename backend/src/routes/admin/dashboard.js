const { Router } = require('express');
const pool = require('../../db');
const autenticarAdmin = require('../../middlewares/autenticarAdmin');

const router = Router();
router.use(autenticarAdmin);

router.get('/', async (req, res) => {
  const vendasHoje = await pool.query(
    `SELECT COALESCE(SUM(valor_total), 0) AS total, COUNT(*)::int AS pedidos
     FROM pedidos WHERE status != 'cancelado' AND criado_em::date = CURRENT_DATE`
  );

  const pedidosPendentes = await pool.query(
    "SELECT COUNT(*)::int AS total FROM pedidos WHERE status = 'pagamento_pendente'"
  );

  const ticketMedio = await pool.query(
    "SELECT COALESCE(AVG(valor_total), 0) AS media FROM pedidos WHERE status != 'cancelado'"
  );

  const produtosAtivos = await pool.query("SELECT COUNT(*)::int AS total FROM produtos WHERE status = 'ativo'");

  const estoqueBaixo = await pool.query(
    `SELECT id, nome, estoque_atual FROM produtos
     WHERE status = 'ativo' AND estoque_atual <= estoque_minimo_alerta
     ORDER BY estoque_atual ASC LIMIT 5`
  );

  const vendasSemana = await pool.query(`
    SELECT dia::date AS dia, COALESCE(SUM(valor_total), 0) AS total
    FROM generate_series(CURRENT_DATE - INTERVAL '6 days', CURRENT_DATE, INTERVAL '1 day') AS dia
    LEFT JOIN pedidos ON pedidos.criado_em::date = dia AND pedidos.status != 'cancelado'
    GROUP BY dia ORDER BY dia
  `);

  const pedidosRecentes = await pool.query(`
    SELECT pedidos.id, pedidos.numero, pedidos.valor_total, pedidos.status, pedidos.criado_em,
      usuarios.nome AS cliente_nome, usuarios.telefone AS cliente_telefone
    FROM pedidos
    JOIN usuarios ON usuarios.id = pedidos.usuario_id
    ORDER BY pedidos.criado_em DESC LIMIT 5
  `);

  res.json({
    vendasHoje: Number(vendasHoje.rows[0].total),
    pedidosHoje: vendasHoje.rows[0].pedidos,
    pedidosPendentes: pedidosPendentes.rows[0].total,
    ticketMedio: Number(ticketMedio.rows[0].media),
    produtosAtivos: produtosAtivos.rows[0].total,
    estoqueBaixo: estoqueBaixo.rows,
    vendasSemana: vendasSemana.rows.map((r) => ({ dia: r.dia, total: Number(r.total) })),
    pedidosRecentes: pedidosRecentes.rows,
  });
});

module.exports = router;
