const { Router } = require('express');
const pool = require('../../db');
const autenticarAdmin = require('../../middlewares/autenticarAdmin');

const router = Router();
router.use(autenticarAdmin);

const PERIODOS_DIAS = { hoje: 1, '7d': 7, '30d': 30, '90d': 90 };

// O servidor (Node e Postgres) roda em UTC, mas o negocio e no horario de Brasilia
// (America/Sao_Paulo, UTC-3 o ano todo -- o Brasil nao tem mais horario de verao desde 2019).
// Sem isso, "hoje" vira 3h adiantado em relacao ao calendario real do Brasil: a virada de
// dia acontece as 21h (horario de Brasilia) em vez de meia-noite, zerando o filtro "Hoje"
// enquanto ainda e noite no Brasil.
function dataBrasilHojeYMD() {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit',
  });
  return fmt.format(new Date()); // 'YYYY-MM-DD' no horario de Brasilia
}

function inicioDiaBrasil(dataYMD) {
  // Meia-noite de `dataYMD` no horario de Brasilia, como instante UTC correto (meia-noite
  // em Brasilia == 03:00 UTC, ja que Brasilia e sempre UTC-3).
  const [ano, mes, dia] = dataYMD.split('-').map(Number);
  return new Date(Date.UTC(ano, mes - 1, dia, 3, 0, 0, 0));
}

router.get('/', async (req, res) => {
  const periodoQuery = req.query.periodo && PERIODOS_DIAS[req.query.periodo] ? req.query.periodo : '30d';
  const dias = PERIODOS_DIAS[periodoQuery];
  const hojeBrasil = dataBrasilHojeYMD();
  const dataInicioPeriodo = periodoQuery === 'hoje'
    ? inicioDiaBrasil(hojeBrasil)
    : new Date(Date.now() - dias * 24 * 60 * 60 * 1000);

  const totalContas = await pool.query('SELECT COUNT(*)::int AS total FROM usuarios');

  const contasNovas = await pool.query(
    'SELECT COUNT(*)::int AS total FROM usuarios WHERE criado_em >= $1',
    [dataInicioPeriodo]
  );

  const visitasPorDia = await pool.query(
    `SELECT dia::date AS dia, COUNT(DISTINCT eventos_analytics.sessao_id)::int AS visitas
     FROM generate_series($2::date - (($1::int) - 1 || ' days')::interval, $2::date, INTERVAL '1 day') AS dia
     LEFT JOIN eventos_analytics
       ON (eventos_analytics.criado_em AT TIME ZONE 'UTC' AT TIME ZONE 'America/Sao_Paulo')::date = dia
       AND eventos_analytics.tipo = 'pageview'
     GROUP BY dia ORDER BY dia`,
    [dias, hojeBrasil]
  );

  const visitasTotais = await pool.query(
    "SELECT COUNT(DISTINCT sessao_id)::int AS total FROM eventos_analytics WHERE tipo = 'pageview' AND criado_em >= $1",
    [dataInicioPeriodo]
  );

  const funil = await pool.query(
    `SELECT
       COUNT(DISTINCT sessao_id) FILTER (WHERE tipo = 'pageview')::int AS visitantes,
       COUNT(DISTINCT sessao_id) FILTER (WHERE tipo = 'view_produto')::int AS viram_produto,
       COUNT(DISTINCT sessao_id) FILTER (WHERE tipo = 'calculou_frete')::int AS calcularam_frete,
       COUNT(DISTINCT sessao_id) FILTER (WHERE tipo = 'pageview' AND pagina = '/checkout/pagamento')::int AS chegaram_pagamento,
       COUNT(DISTINCT sessao_id) FILTER (WHERE tipo = 'pedido_criado')::int AS finalizaram_compra
     FROM eventos_analytics
     WHERE criado_em >= $1`,
    [dataInicioPeriodo]
  );

  const paginasMaisVisitadas = await pool.query(
    `SELECT pagina, COUNT(*)::int AS visualizacoes, COUNT(DISTINCT sessao_id)::int AS visitantes_unicos
     FROM eventos_analytics
     WHERE tipo = 'pageview' AND criado_em >= $1 AND pagina IS NOT NULL
     GROUP BY pagina ORDER BY visualizacoes DESC LIMIT 8`,
    [dataInicioPeriodo]
  );

  const visitasPorDispositivo = await pool.query(
    `SELECT COALESCE(dispositivo, 'desconhecido') AS dispositivo, COUNT(DISTINCT sessao_id)::int AS visitantes
     FROM eventos_analytics
     WHERE tipo = 'pageview' AND criado_em >= $1
     GROUP BY dispositivo`,
    [dataInicioPeriodo]
  );

  const produtosMaisVisualizados = await pool.query(
    `SELECT ea.produto_id, produtos.nome,
       COUNT(*)::int AS visualizacoes,
       COUNT(DISTINCT ea.sessao_id)::int AS visitantes_unicos
     FROM eventos_analytics ea
     JOIN produtos ON produtos.id = ea.produto_id
     WHERE ea.tipo = 'view_produto' AND ea.criado_em >= $1
     GROUP BY ea.produto_id, produtos.nome
     ORDER BY visualizacoes DESC LIMIT 8`,
    [dataInicioPeriodo]
  );

  const produtosMelhorConversao = await pool.query(
    `WITH visualizacoes AS (
       SELECT produto_id, COUNT(*)::int AS total_visualizacoes
       FROM eventos_analytics
       WHERE tipo = 'view_produto' AND criado_em >= $1
       GROUP BY produto_id
     ),
     vendas AS (
       SELECT ip.produto_id,
         SUM(ip.quantidade)::int AS unidades_vendidas,
         COUNT(DISTINCT ip.pedido_id)::int AS pedidos
       FROM itens_pedido ip
       JOIN pedidos p ON p.id = ip.pedido_id
       WHERE p.status != 'cancelado' AND p.criado_em >= $1
       GROUP BY ip.produto_id
     )
     SELECT v.produto_id, produtos.nome, v.total_visualizacoes,
       COALESCE(vd.pedidos, 0) AS pedidos,
       COALESCE(vd.unidades_vendidas, 0) AS unidades_vendidas,
       ROUND((COALESCE(vd.pedidos, 0)::numeric / v.total_visualizacoes) * 100, 2) AS taxa_conversao_percentual
     FROM visualizacoes v
     JOIN produtos ON produtos.id = v.produto_id
     LEFT JOIN vendas vd ON vd.produto_id = v.produto_id
     WHERE v.total_visualizacoes >= 5
     ORDER BY taxa_conversao_percentual DESC
     LIMIT 8`,
    [dataInicioPeriodo]
  );

  const pedidosValidos = await pool.query(
    "SELECT COUNT(*)::int AS total FROM pedidos WHERE status != 'cancelado' AND criado_em >= $1",
    [dataInicioPeriodo]
  );

  const visitasTotaisNum = visitasTotais.rows[0].total;
  const pedidosValidosNum = pedidosValidos.rows[0].total;
  const taxaConversaoGeral = visitasTotaisNum > 0 ? (pedidosValidosNum / visitasTotaisNum) * 100 : 0;

  res.json({
    periodo: periodoQuery,
    contas: {
      total: totalContas.rows[0].total,
      novasNoPeriodo: contasNovas.rows[0].total,
    },
    visitas: {
      totalNoPeriodo: visitasTotaisNum,
      porDia: visitasPorDia.rows.map((r) => ({ dia: r.dia, visitas: r.visitas })),
      porDispositivo: visitasPorDispositivo.rows,
      paginasMaisVisitadas: paginasMaisVisitadas.rows,
    },
    produtosMaisVisualizados: produtosMaisVisualizados.rows.map((r) => ({
      produtoId: r.produto_id,
      nome: r.nome,
      visualizacoes: r.visualizacoes,
      visitantesUnicos: r.visitantes_unicos,
    })),
    produtosMelhorConversao: produtosMelhorConversao.rows.map((r) => ({
      produtoId: r.produto_id,
      nome: r.nome,
      visualizacoes: r.total_visualizacoes,
      pedidos: r.pedidos,
      unidadesVendidas: r.unidades_vendidas,
      taxaConversaoPercentual: Number(r.taxa_conversao_percentual),
    })),
    conversaoGeral: {
      pedidosNoPeriodo: pedidosValidosNum,
      taxaConversaoPercentual: taxaConversaoGeral,
    },
    funil: {
      visitantes: funil.rows[0].visitantes,
      viramProduto: funil.rows[0].viram_produto,
      calcularamFrete: funil.rows[0].calcularam_frete,
      chegaramPagamento: funil.rows[0].chegaram_pagamento,
      finalizaramCompra: funil.rows[0].finalizaram_compra,
    },
  });
});

