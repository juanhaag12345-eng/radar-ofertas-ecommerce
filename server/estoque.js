// Estoque físico do depósito. Saldo = soma dos movimentos (em UNIDADES).
// Entradas: estoque inicial, NF de fornecedor autorizada, ajustes.
// Saídas: cada venda (ML ou Radar) emitida depois do início do controle,
// casada ao produto pelo título do anúncio e com as unidades do anúncio.
import { q, one, many } from './db.js';
import { evento } from './core.js';
import { similaridade } from './agents/ferramentas.js';

const IMG = (id) => `https://prod-superon-public-media.s3-sa-east-1.amazonaws.com/shared/product-image/${id}.webp`;

export async function migrarEstoque() {
  await q(`
    CREATE TABLE IF NOT EXISTS sede.estoque_produtos (
      id serial PRIMARY KEY,
      sku text UNIQUE,
      nome text NOT NULL,
      ean text,
      id_erp_muller text,
      unidades_por_display integer,
      unidades_por_caixa integer,
      custo_unit numeric(12,4),
      imagem text,
      cor text,
      palavras text[] NOT NULL DEFAULT '{}',
      excluir text[] NOT NULL DEFAULT '{}',
      ativo boolean NOT NULL DEFAULT true,
      criado_em timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS sede.estoque_movimentos (
      id bigserial PRIMARY KEY,
      produto_id integer NOT NULL REFERENCES sede.estoque_produtos(id),
      tipo text NOT NULL,                 -- inicial | entrada_nf | saida_venda | estorno | ajuste
      quantidade integer NOT NULL,        -- unidades (+ entra, − sai)
      custo_unit numeric(12,4),
      origem text NOT NULL,               -- 'inicial' | 'nf:<id>' | 'ml:<pedido>' | 'radar:<pedido>' | 'ajuste:<n>'
      descricao text,
      criado_em timestamptz NOT NULL DEFAULT now(),
      UNIQUE (origem, produto_id, tipo)
    );
    CREATE TABLE IF NOT EXISTS sede.precos_negociados (
      id serial PRIMARY KEY,
      id_erp text,                        -- código do item na Müller (quando houver)
      descricao text NOT NULL,
      preco_unitario numeric(12,4) NOT NULL,
      origem text NOT NULL DEFAULT 'whatsapp',
      validade date,
      observacao text,
      autor text,
      criado_em timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS sede.estoque_vinculos (
      chave text PRIMARY KEY,             -- item_id do ML ou título normalizado
      produto_id integer REFERENCES sede.estoque_produtos(id),
      unidades integer NOT NULL DEFAULT 1,
      ignorar boolean NOT NULL DEFAULT false,
      atualizado_em timestamptz NOT NULL DEFAULT now()
    );
  `);
  // NFs de e-mails antigos (antes do corte) não contam
  const { NF_INICIO } = await import('./connectors/email.js');
  await q(`UPDATE sede.nfes n SET status='ignorada' WHERE n.status='aguardando'
           AND (n.gmail_id IS NULL OR EXISTS (SELECT 1 FROM sede.emails e WHERE e.id=n.gmail_id AND e.recebido_em < $1)
                OR NOT EXISTS (SELECT 1 FROM sede.emails e WHERE e.id=n.gmail_id))`, [NF_INICIO]);
  // Estoque inicial informado por Juan em 17/11/2026 (custo R$ 5,42/un)
  const iniciais = [
    { sku: 'KB-WHITE-39', nome: 'Kinder Bueno White 39g', palavras: ['bueno', 'white'], excluir: [], imagem: IMG('d1292eb9-80d1-4e41-90b2-8735e1187013'), cor: '#f4f1ea', qtd: 16 * 120 + 4 * 30, desc: '16 caixas + 4 displays (caixa = 4 displays × 30 un)' },
    { sku: 'KB-LEITE-43', nome: 'Kinder Bueno ao Leite 43g', palavras: ['bueno'], excluir: ['white', 'branco'], imagem: IMG('e6686e05-c669-4a37-bcfe-0774abdc1c5a'), cor: '#c0392b', qtd: 5 * 120, desc: '5 caixas (caixa = 4 displays × 30 un)' },
  ];
  for (const p of iniciais) {
    const r = await one(
      `INSERT INTO sede.estoque_produtos (sku, nome, palavras, excluir, imagem, cor, unidades_por_display, unidades_por_caixa, custo_unit)
       VALUES ($1,$2,$3,$4,$5,$6,30,120,5.42) ON CONFLICT (sku) DO UPDATE SET imagem = EXCLUDED.imagem RETURNING id`,
      [p.sku, p.nome, p.palavras, p.excluir, p.imagem, p.cor]
    );
    await q(`INSERT INTO sede.estoque_movimentos (produto_id, tipo, quantidade, custo_unit, origem, descricao) VALUES ($1,'inicial',$2,5.42,'inicial',$3)
             ON CONFLICT DO NOTHING`, [r.id, p.qtd, `Estoque inicial: ${p.desc}`]);
  }
  // Kinder Bueno: custo negociado à parte com o fornecedor = R$ 5,32/un (Juan, 02/12/2026)
  const feito = await one(`SELECT 1 FROM sede.config WHERE chave='custo_bueno_532'`);
  if (!feito) {
    await q(`UPDATE sede.estoque_produtos SET custo_unit=5.32 WHERE nome ILIKE '%kinder bueno%'`);
    await q(`UPDATE sede.estoque_movimentos m SET custo_unit=5.32 FROM sede.estoque_produtos p WHERE p.id=m.produto_id AND p.nome ILIKE '%kinder bueno%' AND m.tipo IN ('inicial','entrada_nf')`);
    await q(`INSERT INTO sede.precos_negociados (id_erp, descricao, preco_unitario, origem, observacao, autor)
      SELECT id_erp, nome, 5.32, 'chat', 'Negociação à parte com o fornecedor', 'Juan' FROM sede.muller_produtos WHERE nome ILIKE '%kinder bueno%'`);
    await q(`INSERT INTO sede.config (chave, valor) VALUES ('custo_bueno_532', 'true') ON CONFLICT DO NOTHING`);
  }
}

