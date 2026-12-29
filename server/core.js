import crypto from 'node:crypto';
import { q, one, many } from './db.js';

// ---------- Criptografia das credenciais salvas (AES-256-GCM) ----------
function key() {
  const secret = process.env.SEDE_SECRET || process.env.JWT_SECRET || 'dev-secret-troque-isto';
  return crypto.createHash('sha256').update(secret).digest();
}

export function encrypt(obj) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key(), iv);
  const data = Buffer.concat([cipher.update(JSON.stringify(obj), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, data]).toString('base64');
}

export function decrypt(text) {
  if (!text) return null;
  const buf = Buffer.from(text, 'base64');
  const iv = buf.subarray(0, 12);
  const tag = buf.subarray(12, 28);
  const data = buf.subarray(28);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key(), iv);
  decipher.setAuthTag(tag);
  return JSON.parse(Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8'));
}

// ---------- Conexões (Müller, Radar, Anthropic, ML) ----------
export async function getConexao(chave) {
  const row = await one('SELECT * FROM sede.conexoes WHERE chave = $1', [chave]);
  if (!row) return { chave, status: 'desconectado', dados: null };
  let dados = null;
  try { dados = decrypt(row.dados_cifrados); } catch { dados = null; }
  return { ...row, dados };
}

export async function salvarConexao(chave, dados, status = 'configurado', detalhe = null) {
  await q(
    `INSERT INTO sede.conexoes (chave, dados_cifrados, status, detalhe, atualizado_em)
     VALUES ($1, $2, $3, $4, now())
     ON CONFLICT (chave) DO UPDATE SET dados_cifrados = EXCLUDED.dados_cifrados,
       status = EXCLUDED.status, detalhe = EXCLUDED.detalhe, atualizado_em = now()`,
    [chave, encrypt(dados), status, detalhe]
  );
}

export async function atualizarDadosConexao(chave, patch) {
  const atual = await getConexao(chave);
  await salvarConexao(chave, { ...(atual.dados || {}), ...patch }, atual.status, atual.detalhe);
}

export async function statusConexao(chave, status, detalhe = null) {
  const ok = status === 'conectado';
  await q(
    `INSERT INTO sede.conexoes (chave, status, detalhe, ultimo_ok, ultimo_erro)
     VALUES ($1, $2, $3, CASE WHEN $4 THEN now() END, CASE WHEN $4 THEN NULL ELSE now() END)
     ON CONFLICT (chave) DO UPDATE SET status = $2, detalhe = $3,
       ultimo_ok = CASE WHEN $4 THEN now() ELSE sede.conexoes.ultimo_ok END,
       ultimo_erro = CASE WHEN $4 THEN sede.conexoes.ultimo_erro ELSE now() END,
       atualizado_em = now()`,
    [chave, status, detalhe ? String(detalhe).slice(0, 500) : null, ok]
  );
}

