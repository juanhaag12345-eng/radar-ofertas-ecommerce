import express from 'express';
import cookieParser from 'cookie-parser';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import ExcelJS from 'exceljs';
import { migrate, q, one, many } from './db.js';
import { getConfig, setConfig, getConexao, salvarConexao, statusConexao, onEvento, evento } from './core.js';
import { sincronizarMuller, loginMuller, buscarProdutosMuller, produtoMuller } from './connectors/muller.js';
import { sincronizarPedidosML, sincronizarAnunciosML, listarContas, contaPrincipal } from './connectors/ml.js';
import { sincronizarPedidosRadar, testarRadar } from './connectors/radar.js';
import { simularVendaML, compararFracoes } from './calc/simulacao.js';
import { AGENTES, CENTRAL } from './agents/definicoes.js';
import { conversar, rodarCiclo, rodarRodadaCompleta, iaDisponivel } from './agents/cerebro.js';
import { decidir, executar } from './agents/executor.js';
import { resumoOperacao } from './agents/ferramentas.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '2mb' }));
app.use(cookieParser());

const SEGREDO = process.env.SEDE_SECRET || process.env.JWT_SECRET || 'dev-secret-troque-isto';
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// ---------------- Autenticação ----------------
function emitirSessao(res, u) {
  const token = jwt.sign({ id: u.id }, SEGREDO, { expiresIn: '30d' });
  res.cookie('sede', token, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge: 30 * 86400000 });
}

async function autenticar(req, res, next) {
  try {
    const t = req.cookies?.sede || (req.headers.authorization || '').replace('Bearer ', '');
    const { id } = jwt.verify(t, SEGREDO);
    const u = await one('SELECT id, nome, email, papel FROM sede.usuarios WHERE id=$1', [id]);
    if (!u) throw new Error();
    req.usuario = u;
    next();
  } catch {
    res.status(401).json({ erro: 'Faça login.' });
  }
}

app.get('/api/auth/estado', wrap(async (req, res) => {
  const r = await one('SELECT count(*)::int n, count(*) FILTER (WHERE papel=\'diretor\')::int diretores FROM sede.usuarios');
  res.json({ usuarios: r.n, tem_diretor: r.diretores > 0, exige_convite: !!process.env.SEDE_CODIGO_CONVITE && r.n > 0 });
}));

app.post('/api/auth/cadastro', wrap(async (req, res) => {
  const { nome, email, senha, papel, codigo } = req.body || {};
  if (!nome || !email || !senha) return res.status(400).json({ erro: 'Preencha nome, e-mail e senha.' });
  if (String(senha).length < 6) return res.status(400).json({ erro: 'A senha precisa ter pelo menos 6 caracteres.' });
  const total = (await one('SELECT count(*)::int n FROM sede.usuarios')).n;
  if (total > 0 && process.env.SEDE_CODIGO_CONVITE && codigo !== process.env.SEDE_CODIGO_CONVITE) {
    return res.status(403).json({ erro: 'Código de convite inválido.' });
  }
  if (total >= 10) return res.status(403).json({ erro: 'Limite de contas atingido.' });
  const existe = await one('SELECT id FROM sede.usuarios WHERE lower(email)=lower($1)', [email]);
  if (existe) return res.status(409).json({ erro: 'Já existe uma conta com esse e-mail.' });
  const hash = await bcrypt.hash(senha, 10);
  const u = await one('INSERT INTO sede.usuarios (nome, email, senha_hash, papel) VALUES ($1,lower($2),$3,$4) RETURNING id, nome, email, papel',
    [nome.trim(), email.trim(), hash, papel === 'diretor' ? 'diretor' : 'operador']);
  await evento('usuario', `${u.nome} entrou na Sede como ${u.papel === 'diretor' ? 'Diretor' : 'Operador'}`);
  emitirSessao(res, u);
  res.json(u);
}));

app.post('/api/auth/login', wrap(async (req, res) => {
  const { email, senha } = req.body || {};
  const u = await one('SELECT * FROM sede.usuarios WHERE lower(email)=lower($1)', [email || '']);
  if (!u || !(await bcrypt.compare(senha || '', u.senha_hash))) return res.status(401).json({ erro: 'E-mail ou senha incorretos.' });
  await q('UPDATE sede.usuarios SET ultimo_acesso=now() WHERE id=$1', [u.id]);
  emitirSessao(res, u);
  res.json({ id: u.id, nome: u.nome, email: u.email, papel: u.papel });
}));