async function inicioControle() {
  return (await one(`SELECT min(criado_em) m FROM sede.estoque_movimentos WHERE tipo='inicial'`))?.m || new Date();
}

// Quantas unidades do produto um item de venda representa
export function unidadesDoTitulo(titulo, produto, tipoVenda) {
  const t = String(titulo || '').toLowerCase();
  // quantas unidades do produto vão em cada venda: "display com 30", "cx c/30", "caixa fechada 30 un", "kit 10", "fardo 12", "1 dúzia"…
  if (/\bmeia\s+d[uú]zia\b/.test(t)) return 6;
  if (/\b(\d+\s*)?d[uú]zias?\b/.test(t)) { const n = Number((t.match(/(\d+)\s*d[uú]zias?/) || [])[1]) || 1; return n * 12; }
  const pats = [/(\d+)\s*(?:un(?:\b|(?=x\d))|und\b|unid|unidades|uni\b|barras|barrinhas|pacotes|pcts?\b|potes|sach[eê]s|bombons|ovos)/,
    /(?:c\/|com|kit(?: com| de)?|caixa(?: fechada)?(?: com| c\/)?|cx\.?(?: com| c\/)?|display(?: com| c\/)?|ds(?: com| c\/)?|pack(?: com)?|fardo(?: com| c\/)?|pct\.?(?: com| c\/)?|pacote com)\s*(\d+)/,
    /(\d+)\s*x\s*\d+\s*(?:g|gr|ml)\b/];
  for (const re of pats) { const m = t.match(re); if (m && Number(m[1]) > 1 && Number(m[1]) <= 500) return Number(m[1]); }
  if (/display/.test(t)) return produto.unidades_por_display || 30;
  if (tipoVenda === 'caixa') return produto.unidades_por_display || produto.unidades_por_caixa || 1;
  return 1;
}

// Gramatura/volume do texto, normalizado (ml ou g). Ex.: "1 L" → 1000ml, "500 ML" → 500ml, "40 Gr" → 40g
export function medidaDe(txt) {
  const t = String(txt || '').toLowerCase().replace(',', '.');
  const m = t.match(/(\d+(?:\.\d+)?)\s*(ml|lt|litros?|l|kg|gr|g)(?![a-z])/);
  if (!m) return null;
  const n = Number(m[1]); const u = m[2];
  if (u === 'ml') return `${n}ml`;
  if (u === 'l' || u === 'lt' || u.startsWith('litro')) return `${n * 1000}ml`;
  if (u === 'kg') return `${n * 1000}g`;
  return `${n}g`;
}
// Produto e anúncio só combinam se a gramatura/volume for a mesma (quando os dois informam)
const medidaConfere = (prod, titulo) => { const a = medidaDe(prod.nome); const b = medidaDe(titulo); return !a || !b || a === b; };

