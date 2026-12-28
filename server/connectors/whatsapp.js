// WhatsApp da Sede (para mandar o relatório no grupo). Conecta como "aparelho conectado"
// (WhatsApp Web) de um número de vocês, lendo um QR code no painel Conexões.
// A sessão fica salva no banco (sede.whatsapp_auth), então sobrevive a reinícios e deploys.
import QRCode from 'qrcode';
import crypto from 'node:crypto';
import { one, many, q } from '../db.js';
import { transmitir } from '../core.js';

let baileys = null; // carregado sob demanda (a lib é grande)
async function lib() {
  if (!baileys) baileys = await import('@whiskeysockets/baileys');
  return baileys;
}

const resumo = (o, m) => {
  if (typeof o === 'string') return o.slice(0, 400);
  let extra = '';
  try {
    extra = JSON.stringify(o, (k, v) => (v && v.type === 'Buffer' ? '[buf]' : v instanceof Uint8Array ? '[buf]' : v instanceof Error ? { msg: v.message, stack: (v.stack || '').split('\n').slice(0, 3).join(' | ') } : v));
  } catch { extra = String(o); }
  return `${m || ''} ${extra}`.slice(0, 700);
};
// Diagnóstico do pareamento: registra info/aviso/erro da biblioteca (sem trace/debug)
const silencioso = { level: 'info', trace() {}, debug() {}, info(o, m) { console.log('[whatsapp:lib:info]', resumo(o, m)); }, warn(o, m) { console.log('[whatsapp:lib:warn]', resumo(o, m)); }, error(o, m) { console.error('[whatsapp:lib:erro]', resumo(o, m)); }, fatal(o, m) { console.error('[whatsapp:lib:fatal]', resumo(o, m)); }, child() { return silencioso; } };

const estado = { status: 'desconectado', qr: null, codigo: null, numero: null, nome: null, erro: null, desde: null };
let sock = null; let tentativas = 0; let parando = false; let timerReconexao = null;
let auth = null;            // sessão em memória (reaproveitada nas reconexões — evita perder o pareamento logo após ler o QR)
let gravando = Promise.resolve();
let pedidoCodigo = null;
let trocasAdv = [];         // [antigo, novo] — quando o WhatsApp pede para escanear de novo, o segredo do QR muda
let ultimoQR = null;     // telefone para conectar por código (alternativa ao QR)
const VERSAO_FIXA = process.env.WA_VERSION ? process.env.WA_VERSION.split('.').map(Number) : null; // ex.: 2.3000.1029000000

function publicar() {
  transmitir({ tipo: 'whatsapp', status: estado.status });
}

// ----- sessão no banco -----
async function estadoAuthBanco() {
  const { BufferJSON, initAuthCreds, proto } = await lib();
  const ler = async (chave) => {
    const r = await one('SELECT valor FROM sede.whatsapp_auth WHERE chave=$1', [chave]);
    return r ? JSON.parse(JSON.stringify(r.valor), BufferJSON.reviver) : null;
  };
  const gravar = async (chave, valor) => q(`INSERT INTO sede.whatsapp_auth (chave, valor, atualizado_em) VALUES ($1,$2::jsonb,now())
    ON CONFLICT (chave) DO UPDATE SET valor=$2::jsonb, atualizado_em=now()`, [chave, JSON.stringify(valor, BufferJSON.replacer)]);
  const apagar = async (chave) => q('DELETE FROM sede.whatsapp_auth WHERE chave=$1', [chave]);
  const creds = (await ler('creds')) || initAuthCreds();
  return {
    state: {
      creds,
      keys: {
        get: async (tipo, ids) => {
          const out = {};
          if (!ids.length) return out;
          const rows = await many('SELECT chave, valor FROM sede.whatsapp_auth WHERE chave = ANY($1)', [ids.map((id) => `${tipo}-${id}`)]);
          const mapa = new Map(rows.map((r) => [r.chave, r.valor]));
          for (const id of ids) {
            let v = mapa.get(`${tipo}-${id}`);
            if (v == null) continue;
            v = JSON.parse(JSON.stringify(v), BufferJSON.reviver);
            if (tipo === 'app-state-sync-key') v = proto.Message.AppStateSyncKeyData.fromObject(v);
            out[id] = v;
          }
          return out;
        },
        set: async (dados) => {
          for (const tipo of Object.keys(dados)) {
            for (const id of Object.keys(dados[tipo])) {
              const v = dados[tipo][id];
              if (v) await gravar(`${tipo}-${id}`, v); else await apagar(`${tipo}-${id}`);
            }
          }
        },
      },
    },
    salvarCreds: () => gravar('creds', creds),
  };
}