app.post('/api/auth/logout', (req, res) => { res.clearCookie('sede'); res.json({ ok: true }); });
app.get('/api/auth/me', autenticar, (req, res) => res.json(req.usuario));

// ---------------- Estado do escritório ----------------
app.get('/api/estado', autenticar, wrap(async (req, res) => {
  const [estados, pedidos, propostas, eventos, resumo, conexoes, usuarios, quadroVendas, quadroSugestoes, relatorios, cfg] = await Promise.all([
    many('SELECT * FROM sede.agentes_estado'),
    many(`SELECT id, canal, conta, numero, status, status_envio, total, itens, comprador, destino, logistica, prazo_despacho, emitido_em
          FROM sede.pedidos WHERE aguardando_envio ORDER BY prazo_despacho NULLS LAST, emitido_em LIMIT 120`),
    many(`SELECT p.id, p.agente, p.tipo, p.titulo, p.resumo, p.pontuacao, p.status, p.criado_em, p.decidido_em, p.motivo, p.resultado,
                 p.dados - 'produto_radar' - 'simulacao' AS dados, p.dados->'simulacao' AS simulacao, p.dados->'produto_radar' AS produto_radar, u.nome AS decidido_por
          FROM sede.propostas p LEFT JOIN sede.usuarios u ON u.id=p.decidido_por
          WHERE p.status IN ('pendente','executando','erro') OR p.decidido_em > now() - interval '3 days'
          ORDER BY (p.status='pendente') DESC, p.pontuacao DESC NULLS LAST, p.criado_em DESC LIMIT 80`),
    many('SELECT * FROM sede.eventos ORDER BY id DESC LIMIT 60'),
    resumoOperacao(),
    many('SELECT chave, status, detalhe, ultimo_ok, ultimo_erro FROM sede.conexoes'),
    many('SELECT id, nome, papel, ultimo_acesso FROM sede.usuarios ORDER BY id'),
    many(`SELECT to_char(date_trunc('day', emitido_em AT TIME ZONE 'America/Sao_Paulo'), 'DD/MM') dia, canal, count(*)::int pedidos, sum(total)::numeric(12,2) total
          FROM sede.pedidos WHERE emitido_em > now() - interval '7 days' AND status NOT IN ('cancelled','cancelado','pagamento_pendente')
          GROUP BY 1, 2, date_trunc('day', emitido_em AT TIME ZONE 'America/Sao_Paulo') ORDER BY date_trunc('day', emitido_em AT TIME ZONE 'America/Sao_Paulo')`),
    many(`SELECT id_erp, nome, preco_unitario, imagem, ranking_vendas FROM sede.muller_produtos WHERE com_preco AND ranking_vendas IS NOT NULL ORDER BY ranking_vendas LIMIT 8`),
    many('SELECT id, agente, titulo, criado_em FROM sede.relatorios ORDER BY id DESC LIMIT 20'),
    getConfig(),
  ]);
  const agentes = Object.entries(AGENTES).map(([chave, a]) => ({
    chave, nome: a.nome, cargo: a.cargo, cor: a.cor, sala: a.sala, icone: a.icone, resumo: a.resumo, responsabilidades: a.responsabilidades,
    ...(estados.find((e) => e.agente === chave) || { status: 'ocioso' }),
  }));
  res.json({
    usuario: req.usuario, agentes, central: CENTRAL, pedidos, propostas, eventos, resumo, conexoes, usuarios,
    quadro: { vendas: quadroVendas, sugestoes: quadroSugestoes }, relatorios, ia: await iaDisponivel(),
    config: { margem_minima_pct: cfg.margem_minima_pct, meta_mensal: cfg.meta_mensal, ml_conta_principal: cfg.ml_conta_principal },
  });
}));

// Fluxo em tempo real (Server-Sent Events)
app.get('/api/stream', autenticar, (req, res) => {
  res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
  res.flushHeaders();
  const enviar = (ev) => res.write(`data: ${JSON.stringify(ev)}\n\n`);
  const off = onEvento(enviar);
  const ping = setInterval(() => res.write(': ping\n\n'), 25000);
  req.on('close', () => { off(); clearInterval(ping); });
});