export function produtoDoTitulo(titulo, produtos) {
  const t = String(titulo || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  let melhor = null; let pontos = 0;
  for (const p of produtos) {
    if (!p.ativo || !p.palavras?.length) continue;
    if (!medidaConfere(p, titulo)) continue;
    if (!p.palavras.every((w) => t.includes(w))) continue;
    if (p.excluir?.some((w) => t.includes(w))) continue;
    if (p.palavras.length > pontos) { melhor = p; pontos = p.palavras.length; }
  }
  if (!melhor) {
    for (const p of produtos) { if (!medidaConfere(p, titulo)) continue; const s = similaridade(p.nome, titulo); if (s >= 0.8 && s > pontos) { melhor = p; pontos = s; } }
  }
  return melhor;
}

// Baixa automática das vendas
export async function baixarVendas() {
  const desde = await inicioControle();
  const produtos = await many('SELECT * FROM sede.estoque_produtos');
  const vinculos = new Map((await many('SELECT * FROM sede.estoque_vinculos')).map((v) => [v.chave, v]));
  const pedidos = await many(`SELECT id, canal, numero, status, itens, emitido_em FROM sede.pedidos WHERE emitido_em >= $1 AND itens IS NOT NULL`, [desde]);
  let baixas = 0;
  for (const p of pedidos) {
    const cancelado = ['cancelled', 'cancelado', 'pagamento_pendente'].includes(p.status);
    const porProduto = new Map();
    for (const it of p.itens || []) {
      const chave = it.item_id || String(it.titulo || '').toLowerCase().trim();
      const v = vinculos.get(chave);
      if (v?.ignorar) continue;
      const prod = v?.produto_id ? produtos.find((x) => x.id === v.produto_id) : produtoDoTitulo(it.titulo, produtos);
      if (!prod) continue;
      const un = (v?.unidades || unidadesDoTitulo(it.titulo, prod, it.tipo_venda)) * Number(it.quantidade || 1);
      const atual = porProduto.get(prod.id) || { un: 0, desc: [] };
      atual.un += un; atual.desc.push(`${it.quantidade}× ${it.titulo} (${un} un)`);
      porProduto.set(prod.id, atual);
    }
    if (!cancelado) {
      // remove baixas antigas que não batem mais (ex.: produto de outra gramatura)
      const antigas = await many(`SELECT id, produto_id FROM sede.estoque_movimentos WHERE origem=$1 AND tipo='saida_venda'`, [p.id]);
      for (const m of antigas) if (!porProduto.has(m.produto_id)) { await q('DELETE FROM sede.estoque_movimentos WHERE id=$1', [m.id]); baixas++; }
    }
    for (const [produtoId, x] of porProduto) {
      if (!cancelado) {
        const r = await one(`INSERT INTO sede.estoque_movimentos (produto_id, tipo, quantidade, origem, descricao, criado_em)
          VALUES ($1,'saida_venda',$2,$3,$4,$5) ON CONFLICT DO NOTHING RETURNING id`, [produtoId, -x.un, p.id, `Venda ${p.canal === 'ml' ? 'ML' : p.canal === 'shopee' ? 'Shopee' : 'Radar'} #${p.numero}: ${x.desc.join('; ')}`, p.emitido_em]);
        if (r) baixas++;
      } else {
        const saiu = await one(`SELECT quantidade FROM sede.estoque_movimentos WHERE origem=$1 AND produto_id=$2 AND tipo='saida_venda'`, [p.id, produtoId]);
        if (saiu) await q(`INSERT INTO sede.estoque_movimentos (produto_id, tipo, quantidade, origem, descricao) VALUES ($1,'estorno',$2,$3,$4) ON CONFLICT DO NOTHING`,
          [produtoId, -saiu.quantidade, p.id, `Pedido #${p.numero} cancelado — volta ao estoque`]);
      }
    }
  }
  if (baixas) await alertasEstoqueBaixo();
  return { baixas };
}

async function alertasEstoqueBaixo() {
  const baixos = await many(`SELECT p.id, p.nome, sum(m.quantidade)::int saldo FROM sede.estoque_produtos p JOIN sede.estoque_movimentos m ON m.produto_id=p.id
    GROUP BY p.id HAVING sum(m.quantidade) <= coalesce(p.unidades_por_caixa, 60)`);
  for (const b of baixos) {
    const ja = await one(`SELECT 1 FROM sede.eventos WHERE tipo='estoque_baixo' AND detalhe->>'id' = $1 AND criado_em > now() - interval '24 hours'`, [String(b.id)]);
    if (!ja) await evento('estoque_baixo', `Estoque baixo: ${b.nome} — ${b.saldo} un`, { agente: 'deposito', detalhe: { id: String(b.id), saldo: b.saldo } });
  }
}

// Entrada de mercadoria quando a Diretoria autoriza a NF
export async function entradaPorNf(nfId) {
  const nf = await one('SELECT * FROM sede.nfes WHERE id=$1', [nfId]);
  if (!nf) throw new Error('NF não encontrada');
  const produtos = await many('SELECT * FROM sede.estoque_produtos');
  const linhas = [];
  for (const it of nf.itens || []) {
    // quantas unidades vieram: CX/DP → usa o catálogo Müller (mesmo EAN/DUN ou nome) para saber unidades por caixa
    const muller = await one(`SELECT id_erp, nome, unidades_caixa, preco_caixa, preco_unitario, imagem, ean_unidade, dun FROM sede.muller_produtos
      WHERE (ean_unidade = $1 OR dun = $1 OR id_erp = $2) LIMIT 1`, [it.ean || '-', String(it.codigo || '-')]).catch(() => null);
    const un = String(it.unidade || '').toUpperCase();
    let prod = produtos.find((p) => (it.ean && p.ean === it.ean) || (muller && p.id_erp_muller === muller.id_erp)) || produtoDoTitulo(it.descricao, produtos);
    let porEmbalagem = 1;
    const noCodigo = Number((un.match(/^(?:CX|CXA|DP|DISP|FD|FDO|PCT|PC|PT)\D*(\d{1,4})$/) || [])[1]) || null; // ex.: CX120 = caixa com 120 un
    if (noCodigo && noCodigo > 1) porEmbalagem = noCodigo;
    else if (/^(DP|DISP)/.test(un)) porEmbalagem = prod?.unidades_por_display || unidadesDoTitulo(it.descricao, {}, null) || 1;
    else if (/^(CX|CXA|FD|FDO|PCT|PC)/.test(un)) porEmbalagem = prod?.unidades_por_caixa || muller?.unidades_caixa || unidadesDoTitulo(it.descricao, {}, null) || 1;
    // NF em "UN" mas o preço é de uma caixa inteira (ex.: Kinder Joy c/16, Ypê c/3): conta as unidades de dentro
    if (porEmbalagem === 1 && muller?.unidades_caixa > 1 && Number(muller.preco_caixa) > 0) {
      const unitNf = Number(it.valor_total) / Number(it.quantidade || 1);
      if (Math.abs(unitNf / Number(muller.preco_caixa) - 1) < 0.25) porEmbalagem = muller.unidades_caixa;
    }
    if (porEmbalagem === 1 && /^(UN|UND|UNID|PC)?$/.test(un)) { // "com 16 unidades" no nome e preço de caixa
      const n = Number((String(it.descricao).match(/(?:com|c\/)\s*(\d{1,3})\s*(?:unidades|un\b|unid)/i) || [])[1]);
      const unitNf = Number(it.valor_total) / Number(it.quantidade || 1);
      if (n > 1 && unitNf > 40 && unitNf / n <= 40) porEmbalagem = n;
    }
    const unidades = Math.round(Number(it.quantidade) * porEmbalagem);
    if (!unidades) continue;
    if (!prod) {
      const palavras = [...new Set(String(it.descricao).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]/g, ' ').split(/\s+/)
        .filter((w) => w.length > 3 && !/^\d+$/.test(w) && !['chocolate', 'caixa', 'display', 'unidades', 'com'].includes(w)))].slice(0, 3);
      prod = await one(`INSERT INTO sede.estoque_produtos (sku, nome, ean, id_erp_muller, unidades_por_caixa, custo_unit, imagem, palavras)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT (sku) DO UPDATE SET nome=EXCLUDED.nome RETURNING *`,
        [`NF-${it.codigo || it.ean || palavras.join('-')}`, muller?.nome || it.descricao, it.ean, muller?.id_erp || null, porEmbalagem > 1 ? porEmbalagem : null,
          Number(it.valor_total) / unidades, muller?.imagem || null, palavras]);
      produtos.push(prod);
    }
    await q(`INSERT INTO sede.estoque_movimentos (produto_id, tipo, quantidade, custo_unit, origem, descricao) VALUES ($1,'entrada_nf',$2,$3,$4,$5)
             ON CONFLICT (origem, produto_id, tipo) DO UPDATE SET quantidade = sede.estoque_movimentos.quantidade + EXCLUDED.quantidade`,
      [prod.id, unidades, Number(it.valor_total) / unidades, `nf:${nfId}`, `NF ${nf.numero} (${nf.emitente_nome}): ${it.quantidade} ${it.unidade} de ${it.descricao}`]);
    // custo médio ponderado
    const s = await one(`SELECT sum(quantidade)::numeric saldo FROM sede.estoque_movimentos WHERE produto_id=$1`, [prod.id]);
    const anterior = Math.max(0, Number(s.saldo) - unidades);
    const custoNovo = anterior + unidades > 0 ? ((anterior * Number(prod.custo_unit || 0)) + Number(it.valor_total)) / (anterior + unidades) : Number(it.valor_total) / unidades;
    await q('UPDATE sede.estoque_produtos SET custo_unit=$2 WHERE id=$1', [prod.id, custoNovo.toFixed(4)]);
    linhas.push(`${unidades} un de ${prod.nome}`);
  }
  await evento('estoque_entrada', `Entrada no estoque pela NF ${nf.numero}: ${linhas.join(', ').slice(0, 180)}`, { agente: 'deposito', detalhe: { id: nfId } });
  return linhas;
}

