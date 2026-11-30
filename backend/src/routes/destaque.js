const { Router } = require('express');
const pool = require('../db');

const router = Router();

// Imagem de capa: mesma regra usada em /produtos (prioriza unidade avulsa, depois caixa
// fechada, depois conjunto).
const IMAGEM_CAPA_SQL = `(SELECT url FROM produto_imagens
       WHERE produto_imagens.produto_id = produtos.id
       ORDER BY
         CASE produto_imagens.tipo WHEN 'unidade' THEN 0 WHEN 'caixa' THEN 1 ELSE 2 END,
         principal DESC, ordem ASC
       LIMIT 1) AS imagem_capa`;

// Promoção em destaque ativa agora, se houver, pro popup do site. Retorna todas as colunas
// do produto (mesma forma que /produtos) pra que o front calcule o preço com as mesmas
// regras usadas no card de catálogo.
router.get('/', async (req, res) => {
  const { rows } = await pool.query(
    `SELECT destaque_promocao.id AS destaque_id, destaque_promocao.termina_em,
            produtos.*, ${IMAGEM_CAPA_SQL}
     FROM destaque_promocao
     JOIN produtos ON produtos.id = destaque_promocao.produto_id
     WHERE destaque_promocao.ativo = true
       AND destaque_promocao.termina_em > now()
       AND produtos.status = 'ativo'
     ORDER BY destaque_promocao.id DESC
     LIMIT 1`
  );

  res.json(rows[0] || null);
});

module.exports = router;