export async function temSessao() {
  const r = await one(`SELECT valor->>'registered' reg, valor->'me'->>'id' me FROM sede.whatsapp_auth WHERE chave='creds'`).catch(() => null);
  return !!(r && (r.me || r.reg === 'true'));
}

export function statusWhatsApp() {
  return { ...estado };
}

export async function conectarWhatsApp({ telefone } = {}) {
  if (telefone) {
    const t = String(telefone).replace(/\D/g, '');
    pedidoCodigo = t.length <= 11 ? `55${t}` : t; estado.codigo = null;
    if (sock && estado.status === 'aguardando_qr') {
      try { estado.codigo = await sock.requestPairingCode(pedidoCodigo); } catch (e) { estado.erro = `Não consegui gerar o código: ${e.message}`; }
      publicar(); return statusWhatsApp();
    }
  }
  if (sock && ['conectado', 'aguardando_qr', 'conectando'].includes(estado.status)) return statusWhatsApp();
  parando = false; clearTimeout(timerReconexao);
  const { default: makeWASocket, DisconnectReason, fetchLatestWaWebVersion, fetchLatestBaileysVersion, Browsers } = await lib();
  await gravando;
  if (!auth && !(await temSessao())) await q('DELETE FROM sede.whatsapp_auth'); // tentativa anterior incompleta: começa limpo
  if (!auth) auth = await estadoAuthBanco();
  const { state } = auth;
  const salvarCreds = () => { gravando = gravando.then(() => auth?.salvarCreds()).catch((e) => console.error('[whatsapp] salvar sessão', e.message)); return gravando; };
  // Versão do WhatsApp Web: precisa ser a atual, senão o celular recusa o pareamento ("verifique sua conexão")
  const candidatas = [];
  for (const [nome, fn] of [['web', fetchLatestWaWebVersion], ['baileys', fetchLatestBaileysVersion]]) {
    if (!fn) continue;
    try {
      const r = await fn();
      console.log('[whatsapp] versão', nome, (r?.version || []).join('.'), r?.isLatest ? 'ok' : `(não confirmada: ${r?.error?.message || r?.error || '?'})`);
      if (r?.isLatest && r.version) candidatas.push(r.version);
    } catch (e) { console.log('[whatsapp] versão', nome, 'falhou', e.message); }
  }
  if (VERSAO_FIXA) candidatas.push(VERSAO_FIXA);
  const version = candidatas.sort((a, b) => b[2] - a[2])[0];
  console.log('[whatsapp] conectando, versão WA', (version || ['padrão da lib']).join('.'));
  estado.status = 'conectando'; estado.erro = null; publicar();
  const s = makeWASocket({
    ...(version ? { version } : {}), auth: state, logger: silencioso, printQRInTerminal: false,
    browser: Browsers.macOS('Desktop'), markOnlineOnConnect: false, syncFullHistory: false,
    generateHighQualityLinkPreview: false,
  });
  sock = s;
  s.ev.on('creds.update', salvarCreds);
  trocasAdv = []; ultimoQR = null;
  // Mensagens recebidas (grupo e conversas) → quem se inscreveu (ex.: agente de compras)
  s.ev.on('messages.upsert', ({ messages, type }) => {
    for (const m of messages || []) {
      try {
        if (!m?.message || m.key?.remoteJid === 'status@broadcast') continue;
        if (type !== 'notify' && !(type === 'append' && m.key?.fromMe)) continue;
        if (Date.now() / 1000 - Number(m.messageTimestamp || 0) > 180) continue; // ignora histórico antigo
        const msg = m.message.ephemeralMessage?.message || m.message;
        const texto = msg.conversation || msg.extendedTextMessage?.text || msg.imageMessage?.caption || msg.documentMessage?.caption || '';
        const tipo = msg.documentMessage ? 'documento' : msg.imageMessage ? 'imagem' : msg.audioMessage ? 'audio' : 'texto';
        const num = (j) => (j ? String(j).split('@')[0].split(':')[0] : null);
        const fones = [m.key.participant, m.key.participantAlt, m.key.participantPn, m.key.remoteJid, m.key.remoteJidAlt, m.key.senderPn].filter((j) => /@s\.whatsapp\.net$/.test(j || '')).map(num);
        const ev = { id: m.key.id, jid: m.key.remoteJid, jidAlt: m.key.remoteJidAlt || m.key.senderPn || null, deMim: !!m.key.fromMe, porSede: enviadosPelaSede.has(m.key.id), autor: m.key.participant || m.key.remoteJid, fones, nome: m.pushName || null,
          texto: String(texto || ''), tipo, mencoes: Object.values(msg).flatMap((v) => (v && typeof v === 'object' && Array.isArray(v.contextInfo?.mentionedJid) ? v.contextInfo.mentionedJid : [])),
          citado: Object.values(msg).find((v) => v && typeof v === 'object' && v.contextInfo?.stanzaId)?.contextInfo?.stanzaId || null, em: new Date(Number(m.messageTimestamp || Date.now() / 1000) * 1000) };
        const meus = meusIds();
        ev.mencionaSede = ev.mencoes.some((j) => meus.includes(String(j).split('@')[0].split(':')[0]));
        guardarRecebida(m);
        for (const fn of aoReceber) Promise.resolve(fn(ev)).catch((e) => console.error('[whatsapp] receber', e.message));
      } catch (e) { console.error('[whatsapp] upsert', e.message); }
    }
  });
  // Status das mensagens que a Sede enviou (entregue / lida) → quem se inscreveu (ex.: comprador vê se a Michele visualizou)
  s.ev.on('messages.update', (ups) => {
    for (const u of ups || []) {
      if (!u?.key?.fromMe || u.update?.status == null) continue;
      for (const fn of aoStatus) Promise.resolve(fn({ id: u.key.id, jid: u.key.remoteJid, status: Number(u.update.status) })).catch(() => {});
    }
  });
  s.ev.on('message-receipt.update', (ups) => {
    for (const u of ups || []) {
      if (!u?.key?.fromMe || !u.receipt?.readTimestamp) continue;
      for (const fn of aoStatus) Promise.resolve(fn({ id: u.key.id, jid: u.key.remoteJid, status: 4 })).catch(() => {});
    }
  });
  // Desde 2026 o WhatsApp, depois da 1ª leitura, manda "companion_reg_refresh" e pede para escanear de novo:
  // é preciso trocar o segredo ADV e mostrar o próximo QR já com o segredo novo (a lib ainda não faz isso).
  s.ws.on('CB:notification', async (node) => {
    if (node?.attrs?.type !== 'companion_reg_refresh' || s !== sock) return;
    try {
      const antigo = state.creds.advSecretKey;
      const novo = crypto.randomBytes(32).toString('base64');
      state.creds.advSecretKey = novo; trocasAdv.push([antigo, novo]); salvarCreds();
      console.log('[whatsapp] WhatsApp pediu nova leitura (companion_reg_refresh) — segredo do QR renovado');
      if (!state.creds.me) await s.sendNode({ tag: 'ack', attrs: { id: node.attrs.id, to: node.attrs.from, class: 'notification', type: node.attrs.type } }).catch(() => {});
      if (ultimoQR) {
        estado.qr = await QRCode.toDataURL(comTrocas(ultimoQR), { margin: 1, width: 280 });
        estado.releitura = true; publicar();
      }
    } catch (e) { console.error('[whatsapp] companion_reg_refresh', e.message); }
  });
  s.ev.on('connection.update', async (u) => {
    if (s !== sock) return;
    if (u.qr) {
      ultimoQR = u.qr;
      estado.qr = await QRCode.toDataURL(comTrocas(u.qr), { margin: 1, width: 280 });
      estado.status = 'aguardando_qr';
      if (pedidoCodigo && !estado.codigo) {
        try { estado.codigo = await s.requestPairingCode(pedidoCodigo); console.log('[whatsapp] código de pareamento gerado'); }
        catch (e) { estado.erro = `Não consegui gerar o código: ${e.message}`; console.log('[whatsapp] código falhou', e.message); }
      }
      publicar();
    }
    if (u.connection === 'open') {
      tentativas = 0; pedidoCodigo = null; estado.releitura = false; estado.status = 'conectado'; estado.qr = null; estado.codigo = null; estado.erro = null; estado.desde = new Date().toISOString();
      estado.numero = (s.user?.id || '').split(':')[0].split('@')[0] || null; estado.nome = s.user?.name || null;
      console.log('[whatsapp] conectado', estado.numero);
      publicar();
      for (const fn of aoConectar) Promise.resolve().then(fn).catch((e) => console.error('[whatsapp] aoConectar', e.message));
    }
    if (u.connection === 'close') {
      const codigo = u.lastDisconnect?.error?.output?.statusCode;
      console.log('[whatsapp] conexão fechada', codigo, u.lastDisconnect?.error?.message || '');
      await gravando;
      sock = null;
      if (parando) return;
      if (codigo === DisconnectReason.loggedOut) {
        auth = null;
        await q('DELETE FROM sede.whatsapp_auth');
        Object.assign(estado, { status: 'desconectado', qr: null, numero: null, nome: null, erro: 'O aparelho foi desconectado no celular. Conecte de novo pelo QR code.' });
        publicar(); return;
      }
      // QR expirado sem leitura: para de gerar QR até alguém pedir de novo
      if (estado.status === 'aguardando_qr' && codigo !== DisconnectReason.restartRequired && !state.creds?.me && ++tentativas > 3) {
        Object.assign(estado, { status: 'desconectado', qr: null, erro: 'O QR code expirou. Clique em "Conectar" para gerar outro.' });
        tentativas = 0; publicar(); return;
      }
      estado.status = 'reconectando'; estado.erro = u.lastDisconnect?.error?.message || null; publicar();
      const espera = Math.min(60000, 3000 * 2 ** Math.min(tentativas++, 5));
      timerReconexao = setTimeout(() => conectarWhatsApp().catch((e) => console.error('[whatsapp]', e.message)), codigo === DisconnectReason.restartRequired ? 500 : espera);
    }
  });
  return statusWhatsApp();
}

