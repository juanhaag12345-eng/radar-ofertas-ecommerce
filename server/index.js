import { vendasPorFase } from './vendas.js';
import { faturamento, definirMeta, metasDefinidas } from './faturamento.js';
import { iniciarConversa, listarConversas, TEMAS, conversaAtiva } from './agents/conversas.js';
import express from 'express';
import cookieParser from 'cookie-parser';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';
import { migrate, q, one, many } from './db.js';
import { getConfig, setConfig, getConexao, salvarConexao, statusConexao, onEvento, evento } from './core.js';
import { sincronizarMuller, loginMuller, buscarProdutosMuller, produtoMuller } from './connectors/muller.js';
import { sincronizarPedidosML, sincronizarAnunciosML, listarContas, contaPrincipal } from './connectors/ml.js';
import { sincronizarPedidosRadar, testarRadar } from './connectors/radar.js';
import { sincronizarEmails, listarContasEmail, urlConectarEmail } from './connectors/email.js';
import { migrarEstoque, baixarVendas, entradaPorNf, resumoEstoque, corrigirEntradasNfCaixa } from './estoque.js';
import { simularVendaML, compararFracoes } from './calc/simulacao.js';
import { AGENTES, CENTRAL } from './agents/definicoes.js';
import { conversar, rodarCiclo, rodarRodadaCompleta, iaDisponivel } from './agents/cerebro.js';
import { decidir, executar } from './agents/executor.js';
import { resumoOperacao, apuracaoFiscal } from './agents/ferramentas.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '12mb' }));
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
    [nome.trim(), email.trim(), hash, 'diretor']);
  await evento('usuario', `${u.nome} entrou na Sede como Diretor`);
  emitirSessao(res, u);
  res.json(u);
}));

