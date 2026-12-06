// Conector da loja online da Distribuidora Müller (plataforma LifeApps/SuperOn).
// Lê o catálogo inteiro com preço, embalagem, EAN/DUN, peso, dimensões e foto,
// detecta itens novos, mudanças de preço e itens que ficaram sem preço
// (na loja, item com preço = item com estoque).
import crypto from 'node:crypto';
import { q, one, many } from '../db.js';
import { getConexao, atualizarDadosConexao, statusConexao, evento, estadoAgente, getConfig, sleep } from '../core.js';

const API = 'https://superon.lifeapps.com.br/api';
const ORIGIN = 'https://loja.dmuller.com.br';
const PADRAO = {
  idfornecedor: 'f1808cf2-0e34-4838-a9dd-17fe74dd825b',
  idlista: '32e4830a-487b-455b-a2a0-c1bc86b7bf01',
  formapagamento: 'c407af5d-1610-4aa0-bbcb-ecf907e9d97b', // "Á vista - Cartão de crédito"
};
const IMG = (idcadastroextra) =>
  `https://prod-superon-public-media.s3-sa-east-1.amazonaws.com/shared/product-image/${idcadastroextra}.webp`;

function headers(idfornecedor) {
  return {
    Accept: 'application/json',
    'Content-Type': 'application/json',
    'X-idfornecedor': JSON.stringify([idfornecedor]),
    cookie_necessario: 'true',
    cookie_sessao: 'true',
    cookie_desempenho: 'true',
    cookie_personalizacao: 'true',
    Origin: ORIGIN,
    Referer: `${ORIGIN}/ecommerce`,
    'User-Agent': 'Mozilla/5.0 (SedeDosAgentes; +radarofertasaqui.com)',
  };
}

// UUID v1 (baseado em tempo), igual ao que o site gera para a sessão.
function uuidV1() {
  const t = BigInt(Date.now()) * 10000n + 0x01b21dd213814000n;
  const tl = (t & 0xffffffffn).toString(16).padStart(8, '0');
  const tm = ((t >> 32n) & 0xffffn).toString(16).padStart(4, '0');
  const th = (((t >> 48n) & 0x0fffn) | 0x1000n).toString(16).padStart(4, '0');
  const cs = ((crypto.randomBytes(2).readUInt16BE() & 0x3fff) | 0x8000).toString(16).padStart(4, '0');
  const node = crypto.randomBytes(6).toString('hex');
  return `${tl}-${tm}-${th}-${cs}-${node}`;
}

function procurar(obj, pred, depth = 0, out = []) {
  if (!obj || depth > 6) return out;
  if (Array.isArray(obj)) { obj.forEach((v) => procurar(v, pred, depth + 1, out)); return out; }
  if (typeof obj === 'object') {
    if (pred(obj)) out.push(obj);
    for (const v of Object.values(obj)) procurar(v, pred, depth + 1, out);
  }
  return out;
}

// Com sessão de cliente (token + idcliente) usa a lista do cliente — a mesma que o site mostra logado,
// com o preço de TODOS os itens (a lista pública vem com Ferrero/Kinder/Nutella a R$ 0).
export let ultimoDiagLogin = null;
// O site monta o "userToken" do cliente como: token da sessão + chave fixa do app (no código público do site) + idcliente.
// Sem isso a loja devolve os itens Ferrero (Kinder, Nutella, Rocher) com preço zero.
const CHAVE_SITE = process.env.MULLER_CHAVE_SITE || 'cc64548c0cbad6cf58d4d3bbd433142b';
const ehSessaoCliente = (token) => String(token || '').length >= 100;
const tokenCliente = (token, idcliente, chave = CHAVE_SITE) => `${token}${chave}${idcliente}`;
async function listar(cfg, token, { sk = '', page = 0, ordenacao = 'Relevância na pesquisa', jwt = cfg.jwt } = {}) {
  const url = new URL(`${API}/v2/app/${token}/listaprodutos/${cfg.idlista}`);
  const params = {
    fornec: cfg.idfornecedor, sk, page: String(page), formapagamento: cfg.formapagamento,
    ordenacao, canalVenda: 'WEB', tipoentrega: 'DELIVERY', tagsPesquisa: '', agrupadores: '',
    ignorepolicy: 'false', limit: '20', produtoprincipal: '', combo: 'false', categoriasrestricao: '', tiporestricao: '',
  };
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  const h = headers(cfg.idfornecedor); if (jwt) h.Authorization = `Bearer ${jwt}`;
  const res = await fetch(url, { headers: h });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* */ }
  return { ok: res.ok && json && Array.isArray(json.dados), status: res.status, dados: json?.dados || [], raw: text.slice(0, 300) };
}

