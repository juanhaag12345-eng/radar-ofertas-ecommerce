const { Router } = require('express');
const pool = require('../../db');
const autenticarAdmin = require('../../middlewares/autenticarAdmin');
const melhorEnvio = require('../../services/melhorEnvio');

const router = Router();
router.use(autenticarAdmin);

// Imagem de capa: sempre prioriza a foto da unidade avulsa; se não tiver, prioriza a foto da
// caixa fechada; se também não tiver, usa a foto do conjunto.
const IMAGEM_CAPA_SQL = `(SELECT url FROM produto_imagens
        WHERE produto_imagens.produto_id = produtos.id
        ORDER BY
          CASE produto_imagens.tipo WHEN 'unidade' THEN 0 WHEN 'caixa' THEN 1 ELSE 2 END,
          principal DESC, ordem ASC
        LIMIT 1) AS imagem_capa`;

router.get('/', async (req, res) => {
  const { rows } = await pool.query(`
    SELECT produtos.*, categorias.nome AS categoria_nome,
      ${IMAGEM_CAPA_SQL}
    FROM produtos
    JOIN categorias ON categorias.id = produtos.categoria_id
    ORDER BY produtos.criado_em DESC
  `);
  res.json(rows);
});

router.get('/:id', async (req, res) => {
  const { rows } = await pool.query('SELECT * FROM produtos WHERE id = $1', [req.params.id]);
  if (rows.length === 0) {
    return res.status(404).json({ erro: 'Produto não encontrado.' });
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

// modo_venda (coluna legada) não é mais usado pra decidir nada no site -- quem manda agora são
// os 3 flags independentes abaixo. Mantemos a coluna preenchida com um valor coerente só por
// compatibilidade (ela continua NOT NULL no banco).
function modoVendaLegado(vendeUnidade, vendeCaixa) {
  if (vendeUnidade && vendeCaixa) return 'ambos';
  if (vendeCaixa) return 'caixa_fechada';
  return 'unidade';
}

function camposProduto(body) {
  const vendeUnidade = body.vende_unidade !== false;
  const vendeConjunto = !!body.vende_conjunto;
  const vendeCaixa = !!body.vende_caixa;
  return [
    body.categoria_id,
    body.nome,
    body.descricao || null,
    body.preco_original,
    body.preco_promocional || null,
    body.preco_custo || null,
    body.estoque_atual || 0,
    body.estoque_minimo_alerta || 0,
    body.status || 'ativo',
    !!body.em_oferta,
    body.peso_kg || 0.3,
    body.altura_cm || 10,
    body.largura_cm || 15,
    body.comprimento_cm || 20,
    !!body.frete_gratis_ativo,
    body.frete_gratis_valor_minimo || null,
    !!body.devolucao_gratis_ativo,
    body.devolucao_gratis_dias || null,
    !!body.garantia_ativo,
    body.garantia_dias || null,
    body.garantia_descricao || null,
    modoVendaLegado(vendeUnidade, vendeCaixa),
    body.unidades_por_caixa || null,
    body.caixa_peso_kg || null,
    body.caixa_altura_cm || null,
    body.caixa_largura_cm || null,
    body.caixa_comprimento_cm || null,
    body.caixa_peso_cheio_kg || null,
    body.preco_unidade_avulsa || null,
    body.nome_unidade_avulsa || null,
    vendeUnidade,
    vendeConjunto,
    vendeCaixa,
    body.quantidade_conjunto || null,
    body.desconto_conjunto_percentual || 0,
    body.nome_conjunto || null,
    body.desconto_caixa_percentual || 0,
    body.nome_caixa || null,
    body.preco_fixo_conjunto || null,
    body.preco_fixo_caixa || null,
  ];
}

router.post('/', async (req, res) => {
  const { nome, categoria_id, preco_original } = req.body;

  if (!nome || !categoria_id || !preco_original) {
    return res.status(400).json({ erro: 'Nome, categoria e preço original são obrigatórios.' });
  }

  if (req.body.vende_unidade === false && !req.body.vende_conjunto && !req.body.vende_caixa) {
    return res.status(400).json({ erro: 'Escolha pelo menos um modo de venda: unidade avulsa, conjunto ou caixa fechada.' });
  }

  const { rows } = await pool.query(
    `INSERT INTO produtos (
      categoria_id, nome, descricao, preco_original, preco_promocional, preco_custo,
      estoque_atual, estoque_minimo_alerta, status, em_oferta,
      peso_kg, altura_cm, largura_cm, comprimento_cm,
      frete_gratis_ativo, frete_gratis_valor_minimo,
      devolucao_gratis_ativo, devolucao_gratis_dias,
      garantia_ativo, garantia_dias, garantia_descricao,
      modo_venda, unidades_por_caixa,
      caixa_peso_kg, caixa_altura_cm, caixa_largura_cm, caixa_comprimento_cm,
      caixa_peso_cheio_kg, preco_unidade_avulsa, nome_unidade_avulsa,
      vende_unidade, vende_conjunto, vende_caixa,
      quantidade_conjunto, desconto_conjunto_percentual, nome_conjunto,
      desconto_caixa_percentual, nome_caixa,
      preco_fixo_conjunto, preco_fixo_caixa
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29,$30,$31,$32,$33,$34,$35,$36,$37,$38,$39,$40)
    RETURNING *`,
    camposProduto(req.body)
  );

  res.status(201).json(rows[0]);
});

router.put('/:id', async (req, res) => {
  if (req.body.vende_unidade === false && !req.body.vende_conjunto && !req.body.vende_caixa) {
    return res.status(400).json({ erro: 'Escolha pelo menos um modo de venda: unidade avulsa, conjunto ou caixa fechada.' });
  }

  const { rows: atualRows } = await pool.query('SELECT em_oferta FROM produtos WHERE id = $1', [req.params.id]);
  const emOfertaAntes = atualRows[0] ? atualRows[0].em_oferta : null;

  const { rows } = await pool.query(
    `UPDATE produtos SET
      categoria_id = $1, nome = $2, descricao = $3, preco_original = $4, preco_promocional = $5, preco_custo = $6,
      estoque_atual = $7, estoque_minimo_alerta = $8, status = $9, em_oferta = $10,
      peso_kg = $11, altura_cm = $12, largura_cm = $13, comprimento_cm = $14,
      frete_gratis_ativo = $15, frete_gratis_valor_minimo = $16,
      devolucao_gratis_ativo = $17, devolucao_gratis_dias = $18,
      garantia_ativo = $19, garantia_dias = $20, garantia_descricao = $21,
      modo_venda = $22, unidades_por_caixa = $23,
      caixa_peso_kg = $24, caixa_altura_cm = $25, caixa_largura_cm = $26, caixa_comprimento_cm = $27,
      caixa_peso_cheio_kg = $28,
      preco_unidade_avulsa = $29,
      nome_unidade_avulsa = $30,
      vende_unidade = $31, vende_conjunto = $32, vende_caixa = $33,
      quantidade_conjunto = $34, desconto_conjunto_percentual = $35, nome_conjunto = $36,
      desconto_caixa_percentual = $37, nome_caixa = $38,
      preco_fixo_conjunto = $39, preco_fixo_caixa = $40,
      atualizado_em = now()
    WHERE id = $41
    RETURNING *`,
    [...camposProduto(req.body), req.params.id]
  );

  if (rows.length === 0) {
    return res.status(404).json({ erro: 'Produto não encontrado.' });
  }

  const emOfertaDepois = rows[0].em_oferta;
  if (emOfertaAntes !== null && emOfertaAntes !== emOfertaDepois) {
    await pool.query(
      'INSERT INTO produto_oferta_historico (produto_id, em_oferta) VALUES ($1, $2)',
      [req.params.id, emOfertaDepois]
    );
  }

  res.json(rows[0]);
});

router.delete('/:id', async (req, res) => {
  try {
    const { rowCount } = await pool.query('DELETE FROM produtos WHERE id = $1', [req.params.id]);
    if (rowCount === 0) {
      return res.status(404).json({ erro: 'Produto não encontrado.' });
    }
    return res.status(204).send();
  } catch (err) {
    if (err.code === '23503') {
      const { rows } = await pool.query(
        "UPDATE produtos SET status = 'pausado', atualizado_em = now() WHERE id = $1 RETURNING *",
        [req.params.id]
      );
      if (rows.length === 0) {
        return res.status(404).json({ erro: 'Produto não encontrado.' });
      }
      return res.json({
        excluido: false,
        pausado: true,
        aviso: 'Este produto já tem pedidos ou avaliações associadas, então não pode ser excluído — ele foi pausado e não aparece mais na loja.',
        produto: rows[0],
      });
    }
    throw err;
  }
});

router.post('/:id/imagens', async (req, res) => {
  const { url, tipo } = req.body;

  if (!url) {
    return res.status(400).json({ erro: 'URL da imagem é obrigatória.' });
  }

  const tipoImagem = tipo === 'unidade' || tipo === 'conjunto' ? tipo : 'caixa';

  const { rows: existentes } = await pool.query(
    'SELECT COUNT(*)::int AS total FROM produto_imagens WHERE produto_id = $1 AND tipo = $2',
    [req.params.id, tipoImagem]
  );

  const { rows } = await pool.query(
    `INSERT INTO produto_imagens (produto_id, url, ordem, principal, tipo)
     VALUES ($1, $2, $3, $4, $5) RETURNING *`,
    [req.params.id, url, existentes[0].total, tipoImagem === 'caixa' && existentes[0].total === 0, tipoImagem]
  );

  res.status(201).json(rows[0]);
});

router.delete('/:id/imagens/:imagemId', async (req, res) => {
  await pool.query('DELETE FROM produto_imagens WHERE id = $1 AND produto_id = $2', [
    req.params.imagemId,
    req.params.id,
  ]);
  res.status(204).send();
});

router.post('/:id/descontos', async (req, res) => {
  const { quantidade_minima, desconto_percentual } = req.body;

  if (!quantidade_minima || !desconto_percentual) {
    return res.status(400).json({ erro: 'Informe a quantidade mínima e o desconto.' });
  }

  const { rows } = await pool.query(
    `INSERT INTO produto_descontos_quantidade (produto_id, quantidade_minima, desconto_percentual)
     VALUES ($1, $2, $3) RETURNING *`,
    [req.params.id, quantidade_minima, desconto_percentual]
  );

  res.status(201).json(rows[0]);
});

router.delete('/:id/descontos/:descontoId', async (req, res) => {
  await pool.query('DELETE FROM produto_descontos_quantidade WHERE id = $1 AND produto_id = $2', [
    req.params.descontoId,
    req.params.id,
  ]);
  res.status(204).send();
});

const REGIOES_CEP = [
  { regiao: 'Norte', cep: '69005000', cidade: 'Manaus/AM' },
  { regiao: 'Nordeste', cep: '50010000', cidade: 'Recife/PE' },
  { regiao: 'Centro-Oeste', cep: '70040010', cidade: 'Brasília/DF' },
  { regiao: 'Sudeste', cep: '01310100', cidade: 'São Paulo/SP' },
  { regiao: 'Sul', cep: '80010000', cidade: 'Curitiba/PR' },
];

router.post('/simular-frete-regioes', async (req, res) => {
  const { peso_kg, altura_cm, largura_cm, comprimento_cm, valor } = req.body;

  if (!peso_kg || !altura_cm || !largura_cm || !comprimento_cm) {
    return res.status(400).json({ erro: 'Informe peso e dimensões pra simular o frete.' });
  }

  const produtoSimulado = {
    id: 'simulacao',
    preco_original: valor || 50,
    preco_promocional: null,
    peso_kg,
    altura_cm,
    largura_cm,
    comprimento_cm,
    vende_unidade: true,
    vende_conjunto: false,
    vende_caixa: false,
    unidades_por_caixa: null,
    quantidade: 1,
  };

  const resultados = await Promise.all(
    REGIOES_CEP.map(async ({ regiao, cep, cidade }) => {
      try {
        const opcoes = await melhorEnvio.calcularFrete({ cepDestino: cep, produtos: [produtoSimulado] });
        if (opcoes.length === 0) {
          return { regiao, cidade, erro: 'Nenhuma transportadora atende essa região.' };
        }
        const maisBarata = opcoes.reduce((a, b) => (a.valor <= b.valor ? a : b));
        return { regiao, cidade, ...maisBarata };
      } catch (err) {
        return { regiao, cidade, erro: err.message };
      }
    })
  );

  res.json(resultados);
});

module.exports = router;