let diagCont = 0; setInterval(() => { diagCont = 0; }, 60000);
app.post('/api/diag', (req, res) => {
  if (++diagCont <= 40) console.log('[diag]', JSON.stringify(req.body || {}).slice(0, 3000));
  res.json({ ok: true });
});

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
            AND (canal <> 'ml' OR conta = coalesce((SELECT valor #>> '{}' FROM sede.config WHERE chave='ml_conta_principal'), 'JD STORE'))
          GROUP BY 1, 2, date_trunc('day', emitido_em AT TIME ZONE 'America/Sao_Paulo') ORDER BY date_trunc('day', emitido_em AT TIME ZONE 'America/Sao_Paulo')`),
    many(`SELECT id_erp, nome, preco_unitario, imagem, ranking_vendas FROM sede.muller_produtos WHERE com_preco AND ranking_vendas IS NOT NULL ORDER BY ranking_vendas LIMIT 8`),
    many('SELECT id, agente, titulo, criado_em FROM sede.relatorios ORDER BY id DESC LIMIT 20'),
    getConfig(),
  ]);
  const [nfes, emails, fiscal] = await Promise.all([
    many(`SELECT n.id, n.numero, n.serie, n.emissao, n.natureza, n.emitente_nome, n.emitente_cnpj, n.emitente_uf, n.valor_total, n.impostos, n.itens, n.duplicatas,
                 n.status, n.analise, n.analisada_em, n.recebida_em, n.observacao, n.decidido_em, n.conta_email, u.nome AS decidido_por
          FROM sede.nfes n LEFT JOIN sede.usuarios u ON u.id=n.decidido_por
          WHERE n.status='aguardando' OR n.decidido_em > now() - interval '10 days' ORDER BY (n.status='aguardando') DESC, n.recebida_em DESC LIMIT 60`),
    Promise.resolve([]),
    apuracaoFiscal().catch(() => null),
  ]);
  const estoque = await resumoEstoque().catch(() => []);
  const agentes = Object.entries(AGENTES).map(([chave, a]) => ({
    chave, nome: a.nome, cargo: a.cargo, cor: a.cor, sala: a.sala, icone: a.icone, resumo: a.resumo, responsabilidades: a.responsabilidades,
    ...(estados.find((e) => e.agente === chave) || { status: 'ocioso' }),
  }));
  res.json({
    usuario: req.usuario, agentes, central: CENTRAL, pedidos, nfes, emails, fiscal, estoque, propostas, eventos, resumo, conexoes, usuarios,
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

// ---------------- Notas fiscais de entrada e e-mails ----------------
app.get('/api/nfes/:id', autenticar, wrap(async (req, res) => {
  const n = await one('SELECT * FROM sede.nfes WHERE id=$1', [req.params.id]);
  if (!n) return res.status(404).json({ erro: 'NF não encontrada' });
  delete n.xml; res.json(n);
}));
app.get('/api/nfes/:id/xml', autenticar, wrap(async (req, res) => {
  const n = await one('SELECT numero, chave, xml FROM sede.nfes WHERE id=$1', [req.params.id]);
  if (!n?.xml) return res.status(404).send('XML indisponível');
  res.setHeader('Content-Type', 'application/xml');
  res.setHeader('Content-Disposition', `attachment; filename="NFe-${n.chave || n.numero}.xml"`);
  res.send(n.xml);
}));
app.post('/api/nfes/:id/decidir', autenticar, wrap(async (req, res) => {
  const aprovar = !!req.body.aprovar;
  const n = await one(`UPDATE sede.nfes SET status=$2, decidido_por=$3, decidido_em=now(), observacao=$4 WHERE id=$1 AND status='aguardando' RETURNING numero, emitente_nome, valor_total`,
    [req.params.id, aprovar ? 'autorizada' : 'recusada', req.usuario.id, req.body.observacao || null]);
  if (!n) return res.status(409).json({ erro: 'Essa NF já foi decidida.' });
  await evento(aprovar ? 'nf_autorizada' : 'nf_recusada', `${req.usuario.nome} ${aprovar ? 'autorizou a entrada' : 'recusou a entrada'} da NF ${n.numero} (${n.emitente_nome})`, { agente: 'deposito', detalhe: { id: Number(req.params.id) } });
  let entrada = null;
  if (aprovar) entrada = await entradaPorNf(Number(req.params.id)).catch((e) => ({ erro: e.message }));
  res.json({ ok: true, entrada });
}));
app.post('/api/nfes/:id/analisar', autenticar, wrap(async (req, res) => {
  rodarCiclo('contabilidade', { instrucao: `Analise agora a NF id ${req.params.id} com detalhe_nf e grave com registrar_analise_nf.`, origem: `pedido de ${req.usuario.nome}` }).catch(() => {});
  res.json({ ok: true });
}));

// ---------------- Estoque ----------------
// Diagnóstico: compara o faturamento do mês da Sede com o ML (todas as contas) e com o Painel de Vendas
app.get('/api/diag/faturamento', autenticar, wrap(async (req, res) => {
  const { mlApi, listarContas } = await import('./connectors/ml.js');
  const de = req.query.de || new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' }).slice(0, 8) + '01';
  const desde = `${de}T00:00:00.000-03:00`;
  const out = { de, contas: [] };
  for (const c of await listarContas()) {
    const r = { conta: c.apelido, seller: c.sellerId, pedidos: 0, pagos: 0, cancelados: 0, total_amount: 0, paid_amount: 0, total_pago: 0, frete_comprador: 0, packs: new Set(), envios: new Set(), status: {} };
    try {
      for (let off = 0; off < 2000; off += 50) {
        const x = await mlApi(`/orders/search?seller=${c.sellerId}&order.date_created.from=${encodeURIComponent(desde)}&sort=date_desc&limit=50&offset=${off}`, { conta: c.apelido });
        for (const o of x.results || []) {
          r.pedidos++; r.status[o.status] = (r.status[o.status] || 0) + 1;
          if (o.status === 'cancelled') { r.cancelados++; continue; }
          if (o.status === 'paid') { r.pagos++; r.total_pago += Number(o.total_amount || 0); }
          r.total_amount += Number(o.total_amount || 0); r.paid_amount += Number(o.paid_amount || 0);
          r.packs.add(String(o.pack_id || o.id)); if (o.shipping?.id) r.envios.add(o.shipping.id);
        }
        if (!x.results?.length || off + 50 >= (x.paging?.total || 0)) break;
      }
    } catch (e) { r.erro = e.message; }
    r.packs = r.packs.size; r.envios = r.envios.size;
    for (const k of ['total_amount', 'paid_amount', 'total_pago']) r[k] = Math.round(r[k] * 100) / 100;
    out.contas.push(r);
  }
  out.sede = await one(`SELECT count(*)::int n, sum(total)::numeric(12,2) total, count(*) FILTER (WHERE status NOT IN ('cancelled','cancelado','pagamento_pendente'))::int n_valido,
      sum(total) FILTER (WHERE status NOT IN ('cancelled','cancelado','pagamento_pendente'))::numeric(12,2) total_valido
    FROM sede.pedidos WHERE canal='ml' AND emitido_em >= $1::timestamptz`, [desde]);
  out.sede_por_status = await many(`SELECT status, count(*)::int n, sum(total)::numeric(12,2) t FROM sede.pedidos WHERE canal='ml' AND emitido_em >= $1::timestamptz GROUP BY 1`, [desde]);
  try {
    const cols = (await many(`SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name='sales'`)).map((x) => x.column_name);
    out.painel_colunas = cols;
  } catch (e) { out.painel_erro = e.message; }
  res.json(out);
}));

// Leitura livre (só GET) na API do ML, para diagnóstico — só diretores logados
app.get('/api/diag/ml', autenticar, wrap(async (req, res) => {
  const { mlApi } = await import('./connectors/ml.js');
  const path = String(req.query.path || '');
  if (!path.startsWith('/')) return res.status(400).json({ erro: 'path inválido' });
  try { res.json(await mlApi(path, { conta: req.query.conta })); } catch (e) { res.status(200).json({ erro: e.message }); }
}));
app.get('/api/diag/muller', autenticar, wrap(async (req, res) => {
  const m = await import('./connectors/muller.js');
  let erro = null; try { await m.loginMuller(); } catch (e) { erro = e.message; }
  res.json({ erro, diag: m.ultimoDiagLogin });
}));

// ---------------- Faturamento × meta ----------------
app.get('/api/faturamento', autenticar, wrap(async (req, res) => {
  res.json({ ...(await faturamento({ periodo: req.query.periodo, de: req.query.de, ate: req.query.ate, contas: req.query.contas })), metas: await metasDefinidas() });
}));
app.put('/api/metas', autenticar, wrap(async (req, res) => {
  if (req.usuario.papel !== 'diretor') return res.status(403).json({ erro: 'Só a Diretoria define a meta.' });
  const r = await definirMeta(req.body?.mes, req.body?.valor, req.usuario.id);
  await evento('meta', `${req.usuario.nome} definiu a meta de ${r.mes}: R$ ${r.valor.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`, { agente: 'gestor' });
  res.json(r);
}));

// ---------------- Conversas entre agentes ----------------
app.get('/api/conversas', autenticar, wrap(async (req, res) => {
  res.json({ ao_vivo: conversaAtiva(), temas: Object.fromEntries(Object.entries(TEMAS).map(([k, t]) => [k, t.nome])), conversas: await listarConversas(Number(req.query.limite) || 30) });
}));
app.post('/api/conversas', autenticar, wrap(async (req, res) => {
  if (conversaAtiva()) return res.status(409).json({ erro: 'Já tem uma reunião acontecendo agora.' });
  if (!(await iaDisponivel())) return res.status(400).json({ erro: 'Conecte a IA (Conexões → Anthropic) para os agentes conversarem.' });
  iniciarConversa({ tema: req.body?.tema, pauta: req.body?.pauta, origem: req.usuario.nome }).catch((e) => console.error('[conversa]', e.message));
  res.json({ ok: true });
}));

// ---------------- Vendas por fase (pendentes, atrasadas, em trânsito, finalizadas…) ----------------
app.get('/api/pedidos', autenticar, wrap(async (req, res) => {
  res.json(await vendasPorFase({ fase: req.query.fase, dias: Number(req.query.dias) || 30, busca: req.query.q }));
}));

app.get('/api/estoque', autenticar, wrap(async (req, res) => {
  const [produtos, movimentos, vinculos] = await Promise.all([
    resumoEstoque(),
    many(`SELECT m.*, p.nome produto FROM sede.estoque_movimentos m JOIN sede.estoque_produtos p ON p.id=m.produto_id ORDER BY m.criado_em DESC, m.id DESC LIMIT 120`),
    many('SELECT * FROM sede.estoque_vinculos ORDER BY atualizado_em DESC'),
  ]);
  res.json({ produtos, movimentos, vinculos });
}));
app.post('/api/estoque/ajuste', autenticar, wrap(async (req, res) => {
  const { produto_id, quantidade, motivo } = req.body;
  if (!produto_id || !Number(quantidade)) return res.status(400).json({ erro: 'Informe produto e quantidade (em unidades, negativo para tirar).' });
  await q(`INSERT INTO sede.estoque_movimentos (produto_id, tipo, quantidade, origem, descricao) VALUES ($1,'ajuste',$2,$3,$4)`,
    [produto_id, Math.round(Number(quantidade)), `ajuste:${Date.now()}`, `Ajuste de ${req.usuario.nome}: ${motivo || 'sem motivo'}`]);
  await evento('estoque_ajuste', `${req.usuario.nome} ajustou o estoque (${quantidade > 0 ? '+' : ''}${quantidade} un): ${motivo || ''}`, { agente: 'deposito' });
  res.json({ ok: true });
}));
app.get('/api/precos-negociados', autenticar, wrap(async (req, res) => res.json(await many('SELECT * FROM sede.precos_negociados ORDER BY criado_em DESC LIMIT 100'))));
app.post('/api/precos-negociados', autenticar, wrap(async (req, res) => {
  const { id_erp, descricao, preco_unitario, validade, observacao } = req.body;
  if (!descricao || !(Number(preco_unitario) > 0)) return res.status(400).json({ erro: 'Informe o produto e o preço por unidade.' });
  await q('INSERT INTO sede.precos_negociados (id_erp, descricao, preco_unitario, validade, observacao, autor) VALUES ($1,$2,$3,$4,$5,$6)',
    [id_erp || null, descricao, Number(preco_unitario), validade || null, observacao || null, req.usuario.nome]);
  await evento('preco_negociado', `${req.usuario.nome} registrou preço negociado: ${descricao} a R$ ${Number(preco_unitario).toFixed(2)}/un`, { agente: 'analista_muller' });
  res.json({ ok: true });
}));
app.delete('/api/precos-negociados/:id', autenticar, wrap(async (req, res) => { await q('DELETE FROM sede.precos_negociados WHERE id=$1', [req.params.id]); res.json({ ok: true }); }));
app.put('/api/estoque/vinculos', autenticar, wrap(async (req, res) => {
  const { chave, produto_id, unidades, ignorar } = req.body;
  await q(`INSERT INTO sede.estoque_vinculos (chave, produto_id, unidades, ignorar) VALUES ($1,$2,$3,$4)
           ON CONFLICT (chave) DO UPDATE SET produto_id=$2, unidades=$3, ignorar=$4, atualizado_em=now()`, [chave, produto_id || null, Number(unidades) || 1, !!ignorar]);
  res.json({ ok: true });
}));
const cacheImg = new Map();
app.get('/api/img', autenticar, wrap(async (req, res) => {
  const u = String(req.query.u || '');
  if (!/^https:\/\/prod-superon-public-media\.s3-sa-east-1\.amazonaws\.com\//.test(u)) return res.status(400).end();
  let buf = cacheImg.get(u);
  if (!buf) {
    const r = await fetch(u); if (!r.ok) return res.status(404).end();
    const sharp = (await import('sharp')).default;
    buf = await sharp(Buffer.from(await r.arrayBuffer())).flatten({ background: '#ffffff' }).resize(512, 512, { fit: 'contain', background: '#ffffff' }).jpeg({ quality: 85 }).toBuffer();
    if (cacheImg.size > 200) cacheImg.clear();
    cacheImg.set(u, buf);
  }
  res.set({ 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=86400' }).send(buf);
}));

// ---------------- Fotos de rosto (só no banco, só para quem está logado) ----------------
app.get('/api/rosto/:chave', autenticar, wrap(async (req, res) => {
  const m = await one('SELECT mime, dados, atualizado_em FROM sede.midia WHERE chave=$1', [`rosto:${req.params.chave}`]);
  if (!m) return res.status(404).end();
  res.set({ 'Content-Type': m.mime, 'Cache-Control': 'private, max-age=300' }).send(m.dados);
}));
app.put('/api/rosto/:chave', autenticar, wrap(async (req, res) => {
  const m = String(req.body.imagem || '').match(/^data:image\/(png|jpe?g|webp);base64,(.+)$/);
  if (!m) return res.status(400).json({ erro: 'Envie uma imagem.' });
  const sharp = (await import('sharp')).default;
  const buf = await sharp(Buffer.from(m[2], 'base64')).resize(384, 384, { fit: 'cover' }).png().toBuffer();
  await q(`INSERT INTO sede.midia (chave, mime, dados) VALUES ($1,'image/png',$2) ON CONFLICT (chave) DO UPDATE SET dados=$2, atualizado_em=now()`, [`rosto:${req.params.chave}`, buf]);
  await evento('rosto', `${req.usuario.nome} atualizou a foto do rosto de ${req.params.chave}`);
  res.json({ ok: true });
}));
app.delete('/api/rosto/:chave', autenticar, wrap(async (req, res) => {
  await q('DELETE FROM sede.midia WHERE chave=$1', [`rosto:${req.params.chave}`]);
  res.json({ ok: true });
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
  const em = await getConexao('email');
  out.email = { status: em.status, detalhe: em.detalhe, contas: await listarContasEmail(), conectar: urlConectarEmail() };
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
  const fn = { muller: () => sincronizarMuller({ motivo: 'manual' }), ml: async () => ({ ...(await sincronizarPedidosML()), ...(await sincronizarAnunciosML().catch((e) => ({ anuncios_erro: e.message }))) }), radar: sincronizarPedidosRadar, email: sincronizarEmails }[req.params.qual];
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
// ---------------- Coletor de concorrentes (favorito no navegador) ----------------
app.post('/api/coleta', autenticar, express.json({ limit: '2mb' }), wrap(async (req, res) => {
  const b = req.body || {};
  const ofertas = (Array.isArray(b.ofertas) ? b.ofertas : []).slice(0, 200).map((o) => ({
    item_id: String(o.item_id || '').slice(0, 20) || null, preco: Number(o.preco) || null, premium: !!o.premium, frete_gratis: !!o.frete_gratis, full: !!o.full,
    parcelas: String(o.parcelas || '').slice(0, 40), entrega: String(o.entrega || '').slice(0, 160), vendedor: String(o.vendedor || '').slice(0, 80),
    lider: String(o.lider || '').slice(0, 40), vendas_vendedor: String(o.vendas_vendedor || '').slice(0, 30),
  }));
  if (!ofertas.length) return res.status(400).json({ erro: 'Nenhuma oferta encontrada nesta página. Abra "Outras opções de compra" do produto e tente de novo.' });
  const r = await one(`INSERT INTO sede.concorrencia_coletas (catalogo, titulo, url, ofertas, coletado_por) VALUES ($1,$2,$3,$4,$5) RETURNING id`,
    [String(b.catalogo || '').slice(0, 30) || null, String(b.titulo || '').slice(0, 200), String(b.url || '').slice(0, 500), JSON.stringify(ofertas), req.usuario.id]);
  const { resumirOfertas } = await import('./agents/concorrencia.js');
  const resumo = resumirOfertas(ofertas);
  await evento('concorrencia', `Concorrentes coletados: ${String(b.titulo || '').slice(0, 70)} — ${resumo.concorrentes} ofertas, menor R$ ${resumo.menor_preco}`, { agente: 'pesquisador_ml', detalhe: { id: r.id } });
  res.json({ ok: true, id: r.id, ...resumo });
}));
app.get('/coleta', (req, res) => {
  res.type('html').send(`<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Sede · coleta</title>
<body style="font-family:system-ui;background:#0f1218;color:#e5e7eb;display:grid;place-items:center;min-height:100vh;margin:0">
<div id="c" style="max-width:420px;padding:24px;background:#161b24;border:1px solid #2a3240;border-radius:14px">Enviando para a Sede…</div>
<script>
(async()=>{const c=document.getElementById('c');try{const d=JSON.parse(decodeURIComponent(location.hash.slice(1)));history.replaceState(null,'','/coleta');
const r=await fetch('/api/coleta',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',body:JSON.stringify(d)});
const j=await r.json();if(r.status===401){c.innerHTML='Entre na Sede primeiro e depois clique no favorito de novo. <a style="color:#f97316" href="/">Abrir a Sede</a>';return}
if(!r.ok){c.textContent='⚠️ '+(j.erro||'Erro');return}
c.innerHTML='<b style="color:#86efac">✅ Salvo na Sede</b><p style="margin:10px 0 0">'+d.titulo+'</p><p>'+j.concorrentes+' concorrentes · menor R$ '+j.menor_preco+' · mediano R$ '+j.preco_mediano+'<br>Frete grátis: '+j.pct_frete_gratis+'% · Premium: '+j.pct_premium+'% · Full: '+j.pct_full+'%</p><p style="color:#9ca3af;font-size:13px">Peça no chat: "analise os concorrentes coletados".<br>Pode fechar esta aba.</p>';
setTimeout(()=>window.close(),6000)}catch(e){c.textContent='⚠️ Não consegui ler os dados: '+e.message}})();
</script></body></html>`);
});

// ---------------- Garimpo: listagem e exportação ----------------
const COLS_GARIMPO = [
  ['#', 5, (a, i) => i + 1], ['Produto (Müller)', 38, (a) => a.produto], ['Cód. Müller', 11, (a) => a.id_erp], ['EAN', 15, (a) => a.ean],
  ['Un. no anúncio', 9, (a) => a.unidades_anuncio], ['Custo unit.', 11, (a) => a.custo_unitario, 'R$'], ['Fonte do custo', 14, (a) => a.fonte_custo],
  ['Preço ML (ref.)', 13, (a) => a.preco_referencia, 'R$'], ['Tarifa ML', 11, (a) => a.tarifa_ml, 'R$'], ['Frete', 10, (a) => a.frete, 'R$'],
  ['Embalagem', 10, (a) => a.embalagem, 'R$'], ['Imposto', 10, (a) => a.imposto, 'R$'], ['Custo total', 12, (a) => a.custo_total, 'R$'],
  ['Lucro', 11, (a) => a.lucro, 'R$'], ['Margem %', 9, (a) => a.margem_pct / 100, '%'], ['Preço p/ margem alvo', 14, (a) => a.preco_para_margem_alvo, 'R$'],
  ['Ranking ML (mais vendidos)', 14, (a) => (a.ranking_ml ? `${a.ranking_ml}º ${a.categoria_nome || ''}`.trim() : '')], ['Vendas (anúncio ref.)', 12, (a) => a.vendas_anuncio_ref], ['Visitas (máx.)', 11, (a) => a.visitas_max], ['Concorrentes', 11, (a) => a.concorrentes],
  ['Anúncio de referência', 45, (a) => a.anuncio_ref], ['Link', 40, (a) => a.link_ref],
];
app.get('/api/garimpos', autenticar, wrap(async (req, res) => {
  res.json(await many(`SELECT id, params, status, progresso, erro, criado_em, concluido_em, jsonb_array_length(coalesce(resultado->'itens','[]'::jsonb)) itens FROM sede.garimpos ORDER BY id DESC LIMIT 30`));
}));
app.get('/api/garimpos/:id.xlsx', autenticar, wrap(async (req, res) => {
  const g = await one('SELECT * FROM sede.garimpos WHERE id=$1', [req.params.id]);
  if (!g?.resultado) return res.status(404).send('Garimpo não encontrado ou ainda rodando');
  const wb = new ExcelJS.Workbook(); const ws = wb.addWorksheet(`Garimpo ${g.id}`);
  ws.columns = COLS_GARIMPO.map(([h, w]) => ({ header: h, width: w }));
  (g.resultado.itens || []).forEach((a, i) => {
    const row = ws.addRow(COLS_GARIMPO.map(([, , f]) => f(a, i) ?? ''));
    COLS_GARIMPO.forEach(([, , , fmt], c) => { const cell = row.getCell(c + 1); if (fmt === 'R$') cell.numFmt = '"R$" #,##0.00'; if (fmt === '%') cell.numFmt = '0.0%'; });
    const link = row.getCell(COLS_GARIMPO.length); if (a.link_ref) link.value = { text: 'abrir anúncio', hyperlink: a.link_ref };
  });
  ws.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } }; ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F2937' } };
  ws.views = [{ state: 'frozen', ySplit: 1 }]; ws.autoFilter = { from: 'A1', to: { row: 1, column: COLS_GARIMPO.length } };
  const info = wb.addWorksheet('Parâmetros');
  info.addRows([['Garimpo', g.id], ['Gerado em', new Date(g.concluido_em || g.criado_em).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })], ['Quantidade pedida', g.params.quantidade], ['Margem mínima %', g.params.margem_min], ['Vendas mínimas', g.params.vendas_min || '—'], ['Visitas mínimas', g.params.visitas_min || '—'], ['Filtro', g.params.termo || '—'], ['Produtos analisados', g.resultado.analisados], [], ['Avisos'], ...(g.resultado.avisos || []).map((x) => [x])]);
  info.getColumn(1).width = 22; info.getColumn(2).width = 60;
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="garimpo-${g.id}.xlsx"`);
  await wb.xlsx.write(res); res.end();
}));
app.get('/api/garimpos/:id.pdf', autenticar, wrap(async (req, res) => {
  const g = await one('SELECT * FROM sede.garimpos WHERE id=$1', [req.params.id]);
  if (!g?.resultado) return res.status(404).send('Garimpo não encontrado ou ainda rodando');
  const brl = (v) => (v == null ? '—' : `R$ ${Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="garimpo-${g.id}.pdf"`);
  const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 28 }); doc.pipe(res);
  doc.font('Helvetica-Bold').fontSize(15).text(`Garimpo #${g.id} — itens para anunciar no Mercado Livre`);
  doc.font('Helvetica').fontSize(9).fillColor('#555').text(`Margem mínima ${g.params.margem_min}%${g.params.vendas_min ? ` · mínimo ${g.params.vendas_min} vendas` : ''}${g.params.visitas_min ? ` · mínimo ${g.params.visitas_min} visitas` : ''}${g.params.termo ? ` · filtro: ${g.params.termo}` : ''} · ${(g.resultado.itens || []).length} itens · gerado em ${new Date(g.concluido_em || g.criado_em).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}`);
  doc.moveDown(0.6).fillColor('#000');
  const cols = [['#', 20], ['Produto', 190], ['Un.', 28], ['Custo', 58], ['Preço', 60], ['Tarifa', 52], ['Frete', 48], ['Lucro', 55], ['Margem', 46], ['Ranking ML', 70], ['Vendas', 40], ['Conc.', 36]];
  const linha = (vals, bold) => {
    if (doc.y > 540) doc.addPage();
    let x = 28; const y = doc.y; doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(8);
    vals.forEach((v, i) => { doc.text(String(v ?? '—'), x, y, { width: cols[i][1] - 4, ellipsis: true, lineBreak: false }); x += cols[i][1]; });
    doc.moveDown(0.25); doc.x = 28;
  };
  linha(cols.map((c) => c[0]), true);
  (g.resultado.itens || []).forEach((a, i) => linha([i + 1, a.produto, a.unidades_anuncio, brl(a.custo_total), brl(a.preco_referencia ?? a.preco_para_margem_alvo), brl(a.tarifa_ml), brl(a.frete), brl(a.lucro), `${Number(a.margem_pct).toFixed(1)}%`, a.ranking_ml ? `${a.ranking_ml}º` : '—', a.vendas_anuncio_ref ?? '—', a.concorrentes]));
  if ((g.resultado.avisos || []).length) { doc.moveDown(0.8); doc.font('Helvetica-Oblique').fontSize(8).fillColor('#7c2d12').text(`Avisos: ${g.resultado.avisos.join(' · ')}`, 28); }
  doc.end();
}));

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
    await baixarVendas();
  }, cfg.intervalo_pedidos_min, 4000);
  agendar('anuncios-ml', async () => {
    try { const r = await sincronizarAnunciosML(); await statusConexao('ml_anuncios', 'conectado', `${r.anuncios} anúncios lidos`); }
    catch (e) {
      await statusConexao('ml_anuncios', 'erro', e.status === 403
        ? 'O app do Mercado Livre não tem permissão de Anúncios (items). Em developers.mercadolivre.com.br → seu app → Permissões, marque "Publicação e sincronização" (leitura e escrita) e reconecte a conta no Painel de Vendas.'
        : e.message);
    }
  }, 60, 20000);
  agendar('pedidos-radar', async () => { if ((await getConexao('radar')).dados) { await sincronizarPedidosRadar(); await baixarVendas(); } }, cfg.intervalo_pedidos_min, 6000);
  agendar('email', sincronizarEmails, 5, 15000);
  agendar('conversas', async () => {
    const c = await getConfig();
    if (!c.conversas_ativas || conversaAtiva() || !(await iaDisponivel())) return;
    const ult = await one(`SELECT max(criado_em) m FROM sede.conversas`);
    if (ult?.m && Date.now() - new Date(ult.m).getTime() < (c.intervalo_conversas_min || 60) * 60000) return;
    const h = Number(new Date().toLocaleString('en-US', { timeZone: 'America/Sao_Paulo', hour: 'numeric', hour12: false }));
    if (h < 7 || h >= 23) return; // de madrugada a equipe descansa (economiza IA)
    await iniciarConversa({ origem: 'agendada' });
  }, 10, 120000);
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
  .then(() => migrarEstoque())
  .then(() => corrigirEntradasNfCaixa().catch((e) => console.error('[fix nf]', e.message)))
  .then(async () => { const { marcarGarimposInterrompidos } = await import('./agents/garimpo.js'); await marcarGarimposInterrompidos().catch(() => {}); })
  .then(() => {
    app.listen(PORT, () => console.log(`Sede dos Agentes no ar na porta ${PORT}`));
    iniciarRotinas();
  })
  .catch((e) => { console.error('Falha ao migrar o banco', e); process.exit(1); });