// Faz login na loja com o usuário/senha salvos e descobre qual token de
// sessão a API aceita. Guarda só o token (cifrado) — a senha nunca sai daqui.
export async function loginMuller() {
  const con = await getConexao('muller');
  const d = con.dados || {};
  const cfg = { ...PADRAO, ...d };
  if (d.token_manual) {
    const t = await listar(cfg, d.token_manual, { sk: 'nutella' });
    if (t.ok && t.dados.length) {
      await atualizarDadosConexao('muller', { token: d.token_manual });
      await statusConexao('muller', 'conectado', 'Sessão (token manual) válida.');
      return d.token_manual;
    }
  }
  if (!d.login || !d.senha) {
    await statusConexao('muller', 'desconectado', 'Informe login e senha da loja Müller em Conexões.');
    throw new Error('Login da Müller não configurado');
  }
  const base = uuidV1();
  const body = { cpf: d.login, senha: d.senha, idfornecedor: cfg.idfornecedor, tokenOrigin: 'commerce' };
  const res = await fetch(`${API}/v1/app/${base}/usuario/autenticar`, {
    method: 'POST', headers: headers(cfg.idfornecedor), body: JSON.stringify(body),
  });
  const text = await res.text();
  let data = null;
  try { data = JSON.parse(text); } catch { /* */ }
  if (!res.ok || !data) {
    await statusConexao('muller', 'erro', `Login recusado (${res.status}). Confira usuário e senha.`);
    throw new Error(`Login Müller falhou (${res.status})`);
  }
  const payload = data.data || data;
  const candidatos = new Set();
  for (const k of ['token', 'access', 'tokenSessao', 'token_sessao']) {
    if (typeof payload[k] === 'string') candidatos.add(payload[k]);
    if (typeof data[k] === 'string') candidatos.add(data[k]);
  }
  const idcliente = payload.idcliente || data.idcliente || procurar(data, (o) => typeof o.idcliente === 'string')[0]?.idcliente;
  const ordem = new Set();
  // Sessão do usuário vinculado (é a que o site usa): token + idcliente do vínculo
  const uvl = payload.usuario_vinculado_logado || {};
  const idc = uvl.idcliente || idcliente;
  if (typeof uvl.token === 'string' && idc) ordem.add(tokenCliente(uvl.token, idc));
  if (idc) { for (const c of candidatos) ordem.add(tokenCliente(c, idc)); ordem.add(tokenCliente(base, idc)); }
  for (const c of candidatos) ordem.add(c);
  ordem.add(base);
  candidatos.clear(); for (const c of ordem) candidatos.add(c);

  // Formas de pagamento disponíveis para a conta (para escolher a tabela "Funcionário")
  const formas = procurar(data, (o) => o.idformapagto && o.descricao)
    .map((o) => ({ id: o.idformapagto, descricao: o.descricao, fator: o.fator_preco }));
  const unicas = [...new Map(formas.map((f) => [f.id, f])).values()];
  const desejada = d.forma_pagamento_nome || (await getConfig()).muller_forma_pagamento;
  const escolhida = unicas.find((f) => f.id === d.formapagamento)
    || unicas.find((f) => /funcion/i.test(f.descricao) && desejada && /funcion/i.test(desejada))
    || unicas.find((f) => desejada && f.descricao?.toLowerCase().includes(desejada.toLowerCase().replace('à', 'á')))
    || null;
  if (escolhida) cfg.formapagamento = escolhida.id;

  // Testa com Kinder/Nutella: a sessão boa é a que traz esses itens COM preço
  let reserva = null;
  const jwt = typeof payload.jwttoken === 'string' ? payload.jwttoken : (typeof uvl.jwttoken === 'string' ? uvl.jwttoken : null);
  ultimoDiagLogin = { idcliente: !!idcliente, jwt: !!jwt, cadastro_aprovado: payload.cadastro_aprovado, fornecedor_logado: payload.fornecedor_logado, vinculo_mesmo_cliente: uvl.idcliente ? uvl.idcliente === idcliente : null, vinculados: Array.isArray(payload.usuarios_vinculados) ? payload.usuarios_vinculados.length : null, testes: [] };
  const tentativas = [];
  for (const tok of candidatos) { if (jwt) tentativas.push([tok, jwt]); tentativas.push([tok, null]); }
  for (const [tok, jw] of tentativas) {
    const t = await listar(cfg, tok, { sk: 'kinder', jwt: jw });
    ultimoDiagLogin.testes.push({ tipo: ehSessaoCliente(tok) ? (tok.startsWith(uvl.token || '§') ? 'cliente_vinculado' : 'cliente') : 'publica', jwt: !!jw, status: t.status, itens: t.dados.length, com_preco: t.dados.filter((p) => Number(p.preco) > 0).length });
    if (!(t.ok && t.dados.length)) continue;
    if (!t.dados.some((p) => Number(p.preco) > 0)) { reserva = reserva || tok; continue; }
    {
      cfg.jwt = jw;
      await atualizarDadosConexao('muller', { token: tok, jwt: jw, idcliente, formas_pagamento: unicas, formapagamento: cfg.formapagamento });
      await statusConexao('muller', 'conectado', `Sessão ativa como ${payload.nome || d.login}.`);
      return tok;
    }
  }
  if (reserva) {
    await atualizarDadosConexao('muller', { token: reserva, idcliente, formas_pagamento: unicas, formapagamento: cfg.formapagamento });
    await statusConexao('muller', 'erro', 'Sessão aberta, mas a loja não mostrou preço de Kinder/Nutella para esta conta. Confira se o cadastro está liberado para compra.');
    return reserva;
  }
  await statusConexao('muller', 'erro', `Login aceito, mas nenhuma sessão liberou o catálogo. Campos recebidos: ${Object.keys(payload).slice(0, 25).join(', ')}`);
  throw new Error('Sessão Müller não liberou o catálogo');
}

