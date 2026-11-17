// Conector do Radar Ofertas (radarofertasaqui.com) — usa a mesma API que o
// painel /admin usa. Login uma única vez: a senha fica cifrada na Sede e o
// token de 7 dias é renovado sozinho quando expira.
import { q, one, many } from '../db.js';
import { getConexao, atualizarDadosConexao, statusConexao, evento, getConfig } from '../core.js';

const API = process.env.RADAR_API_URL || 'https://api.radarofertasaqui.com/api';

async function login() {
  const con = await getConexao('radar');
  const d = con.dados || {};
  if (!d.email || !d.senha) {
    await statusConexao('radar', 'desconectado', 'Informe o e-mail e a senha do admin do Radar em Conexões.');
    throw new Error('Login do Radar não configurado');
  }
  const r = await fetch(`${API}/admin/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: d.email, senha: d.senha }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.token) {
    await statusConexao('radar', 'erro', j.erro || `Login recusado (${r.status})`);
    throw new Error(j.erro || `Login Radar falhou (${r.status})`);
  }
  await atualizarDadosConexao('radar', { token: j.token, token_em: Date.now() });
  await statusConexao('radar', 'conectado', `Admin conectado: ${j.administrador?.nome || d.email}`);
  return j.token;
}

export async function radarApi(path, { method = 'GET', body } = {}) {
  const con = await getConexao('radar');
  let token = con.dados?.token;
  const idadeDias = con.dados?.token_em ? (Date.now() - con.dados.token_em) / 86400000 : 99;
  if (!token || idadeDias > 6) token = await login();
  const go = (t) => fetch(`${API}${path}`, {
    method, headers: { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined,
  });
  let r = await go(token);
  if (r.status === 401 || r.status === 403) { token = await login(); r = await go(token); }
  const text = await r.text();
  let j; try { j = JSON.parse(text); } catch { j = { raw: text.slice(0, 300) }; }
  if (!r.ok) throw new Error(`Radar ${method} ${path} → ${r.status}: ${j.erro || text.slice(0, 200)}`);
  return j;
}

export async function testarRadar() {
  const token = await login();
  return !!token;
}

export async function produtosRadar() {
  return radarApi('/admin/produtos');
}

export async function categoriasRadar() {
  return radarApi('/admin/categorias');
}

const AGUARDANDO = new Set(['pago', 'em_preparacao']);

export async function sincronizarPedidosRadar() {
  const pedidos = await radarApi('/admin/pedidos');
  const conhecidos = new Set((await many(`SELECT id FROM sede.pedidos WHERE canal='radar' AND aguardando_envio`)).map((r) => r.id));
  const recentes = pedidos.filter((p) => new Date(p.criado_em) > new Date(Date.now() - 30 * 86400000));
  for (const p of recentes) {
    const id = `radar:${p.id}`;
    const aguardando = AGUARDANDO.has(p.status);
    let itens = null;
    let destino = null;
    if (aguardando) {
      const det = await radarApi(`/admin/pedidos/${p.id}`).catch(() => null);
      itens = (det?.itens || []).map((i) => ({ titulo: i.produto_nome, quantidade: i.quantidade, preco_unitario: Number(i.preco_unitario), tipo_venda: i.tipo_venda }));
      if (det?.endereco) destino = `${det.endereco.cidade || ''}/${det.endereco.estado || ''}`;
    }
    const antigo = await one('SELECT itens, destino FROM sede.pedidos WHERE id=$1', [id]);
    await q(
      `INSERT INTO sede.pedidos (id, canal, conta, numero, status, status_envio, aguardando_envio, total, itens, comprador, destino, logistica, emitido_em, atualizado_em)
       VALUES ($1,'radar','Radar Ofertas',$2,$3,$3,$4,$5,$6,$7,$8,$9,$10,now())
       ON CONFLICT (id) DO UPDATE SET status=$3, status_envio=$3, aguardando_envio=$4, total=$5, itens=COALESCE($6, sede.pedidos.itens),
         comprador=$7, destino=COALESCE($8, sede.pedidos.destino), atualizado_em=now()`,
      [id, p.numero, p.status, aguardando, p.valor_total, itens ? JSON.stringify(itens) : antigo?.itens ? JSON.stringify(antigo.itens) : null,
        p.cliente_nome, destino, `${p.forma_pagamento || ''}`, p.criado_em]
    );
    {
      const st = String(p.status || '').toLowerCase();
      const fase = aguardando ? 'pendente' : /cancel|estorn|recus/.test(st) ? 'cancelada' : /entreg|conclu|finaliz/.test(st) ? 'finalizada' : /pend|aguard|pagamento/.test(st) ? 'aguardando_pagamento' : 'em_transito';
      await q(`UPDATE sede.pedidos SET fase=$2, fase_em=CASE WHEN fase IS DISTINCT FROM $2 THEN now() ELSE fase_em END,
        despachado_em=COALESCE(despachado_em, CASE WHEN $2 IN ('em_transito','finalizada') THEN now() END),
        entregue_em=COALESCE(entregue_em, CASE WHEN $2='finalizada' THEN now() END) WHERE id=$1`, [id, fase]);
    }
    if (aguardando && !conhecidos.has(id) && conhecidos.size) {
      await evento('venda_radar', `Novo pedido no Radar Ofertas #${p.numero} — R$ ${Number(p.valor_total).toFixed(2)}`, { agente: 'agente_site', detalhe: { id } });
    }
  }
  await statusConexao('radar', 'conectado', `${recentes.length} pedidos nos últimos 30 dias`);
  return { pedidos: recentes.length };
}