export async function desconectarWhatsApp() {
  parando = true; clearTimeout(timerReconexao);
  try { await sock?.logout(); } catch { /* já caiu */ }
  try { sock?.end?.(); } catch { /* ok */ }
  sock = null; auth = null;
  await gravando;
  await q('DELETE FROM sede.whatsapp_auth');
  Object.assign(estado, { status: 'desconectado', qr: null, numero: null, nome: null, erro: null, desde: null });
  publicar();
  return statusWhatsApp();
}

function comTrocas(qr) {
  let t = qr;
  for (const [a, n] of trocasAdv) t = t.split(a).join(n);
  return t;
}

// REGRA DA DIRETORIA: no grupo a Sede só fala para RESPONDER uma mensagem em que foi mencionada (@).
// O grupo fica liberado só enquanto aquela menção está sendo respondida; terminou, fecha de novo. Nada de janela de tempo.
const liberadoAte = new Map();
export function liberarGrupo(jid) { liberadoAte.set(jid, Date.now() + 5 * 60000); } // teto de segurança se a resposta travar
export function fecharGrupo(jid) { liberadoAte.delete(jid); }
function bloqueadoNoGrupo(jid, oque) {
  if (!String(jid || '').endsWith('@g.us')) return false;
  if ((liberadoAte.get(jid) || 0) > Date.now()) return false;
  console.log('[whatsapp] mensagem no grupo bloqueada (só com menção):', oque);
  return true;
}