function campo(html, rotulo) {
  const re = new RegExp(`<b>${rotulo}[^<]*:</b>\\s*([^<&]+)`, 'i');
  const m = (html || '').replace(/\?/g, '').match(re);
  return m ? m[1].trim() : null;
}

export function eanDeDun(dun) {
  const s = String(dun || '').replace(/\D/g, '');
  if (s.length !== 14) return s.length === 13 ? s : null;
  const base = s.slice(1, 13);
  let soma = 0;
  for (let i = 0; i < 12; i++) soma += Number(base[i]) * (i % 2 === 0 ? 1 : 3);
  return base + ((10 - (soma % 10)) % 10);
}

export function normalizarProduto(p) {
  const desc = p.descricaolonga || '';
  const unidades = Number(p.multiploincremento) > 0 && String(p.labelunidade).toUpperCase() !== 'UN' ? Number(p.multiploincremento) : 1;
  const precoCaixa = Number(p.preco) || 0;
  const pesoBruto = parseFloat((campo(desc, 'Peso Bruto') || '').replace(',', '.')) || null;
  const pesoLiq = parseFloat((campo(desc, 'Peso L') || '').replace(',', '.')) || null;
  const fornecedorTxt = campo(desc, 'Fornecedor');
  let nomeAlt = null;
  try { nomeAlt = (JSON.parse(p.caracteristicas || '[]').find((c) => c.nome === 'nomealternativo') || {}).valor || null; } catch { /* */ }
  return {
    id_erp: String(p.id_produto_erp || p.idproduto),
    idproduto: p.idproduto,
    idcadastroextra: p.idcadastroextraproduto,
    nome: (p.nome || '').trim(),
    marca: nomeAlt,
    fornecedor: fornecedorTxt ? fornecedorTxt.replace(/^\d+\s*-\s*/, '') : null,
    preco_caixa: precoCaixa,
    preco_unitario: unidades ? precoCaixa / unidades : precoCaixa,
    unidades_caixa: unidades,
    label_unidade: p.labelunidade,
    dun: p.codigobarras || campo(desc, 'DUN'),
    ean_unidade: eanDeDun(p.codigobarras || campo(desc, 'DUN')),
    peso_bruto_kg: pesoBruto,
    peso_liquido_kg: pesoLiq,
    dimensoes: campo(desc, 'Dimens'),
    ncm: campo(desc, 'NCM'),
    imagem: p.idcadastroextraproduto ? IMG(p.idcadastroextraproduto) : null,
    slug: p.slug,
    com_preco: precoCaixa > 0,
    raw: p,
  };
}