export async function resumoEstoque() {
  const produtos = await many(`SELECT p.*, coalesce(sum(m.quantidade),0)::int saldo,
      coalesce(-sum(m.quantidade) FILTER (WHERE m.tipo='saida_venda' AND m.criado_em > now() - interval '7 days'),0)::int vendidos_7d
    FROM sede.estoque_produtos p LEFT JOIN sede.estoque_movimentos m ON m.produto_id=p.id WHERE p.ativo GROUP BY p.id ORDER BY saldo DESC`);
  for (const p of produtos) {
    p.valor = +(p.saldo * Number(p.custo_unit || 0)).toFixed(2);
    p.media_dia = +(p.vendidos_7d / 7).toFixed(1);
    p.dias_cobertura = p.media_dia ? Math.round(p.saldo / p.media_dia) : null;
    if (p.unidades_por_caixa) {
      p.caixas = Math.floor(p.saldo / p.unidades_por_caixa);
      const resto = p.saldo - p.caixas * p.unidades_por_caixa;
      p.displays = p.unidades_por_display ? Math.floor(resto / p.unidades_por_display) : 0;
      p.avulsas = resto - p.displays * (p.unidades_por_display || 0);
    }
  }
  return produtos;
}

// Custo que vale para as contas: negociação (WhatsApp) > custo real em estoque/NF > preço do site
export async function custoEfetivo(prod) {
  const neg = await one(`SELECT preco_unitario, validade, observacao, criado_em FROM sede.precos_negociados
    WHERE (id_erp = $1 OR lower(descricao) = lower($2)) AND (validade IS NULL OR validade >= current_date) ORDER BY criado_em DESC LIMIT 1`, [String(prod.id_erp || ''), prod.nome || '']);
  if (neg) return { custo: Number(neg.preco_unitario), fonte: `negociado (WhatsApp) em ${new Date(neg.criado_em).toLocaleDateString('pt-BR')}${neg.validade ? ` até ${new Date(neg.validade).toLocaleDateString('pt-BR')}` : ''}`, site: Number(prod.preco_unitario) };
  const produtos = await many(`SELECT p.*, coalesce((SELECT sum(quantidade) FROM sede.estoque_movimentos m WHERE m.produto_id=p.id),0)::int saldo FROM sede.estoque_produtos p WHERE p.ativo`);
  const est = produtos.find((p) => p.saldo > 0 && ((prod.id_erp && p.id_erp_muller === String(prod.id_erp)) || (prod.ean_unidade && p.ean === prod.ean_unidade))) || (produtos.filter((p) => p.saldo > 0).find((p) => produtoDoTitulo(prod.nome, [p])));
  if (est?.custo_unit) return { custo: Number(est.custo_unit), fonte: `custo real do estoque (${est.nome}, ${est.saldo} un)`, site: Number(prod.preco_unitario) };
  return { custo: Number(prod.preco_unitario), fonte: 'preço do site Müller', site: Number(prod.preco_unitario) };
}