router.get('/contas', async (req, res) => {
  const busca = (req.query.busca || '').trim();
  const pagina = Math.max(1, parseInt(req.query.pagina, 10) || 1);
  const tamanhoPagina = 20;
  const offset = (pagina - 1) * tamanhoPagina;

  const filtro = busca ? 'WHERE usuarios.nome ILIKE $1 OR usuarios.email ILIKE $1' : '';
  const paramsBase = busca ? [`%${busca}%`] : [];

  const total = await pool.query(
    `SELECT COUNT(*)::int AS total FROM usuarios ${filtro}`,
    paramsBase
  );

  const contas = await pool.query(
    `SELECT usuarios.id, usuarios.nome, usuarios.email, usuarios.telefone, usuarios.criado_em,
       COUNT(pedidos.id) FILTER (WHERE pedidos.status != 'cancelado')::int AS total_pedidos,
       COALESCE(SUM(pedidos.valor_total) FILTER (WHERE pedidos.status != 'cancelado'), 0) AS total_gasto
     FROM usuarios
     LEFT JOIN pedidos ON pedidos.usuario_id = usuarios.id
     ${filtro}
     GROUP BY usuarios.id
     ORDER BY usuarios.criado_em DESC
     LIMIT $${paramsBase.length + 1} OFFSET $${paramsBase.length + 2}`,
    [...paramsBase, tamanhoPagina, offset]
  );

  res.json({
    contas: contas.rows.map((c) => ({
      id: c.id,
      nome: c.nome,
      email: c.email,
      telefone: c.telefone,
      criadoEm: c.criado_em,
      totalPedidos: c.total_pedidos,
      totalGasto: Number(c.total_gasto),
    })),
    total: total.rows[0].total,
    paginaAtual: pagina,
    totalPaginas: Math.max(1, Math.ceil(total.rows[0].total / tamanhoPagina)),
  });
});

module.exports = router;