let sincronizando = false;

export async function sincronizarMuller({ motivo = 'agendado' } = {}) {
  if (sincronizando) return { ignorado: true };
  sincronizando = true;
  const agente = 'analista_muller';
  try {
    await estadoAgente(agente, 'trabalhando', 'Varrendo o catálogo da Müller');
    const con = await getConexao('muller');
    const cfg = { ...PADRAO, ...(con.dados || {}) };
    let token = con.dados?.token;
    if (!token || !ehSessaoCliente(token)) token = await loginMuller();

    const vistos = new Map();
    let reloginFeito = false;
    for (let page = 0; page < 150; page++) {
      let r = await listar(cfg, token, { page });
      if (!r.ok && !reloginFeito) {
        reloginFeito = true;
        token = await loginMuller();
        r = await listar(cfg, token, { page });
      }
      if (!r.ok) throw new Error(`Catálogo Müller respondeu ${r.status}`);
      if (!r.dados.length) break;
      for (const p of r.dados) {
        const n = normalizarProduto(p);
        if (n.id_erp) vistos.set(n.id_erp, n);
      }
      await sleep(250);
    }
    if (vistos.size < 20) throw new Error(`Catálogo veio com só ${vistos.size} itens — sync abortado por segurança`);

    // Ranking de vendas (melhor esforço — depende de a loja aceitar a ordenação)
    const ranking = new Map();
    for (const ord of ['Mais vendidos', 'Mais Vendidos', 'mais_vendidos']) {
      let pos = 0;
      for (let page = 0; page < 5; page++) {
        const r = await listar(cfg, token, { page, ordenacao: ord });
        if (!r.ok || !r.dados.length) break;
        for (const p of r.dados) ranking.set(String(p.id_produto_erp || p.idproduto), ++pos);
      }
      if (ranking.size) break;
    }

    const existentes = new Map((await many('SELECT id_erp, preco_unitario, preco_caixa, com_preco, nome FROM sede.muller_produtos')).map((r) => [r.id_erp, r]));
    const primeiraCarga = existentes.size === 0;
    let novos = 0; let mudancas = 0; let semPreco = 0;
    const mudouLista = []; const novosLista = [];

    for (const n of vistos.values()) {
      const antes = existentes.get(n.id_erp);
      const precoMudou = antes && Math.abs(Number(antes.preco_unitario) - n.preco_unitario) > 0.004;
      await q(
        `INSERT INTO sede.muller_produtos (id_erp, idproduto, idcadastroextra, nome, marca, fornecedor, preco_caixa, preco_unitario,
           unidades_caixa, label_unidade, ean_unidade, dun, peso_bruto_kg, peso_liquido_kg, dimensoes, ncm, imagem, slug,
           ranking_vendas, com_preco, visto_em, raw, preco_alterado_em)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,now(),$21, CASE WHEN $22 THEN now() END)
         ON CONFLICT (id_erp) DO UPDATE SET idproduto=$2, idcadastroextra=$3, nome=$4, marca=$5, fornecedor=$6, preco_caixa=$7,
           preco_unitario=$8, unidades_caixa=$9, label_unidade=$10, ean_unidade=$11, dun=$12, peso_bruto_kg=$13, peso_liquido_kg=$14,
           dimensoes=$15, ncm=$16, imagem=$17, slug=$18, ranking_vendas=$19, com_preco=$20, visto_em=now(), raw=$21,
           preco_alterado_em = CASE WHEN $22 THEN now() ELSE sede.muller_produtos.preco_alterado_em END`,
        [n.id_erp, n.idproduto, n.idcadastroextra, n.nome, n.marca, n.fornecedor, n.preco_caixa, n.preco_unitario, n.unidades_caixa,
          n.label_unidade, n.ean_unidade, n.dun, n.peso_bruto_kg, n.peso_liquido_kg, n.dimensoes, n.ncm, n.imagem, n.slug,
          ranking.get(n.id_erp) || null, n.com_preco, n.raw, !!precoMudou]
      );
      if (!antes || precoMudou) {
        await q('INSERT INTO sede.muller_historico_preco (id_erp, preco_unitario, preco_caixa) VALUES ($1,$2,$3)', [n.id_erp, n.preco_unitario, n.preco_caixa]);
      }
      if (!antes) { novos++; if (novosLista.length < 30) novosLista.push({ id_erp: n.id_erp, nome: n.nome, preco_unitario: n.preco_unitario, imagem: n.imagem }); }
      if (precoMudou) {
        mudancas++;
        const de = Number(antes.preco_unitario);
        mudouLista.push({ id_erp: n.id_erp, nome: n.nome, de, para: n.preco_unitario, var_pct: de ? ((n.preco_unitario - de) / de) * 100 : null });
      }
    }
    // Itens que sumiram da vitrine = sem preço/sem estoque
    const sumiram = [...existentes.values()].filter((e) => e.com_preco && !vistos.has(e.id_erp));
    for (const s of sumiram) {
      semPreco++;
      await q('UPDATE sede.muller_produtos SET com_preco = false WHERE id_erp = $1', [s.id_erp]);
    }

    if (primeiraCarga) {
      await evento('muller_carga', `Catálogo Müller carregado: ${vistos.size} itens com preço`, { agente });
    } else {
      for (const m of mudouLista.slice(0, 40)) {
        await evento('muller_preco', `${m.nome}: ${m.de.toFixed(2)} → ${m.para.toFixed(2)} (${m.var_pct >= 0 ? '+' : ''}${m.var_pct?.toFixed(1)}%)`, { agente, detalhe: m });
      }
      for (const nv of novosLista) await evento('muller_novo', `Novo item na Müller: ${nv.nome}`, { agente, detalhe: nv });
      for (const s of sumiram.slice(0, 30)) await evento('muller_sem_estoque', `Sem preço/estoque na Müller: ${s.nome}`, { agente, detalhe: { id_erp: s.id_erp } });
    }
    await statusConexao('muller', 'conectado', `${vistos.size} itens com preço · última varredura ${new Date().toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo' })}`);
    await estadoAgente(agente, 'ocioso', `Catálogo em dia (${vistos.size} itens, ${mudancas} preços mudaram, ${novos} novos)`);
    return { itens: vistos.size, novos, mudancas, semPreco, motivo };
  } catch (e) {
    await estadoAgente(agente, 'alerta', `Falha ao ler a Müller: ${e.message}`);
    if (!/não configurado/.test(e.message)) await statusConexao('muller', 'erro', e.message);
    return { erro: e.message };
  } finally {
    sincronizando = false;
  }
}