// Correção única: NFs lançadas antes da regra "CX120 = 120 un" entraram com a caixa contada como 30 un.
export async function corrigirEntradasNfCaixa() {
  const ja = await one(`SELECT 1 FROM sede.config WHERE chave='fix_nf_cx_unidades_v1'`);
  if (ja) return;
  const movs = await many(`SELECT * FROM sede.estoque_movimentos WHERE tipo='entrada_nf' ORDER BY criado_em`);
  for (const m of movs) {
    const mm = String(m.descricao || '').match(/: ([\d.,]+) (?:CX|CXA|DP|DISP|FD|PCT)\D*(\d{1,4}) de /i);
    if (!mm) continue;
    const qtd = Number(mm[1].replace(',', '.')); const por = Number(mm[2]);
    const certo = Math.round(qtd * por);
    if (!certo || certo === Number(m.quantidade)) continue;
    const valorTotal = Number(m.custo_unit || 0) * Number(m.quantidade);
    const custoCerto = valorTotal > 0 ? valorTotal / certo : null;
    await q('UPDATE sede.estoque_movimentos SET quantidade=$2, custo_unit=$3, descricao=descricao || $4 WHERE id=$1', [m.id, certo, custoCerto, ` [corrigido: ${certo} un]`]);
    // custo médio: saldo antes da NF (ao custo antigo do produto) + NF ao custo certo
    const prod = await one('SELECT * FROM sede.estoque_produtos WHERE id=$1', [m.produto_id]);
    const antes = await one(`SELECT coalesce(sum(quantidade),0)::numeric s FROM sede.estoque_movimentos WHERE produto_id=$1 AND criado_em < $2`, [m.produto_id, m.criado_em]);
    const custoAntes = Number((await one(`SELECT custo_unit FROM sede.estoque_movimentos WHERE produto_id=$1 AND tipo='inicial' LIMIT 1`, [m.produto_id]))?.custo_unit) || 5.42;
    const a = Math.max(0, Number(antes.s));
    const novo = custoCerto ? ((a * custoAntes) + certo * custoCerto) / (a + certo) : Number(prod.custo_unit);
    await q('UPDATE sede.estoque_produtos SET custo_unit=$2 WHERE id=$1', [m.produto_id, novo.toFixed(4)]);
    await evento('estoque_ajuste', `Correção da NF: ${m.descricao.split(':')[0]} — ${prod.nome} passa de ${m.quantidade} para ${certo} un (custo ${custoCerto?.toFixed(2)}/un)`, { agente: 'deposito' });
  }
  await q(`INSERT INTO sede.config (chave, valor) VALUES ('fix_nf_cx_unidades_v1', 'true') ON CONFLICT (chave) DO NOTHING`);
}