async function pronto() {
  if (estado.status !== 'conectado' || !sock) throw new Error('WhatsApp da Sede não está conectado. Conecte em Conexões → WhatsApp (QR code).');
  return sock;
}

export async function listarGrupos() {
  const s = await pronto();
  const g = await s.groupFetchAllParticipating();
  return Object.values(g).map((x) => ({ id: x.id, nome: x.subject, participantes: x.participants?.length || 0 }))
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}

export async function enviarImagem(jid, png, legenda = '') {
  if (bloqueadoNoGrupo(jid, 'imagem')) return { ok: false, bloqueado: true };
  const s = await pronto();
  if (!/@(g\.us|s\.whatsapp\.net)$/.test(jid || '')) throw new Error('Destino inválido');
  const r = marcar(await s.sendMessage(jid, { image: png, mimetype: 'image/png', ...(legenda ? { caption: legenda } : {}) }));
  return { ok: true, id: r?.key?.id };
}

const aoReceber = new Set();
const enviadosPelaSede = new Set(); // ids das mensagens que a própria Sede mandou (o resto que sai deste número é o Juan no celular)
const marcar = (r) => { const id = r?.key?.id; if (id) { enviadosPelaSede.add(id); if (enviadosPelaSede.size > 2000) enviadosPelaSede.delete(enviadosPelaSede.values().next().value); } return r; };
export function quandoReceber(fn) { aoReceber.add(fn); }
// ids do número conectado (telefone e LID) — para saber se uma mensagem do grupo marcou a Sede (@)
export function meusIds() { return [sock?.user?.id, sock?.user?.lid].filter(Boolean).map((j) => String(j).split('@')[0].split(':')[0]); }
// últimas mensagens recebidas, para responder citando
const recebidas = new Map();
function guardarRecebida(m) { recebidas.set(m.key.id, m); if (recebidas.size > 300) recebidas.delete(recebidas.keys().next().value); }
export async function responderTexto(jid, texto, idCitado) {
  if (bloqueadoNoGrupo(jid, 'resposta')) return { ok: false, bloqueado: true };
  const s = await pronto();
  if (!/@(g\.us|s\.whatsapp\.net)$/.test(jid || '')) throw new Error('Destino inválido');
  const q = idCitado ? recebidas.get(idCitado) : null;
  const r = marcar(await s.sendMessage(jid, { text: texto }, q ? { quoted: q } : {}));
  return { ok: true, id: r?.key?.id };
}
export function meuNumero() { return sock?.user?.id ? String(sock.user.id).split(':')[0].split('@')[0] : null; }
const aoStatus = new Set();
export function quandoStatus(fn) { aoStatus.add(fn); return () => aoStatus.delete(fn); }