// ---------- Configurações de negócio (regras do handoff) ----------
export const CONFIG_PADRAO = {
  margem_minima_pct: 10,             // margem líquida mínima por produto
  imposto_pct: 0,                   // considerar zero
  embalagem_por_despacho: 0.35,     // R$ por despacho
  cobertura_max_dias: 15,           // estoque máximo = 15 dias de venda
  radar_markup_pct: 50,             // custo unitário Müller + 50%
  radar_estoque_padrao: 20,
  radar_desconto_caixa_pct: 5,
  radar_marcas_excluidas: ['Ki Pipoka', 'Bites', 'Slice', 'Ki Fritas'],
  ml_conta_principal: 'JD STORE',
  ml_tipo_anuncio_padrao: 'gold_special', // Clássico
  ml_logistica: 'propria',          // envio próprio por enquanto (sem Full/Flex)
  meta_mensal: 40000,               // faturamento-alvo (R$)
  muller_forma_pagamento: 'À vista - Cartão de crédito',
  intervalo_muller_min: 10,
  intervalo_pedidos_min: 2,
  intervalo_agentes_horas: 6,
  agentes_autonomos: true,
  modelo_chat: 'claude-opus-5-5',
  modelo_autonomo: 'claude-haiku-5-5',
  conversas_ativas: true,
  intervalo_conversas_min: 60,
  simples_anexo: 'I', simples_contabilidade_mensal: 650, simples_despesas_pct: 1, // calculadora do Simples (editável pela Diretoria)
  mp_saldo_ativo: false,
  mp_ultimo_arquivo: '', mp_ultimo_arquivo_em: 0, mp_arquivos: {}, mp_contas: ['JD STORE', 'RADAR OFERTAS', 'VENDAS NO RADAR'], mp_conta_site: 'RADAR OFERTAS', mp_ultimo_pedido_saldo: null,
  coletor_chave: '', coletor_visto_em: null, coletor_ultima: null, coletor_erro: null,           // relatório de liberações do Mercado Pago (saldo da conta)
  shopee_visto_em: null, shopee_erro: null,
  shopee_api: null, shopee_api_lido_em: null, shopee_api_erro: null, // API oficial (Open Platform)
  // anúncio Shopee com variação de kit menor (mesmo item): preço até X = N unidades
  shopee_kits: { '58222048892': [{ ate_preco: 150, unidades: 10, nome: 'Kit 10 un' }] },                   // pedidos da Shopee (extensão coletora)
  compras_ativo: false, compras_michele: null, compras_aprovadores: [],   // agente de compras (Otávio)
  compras_lead_dias: 3, compras_seguranca_dias: 3, compras_cobertura_dias: 7, compras_horarios: ['07:00'], compras_ultimo_slot: null,
  compras_validar_mensagens: true, compras_cfg_v1: false, compras_cobertura_produto: {}, compras_preco_anuncio: {}, compras_endereco_entrega: null,
  estoque_sync_modo: 'auto',     // anúncios do ML × estoque físico: previa | auto | desligado
  estoque_sync_modo_shopee: 'auto', // idem na Shopee (pela extensão) — ligado em 29/12 depois da prévia
  aviso_venda_ativo: true, aviso_venda_desde: null,           // aviso de cada venda paga no grupo do WhatsApp
  aviso_venda_contas_excluidas: ['Ofertas dia a dia'],
  aviso_venda_nomes_contas: { 'VENDAS NO RADAR': 'Vendas no Radar', VO20261125165833403: 'Vendas no Radar', 'RADAR OFERTAS': 'Radar Ofertas', 'JD STORE': 'JD Store', SHOPEE: 'Shopee' },
  whatsapp_relatorio_contas_extras: ['VENDAS NO RADAR', 'SHOPEE'],      // contas com bloco próprio no relatório do grupo
  whatsapp_despachos_ativo: true, whatsapp_despachos_horario: '07:00', // despachos do dia no grupo
  whatsapp_relatorio_ativo: false,  // envio automático do relatório de vendas no grupo
  whatsapp_grupo_id: '',
  whatsapp_grupo_nome: '',
  whatsapp_relatorio_horarios: ['07:00', '09:00', '16:00', '21:00'], relatorio_7h_v1: false,
  whatsapp_relatorio_contas: 'principal',
};

export async function getConfig() {
  const rows = await many('SELECT chave, valor FROM sede.config');
  const cfg = { ...CONFIG_PADRAO };
  for (const r of rows) cfg[r.chave] = r.valor;
  return cfg;
}

export async function setConfig(patch) {
  for (const [k, v] of Object.entries(patch)) {
    if (!(k in CONFIG_PADRAO)) continue;
    await q(
      `INSERT INTO sede.config (chave, valor) VALUES ($1, $2::jsonb)
       ON CONFLICT (chave) DO UPDATE SET valor = EXCLUDED.valor, atualizado_em = now()`,
      [k, JSON.stringify(v)]
    );
  }
  return getConfig();
}

// ---------- Eventos (alimentam o escritório 3D em tempo real) ----------
const ouvintes = new Set();
// Transmite ao vivo sem gravar na linha do tempo (ex.: falas de uma conversa entre agentes)
export function transmitir(obj) { for (const fn of ouvintes) { try { fn({ criado_em: new Date(), ...obj }); } catch { /* */ } } }
export function onEvento(fn) { ouvintes.add(fn); return () => ouvintes.delete(fn); }

export async function evento(tipo, titulo, { agente = null, detalhe = null } = {}) {
  const row = await one(
    'INSERT INTO sede.eventos (tipo, agente, titulo, detalhe) VALUES ($1,$2,$3,$4) RETURNING *',
    [tipo, agente, titulo, detalhe]
  );
  for (const fn of ouvintes) { try { fn(row); } catch { /* ignora */ } }
  return row;
}

export async function estadoAgente(agente, status, atividade = null) {
  await q(
    `INSERT INTO sede.agentes_estado (agente, status, atividade, atualizado_em) VALUES ($1,$2,$3,now())
     ON CONFLICT (agente) DO UPDATE SET status=$2, atividade=$3, atualizado_em=now()`,
    [agente, status, atividade]
  );
  for (const fn of ouvintes) { try { fn({ tipo: 'agente_estado', agente, status, atividade, criado_em: new Date() }); } catch { /* */ } }
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function brl(v) {
  const n = Number(v || 0);
  return n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}
