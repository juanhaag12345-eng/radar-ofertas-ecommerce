import { vendasPorFase } from './vendas.js';
import { faturamento, definirMeta, metasDefinidas } from './faturamento.js';
import { iniciarConversa, listarConversas, TEMAS, conversaAtiva, controlarConversa, estadoControle } from './agents/conversas.js';
import express from 'express';
import cookieParser from 'cookie-parser';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import ExcelJS from 'exceljs';
import { montarPlanilha, gerarRelatorioSemanal, verificarRelatorioSemanal, linhasCatalogo } from './relatorioCatalogo.js';
import PDFDocument from 'pdfkit';
import { documentoPDF, documentoXLSX } from './documentos.js';
import { statusWhatsApp, conectarWhatsApp, desconectarWhatsApp, listarGrupos, iniciarWhatsApp } from './connectors/whatsapp.js';
import { enviarRelatorioVendas, verificarAgendaRelatorio, normalizarHorarios, imagemRelatorioAtual, verificarAgendaDespachos, enviarDespachos, imagemDespachosAtual } from './envioRelatorio.js';
import { textoRelatorioVendas, painelVendas } from './relatorioVendas.js';
import * as MPago from './connectors/mercadopago.js';
import * as Radar from './agents/radarOportunidades.js';
import { verificarNovasVendas, dadosVenda } from './avisoVenda.js';
import { iniciarGrupoChat } from './agents/grupoChat.js';
import { aplicarContagem2912, aplicarPanettone2912 } from './contagem2912.js';
import { migrarSincEstoque, sincronizarEstoqueAnuncios, planejarShopee, resultadoShopee } from './sincEstoque.js';
import { migrarCompras, iniciarComprador, rotinaComprador, planejarCompras, verificarCompras, pdfPedido, pdfDoPedido, reenviarAprovacao, aoMensagemGrupo } from './agents/comprador.js';
import { receberPedidosShopee } from './connectors/shopee.js';
import { shopeeApiConfigurada, linkAutorizacao, trocarCodigo, sincronizarShopeeApi } from './connectors/shopeeApi.js';
import { imagemVenda } from './cartaoVenda.js';
import { migrate, q, one, many } from './db.js';
import { getConfig, setConfig, getConexao, salvarConexao, statusConexao, onEvento, evento } from './core.js';
import { sincronizarMuller, loginMuller, buscarProdutosMuller, produtoMuller } from './connectors/muller.js';
import * as MLsync from './connectors/ml.js';
import { sincronizarPedidosML, sincronizarAnunciosML, listarContas, contaPrincipal, juntarVendasDuplicadas } from './connectors/ml.js';
import { sincronizarPedidosRadar, testarRadar } from './connectors/radar.js';
import { sincronizarEmails, listarContasEmail, urlConectarEmail } from './connectors/email.js';
import { migrarEstoque, baixarVendas, entradaPorNf, resumoEstoque, corrigirEntradasNfCaixa, corrigirCustoPorCaixa, corrigirCustoPorCaixaNome, corrigirKitsShopee } from './estoque.js';
import { simularVendaML, compararFracoes } from './calc/simulacao.js';
import { AGENTES, CENTRAL } from './agents/definicoes.js';
import { conversar, rodarCiclo, rodarRodadaCompleta, iaDisponivel } from './agents/cerebro.js';
import { decidir, executar } from './agents/executor.js';
import { resumoOperacao, apuracaoFiscal } from './agents/ferramentas.js';
import { rotaWidget } from './widget.js';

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
          , raw->>'despacho_manual' AS despacho_manual FROM sede.pedidos WHERE aguardando_envio ORDER BY prazo_despacho NULLS LAST, emitido_em LIMIT 150`),
    many(`SELECT p.id, p.agente, p.tipo, p.titulo, p.resumo, p.pontuacao, p.status, p.criado_em, p.decidido_em, p.motivo, p.resultado,
                 p.dados - 'produto_radar' - 'simulacao' AS dados, p.dados->'simulacao' AS simulacao, p.dados->'produto_radar' AS produto_radar, u.nome AS decidido_por
          FROM sede.propostas p LEFT JOIN sede.usuarios u ON u.id=p.decidido_por
          WHERE p.status IN ('pendente','executando','erro') OR (p.decidido_em > now() - interval '3 days' AND p.status <> 'descartada')
          ORDER BY (p.status='pendente') DESC, p.pontuacao DESC NULLS LAST, p.criado_em DESC LIMIT 80`),
    many('SELECT * FROM sede.eventos ORDER BY id DESC LIMIT 60'),
    resumoOperacao(),
    many('SELECT chave, status, detalhe, ultimo_ok, ultimo_erro FROM sede.conexoes'),
    many('SELECT id, nome, papel, ultimo_acesso FROM sede.usuarios ORDER BY id'),
    many(`SELECT to_char(date_trunc('day', emitido_em AT TIME ZONE 'America/Sao_Paulo'), 'DD/MM') dia, canal, count(*)::int pedidos, sum(total)::numeric(12,2) total
          FROM sede.pedidos WHERE emitido_em > now() - interval '7 days' AND status NOT IN ('cancelled','cancelado','pagamento_pendente')
            AND (canal = 'radar' OR canal = 'ml' AND conta = coalesce((SELECT valor #>> '{}' FROM sede.config WHERE chave='ml_conta_principal'), 'JD STORE'))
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
  try { const refs = await Radar.referenciasCatalogo(propostas); for (const pr of propostas) if (refs.has(pr.id)) pr.ref = refs.get(pr.id); } catch { /* sem referência */ }
  res.json({
    usuario: req.usuario, agentes, central: CENTRAL, pedidos, nfes, emails, fiscal, estoque, propostas, eventos, resumo, conexoes, usuarios,
    quadro: { vendas: quadroVendas, sugestoes: quadroSugestoes }, relatorios, ia: await iaDisponivel(),
    config: { margem_minima_pct: cfg.margem_minima_pct, meta_mensal: cfg.meta_mensal, ml_conta_principal: cfg.ml_conta_principal },
    sync_ml_em: MLsync.ultimaSyncML, sync_shopee_em: cfg.shopee_visto_em || null,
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
  if (aprovar) sincronizarEstoqueAnuncios().catch((e) => console.error('[estoque-sync]', e.message)); // entrou mercadoria: reativa anúncios pausados por falta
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
app.get('/api/diag/mp', autenticar, wrap(async (req, res) => {
  if (req.usuario.papel !== 'diretor') return res.status(403).json({ erro: 'só diretoria' });
  const { mlApi } = await import('./connectors/ml.js');
  const path = String(req.query.path || '');
  if (!path.startsWith('/')) return res.status(400).json({ erro: 'path inválido' });
  try { res.json(await mlApi(`https://api.mercadopago.com${path}`, { conta: req.query.conta })); } catch (e) { res.status(200).json({ erro: e.message, corpo: e.body }); }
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
  res.json({ ao_vivo: conversaAtiva(), controle: estadoControle(), automaticas: !!(await getConfig()).conversas_ativas, temas: Object.fromEntries(Object.entries(TEMAS).map(([k, t]) => [k, t.nome])), conversas: await listarConversas(Number(req.query.limite) || 30) });
}));
app.post('/api/conversas/controle', autenticar, wrap(async (req, res) => {
  if (req.usuario.papel !== 'diretor') return res.status(403).json({ erro: 'Só o Diretor controla a reunião.' });
  try { res.json(controlarConversa(req.body?.acao)); } catch (e) { res.status(400).json({ erro: e.message }); }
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

// Foto do catálogo da Müller em JPEG 1000x1000 (fundo branco) para subir nos anúncios da Shopee pelo navegador.
// Só fotos públicas de produto do catálogo; libera o site da Central do Vendedor da Shopee a ler.
app.get('/publico/foto/:idErp.jpg', wrap(async (req, res) => {
  const p = await one('SELECT imagem FROM sede.muller_produtos WHERE id_erp=$1', [String(req.params.idErp)]);
  if (!p?.imagem) return res.status(404).end();
  const r = await fetch(p.imagem); if (!r.ok) return res.status(404).end();
  const sharp = (await import('sharp')).default;
  const buf = await sharp(Buffer.from(await r.arrayBuffer())).flatten({ background: '#ffffff' }).resize(900, 900, { fit: 'contain', background: '#ffffff' })
    .extend({ top: 50, bottom: 50, left: 50, right: 50, background: '#ffffff' }).jpeg({ quality: 90 }).toBuffer();
  res.set({ 'Content-Type': 'image/jpeg', 'Access-Control-Allow-Origin': 'https://seller.shopee.com.br', 'Cache-Control': 'public, max-age=86400' }).send(buf);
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
// Expedição: força a leitura do ML agora (botão "Atualizar agora")
let syncAgora = null;
app.post('/api/expedicao/atualizar', autenticar, wrap(async (req, res) => {
  syncAgora = syncAgora || sincronizarPedidosML().then(() => baixarVendas()).finally(() => { syncAgora = null; });
  await syncAgora;
  res.json({ ok: true, em: MLsync.ultimaSyncML });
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
  if (b.catalogo) Radar.reavaliarCatalogo(String(b.catalogo)).catch(() => {});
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
// Layout padrão do relatório de garimpo (mesmo modelo no Excel e no PDF)
const n2 = (v) => (v == null || v === '' ? null : Number(v));
const COLS_GARIMPO = [
  { h: '#', w: 22, xl: 5, v: (a, i) => i + 1, al: 'center' },
  { h: 'Produto (Müller)', w: 156, xl: 42, v: (a) => a.produto, al: 'left', bold: true },
  { h: 'Cód. Müller', w: 44, xl: 11, v: (a) => a.id_erp, al: 'center' },
  { h: 'EAN', w: 70, xl: 16, v: (a) => a.ean || '', al: 'center' },
  { h: 'Un. cx', w: 30, xl: 7, v: (a) => a.un_caixa ?? '', al: 'center' },
  { h: 'Un. anúncio', w: 34, xl: 9, v: (a) => a.unidades_anuncio, al: 'center' },
  { h: 'Custo un. (R$)', w: 44, xl: 11, v: (a) => n2(a.custo_unitario), al: 'right', num: true },
  { h: 'Custo anúncio (R$)', w: 46, xl: 12, v: (a) => n2(a.custo_total), al: 'right', num: true },
  { h: 'Preço venda (R$)', w: 46, xl: 12, v: (a) => n2(a.preco_referencia ?? a.preco_para_margem_alvo), al: 'right', num: true },
  { h: 'Tarifa ML (R$)', w: 40, xl: 11, v: (a) => n2(a.tarifa_ml), al: 'right', num: true },
  { h: 'Frete (R$)', w: 38, xl: 10, v: (a) => n2(a.frete), al: 'right', num: true },
  { h: 'Emb. (R$)', w: 34, xl: 9, v: (a) => n2(a.embalagem), al: 'right', num: true },
  { h: 'Lucro (R$)', w: 40, xl: 11, v: (a) => n2(a.lucro), al: 'right', num: true },
  { h: 'Margem', w: 38, xl: 9, v: (a) => (a.margem_pct == null ? null : a.margem_pct / 100), al: 'right', pct: true },
  { h: 'Passa X%?', w: 36, xl: 9, v: (a, i, g) => (a.margem_pct >= Number(g.params.margem_min) - 0.05 ? 'Sim' : 'Não'), al: 'center', passa: true },
  { h: 'Vend. catál.', w: 36, xl: 10, v: (a) => a.vendedores_catalogo ?? a.concorrentes ?? '', al: 'center' },
  { h: 'Top 20', w: 30, xl: 8, v: (a) => (a.ranking_ml && a.ranking_ml <= 20 ? a.ranking_ml : ''), al: 'center' },
  { h: 'Catálogo', w: 40, xl: 12, v: (a) => a.link_ref || '', al: 'center', link: true },
];
const tituloGarimpo = (g) => `Garimpo #${g.id} — itens para aprovar — margem mínima ${g.params.margem_min}%${g.params.termo ? ` · ${g.params.termo}` : ''}`;
const brPDF = (v, c) => (v == null || v === '' ? '' : c.pct ? `${(v * 100).toFixed(1).replace('.', ',')}%` : c.num ? Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : String(v));

app.get('/api/garimpos', autenticar, wrap(async (req, res) => {
  res.json(await many(`SELECT id, params, status, progresso, erro, criado_em, concluido_em, jsonb_array_length(coalesce(resultado->'itens','[]'::jsonb)) itens FROM sede.garimpos ORDER BY id DESC LIMIT 30`));
}));
app.get('/api/garimpos/:id.xlsx', autenticar, wrap(async (req, res) => {
  const g = await one('SELECT * FROM sede.garimpos WHERE id=$1', [req.params.id]);
  if (!g?.resultado) return res.status(404).send('Garimpo não encontrado ou ainda sem itens');
  const cols = COLS_GARIMPO.map((c) => ({ ...c, h: c.passa ? `Passa ${g.params.margem_min}%?` : c.h }));
  const wb = new ExcelJS.Workbook(); const ws = wb.addWorksheet(`Garimpo ${g.id}`, { pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 } });
  ws.mergeCells(1, 1, 1, cols.length);
  ws.getCell(1, 1).value = tituloGarimpo(g); ws.getCell(1, 1).font = { bold: true, size: 13, color: { argb: 'FF1E2A45' } };
  ws.addRow([]);
  const head = ws.getRow(3); cols.forEach((c, i) => { const cell = head.getCell(i + 1); cell.value = c.h; cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10 }; cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E2A45' } }; cell.alignment = { vertical: 'middle', horizontal: c.al === 'left' ? 'left' : 'center', wrapText: true }; cell.border = { right: { style: 'thin', color: { argb: 'FF3B4A6B' } } }; });
  head.height = 32;
  (g.resultado.itens || []).forEach((a, i) => {
    const row = ws.addRow(cols.map((c) => c.v(a, i, g) ?? ''));
    cols.forEach((c, k) => {
      const cell = row.getCell(k + 1);
      cell.alignment = { vertical: 'middle', horizontal: c.al, wrapText: !!c.bold };
      cell.font = { size: 10, bold: !!c.bold };
      if (i % 2 === 1) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEEF2F8' } };
      cell.border = { bottom: { style: 'thin', color: { argb: 'FFDDE3EC' } } };
      if (c.num) cell.numFmt = '#,##0.00';
      if (c.pct) cell.numFmt = '0.0%';
      if (c.passa) cell.font = { size: 10, bold: true, color: { argb: cell.value === 'Sim' ? 'FF15803D' : 'FFB91C1C' } };
      if (c.link && a.link_ref) { cell.value = { text: 'Abrir', hyperlink: a.link_ref }; cell.font = { size: 10, color: { argb: 'FF2563EB' }, underline: true }; }
    });
  });
  cols.forEach((c, i) => { ws.getColumn(i + 1).width = c.xl; });
  ws.views = [{ state: 'frozen', ySplit: 3 }];
  ws.autoFilter = { from: { row: 3, column: 1 }, to: { row: 3, column: cols.length } };
  const info = wb.addWorksheet('Parâmetros');
  info.addRows([['Garimpo', g.id], ['Gerado em', new Date(g.concluido_em || g.criado_em).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })], ['Quantidade pedida', g.params.quantidade], ['Margem mínima %', g.params.margem_min], ['Vendas mínimas', g.params.vendas_min || '—'], ['Filtro', g.params.termo || '—'], ['Produtos analisados', g.resultado.analisados ?? '—'], [], ['Avisos'], ...(g.resultado.avisos || []).map((x) => [x])]);
  info.getColumn(1).width = 22; info.getColumn(2).width = 80;
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="garimpo-${g.id}.xlsx"`);
  await wb.xlsx.write(res); res.end();
}));
app.get('/api/garimpos/:id.pdf', autenticar, wrap(async (req, res) => {
  const g = await one('SELECT * FROM sede.garimpos WHERE id=$1', [req.params.id]);
  if (!g?.resultado) return res.status(404).send('Garimpo não encontrado ou ainda sem itens');
  const cols = COLS_GARIMPO.map((c) => ({ ...c, h: c.passa ? `Passa ${g.params.margem_min}%?` : c.h }));
  const W = cols.reduce((s, c) => s + c.w, 0);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `${req.query.baixar ? 'attachment' : 'inline'}; filename="garimpo-${g.id}.pdf"`);
  const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 0, bufferPages: true }); doc.pipe(res);
  const PW = 842; const PH = 595; const X0 = (PW - W) / 2; const TOPO = 34; const FUNDO = PH - 34;
  const AZUL = '#1E2A45'; const ZEBRA = '#EEF2F8'; const LINHA = '#DDE3EC';
  const cabecalho = () => {
    let x = X0; const y = TOPO; const h = 30;
    doc.rect(X0, y, W, h).fill(AZUL);
    doc.font('Helvetica-Bold').fontSize(6.8).fillColor('#FFFFFF');
    for (const c of cols) { doc.text(c.h, x + 3, y + 5, { width: c.w - 6, height: h - 6, align: c.al === 'left' ? 'left' : 'left' }); x += c.w; }
    doc.y = y + h;
  };
  let pagina = 1;
  doc.font('Helvetica-Bold').fontSize(12).fillColor(AZUL).text(tituloGarimpo(g), X0, 12, { width: W });
  cabecalho();
  (g.resultado.itens || []).forEach((a, i) => {
    const vals = cols.map((c) => brPDF(c.v(a, i, g), c));
    doc.font('Helvetica-Bold').fontSize(7);
    const hProd = doc.heightOfString(vals[1], { width: cols[1].w - 6 });
    const h = Math.max(16, hProd + 7);
    if (doc.y + h > FUNDO) { doc.addPage(); pagina++; cabecalho(); }
    const y = doc.y;
    if (i % 2 === 1) doc.rect(X0, y, W, h).fill(ZEBRA);
    doc.moveTo(X0, y + h).lineTo(X0 + W, y + h).lineWidth(0.5).strokeColor(LINHA).stroke();
    let x = X0;
    cols.forEach((c, k) => {
      const v = vals[k];
      const ty = y + (h - 8) / 2 + (c.bold && hProd > 9 ? -(hProd - 8) / 2 : 0);
      if (c.link && a.link_ref) {
        doc.font('Helvetica').fontSize(7).fillColor('#2563EB').text('Abrir', x + 3, y + (h - 8) / 2, { width: c.w - 6, align: 'center', link: a.link_ref, underline: true });
      } else {
        doc.font(c.bold || c.passa ? 'Helvetica-Bold' : 'Helvetica').fontSize(7)
          .fillColor(c.passa ? (v === 'Sim' ? '#15803D' : '#B91C1C') : '#111827')
          .text(v, x + 3, ty, { width: c.w - 6, align: c.al, lineBreak: !!c.bold });
      }
      x += c.w;
    });
    doc.y = y + h;
  });
  if ((g.resultado.avisos || []).length) {
    if (doc.y + 40 > FUNDO) { doc.addPage(); pagina++; }
    doc.font('Helvetica-Oblique').fontSize(7).fillColor('#7C2D12').text(`Avisos: ${g.resultado.avisos.join(' · ')}`, X0, doc.y + 10, { width: W });
  }
  const total = doc.bufferedPageRange().count;
  for (let p = 0; p < total; p++) {
    doc.switchToPage(p);
    doc.font('Helvetica').fontSize(7.5).fillColor('#6B7280');
    doc.text(`${tituloGarimpo(g)} — gerado em ${new Date(g.concluido_em || g.criado_em).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}`, X0, PH - 22, { width: W - 80, lineBreak: false });
    doc.text(`Página ${p + 1}`, X0 + W - 80, PH - 22, { width: 80, align: 'right', lineBreak: false });
  }
  doc.end();
}));

// ---------------- WhatsApp: relatório de vendas no grupo ----------------
const soDiretor = (req, res) => { if (req.usuario.papel !== 'diretor') { res.status(403).json({ erro: 'Só a Diretoria altera o WhatsApp.' }); return false; } return true; };
async function painelWhatsApp() {
  const cfg = await getConfig();
  return {
    ...statusWhatsApp(),
    config: { despachos: !!cfg.whatsapp_despachos_ativo, despachos_horario: cfg.whatsapp_despachos_horario || '07:00', aviso_venda: !!cfg.aviso_venda_ativo, ativo: !!cfg.whatsapp_relatorio_ativo, grupo_id: cfg.whatsapp_grupo_id, grupo_nome: cfg.whatsapp_grupo_nome, horarios: normalizarHorarios(cfg.whatsapp_relatorio_horarios), contas: cfg.whatsapp_relatorio_contas },
    envios: await many(`SELECT id, tipo, slot, destino_nome, ok, erro, criado_em FROM sede.whatsapp_envios ORDER BY id DESC LIMIT 8`),
  };
}
app.get('/api/whatsapp', autenticar, wrap(async (req, res) => res.json(await painelWhatsApp())));
app.post('/api/whatsapp/conectar', autenticar, wrap(async (req, res) => {
  if (!soDiretor(req, res)) return;
  await conectarWhatsApp({ telefone: req.body?.telefone });
  for (let i = 0; i < 20 && (['conectando', 'reconectando'].includes(statusWhatsApp().status) || (req.body?.telefone && !statusWhatsApp().codigo && !statusWhatsApp().erro)); i++) await new Promise((r) => setTimeout(r, 500));
  res.json(await painelWhatsApp());
}));
app.post('/api/whatsapp/desconectar', autenticar, wrap(async (req, res) => {
  if (!soDiretor(req, res)) return;
  await desconectarWhatsApp();
  await setConfig({ whatsapp_relatorio_ativo: false });
  res.json(await painelWhatsApp());
}));
app.get('/api/whatsapp/grupos', autenticar, wrap(async (req, res) => res.json(await listarGrupos())));
app.put('/api/whatsapp/config', autenticar, wrap(async (req, res) => {
  if (!soDiretor(req, res)) return;
  const b = req.body || {}; const patch = {};
  if ('ativo' in b) patch.whatsapp_relatorio_ativo = !!b.ativo;
  if ('aviso_venda' in b) patch.aviso_venda_ativo = !!b.aviso_venda;
  if ('despachos' in b) patch.whatsapp_despachos_ativo = !!b.despachos;
  if ('grupo_id' in b) { patch.whatsapp_grupo_id = String(b.grupo_id || ''); patch.whatsapp_grupo_nome = String(b.grupo_nome || ''); }
  if ('horarios' in b) {
    const h = normalizarHorarios(b.horarios);
    if (!h.length) return res.status(400).json({ erro: 'Informe pelo menos um horário (ex.: 09:00, 16:00, 21:00).' });
    patch.whatsapp_relatorio_horarios = h;
  }
  if ('contas' in b) patch.whatsapp_relatorio_contas = String(b.contas || 'principal');
  const cfg = await setConfig(patch);
  if (cfg.whatsapp_relatorio_ativo && !cfg.whatsapp_grupo_id) await setConfig({ whatsapp_relatorio_ativo: false });
  await evento('config', `${req.usuario.nome} ajustou o relatório de vendas no WhatsApp`);
  res.json(await painelWhatsApp());
}));
app.post('/api/whatsapp/enviar-agora', autenticar, wrap(async (req, res) => {
  const r = await enviarRelatorioVendas({ usuarioId: req.usuario.id, tipo: 'manual' });
  res.json({ ok: true, texto: r.texto });
}));
// ---------------- Mercado Pago: saldo, a receber e estoque ----------------
// ---------------- Coletor automático (extensão do Chrome da Diretoria) ----------------
async function chaveColetor(criar) {
  const cfg = await getConfig();
  if (cfg.coletor_chave || !criar) return cfg.coletor_chave || null;
  const { randomBytes } = await import('node:crypto');
  const k = randomBytes(24).toString('hex');
  await setConfig({ coletor_chave: k });
  return k;
}
const autColetor = wrap(async (req, res, next) => {
  const k = await chaveColetor(false);
  if (!k || req.get('x-sede-chave') !== k) return res.status(401).json({ erro: 'chave do coletor inválida' });
  next();
});
app.get('/api/coletor/extensao.zip', autenticar, wrap(async (req, res) => {
  if (req.usuario.papel !== 'diretor') return res.status(403).send('Só a Diretoria');
  const fs = await import('node:fs/promises'); const path = await import('node:path');
  const { default: JSZip } = await import('jszip');
  const dir = path.join(path.dirname(new URL(import.meta.url).pathname), 'extensao');
  const base = `${req.protocol}://${req.get('host')}`.replace(/^http:/, 'https:');
  const chave = await chaveColetor(true);
  const zip = new JSZip(); const pasta = zip.folder('sede-coletor');
  for (const f of ['manifest.json', 'background.js']) pasta.file(f, (await fs.readFile(path.join(dir, f), 'utf8')).replaceAll('__SEDE__', base).replaceAll('__CHAVE__', chave));
  const buf = await zip.generateAsync({ type: 'nodebuffer' });
  res.setHeader('Content-Type', 'application/zip'); res.setHeader('Content-Disposition', 'attachment; filename="sede-coletor.zip"');
  res.send(buf);
}));
app.get('/api/coletor/fila', autColetor, wrap(async (req, res) => {
  await setConfig({ coletor_visto_em: new Date().toISOString() });
  res.json({ itens: await Radar.filaColetor(Math.min(10, Number(req.query.n) || 4)) });
}));
app.post('/api/coletor/precos', autColetor, wrap(async (req, res) => {
  const b = req.body || {};
  if (b.erro) { await setConfig({ coletor_erro: { em: new Date().toISOString(), msg: String(b.erro).slice(0, 200) } }); await evento('alerta', `Coletor de preços: ${String(b.erro).slice(0, 160)}`); return res.json({ ok: true }); }
  const cat = String(b.catalogo || '').match(/^MLB\d+$/) ? b.catalogo : null;
  const ofertas = (Array.isArray(b.ofertas) ? b.ofertas : []).slice(0, 60).map((o) => ({ preco: Number(o.preco) || null, ganhador: !!o.ganhador })).filter((o) => o.preco > 0);
  if (!cat || !ofertas.length) return res.json({ ok: false });
  const vendidos = Number.isFinite(Number(b.vendidos)) && Number(b.vendidos) >= 0 ? Math.round(Number(b.vendidos)) : null;
  await one(`INSERT INTO sede.concorrencia_coletas (catalogo, titulo, url, ofertas, meta) VALUES ($1,$2,$3,$4,$5) RETURNING id`, [cat, String(b.titulo || '').slice(0, 200), String(b.url || '').slice(0, 300), JSON.stringify(ofertas), JSON.stringify({ vendidos, vendidos_txt: String(b.vendidos_txt || '').slice(0, 40) || null, condicoes: String(b.condicoes || '').slice(0, 200) || null, vendedores: Number.isFinite(Number(b.vendedores)) && Number(b.vendedores) > 0 ? Math.round(Number(b.vendedores)) : null, imagem: /^https:\/\/[\w.-]*(mlstatic|mercadolivre|mercadolibre)\.[\w./%~?=&-]{5,400}$/i.test(String(b.imagem || '')) ? String(b.imagem) : null })]);
  await setConfig({ coletor_erro: null, coletor_ultima: new Date().toISOString() });
  res.json({ ok: true, ...(await Radar.reavaliarCatalogo(cat)) });
}));
app.post('/api/coletor/shopee', autColetor, wrap(async (req, res) => {
  const b = req.body || {};
  if (b.erro) {
    const cfg = await getConfig();
    const ultimo = cfg.shopee_erro?.msg === String(b.erro).slice(0, 200) && Date.now() - new Date(cfg.shopee_erro.em) < 6 * 3600e3;
    await setConfig({ shopee_erro: { em: new Date().toISOString(), msg: String(b.erro).slice(0, 200) } });
    if (!ultimo) await evento('alerta', `Shopee: ${String(b.erro).slice(0, 160)}`);
    return res.json({ ok: true });
  }
  const r = await receberPedidosShopee(Array.isArray(b.pedidos) ? b.pedidos : []);
  if (r.novos || r.atualizados) await baixarVendas().catch(() => {});
  res.json({ ok: true, ...r });
}));
// Shopee × estoque físico: a extensão manda os anúncios e recebe o estoque que cada variação deve ter
app.post('/api/coletor/shopee-estoque', autColetor, wrap(async (req, res) => res.json(await planejarShopee(req.body?.anuncios || []))));
app.post('/api/coletor/shopee-estoque/resultado', autColetor, wrap(async (req, res) => res.json(await resultadoShopee(req.body?.feitos || []))));
// Shopee API oficial: autorizar a loja e receber o retorno
app.get('/api/shopee/conectar', autenticar, wrap(async (req, res) => {
  if (req.usuario.papel !== 'diretor') return res.status(403).send('Só a Diretoria');
  if (!shopeeApiConfigurada()) return res.status(400).send('Faltam SHOPEE_PARTNER_ID e SHOPEE_PARTNER_KEY nas variáveis do Railway.');
  res.redirect(linkAutorizacao(`https://${req.get('host')}/api/shopee/callback`));
}));
app.get('/api/shopee/callback', autenticar, wrap(async (req, res) => {
  try {
    await trocarCodigo(String(req.query.code || ''), String(req.query.shop_id || ''));
    sincronizarShopeeApi().then(() => baixarVendas()).catch((e) => console.error('[shopee-api]', e.message));
    res.redirect('/?shopee=conectada');
  } catch (e) { res.status(400).send(`Não consegui conectar a Shopee: ${e.message}`); }
}));
// Importação manual (Diretoria logada) — mesmo formato da extensão
app.post('/api/shopee/importar', autenticar, wrap(async (req, res) => {
  if (req.usuario.papel !== 'diretor') return res.status(403).json({ erro: 'Só a Diretoria' });
  const r = await receberPedidosShopee(Array.isArray(req.body?.pedidos) ? req.body.pedidos : []);
  await baixarVendas().catch(() => {});
  res.json({ ok: true, ...r });
}));
// "Já despachei": tira da expedição na hora, sem esperar a agência/ML confirmar
app.post('/api/pedidos/:id/despachado', autenticar, wrap(async (req, res) => {
  const desfazer = !!req.body?.desfazer;
  const p = await one(`UPDATE sede.pedidos SET aguardando_envio=${desfazer ? 'true' : 'false'},
      fase=${desfazer ? "'pendente'" : "'despachada'"}, fase_em=now(), despachado_em=${desfazer ? 'NULL' : 'coalesce(despachado_em, now())'},
      raw = ${desfazer ? "raw - 'despacho_manual'" : "coalesce(raw,'{}'::jsonb) || jsonb_build_object('despacho_manual', now(), 'despacho_por', $2::text)"}, atualizado_em=now()
    WHERE id=$1 RETURNING id, numero, itens`, desfazer ? [req.params.id] : [req.params.id, req.usuario.nome]);
  if (!p) return res.status(404).json({ erro: 'venda não encontrada' });
  await evento('envio_despachado', `${desfazer ? 'Desfeito o despacho de' : `${req.usuario.nome} marcou como despachada`} #${p.numero} — ${(p.itens || []).map((i) => `${i.quantidade}× ${i.titulo}`).join(', ').slice(0, 100)}`, { agente: 'deposito', detalhe: { id: p.id } });
  res.json({ ok: true });
}));
app.get('/api/coletor/status', autenticar, wrap(async (req, res) => {
  const cfg = await getConfig();
  const n = await one(`SELECT count(*)::int n FROM sede.concorrencia_coletas WHERE criado_em > now() - interval '24 hours'`);
  const sh = await one(`SELECT count(*)::int n, max(emitido_em) ultimo FROM sede.pedidos WHERE canal='shopee'`);
  res.json({ instalado: !!cfg.coletor_visto_em, visto_em: cfg.coletor_visto_em || null, ultima: cfg.coletor_ultima || null, erro: cfg.coletor_erro || null, coletas_24h: n.n,
    shopee: { visto_em: cfg.shopee_visto_em || null, erro: cfg.shopee_erro || null, pedidos: sh.n, ultimo_pedido: sh.ultimo,
      api: { configurada: shopeeApiConfigurada(), conectada: !!cfg.shopee_api?.refresh_token, lido_em: cfg.shopee_api_lido_em || null, erro: cfg.shopee_api_erro || null } } });
}));
// ---------------- Calculadora do Simples Nacional ----------------
app.get('/api/simples', autenticar, wrap(async (req, res) => {
  const cfg = await getConfig();
  const fat = await one(`SELECT
      coalesce(sum(total) FILTER (WHERE emitido_em >= date_trunc('month', now() AT TIME ZONE 'America/Sao_Paulo') - interval '12 months' AND emitido_em < date_trunc('month', now() AT TIME ZONE 'America/Sao_Paulo')),0)::numeric(14,2) rbt12_todas,
      coalesce(sum(total) FILTER (WHERE emitido_em >= date_trunc('month', now() AT TIME ZONE 'America/Sao_Paulo')),0)::numeric(14,2) mes_atual,
      min(emitido_em) primeira
    FROM sede.pedidos WHERE status NOT IN ('cancelled','cancelado','pagamento_pendente')`);
  res.json({ anexo: cfg.simples_anexo, contabilidade_mensal: Number(cfg.simples_contabilidade_mensal), despesas_pct: Number(cfg.simples_despesas_pct), imposto_pct_atual: Number(cfg.imposto_pct),
    rbt12_sede: Number(fat.rbt12_todas), faturamento_mes_atual: Number(fat.mes_atual), dados_desde: fat.primeira });
}));
app.put('/api/simples', autenticar, wrap(async (req, res) => {
  if (req.usuario.papel !== 'diretor') return res.status(403).json({ erro: 'Só a Diretoria altera os parâmetros.' });
  const b = req.body || {}; const patch = {};
  if (b.anexo && ['I', 'II', 'III', 'IV', 'V'].includes(b.anexo)) patch.simples_anexo = b.anexo;
  if (b.contabilidade_mensal != null && Number(b.contabilidade_mensal) >= 0) patch.simples_contabilidade_mensal = Number(b.contabilidade_mensal);
  if (b.despesas_pct != null && Number(b.despesas_pct) >= 0 && Number(b.despesas_pct) <= 50) patch.simples_despesas_pct = Number(b.despesas_pct);
  if (b.aplicar_imposto_pct != null && Number(b.aplicar_imposto_pct) >= 0 && Number(b.aplicar_imposto_pct) < 40) patch.imposto_pct = Number(b.aplicar_imposto_pct);
  await setConfig(patch);
  if (patch.imposto_pct != null) await evento('config', `${req.usuario.nome} passou a usar ${patch.imposto_pct}% de imposto (Simples Nacional) nas contas de margem`);
  res.json({ ok: true });
}));
app.get('/api/oportunidades', autenticar, wrap(async (req, res) => res.json(await Radar.listarOportunidades({ limite: Number(req.query.limite) || 40 }))));
app.get('/api/oportunidades/:id', autenticar, wrap(async (req, res) => { const o = await Radar.lerOportunidade(req.params.id); if (!o) return res.status(404).json({ erro: 'não encontrada' }); res.json(o); }));
app.post('/api/oportunidades/varrer', autenticar, wrap(async (req, res) => { Radar.cicloRadar().catch((e) => console.error('[radar]', e.message)); res.json({ ok: true }); }));
app.get('/api/situacao', autenticar, wrap(async (req, res) => res.json(await MPago.situacaoGeral({ forcar: !!req.query.forcar }))));
app.post('/api/boletos/pago', autenticar, wrap(async (req, res) => {
  if (req.usuario.papel !== 'diretor') return res.status(403).json({ erro: 'Só a Diretoria marca boletos.' });
  await MPago.marcarBoletoPago(Number(req.body?.nf_id), String(req.body?.numero || ''), req.usuario.id, req.body?.pago !== false);
  await evento('financeiro', `${req.usuario.nome} marcou boleto da NF ${req.body?.nf || req.body?.nf_id} como ${req.body?.pago === false ? 'em aberto' : 'pago'}`);
  res.json(await MPago.situacaoGeral({ forcar: true }));
}));
app.get('/api/financeiro', autenticar, wrap(async (req, res) => res.json(await MPago.resumoFinanceiro())));
app.post('/api/financeiro/atualizar', autenticar, wrap(async (req, res) => {
  const erros = [];
  await MPago.atualizarAReceber().catch((e) => erros.push(`A receber: ${e.message}`));
  if ((await getConfig()).mp_saldo_ativo) await MPago.atualizarSaldo({ esperarMin: 2 }).catch((e) => erros.push(`Saldo: ${e.message}`));
  res.json({ ...(await MPago.resumoFinanceiro()), erros });
}));
app.post('/api/financeiro/ativar-saldo', autenticar, wrap(async (req, res) => {
  if (req.usuario.papel !== 'diretor') return res.status(403).json({ erro: 'Só a Diretoria ativa.' });
  await MPago.ativarRelatorioSaldo();
  MPago.atualizarSaldo().catch((e) => console.error('[mp] saldo', e.message));
  res.json(await MPago.resumoFinanceiro());
}));
app.get('/api/painel-vendas', autenticar, wrap(async (req, res) => res.json(await painelVendas({ forcar: !!req.query.forcar }))));
app.get('/api/aviso-venda/previa.png', autenticar, wrap(async (req, res) => {
  const p = await one(`SELECT * FROM sede.pedidos WHERE canal IN ('ml','shopee') AND status='paid' ${req.query.pedido ? 'AND numero=$1' : ''} ORDER BY emitido_em DESC LIMIT 1`, req.query.pedido ? [String(req.query.pedido)] : []);
  if (!p) return res.status(404).send('sem pedido');
  const png = imagemVenda(await dadosVenda(p, await getConfig()));
  res.setHeader('Content-Type', 'image/png'); res.setHeader('Cache-Control', 'no-store'); res.send(png);
}));
app.get('/api/diag/custo', autenticar, wrap(async (req, res) => {
  const { custoMullerDoTitulo, dadosVenda } = await import('./avisoVenda.js');
  const out = { muller: await custoMullerDoTitulo(String(req.query.titulo || '')) };
  if (req.query.numero) { const p = await one(`SELECT * FROM sede.pedidos WHERE numero=$1`, [String(req.query.numero)]); if (p) out.venda = await dadosVenda(p, await getConfig()); }
  res.json(out);
}));
app.get('/api/diag/venda', autenticar, wrap(async (req, res) => {
  const { mlApi } = await import('./connectors/ml.js');
  const p = await one(`SELECT * FROM sede.pedidos WHERE numero=$1 OR id=$1 LIMIT 1`, [String(req.query.numero)]);
  const out = { pedido: p };
  out.tabelas_public = (await many(`SELECT table_name, string_agg(column_name, ',') cols FROM information_schema.columns WHERE table_schema='public' GROUP BY 1`)).map((r) => `${r.table_name}: ${r.cols}`);
  const ids = p?.raw?.pedidos || [];
  out.sales = await many(`SELECT * FROM public.sales WHERE ml_order_id::text = ANY($1)`, [ids.map(String)]).catch((e) => e.message);
  out.movs = await many(`SELECT * FROM sede.estoque_movimentos WHERE origem=$1`, [p?.id]).catch((e) => e.message);
  out.pending = await many(`SELECT id, status, matched_product_id, product_cost_manual, title_snapshot, ml_order_id FROM public.pending_sales WHERE ml_order_id::text = ANY($1)`, [ids.map(String)]).catch((e) => e.message);
  out.products_cols = (await many(`SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name='products'`)).map((r) => r.column_name).join(',');
  out.products = await many(`SELECT * FROM public.products LIMIT 40`).catch((e) => e.message);
  const t1 = String(p?.itens?.[0]?.titulo || '');
  out.muller = await many(`SELECT id_erp, nome, preco_caixa, preco_unitario, unidades_caixa, com_preco FROM sede.muller_produtos WHERE nome ILIKE $1 OR nome ILIKE $2 LIMIT 15`, [`%${t1.split(' ').find((w) => w.length > 4 && !/unid/i.test(w)) || t1}%`, '%YPE%MULTIUSO%']).catch((e) => e.message);
  out.anuncio = await one(`SELECT * FROM sede.ml_anuncios WHERE id=$1`, [p?.itens?.[0]?.item_id]).catch((e) => e.message);
  if (p?.raw?.shipping_id) {
    const conta = p.raw.seller_id ? String(p.raw.seller_id) : undefined;
    for (const [k, u] of [['sla', `/shipments/${p.raw.shipping_id}/sla`], ['lead', `/shipments/${p.raw.shipping_id}/lead_time`], ['ship', `/shipments/${p.raw.shipping_id}`], ['costs', `/shipments/${p.raw.shipping_id}/costs`]]) {
      out[k] = await mlApi(u, { conta, ...(k === 'ship' ? { headers: { 'x-format-new': 'true' } } : {}) }).catch((e) => e.message);
    }
    if (out.ship && typeof out.ship === 'object') out.ship = { status: out.ship.status, substatus: out.ship.substatus, logistic: out.ship.logistic, lead_time: out.ship.lead_time, shipping_option: out.ship.shipping_option };
  }
  res.json(out);
}));
app.get('/api/despachos-dia/imagem.png', autenticar, wrap(async (req, res) => {
  const { png } = await imagemDespachosAtual();
  res.setHeader('Content-Type', 'image/png'); res.setHeader('Cache-Control', 'no-store'); res.send(png);
}));
app.post('/api/despachos-dia/enviar', autenticar, wrap(async (req, res) => {
  if (req.usuario.papel !== 'diretor') return res.status(403).json({ erro: 'Só a Diretoria' });
  res.json(await enviarDespachos({ usuarioId: req.usuario.id }));
}));
app.post('/api/aviso-venda/reenviar', autenticar, wrap(async (req, res) => {
  if (req.usuario.papel !== 'diretor') return res.status(403).json({ erro: 'Só a Diretoria' });
  const cfg = await getConfig();
  const p = await one(`SELECT * FROM sede.pedidos WHERE numero=$1 LIMIT 1`, [String(req.body?.pedido || '')]);
  if (!p) return res.status(404).json({ erro: 'pedido não encontrado' });
  if (!cfg.whatsapp_grupo_id) return res.status(400).json({ erro: 'grupo do WhatsApp não configurado' });
  const d = await dadosVenda(p, cfg);
  const { enviarImagem } = await import('./connectors/whatsapp.js');
  await enviarImagem(cfg.whatsapp_grupo_id, imagemVenda(d), String(req.body?.legenda || `Nova venda — pedido nº ${p.numero}`).slice(0, 600));
  await evento('whatsapp', `Aviso da venda ${p.numero} reenviado no grupo`, { agente: 'gestor' });
  res.json({ ok: true, margem: d.margem, margem_pct: d.margem_pct });
}));
app.get('/api/compras', autenticar, wrap(async (req, res) => {
  const cfg = await getConfig();
  res.json({ config: { ativo: !!cfg.compras_ativo, michele: cfg.compras_michele || '', aprovadores: (cfg.compras_aprovadores || []).join(', '), lead: cfg.compras_lead_dias, seguranca: cfg.compras_seguranca_dias, cobertura: cfg.compras_cobertura_dias, horarios: (cfg.compras_horarios || []).join(', ') },
    plano: await planejarCompras(), pedidos: await many(`SELECT id, status, total, msgs_aprovacao, prazo_acordado, aprovado_por, aprovado_em, enviado_em, confirmado_em, previsao_entrega, entregue_em, itens, conversa, criado_em FROM sede.compras ORDER BY id DESC LIMIT 15`) });
}));
app.put('/api/compras/config', autenticar, wrap(async (req, res) => {
  if (req.usuario.papel !== 'diretor') return res.status(403).json({ erro: 'Só a Diretoria' });
  const b = req.body || {}; const p = {};
  if ('ativo' in b) p.compras_ativo = !!b.ativo;
  if (b.preco_anuncio && typeof b.preco_anuncio === 'object') p.compras_preco_anuncio = { ...((await getConfig()).compras_preco_anuncio || {}), ...b.preco_anuncio };
  if (b.cobertura_produto && typeof b.cobertura_produto === 'object') p.compras_cobertura_produto = { ...((await getConfig()).compras_cobertura_produto || {}), ...b.cobertura_produto };
  if ('michele' in b) p.compras_michele = String(b.michele || '').replace(/\D/g, '') || null;
  if ('aprovadores' in b) p.compras_aprovadores = String(b.aprovadores || '').split(/[,;\s]+/).map((x) => x.replace(/\D/g, '')).filter((x) => x.length >= 10);
  for (const [k, c] of [['lead', 'compras_lead_dias'], ['seguranca', 'compras_seguranca_dias'], ['cobertura', 'compras_cobertura_dias']]) if (b[k] != null && b[k] !== '') p[c] = Number(b[k]);
  if ('horarios' in b) p.compras_horarios = String(b.horarios || '').split(/[,;\s]+/).filter((x) => /^\d{1,2}:\d{2}$/.test(x)).map((x) => x.padStart(5, '0'));
  await setConfig(p); res.json({ ok: true });
}));
app.get('/api/diag/anuncios', autenticar, wrap(async (req, res) => {
  const lista = await many(`SELECT id, conta, titulo, preco, status, atualizado_em FROM sede.ml_anuncios WHERE titulo ILIKE $1 ORDER BY atualizado_em DESC LIMIT 20`, [`%${req.query.q || ''}%`]);
  const { mlApi } = await import('./connectors/ml.js');
  for (const a of lista) {
    const x = await mlApi(`/items/${a.id}`).catch((e) => ({ erro: e.message }));
    a.ao_vivo = { price: x.price, original_price: x.original_price, status: x.status, erro: x.erro, var: (x.variations || []).map((v) => v.price) };
    const sp = await mlApi(`/items/${a.id}/sale_price`).catch((e) => ({ erro: e.message }));
    a.sale_price = sp.amount ?? sp.erro;
  }
  res.json(lista);
}));
app.post('/api/compras/verificar', autenticar, wrap(async (req, res) => {
  if (req.usuario.papel !== 'diretor') return res.status(403).json({ erro: 'Só a Diretoria' });
  res.json(await verificarCompras({ forcar: true }));
}));
app.get('/api/compras/:id/pdf', autenticar, wrap(async (req, res) => {
  const c = await one('SELECT * FROM sede.compras WHERE id=$1', [req.params.id]);
  if (!c) return res.status(404).send('não encontrado');
  const r = await pdfDoPedido(c);
  res.setHeader('Content-Type', 'application/pdf'); res.setHeader('X-Oficial', String(r.oficial)); res.send(r.pdf);
}));
app.post('/api/compras/mensagem-grupo', autenticar, wrap(async (req, res) => {
  if (req.usuario.papel !== 'diretor') return res.status(403).json({ erro: 'Só a Diretoria' });
  await aoMensagemGrupo({ texto: String(req.body?.texto || ''), deMim: true, porSede: false, nome: req.usuario.nome, fones: [], citado: null });
  res.json({ ok: true });
}));
app.post('/api/compras/:id/reenviar', autenticar, wrap(async (req, res) => {
  if (req.usuario.papel !== 'diretor') return res.status(403).json({ erro: 'Só a Diretoria' });
  res.json(await reenviarAprovacao(Number(req.params.id)));
}));
app.get('/api/aviso-venda/status', autenticar, wrap(async (req, res) => {
  res.json({ ativo: !!(await getConfig()).aviso_venda_ativo, ultimos: await many(`SELECT numero, status, tentativas, erro, enviado_em, criado_em FROM sede.avisos_venda ORDER BY criado_em DESC LIMIT 15`) });
}));
app.get('/api/relatorio-vendas/imagem.png', autenticar, wrap(async (req, res) => {
  const { png } = await imagemRelatorioAtual(req.query.contas);
  res.setHeader('Content-Type', 'image/png'); res.setHeader('Cache-Control', 'no-store');
  res.send(png);
}));
app.get('/api/relatorio-vendas/previa', autenticar, wrap(async (req, res) => {
  const cfg = await getConfig();
  res.json(await textoRelatorioVendas({ contas: req.query.contas || cfg.whatsapp_relatorio_contas || 'principal' }));
}));

// ---------------- Documentos gerados pelos agentes (PDF/Excel sob demanda) ----------------
app.get('/api/documentos/:id.pdf', autenticar, wrap(async (req, res) => {
  const r = await one('SELECT * FROM sede.documentos WHERE id=$1', [req.params.id]);
  if (!r) return res.status(404).send('Documento não encontrado');
  const nome = `${r.titulo.normalize('NFD').replace(/[^\w ]/g, '').trim().replace(/\s+/g, '-').slice(0, 60) || 'documento'}-${r.id}`;
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `${req.query.baixar ? 'attachment' : 'inline'}; filename="${nome}.pdf"`);
  documentoPDF(res, r.dados, { id: r.id, criadoEm: r.criado_em });
}));
app.get('/api/documentos/:id.xlsx', autenticar, wrap(async (req, res) => {
  const r = await one('SELECT * FROM sede.documentos WHERE id=$1', [req.params.id]);
  if (!r) return res.status(404).send('Documento não encontrado');
  const nome = `${r.titulo.normalize('NFD').replace(/[^\w ]/g, '').trim().replace(/\s+/g, '-').slice(0, 60) || 'documento'}-${r.id}`;
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="${nome}.xlsx"`);
  await documentoXLSX(res, r.dados);
}));

app.get('/api/relatorio-catalogo.xlsx', autenticar, wrap(async (req, res) => {
  const { wb } = await montarPlanilha();
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="catalogo-muller-ml-${new Date().toISOString().slice(0, 10)}.xlsx"`);
  await wb.xlsx.write(res); res.end();
}));
app.get('/api/relatorio-catalogo', autenticar, wrap(async (req, res) => res.json(await linhasCatalogo(req.query.id_erp || null))));
app.post('/api/relatorio-catalogo/gerar', autenticar, wrap(async (req, res) => { res.json({ ok: true, itens: await gerarRelatorioSemanal() }); }));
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

// ---------------- Widget do celular (somente leitura, código longo na URL; ver server/widget.js) ----------------
app.get('/api/widget/:codigo', rotaWidget);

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
  }, Math.min(1, Number(cfg.intervalo_pedidos_min) || 1), 4000);
  agendar('estoque-anuncios', () => sincronizarEstoqueAnuncios(), 10, 120000); // pausa sem estoque / reativa com NF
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
  agendar('whatsapp-relatorio', verificarAgendaRelatorio, 1, 45000);
  agendar('aviso-venda', verificarNovasVendas, 1, 60000);
  agendar('whatsapp-despachos', verificarAgendaDespachos, 1, 50000);
  migrarCompras().then(async () => {
    const c = await getConfig();
    if (!c.compras_cfg_v1) await setConfig({ compras_cfg_v1: true, compras_ativo: true, compras_michele: '47992243591', compras_aprovadores: ['47991286191', '47991995904'],
      compras_horarios: ['07:00'], compras_cobertura_dias: 7, compras_validar_mensagens: true });
  }).then(() => { iniciarComprador(); iniciarGrupoChat(); agendar('comprador', rotinaComprador, 5, 90000); }).catch((e) => console.error('[comprador]', e.message));
  // 7h = dia anterior; 9h/16h/21h = o próprio dia (pedido do Juan, 06/12)
  getConfig().then(async (c) => {
    if (c.relatorio_7h_v1) return;
    const h = new Set([...(c.whatsapp_relatorio_horarios || []), '07:00']);
    await setConfig({ whatsapp_relatorio_horarios: [...h].sort(), relatorio_7h_v1: true });
  }).catch(() => {});
  agendar('shopee-api', async () => {
    try { const r = await sincronizarShopeeApi(); if (!r.pulado && (r.novos || r.atualizados)) await baixarVendas(); }
    catch (e) { await setConfig({ shopee_api_erro: { em: new Date().toISOString(), msg: e.message.slice(0, 200) } }); throw e; }
  }, 2, 70000);
  agendar('radar-oportunidades', async () => {
    const h = Number(new Date().toLocaleString('en-US', { timeZone: 'America/Sao_Paulo', hour: 'numeric', hour12: false })) % 24;
    if (h < 6) return;
    const r = await Radar.cicloRadar();
    if (r?.analisados) console.log('[radar] analisados', r.analisados, 'novas', r.novas);
    await Radar.proporOportunidades().catch((e) => console.error('[radar] propor', e.message));
  }, 20, 150000);
  agendar('relatorio-catalogo-semanal', verificarRelatorioSemanal, 60, 240000);
  agendar('mp-a-receber', () => MPago.atualizarAReceber(), 30, 60000);
  agendar('mp-saldo', async () => {
    const h = Number(new Date().toLocaleString('en-US', { timeZone: 'America/Sao_Paulo', hour: 'numeric', hour12: false })) % 24;
    if (h < 7 || h > 23) return;
    await MPago.atualizarSaldo({ forcar: false }); // cada conta a cada ~2 h; enquanto não houver saldo, tenta a cada 15 min
  }, 15, 90000);
  iniciarWhatsApp().catch((e) => console.error('[whatsapp]', e.message));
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
  .then(() => migrarSincEstoque())
  .then(() => aplicarPanettone2912().catch((e) => console.error('[contagem 29/12]', e.message)))
  .then(() => aplicarContagem2912().then((r) => r && sincronizarEstoqueAnuncios().catch(() => {})).catch((e) => console.error('[contagem 29/12]', e.message)))
  .then(async () => { // vínculos da Shopee conferidos na prévia (29/12)
    if (await one(`SELECT 1 FROM sede.config WHERE chave='vinculos_shopee_2912'`)) return;
    await q(`INSERT INTO sede.estoque_vinculos (chave, ignorar) VALUES ('shopee:58222048892', true), ('shopee:58224985764', true)
      ON CONFLICT (chave) DO UPDATE SET ignorar=true, produto_id=NULL, atualizado_em=now()`); // Kinder Bueno White (fica parado, como no ML) · Kinder Joy Stranger Things (não é o Kinder Joy Ugly Dolls)
    const ninfa = await one(`SELECT id FROM sede.estoque_produtos WHERE nome ILIKE '%ninfa%' AND nome ILIKE '%1 L%' ORDER BY id LIMIT 1`);
    if (ninfa) await q(`INSERT INTO sede.estoque_vinculos (chave, produto_id, ignorar) VALUES ('shopee:58224894177', $1, false)
      ON CONFLICT (chave) DO UPDATE SET produto_id=$1, ignorar=false, atualizado_em=now()`, [ninfa.id]);
    await q(`INSERT INTO sede.config (chave, valor) VALUES ('vinculos_shopee_2912','true') ON CONFLICT DO NOTHING`);
    console.log('[vinculos shopee] ok, ninfa:', ninfa?.id);
  })
  .then(async () => { // pedido da Diretoria (28/12): pausar o Kinder Bueno White que a sincronização reativou e não mexer mais nele
    if (await one(`SELECT 1 FROM sede.config WHERE chave='pausa_white_2812'`)) return;
    const { mudarStatusAnuncioML } = await import('./connectors/ml.js');
    for (const [id, conta] of [['MLB7578986320', 'RADAR OFERTAS'], ['MLB8079427756', 'VENDAS NO RADAR']]) {
      try { const r = await mudarStatusAnuncioML(id, 'paused', conta); console.log('[pausa white]', id, r.status); }
      catch (e) { console.error('[pausa white]', id, e.message); }
      await q(`INSERT INTO sede.estoque_vinculos (chave, ignorar) VALUES ($1, true) ON CONFLICT (chave) DO UPDATE SET ignorar=true, atualizado_em=now()`, [id]);
    }
    await q(`INSERT INTO sede.config (chave, valor) VALUES ('pausa_white_2812','true') ON CONFLICT DO NOTHING`);
  })
  .then(() => corrigirEntradasNfCaixa().catch((e) => console.error('[fix nf]', e.message)))
  .then(() => corrigirCustoPorCaixa().catch((e) => console.error('[fix un caixa]', e.message)))
  .then(() => corrigirCustoPorCaixaNome().catch((e) => console.error('[fix un caixa 2]', e.message)))
  .then(() => corrigirKitsShopee().catch((e) => console.error('[fix shopee kit]', e.message)))
  .then(() => juntarVendasDuplicadas().then((n) => console.log('[fix duplicadas] vendas juntadas:', n)).catch((e) => console.error('[fix duplicadas]', e.message)))
  .then(async () => { const { marcarGarimposInterrompidos } = await import('./agents/garimpo.js'); await marcarGarimposInterrompidos().catch(() => {}); })
  .then(() => {
    app.listen(PORT, () => console.log(`Sede dos Agentes no ar na porta ${PORT}`));
    iniciarRotinas();
  })
  .catch((e) => { console.error('Falha ao migrar o banco', e); process.exit(1); });