export async function buscarProdutosMuller({ termo = '', limite = 20, somenteComPreco = true, ordenar = 'relevancia' } = {}) {
  const params = [];
  let where = somenteComPreco ? 'com_preco' : 'true';
  if (termo) {
    params.push(`%${termo}%`);
    where += ` AND (nome ILIKE $${params.length} OR id_erp = $${params.length + 1} OR ean_unidade = $${params.length + 1} OR dun = $${params.length + 1} OR fornecedor ILIKE $${params.length})`;
    params.push(termo);
  }
  const ord = ordenar === 'ranking' ? 'ranking_vendas NULLS LAST' : ordenar === 'preco' ? 'preco_unitario' : ordenar === 'recentes' ? 'primeira_vez DESC' : 'ranking_vendas NULLS LAST, nome';
  params.push(Math.min(Number(limite) || 20, 200));
  return many(
    `SELECT id_erp, nome, marca, fornecedor, preco_caixa, preco_unitario, unidades_caixa, label_unidade, ean_unidade, dun,
            peso_bruto_kg, peso_liquido_kg, dimensoes, ncm, imagem, ranking_vendas, com_preco, preco_alterado_em, primeira_vez
     FROM sede.muller_produtos WHERE ${where} ORDER BY ${ord} LIMIT $${params.length}`,
    params
  );
}