// Correção: produtos que entraram pela NF em "UN" quando cada unidade da NF era uma caixa (custo = preço da caixa Müller)
export async function corrigirCustoPorCaixa() {
  const feito = await one(`SELECT 1 FROM sede.config WHERE chave='fix_un_caixa_v1'`);
  if (feito) return;
  const prods = await many(`SELECT p.*, m.unidades_caixa, m.preco_caixa, m.preco_unitario FROM sede.estoque_produtos p
    JOIN sede.muller_produtos m ON m.id_erp = p.id_erp_muller WHERE m.unidades_caixa > 1 AND m.preco_caixa > 0`);
  for (const p of prods) {
    const n = Number(p.unidades_caixa);
    if (Math.abs(Number(p.custo_unit) / Number(p.preco_caixa) - 1) > 0.25) continue; // custo já é por unidade
    await q(`UPDATE sede.estoque_movimentos SET quantidade = quantidade * $2, custo_unit = custo_unit / $2,
        descricao = descricao || $3 WHERE produto_id=$1 AND tipo IN ('entrada_nf','inicial')`, [p.id, n, ` [corrigido: ${n} un por caixa]`]);
    await q('UPDATE sede.estoque_produtos SET custo_unit = custo_unit / $2, unidades_por_caixa = coalesce(unidades_por_caixa, $2) WHERE id=$1', [p.id, n]);
    await evento('estoque_ajuste', `Correção: ${p.nome} entrou como caixa na NF — agora conta ${n} un por caixa (custo ${(Number(p.custo_unit) / n).toFixed(2)}/un)`, { agente: 'deposito' });
  }
  await q(`INSERT INTO sede.config (chave, valor) VALUES ('fix_un_caixa_v1', 'true') ON CONFLICT (chave) DO NOTHING`);
}