// ---------------- Propostas ----------------
app.get('/api/propostas', autenticar, wrap(async (req, res) => {
  const st = req.query.status;
  res.json(await many(`SELECT p.*, u.nome AS decidido_por_nome FROM sede.propostas p LEFT JOIN sede.usuarios u ON u.id=p.decidido_por
                       ${st ? 'WHERE p.status=$1' : ''} ORDER BY p.criado_em DESC LIMIT 200`, st ? [st] : []));
}));
app.get('/api/propostas/:id', autenticar, wrap(async (req, res) => {
  res.json(await one('SELECT * FROM sede.propostas WHERE id=$1', [req.params.id]));
}));
app.post('/api/propostas', autenticar, wrap(async (req, res) => {
  const { criarProposta } = await import('./agents/ferramentas.js');
  const r = await criarProposta({ ...req.body, resumo: req.body.resumo || `Pedido manual de ${req.usuario.nome}` }, { agente: req.body.agente || null, usuarioId: req.usuario.id });
  if (r.erro || r.barrada) return res.status(400).json({ erro: r.erro || r.motivo, simulacao: r.simulacao });
  res.json(r);
}));
app.post('/api/propostas/:id/decidir', autenticar, wrap(async (req, res) => {
  res.json(await decidir(Number(req.params.id), { aprovar: !!req.body.aprovar, motivo: req.body.motivo, usuario: req.usuario }));
}));
app.post('/api/propostas/:id/reexecutar', autenticar, wrap(async (req, res) => {
  if (req.usuario.papel !== 'diretor') return res.status(403).json({ erro: 'Só o Diretor.' });
  const r = await executar(Number(req.params.id)).catch((e) => ({ erro: e.message }));
  res.json(r);
}));

// ---------------- Chat ----------------
app.get('/api/chat/:canal', autenticar, wrap(async (req, res) => {
  res.json((await many('SELECT id, papel, autor, conteudo, criado_em FROM sede.mensagens WHERE canal=$1 ORDER BY id DESC LIMIT 80', [req.params.canal])).reverse());
}));
app.post('/api/chat/:canal', autenticar, wrap(async (req, res) => {
  const texto = String(req.body.texto || '').trim();
  if (!texto) return res.status(400).json({ erro: 'Mensagem vazia' });
  try {
    const resposta = await conversar({ canal: req.params.canal, texto, usuario: req.usuario });
    res.json({ resposta });
  } catch (e) {
    res.status(e.message.includes('Anthropic') ? 412 : 500).json({ erro: e.message });
  }
}));

// ---------------- Relatórios, ensinamentos ----------------
app.get('/api/relatorios', autenticar, wrap(async (req, res) => res.json(await many('SELECT * FROM sede.relatorios ORDER BY id DESC LIMIT 60'))));
app.get('/api/ensinamentos', autenticar, wrap(async (req, res) => res.json(await many(`SELECT e.*, u.nome autor_nome FROM sede.ensinamentos e LEFT JOIN sede.usuarios u ON u.id=e.autor WHERE e.ativo ORDER BY e.id DESC`))));
app.post('/api/ensinamentos', autenticar, wrap(async (req, res) => {
  const { agente = 'todos', texto } = req.body;
  if (!texto) return res.status(400).json({ erro: 'Escreva o ensinamento' });
  await q('INSERT INTO sede.ensinamentos (agente, texto, autor) VALUES ($1,$2,$3)', [agente, texto, req.usuario.id]);
  await evento('aprendizado', `${req.usuario.nome} ensinou ${AGENTES[agente]?.nome || 'todos'}: ${texto.slice(0, 120)}`, { agente: agente === 'todos' ? null : agente });
  res.json({ ok: true });
}));
app.delete('/api/ensinamentos/:id', autenticar, wrap(async (req, res) => { await q('UPDATE sede.ensinamentos SET ativo=false WHERE id=$1', [req.params.id]); res.json({ ok: true }); }));

