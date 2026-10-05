const { Router } = require('express');
const pool = require('../../db');
const autenticarAdmin = require('../../middlewares/autenticarAdmin');
 
const router = Router();
router.use(autenticarAdmin);
 
const PERIODOS_DIAS = { '7d': 7, '30d': 30, '90d': 90 };
 
router.get('/', async (req, res) => {
  const dias = PERIODOS_DIAS[req.query.periodo] || 30;
  const dataInicioPeriodo = new Date(Date.now() - dias * 24 * 60 * 60 * 1000);
 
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

const emailsPromocionaisTotal = await pool.query(
  'SELECT COUNT(*)::int AS total FROM usuarios WHERE aceita_promocoes = true'
);

const emailsPromocionaisLista = await pool.query(
  `SELECT nome, email, telefone, conta_convidado, criado_em FROM usuarios
   WHERE aceita_promocoes = true ORDER BY criado_em DESC LIMIT 50`
);
 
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
 
  const financeiroProdutos = await pool.query(
    `SELECT
       COALESCE(SUM(ip.subtotal_item), 0) AS receita_produtos,
       COALESCE(SUM(ip.preco_custo_unitario * ip.quantidade), 0) AS custo_produtos,
       COALESCE(SUM(CASE WHEN ip.preco_custo_unitario IS NULL THEN ip.quantidade ELSE 0 END), 0)::int AS unidades_sem_custo,
       COALESCE(SUM(ip.quantidade), 0)::int AS unidades_vendidas
     FROM itens_pedido ip
     JOIN pedidos p ON p.id = ip.pedido_id
     WHERE p.status != 'cancelado' AND p.criado_em >= $1`,
    [dataInicioPeriodo]
  );
 
  const financeiroPedidos = await pool.query(
    `SELECT
       COALESCE(SUM(valor_frete), 0) AS total_frete,
       COALESCE(SUM(valor_desconto), 0) AS total_desconto,
       COUNT(*)::int AS total_pedidos
     FROM pedidos
     WHERE status != 'cancelado' AND criado_em >= $1`,
    [dataInicioPeriodo]
  );
 
  const receitaProdutos = Number(financeiroProdutos.rows[0].receita_produtos);
  const custoProdutos = Number(financeiroProdutos.rows[0].custo_produtos);
  const totalFrete = Number(financeiroPedidos.rows[0].total_frete);
  const totalDesconto = Number(financeiroPedidos.rows[0].total_desconto);
  const lucroBruto = receitaProdutos - custoProdutos - totalFrete;
  const margemPercentual = receitaProdutos > 0 ? (lucroBruto / receitaProdutos) * 100 : 0;
 
  const maisVendidos = await pool.query(
    `SELECT ip.produto_id, produtos.nome,
       SUM(ip.quantidade)::int AS unidades_vendidas,
       COALESCE(SUM(ip.subtotal_item), 0) AS receita_gerada
     FROM itens_pedido ip
     JOIN pedidos p ON p.id = ip.pedido_id
     JOIN produtos ON produtos.id = ip.produto_id
     WHERE p.status != 'cancelado' AND p.criado_em >= $1
     GROUP BY ip.produto_id, produtos.nome
     ORDER BY unidades_vendidas DESC
     LIMIT 8`,
    [dataInicioPeriodo]
  );
 
  const produtosEmOferta = await pool.query(
    "SELECT id, nome FROM produtos WHERE em_oferta = true AND status = 'ativo' LIMIT 10"
  );
 
  const impactoOfertas = [];
  for (const produto of produtosEmOferta.rows) {
    const historico = await pool.query(
      'SELECT alterado_em FROM produto_oferta_historico WHERE produto_id = $1 AND em_oferta = true ORDER BY alterado_em DESC LIMIT 1',
      [produto.id]
    );
    if (historico.rows.length === 0) continue;
 
    const dataOferta = historico.rows[0].alterado_em;
    const diasDecorridos = Math.floor((Date.now() - new Date(dataOferta).getTime()) / 86400000);
    const janela = Math.min(7, Math.max(1, diasDecorridos || 1));
 
    const vendas = await pool.query(
      `SELECT
         COALESCE(SUM(CASE WHEN p.criado_em >= $2::timestamptz - ($3 || ' days')::interval AND p.criado_em < $2 THEN ip.quantidade ELSE 0 END), 0)::int AS unidades_antes,
         COALESCE(SUM(CASE WHEN p.criado_em >= $2 AND p.criado_em < $2::timestamptz + ($3 || ' days')::interval THEN ip.quantidade ELSE 0 END), 0)::int AS unidades_depois
       FROM itens_pedido ip
       JOIN pedidos p ON p.id = ip.pedido_id
       WHERE ip.produto_id = $1 AND p.status != 'cancelado'`,
      [produto.id, dataOferta, janela]
    );
 
    const unidadesAntes = vendas.rows[0].unidades_antes;
    const unidadesDepois = vendas.rows[0].unidades_depois;
    let variacaoPercentual = null;
    if (unidadesAntes > 0) {
      variacaoPercentual = ((unidadesDepois - unidadesAntes) / unidadesAntes) * 100;
    } else if (unidadesDepois > 0) {
      variacaoPercentual = 100;
    }
 
    impactoOfertas.push({
      produtoId: produto.id,
      nome: produto.nome,
      dataEmOferta: dataOferta,
      janelaDias: janela,
      unidadesAntes,
      unidadesDepois,
      variacaoPercentual,
    });
  }
 
  res.json({
  emailsPromocionais: {
    total: emailsPromocionaisTotal.rows[0].total,
    lista: emailsPromocionaisLista.rows.map((r) => ({
      nome: r.nome,
      email: r.email,
      telefone: r.telefone,
      origem: r.conta_convidado ? 'checkout_convidado' : 'cadastro',
      criadoEm: r.criado_em,
    })),
  },
    vendasHoje: Number(vendasHoje.rows[0].total),
    pedidosHoje: vendasHoje.rows[0].pedidos,
    pedidosPendentes: pedidosPendentes.rows[0].total,
    ticketMedio: Number(ticketMedio.rows[0].media),
    produtosAtivos: produtosAtivos.rows[0].total,
    estoqueBaixo: estoqueBaixo.rows,
    vendasSemana: vendasSemana.rows.map((r) => ({ dia: r.dia, total: Number(r.total) })),
    pedidosRecentes: pedidosRecentes.rows,
    periodo: req.query.periodo && PERIODOS_DIAS[req.query.periodo] ? req.query.periodo : '30d',
    financeiro: {
      receitaProdutos,
      custoProdutos,
      totalTaxasEnvio: totalFrete,
      totalDescontos: totalDesconto,
      lucroBruto,
      margemPercentual,
      unidadesVendidas: financeiroProdutos.rows[0].unidades_vendidas,
      unidadesSemCusto: financeiroProdutos.rows[0].unidades_sem_custo,
    },
    maisVendidos: maisVendidos.rows.map((r) => ({
      produtoId: r.produto_id,
      nome: r.nome,
      unidadesVendidas: r.unidades_vendidas,
      receitaGerada: Number(r.receita_gerada),
    })),
    impactoOfertas,
  });
});
 
module.exports = router;
 