export async function produtoMuller(idErp) {
  const p = await one('SELECT * FROM sede.muller_produtos WHERE id_erp = $1', [String(idErp)]);
  if (!p) return null;
  const historico = await many('SELECT preco_unitario, preco_caixa, registrado_em FROM sede.muller_historico_preco WHERE id_erp=$1 ORDER BY registrado_em DESC LIMIT 30', [String(idErp)]);
  delete p.raw;
  return { ...p, historico };
}

// Exporta o pedido pelo próprio site da Müller (botão "Exportar" do carrinho) e devolve o PDF oficial.
// Não mexe no carrinho de ninguém: a loja monta o PDF com os itens enviados aqui.
export async function exportarPedidoMuller(itens) {
  const con = await getConexao('muller');
  const d = con.dados || {}; const cfgL = await getConfig();
  const cfg = { ...PADRAO, ...d };
  if (!d.idcliente) throw new Error('Sessão da Müller sem idcliente — refaça o login em Conexões');
  const linhas = [];
  for (const it of itens) {
    const p = await one('SELECT * FROM sede.muller_produtos WHERE id_erp=$1', [String(it.id_erp)]);
    if (!p || !(Number(p.preco_caixa) > 0)) throw new Error(`Produto ${it.id_erp} sem preço na Müller`);
    const qtd = Number(it.caixas); const preco = Number(p.preco_caixa);
    linhas.push({ nome: p.nome, codigobarras: p.dun, codigo_barras: p.dun, id_produto_erp: String(p.id_erp), idcadastroextraproduto: p.idcadastroextra,
      quantidade: qtd, labelunidade: p.label_unidade, label_unidade: p.label_unidade, preco, preco_original: Number(p.preco_unitario), precoatendente: 0,
      precoatendente_original: null, valor: preco, subtotal: preco * qtd, desconto: 0, id_combo_item: null });
  }
  const total = linhas.reduce((a, l) => a + l.subtotal, 0);
  const endereco = cfgL.compras_endereco_entrega || 'Terezinha Aparecida Mattos Soares, 31, cs, Benedito, Indaial SC, 89084476';
  const body = { idformapagamento: cfg.formapagamento, subtotal: total, desconto: null, taxa_conveniencia: 0, total, tipoEntrega: 'DELIVERY', modalidade_entrega: 'Delivery',
    endereco_entrega: endereco, forma_entrega: 'Delivery - R$ 0,00', idcliente: d.idcliente, itens: linhas };
  const h = { ...headers(cfg.idfornecedor), Accept: 'application/json, text/plain, */*' };
  const res = await fetch(`${API}/v4/orders/export/${cfg.idfornecedor}`, { method: 'POST', headers: h, body: JSON.stringify(body) });
  const buf = Buffer.from(await res.arrayBuffer());
  if (!res.ok || buf.slice(0, 4).toString() !== '%PDF') throw new Error(`Exportação Müller falhou (${res.status}): ${buf.slice(0, 200).toString()}`);
  return { pdf: buf, total, linhas: linhas.map((l) => ({ nome: l.nome, quantidade: l.quantidade, label: l.label_unidade, subtotal: l.subtotal })) };
}