// ---------- Regras de preço do site (handoff, seção 6) ----------
export function precoRadar(custoUnitario, markupPct = 50) {
  const bruto = Number(custoUnitario) * (1 + markupPct / 100);
  // arredonda para o valor mais próximo terminado em 9 centavos (ex.: 9,96 → 9,99)
  const centavos = Math.round(bruto * 100);
  const base = Math.floor(centavos / 10) * 10 + 9;
  const candidatos = [base - 10, base, base + 10].filter((c) => c > 0);
  const melhor = candidatos.reduce((a, b) => (Math.abs(b - centavos) <= Math.abs(a - centavos) ? b : a));
  return melhor / 100;
}

function dims(dimTxt) {
  // Müller: "25.5x103x36.2" (cm) da caixa
  const p = String(dimTxt || '').split(/x/i).map((v) => parseFloat(v.replace(',', '.'))).filter((v) => v > 0);
  return p.length === 3 ? { a: p[0], l: p[1], c: p[2] } : null;
}

export async function montarProdutoRadar(produtoMuller, { categoria_id, nome, descricao } = {}) {
  const cfg = await getConfig();
  const unidades = Number(produtoMuller.unidades_caixa) || 1;
  const { custoEfetivo } = await import('../estoque.js');
  const ce = await custoEfetivo(produtoMuller);
  const precoUnit = precoRadar(ce.custo, cfg.radar_markup_pct);
  const caixa = dims(produtoMuller.dimensoes);
  const pesoCaixa = Number(produtoMuller.peso_bruto_kg) || null;
  const pesoUnit = pesoCaixa && unidades ? Math.max(0.05, +(pesoCaixa / unidades).toFixed(3)) : 0.3;
  return {
    categoria_id,
    nome: nome || produtoMuller.nome,
    descricao: descricao || `${produtoMuller.nome}${produtoMuller.fornecedor ? ` — ${produtoMuller.fornecedor}` : ''}. Produto original, entrega rápida em Blumenau.`,
    preco_original: precoUnit,
    preco_promocional: null,
    preco_custo: Number(ce.custo).toFixed(2),
    estoque_atual: cfg.radar_estoque_padrao,
    estoque_minimo_alerta: 3,
    status: 'ativo',
    em_oferta: false,
    peso_kg: pesoUnit,
    altura_cm: 10, largura_cm: 15, comprimento_cm: 20,
    vende_unidade: true,
    vende_conjunto: false,
    vende_caixa: unidades > 1,
    unidades_por_caixa: unidades > 1 ? unidades : null,
    desconto_caixa_percentual: unidades > 1 ? cfg.radar_desconto_caixa_pct : 0,
    nome_caixa: unidades > 1 ? `${produtoMuller.nome} — Caixa com ${unidades} un` : null,
    caixa_peso_kg: pesoCaixa, caixa_peso_cheio_kg: pesoCaixa,
    caixa_altura_cm: caixa?.a || null, caixa_largura_cm: caixa?.l || null, caixa_comprimento_cm: caixa?.c || null,
    imagem: produtoMuller.imagem,
    _calculo: {
      custo_unitario: ce.custo, fonte_custo: ce.fonte,
      markup_pct: cfg.radar_markup_pct,
      preco_unitario_site: precoUnit,
      preco_caixa_site: unidades > 1 ? +(precoUnit * unidades * (1 - cfg.radar_desconto_caixa_pct / 100)).toFixed(2) : null,
    },
  };
}

export async function incluirProdutoRadar(dados) {
  const { imagem, _calculo, ...corpo } = dados;
  const criado = await radarApi('/admin/produtos', { method: 'POST', body: corpo });
  if (imagem) {
    await radarApi(`/admin/produtos/${criado.id}/imagens`, { method: 'POST', body: { url: imagem, tipo: 'unidade' } }).catch(() => null);
  }
  return { id: criado.id, nome: criado.nome, preco: criado.preco_original };
}

export async function atualizarPrecoRadar(produtoId, preco) {
  const atual = await radarApi(`/admin/produtos/${produtoId}`);
  const { imagens, descontos, ...corpo } = atual;
  const r = await radarApi(`/admin/produtos/${produtoId}`, { method: 'PUT', body: { ...corpo, preco_original: preco } });
  return { id: r.id, preco: r.preco_original };
}

export function marcaExcluida(nome, cfg) {
  return (cfg.radar_marcas_excluidas || []).some((m) => new RegExp(`\\b${m.replace(/\s+/g, '\\s*')}\\b`, 'i').test(nome || ''));
}