// v2: o nome diz "com N unidades" e o custo lançado é claramente o da caixa (ex.: Kinder Joy c/16 a R$ 123,66)
export async function corrigirCustoPorCaixaNome() {
  if (await one(`SELECT 1 FROM sede.config WHERE chave='fix_un_caixa_v2'`)) return;
  const prods = await many(`SELECT * FROM sede.estoque_produtos WHERE unidades_por_caixa IS NULL AND custo_unit > 40`);
  for (const p of prods) {
    const n = Number((String(p.nome).match(/(?:com|c\/)\s*(\d{1,3})\s*(?:unidades|un\b|unid)/i) || [])[1]);
    if (!(n > 1) || Number(p.custo_unit) / n > 40) continue;
    await q(`UPDATE sede.estoque_movimentos SET quantidade = quantidade * $2, custo_unit = custo_unit / $2,
        descricao = descricao || $3 WHERE produto_id=$1 AND tipo IN ('entrada_nf','inicial')`, [p.id, n, ` [corrigido: ${n} un por caixa]`]);
    await q('UPDATE sede.estoque_produtos SET custo_unit = custo_unit / $2, unidades_por_caixa = $2 WHERE id=$1', [p.id, n]);
    await evento('estoque_ajuste', `Correção: ${p.nome} entrou como caixa na NF — agora conta ${n} un por caixa (custo ${(Number(p.custo_unit) / n).toFixed(2)}/un)`, { agente: 'deposito' });
  }
  await q(`INSERT INTO sede.config (chave, valor) VALUES ('fix_un_caixa_v2', 'true') ON CONFLICT (chave) DO NOTHING`);
}

// Shopee: pedidos de Kinder Bueno White que eram kit 10 (lançados como caixa 30)
export async function corrigirKitsShopee() {
  if (await one(`SELECT 1 FROM sede.config WHERE chave='fix_shopee_kit10_v1'`)) return;
  const peds = await many(`SELECT id, itens FROM sede.pedidos WHERE canal='shopee' AND itens::text ILIKE '%58222048892%'`);
  for (const p of peds) {
    const itens = p.itens || [];
    let mudou = false;
    for (const i of itens) if (String(i.item_id) === '58222048892' && Number(i.preco_lista || i.preco_unitario) <= 150) { i.item_id = '58222048892:kit10'; i.variacao = 'Kit 10 un'; mudou = true; }
    if (!mudou) continue;
    await q('UPDATE sede.pedidos SET itens=$2 WHERE id=$1', [p.id, JSON.stringify(itens)]);
    await q(`UPDATE sede.estoque_movimentos SET quantidade = -10, descricao = descricao || ' [kit 10 un]' WHERE origem=$1 AND tipo='saida_venda' AND quantidade = -30`, [p.id]);
  }
  const vb = await one(`SELECT produto_id FROM sede.estoque_movimentos WHERE origem LIKE 'shopee:%' AND tipo='saida_venda' LIMIT 1`);
  if (vb) await q(`INSERT INTO sede.estoque_vinculos (chave, produto_id, unidades) VALUES ('58222048892:kit10',$1,10) ON CONFLICT (chave) DO UPDATE SET unidades=10`, [vb.produto_id]);
  await q(`INSERT INTO sede.config (chave, valor) VALUES ('fix_shopee_kit10_v1', 'true') ON CONFLICT (chave) DO NOTHING`);
}
