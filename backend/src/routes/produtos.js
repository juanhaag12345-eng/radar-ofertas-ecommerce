const { Router } = require('express');
const pool = require('../db');

const router = Router();

// Imagem de capa: sempre prioriza a foto da unidade avulsa; se não tiver, prioriza a foto da
// caixa fechada; se também não tiver, usa a foto do conjunto.
const IMAGEM_CAPA_SQL = `(SELECT url FROM produto_imagens
       WHERE produto_imagens.produto_id = produtos.id
       ORDER BY
         CASE produto_imagens.tipo WHEN 'unidade' THEN 0 WHEN 'caixa' THEN 1 ELSE 2 END,
         principal DESC, ordem ASC
       LIMIT 1) AS imagem_capa`;

router.get('/', async (req, res) => {
  const { categoria_id, excluir_id, busca, limite, em_oferta } = req.query;
  const params = ['ativo'];
  let query = `SELECT produtos.*,
      ${IMAGEM_CAPA_SQL}
    FROM produtos WHERE status = $1`;

  if (categoria_id) {
    params.push(categoria_id);
    query += ` AND categoria_id = $${params.length}`;
  }

  if (em_oferta === 'true') {
    query += ' AND em_oferta = true';
  }

  if (excluir_id) {
    params.push(excluir_id);
    query += ` AND id != $${params.length}`;
  }

  if (busca) {
    params.push(`%${busca}%`);
    query += ` AND nome ILIKE $${params.length}`;
    query += ' ORDER BY nome';
  }

  if (limite) {
    params.push(Number(limite));
    query += ` LIMIT $${params.length}`;
  }

  const { rows } = await pool.query(query, params);
  res.json(rows);
});

router.get('/:id', async (req, res) => {
  const { rows } = await pool.query(
    `SELECT produtos.*, categorias.nome AS categoria_nome
     FROM produtos
     JOIN categorias ON categorias.id = produtos.categoria_id
     WHERE produtos.id = $1`,
    [req.params.id]
  );

  if (rows.length === 0) {
    return res.status(404).json({ erro: 'Produto não encontrado' });
  }

  const imagens = await pool.query(
    'SELECT * FROM produto_imagens WHERE produto_id = $1 ORDER BY ordem',
    [req.params.id]
  );

  const descontos = await pool.query(
    'SELECT * FROM produto_descontos_quantidade WHERE produto_id = $1 ORDER BY quantidade_minima',
    [req.params.id]
  );

  res.json({ ...rows[0], imagens: imagens.rows, descontos: descontos.rows });
});

router.get('/:id/avaliacoes', async (req, res) => {
  const { rows } = await pool.query(
    `SELECT avaliacoes.id, avaliacoes.nota, avaliacoes.comentario, avaliacoes.criado_em, usuarios.nome AS usuario_nome
     FROM avaliacoes
     JOIN usuarios ON usuarios.id = avaliacoes.usuario_id
     WHERE avaliacoes.produto_id = $1
     ORDER BY avaliacoes.criado_em DESC`,
    [req.params.id]
  );

  res.json(rows);
});

module.exports = router;