// ---------------- Conexões e configurações ----------------
app.get('/api/conexoes', autenticar, wrap(async (req, res) => {
  const out = {};
  for (const k of ['muller', 'radar', 'anthropic', 'ml']) {
    const c = await getConexao(k);
    out[k] = {
      status: c.status, detalhe: c.detalhe, ultimo_ok: c.ultimo_ok, ultimo_erro: c.ultimo_erro,
      login: c.dados?.login || c.dados?.email || null, tem_senha: !!(c.dados?.senha || c.dados?.api_key || c.dados?.token_manual),
      formas_pagamento: c.dados?.formas_pagamento || null, formapagamento: c.dados?.formapagamento || null,
    };
  }
  if (process.env.ANTHROPIC_API_KEY) out.anthropic = { ...out.anthropic, status: 'conectado', detalhe: 'Chave definida no Railway', tem_senha: true };
  const an = await getConexao('ml_anuncios');
  out.ml.anuncios = { status: an.status, detalhe: an.detalhe };
  out.ml.contas = await listarContas();
  out.ml.principal = await contaPrincipal().catch((e) => ({ erro: e.message }));
  res.json(out);
}));

app.post('/api/conexoes/:chave', autenticar, wrap(async (req, res) => {
  const { chave } = req.params;
  const atual = (await getConexao(chave)).dados || {};
  const b = req.body || {};
  if (chave === 'muller') {
    await salvarConexao('muller', { ...atual, login: b.login ?? atual.login, senha: b.senha || atual.senha, token: null,
      token_manual: b.token_manual || atual.token_manual || null, formapagamento: b.formapagamento || atual.formapagamento, forma_pagamento_nome: b.forma_pagamento_nome || atual.forma_pagamento_nome }, 'testando');
    try { await loginMuller(); sincronizarMuller({ motivo: 'nova conexão' }); res.json({ ok: true }); }
    catch (e) { res.status(400).json({ erro: e.message }); }
  } else if (chave === 'radar') {
    await salvarConexao('radar', { email: b.email ?? atual.email, senha: b.senha || atual.senha }, 'testando');
    try { await testarRadar(); sincronizarPedidosRadar().catch(() => {}); res.json({ ok: true }); }
    catch (e) { res.status(400).json({ erro: e.message }); }
  } else if (chave === 'anthropic') {
    const key = b.api_key || atual.api_key;
    try {
      const r = await fetch('https://api.anthropic.com/v1/models', { headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01' } });
      if (!r.ok) throw new Error(`Chave recusada (${r.status})`);
      await salvarConexao('anthropic', { api_key: key }, 'conectado', 'Chave válida');
      res.json({ ok: true });
    } catch (e) { await statusConexao('anthropic', 'erro', e.message); res.status(400).json({ erro: e.message }); }
  } else res.status(404).json({ erro: 'Conexão desconhecida' });
}));

app.get('/api/config', autenticar, wrap(async (req, res) => res.json(await getConfig())));
app.put('/api/config', autenticar, wrap(async (req, res) => {
  if (req.usuario.papel !== 'diretor') return res.status(403).json({ erro: 'Só o Diretor altera regras de negócio.' });
  const cfg = await setConfig(req.body || {});
  await evento('config', `${req.usuario.nome} atualizou as regras da operação`);
  res.json(cfg);
}));

// ---------------- Ações manuais ----------------
app.post('/api/agentes/:chave/ciclo', autenticar, wrap(async (req, res) => {
  if (!AGENTES[req.params.chave]) return res.status(404).json({ erro: 'Agente não existe' });
  rodarCiclo(req.params.chave, { instrucao: req.body?.instrucao, origem: `pedido de ${req.usuario.nome}` }).catch(() => {});
  res.json({ ok: true });
}));
app.post('/api/sync/:qual', autenticar, wrap(async (req, res) => {
  const fn = { muller: () => sincronizarMuller({ motivo: 'manual' }), ml: async () => ({ ...(await sincronizarPedidosML()), ...(await sincronizarAnunciosML().catch((e) => ({ anuncios_erro: e.message }))) }), radar: sincronizarPedidosRadar }[req.params.qual];
  if (!fn) return res.status(404).json({ erro: 'nada para sincronizar' });
  try { res.json(await fn()); } catch (e) { res.status(500).json({ erro: e.message }); }
}));
app.get('/api/muller/produtos', autenticar, wrap(async (req, res) => {
  res.json(await buscarProdutosMuller({ termo: req.query.termo || '', limite: req.query.limite || 60, ordenar: req.query.ordenar, somenteComPreco: req.query.todos !== '1' }));
}));
app.get('/api/muller/produtos/:id', autenticar, wrap(async (req, res) => res.json(await produtoMuller(req.params.id))));
app.post('/api/simular', autenticar, wrap(async (req, res) => {
  try { res.json(await simularVendaML(req.body)); } catch (e) { res.status(400).json({ erro: e.message }); }
}));
app.post('/api/simular/fracoes', autenticar, wrap(async (req, res) => {
  try { res.json(await compararFracoes(req.body)); } catch (e) { res.status(400).json({ erro: e.message }); }
}));

// Prova real: planilha para calibrar a confiança nos agentes (handoff, seção 5)
app.get('/api/prova-real.xlsx', autenticar, wrap(async (req, res) => {
  const cfg = await getConfig();
  const dias = Number(req.query.dias) || 30;
  const vendas = await many(
    `SELECT s.sale_date, s.product_name_snapshot titulo, s.quantity, s.unit_price_snapshot preco, s.ml_sale_fee_total_snapshot tarifa,
            s.ml_shipping_total_snapshot frete, s.product_cost_manual_snapshot custo, s.ml_order_id
     FROM public.sales s WHERE s.source='mercadolivre' AND s.sale_date > now() - ($1 || ' days')::interval ORDER BY s.sale_date DESC`, [dias]).catch(() => []);
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Sede dos Agentes';
  const ws = wb.addWorksheet('Prova real');
  ws.columns = [
    { header: 'Data', key: 'data', width: 12 }, { header: 'Item', key: 'item', width: 48 }, { header: 'Unid. vendidas', key: 'un', width: 14 },
    { header: 'Custo Müller (R$)', key: 'custo', width: 17 }, { header: 'Preço ML (R$)', key: 'preco', width: 14 }, { header: 'Receita (R$)', key: 'receita', width: 14 },
    { header: 'Frete (R$)', key: 'frete', width: 12 }, { header: 'Tarifa (R$)', key: 'tarifa', width: 12 }, { header: 'Embalagem (R$)', key: 'emb', width: 15 },
    { header: 'Lucro final (R$)', key: 'lucro', width: 16 }, { header: 'Margem %', key: 'margem', width: 11 }, { header: 'Pedido ML', key: 'pedido', width: 18 },
  ];
  ws.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
  ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F2937' } };
  vendas.forEach((v, i) => {
    const r = i + 2;
    ws.addRow({ data: new Date(v.sale_date), item: v.titulo, un: Number(v.quantity), custo: v.custo != null ? Number(v.custo) : null, preco: Number(v.preco),
      receita: { formula: `C${r}*E${r}` }, frete: Number(v.frete || 0), tarifa: Number(v.tarifa || 0), emb: Number(cfg.embalagem_por_despacho),
      lucro: { formula: `F${r}-G${r}-H${r}-I${r}-D${r}` }, margem: { formula: `IF(F${r}=0,0,J${r}/F${r})` }, pedido: v.ml_order_id });
  });
  const n = vendas.length + 1;
  ws.addRow({});
  ws.addRow({ item: 'TOTAL', un: { formula: `SUM(C2:C${n})` }, custo: { formula: `SUM(D2:D${n})` }, receita: { formula: `SUM(F2:F${n})` }, frete: { formula: `SUM(G2:G${n})` },
    tarifa: { formula: `SUM(H2:H${n})` }, emb: { formula: `SUM(I2:I${n})` }, lucro: { formula: `SUM(J2:J${n})` }, margem: { formula: `IF(F${n + 2}=0,0,J${n + 2}/F${n + 2})` } }).font = { bold: true };
  ['D', 'E', 'F', 'G', 'H', 'I', 'J'].forEach((c) => { ws.getColumn(c).numFmt = '"R$" #,##0.00'; });
  ws.getColumn('K').numFmt = '0.0%';
  ws.getColumn('A').numFmt = 'dd/mm/yyyy';
  ws.views = [{ state: 'frozen', ySplit: 1 }];

  const ws2 = wb.addWorksheet('Simulado × Real (agentes)');
  ws2.columns = [{ header: 'Proposta', key: 'id', width: 10 }, { header: 'Item', key: 'item', width: 48 }, { header: 'Preço', key: 'preco', width: 12 },
    { header: 'Lucro simulado', key: 'lucro', width: 16 }, { header: 'Margem simulada %', key: 'margem', width: 18 }, { header: 'Status', key: 'status', width: 12 }, { header: 'Anúncio', key: 'link', width: 50 }];
  ws2.getRow(1).font = { bold: true };
  const props = await many(`SELECT id, titulo, status, dados, resultado FROM sede.propostas WHERE tipo='publicar_ml' ORDER BY id DESC LIMIT 300`);
  for (const p of props) {
    const s = p.dados?.simulacao?.no_preco_informado || p.dados?.simulacao?.no_preco_sugerido || {};
    ws2.addRow({ id: p.id, item: p.titulo, preco: s.preco, lucro: s.lucro, margem: s.margem_pct != null ? s.margem_pct / 100 : null, status: p.status, link: p.resultado?.link || '' });
  }
  ws2.getColumn('C').numFmt = '"R$" #,##0.00'; ws2.getColumn('D').numFmt = '"R$" #,##0.00'; ws2.getColumn('E').numFmt = '0.0%';
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="prova-real-${new Date().toISOString().slice(0, 10)}.xlsx"`);
  await wb.xlsx.write(res);
  res.end();
}));

// ---------------- Frontend ----------------
const dist = path.join(__dirname, '..', 'web', 'dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist, { maxAge: '1h', index: false }));
  app.get(/^(?!\/api\/).*/, (req, res) => res.sendFile(path.join(dist, 'index.html')));
}
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ erro: err.message || 'Erro interno' });
});

// ---------------- Rotinas ----------------
function agendar(nome, fn, minutos, atrasoInicial = 5000) {
  let rodando = false;
  const exec = async () => {
    if (rodando) return;
    rodando = true;
    try { await fn(); } catch (e) { console.error(`[${nome}]`, e.message); } finally { rodando = false; }
  };
  setTimeout(exec, atrasoInicial);
  return setInterval(exec, minutos * 60000);
}

async function iniciarRotinas() {
  const cfg = await getConfig();
  agendar('muller', async () => { if ((await getConexao('muller')).dados) await sincronizarMuller(); }, cfg.intervalo_muller_min, 8000);
  agendar('pedidos-ml', async () => {
    try { await sincronizarPedidosML(); } catch (e) { await statusConexao('ml', 'erro', e.message); throw e; }
  }, cfg.intervalo_pedidos_min, 4000);
  agendar('anuncios-ml', async () => {
    try { const r = await sincronizarAnunciosML(); await statusConexao('ml_anuncios', 'conectado', `${r.anuncios} anúncios lidos`); }
    catch (e) {
      await statusConexao('ml_anuncios', 'erro', e.status === 403
        ? 'O app do Mercado Livre não tem permissão de Anúncios (items). Em developers.mercadolivre.com.br → seu app → Permissões, marque "Publicação e sincronização" (leitura e escrita) e reconecte a conta no Painel de Vendas.'
        : e.message);
    }
  }, 60, 20000);
  agendar('pedidos-radar', async () => { if ((await getConexao('radar')).dados) await sincronizarPedidosRadar(); }, cfg.intervalo_pedidos_min, 6000);
  agendar('agentes', async () => {
    const c = await getConfig();
    if (!c.agentes_autonomos || !(await iaDisponivel())) return;
    const ultimo = await one(`SELECT max(ultimo_ciclo) m FROM sede.agentes_estado WHERE agente='gestor'`);
    if (ultimo?.m && Date.now() - new Date(ultimo.m).getTime() < c.intervalo_agentes_horas * 3600000) return;
    await rodarRodadaCompleta();
  }, 15, 90000);
}

const PORT = process.env.PORT || 8080;
migrate()
  .then(() => {
    app.listen(PORT, () => console.log(`Sede dos Agentes no ar na porta ${PORT}`));
    iniciarRotinas();
  })
  .catch((e) => { console.error('Falha ao migrar o banco', e); process.exit(1); });