export async function enviarDocumento(jid, buffer, nomeArquivo, legenda = '') {
  if (bloqueadoNoGrupo(jid, 'documento')) return { ok: false, bloqueado: true };
  const s = await pronto();
  if (!/@(g\.us|s\.whatsapp\.net)$/.test(jid || '')) throw new Error('Destino inválido');
  const r = marcar(await s.sendMessage(jid, { document: buffer, mimetype: 'application/pdf', fileName: nomeArquivo, ...(legenda ? { caption: legenda } : {}) }));
  return { ok: true, id: r?.key?.id };
}
export async function digitando(jid, ligado = true) {
  try { const s = await pronto(); await s.presenceSubscribe(jid).catch(() => {}); await s.sendPresenceUpdate(ligado ? 'composing' : 'paused', jid); } catch { /* */ }
}
// quem quiser reagir quando o número conectar (ex.: escolher o grupo padrão)
const aoConectar = new Set();
export function quandoConectar(fn) { aoConectar.add(fn); }

// número brasileiro → JID que existe no WhatsApp (com ou sem o 9 extra)
const cacheJid = new Map();
export async function jidDoNumero(num) {
  let n = String(num || '').replace(/\D/g, ''); if (!n) throw new Error('número vazio');
  if (!n.startsWith('55')) n = `55${n}`;
  if (cacheJid.has(n)) return cacheJid.get(n);
  const s = await pronto();
  const cands = [n];
  if (n.length === 13 && n[4] === '9') cands.push(n.slice(0, 4) + n.slice(5)); // sem o 9
  if (n.length === 12) cands.push(`${n.slice(0, 4)}9${n.slice(4)}`); // com o 9
  for (const c of cands) {
    const r = await s.onWhatsApp(`${c}@s.whatsapp.net`).catch(() => []);
    const ok = (r || []).find((x) => x.exists);
    if (ok) { cacheJid.set(n, ok.jid); return ok.jid; }
  }
  throw new Error(`O número ${num} não está no WhatsApp`);
}

export async function enviarTexto(jid, texto) {
  if (bloqueadoNoGrupo(jid, 'texto')) return { ok: false, bloqueado: true };
  const s = await pronto();
  if (!/@(g\.us|s\.whatsapp\.net)$/.test(jid || '')) throw new Error('Destino inválido');
  const r = marcar(await s.sendMessage(jid, { text: texto }));
  return { ok: true, id: r?.key?.id };
}

// Ao subir o servidor: se já existe sessão salva, reconecta sozinho
export async function iniciarWhatsApp() {
  if (await temSessao()) await conectarWhatsApp();
}
