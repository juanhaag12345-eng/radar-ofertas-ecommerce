// Perguntas no grupo do WhatsApp: quem marcar o número da Sede (@) fala com a Central, como no chat dos agentes.
// Só a Diretoria (aprovadores do grupo) é atendida; a resposta sai no próprio grupo, citando a pergunta.
import { getConfig } from '../core.js';
import { one } from '../db.js';
import { quandoReceber, responderTexto, digitando, meusIds, liberarGrupo, fecharGrupo } from '../connectors/whatsapp.js';
import { conversar } from './cerebro.js';
import { ehDiretoria, aoMensagemGrupo } from './comprador.js';

// Markdown do chat → formatação do WhatsApp
function paraWhatsApp(t) {
  return String(t || '')
    .replace(/\*\*(.+?)\*\*/g, '*$1*')
    .replace(/^#{1,6}\s*(.+)$/gm, '*$1*')
    .replace(/^\s*[-*]\s+/gm, '• ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\((https?:[^)]+)\)/g, '$1: $2')
    .trim();
}

const fila = new Map(); // uma pergunta por vez por grupo
export function iniciarGrupoChat() {
  quandoReceber(async (ev) => {
    if (!ev.mencionaSede || ev.porSede || !String(ev.jid).endsWith('@g.us')) return;
    const cfg = await getConfig();
    if (cfg.whatsapp_grupo_id && ev.jid !== cfg.whatsapp_grupo_id) return;
    if (!(await ehDiretoria(ev))) return;
    // tira o "@5547..." do texto
    const meus = meusIds();
    let texto = String(ev.texto || '');
    for (const n of [...meus, ...(ev.mencoes || []).map((j) => String(j).split('@')[0])]) texto = texto.replaceAll(`@${n}`, '');
    texto = texto.replace(/\s+/g, ' ').trim();
    if (!texto) { liberarGrupo(ev.jid); try { await responderTexto(ev.jid, 'Oi! Me marque com a pergunta junto, ex.: "@Sede quanto vendemos ontem?"', ev.id); } finally { fecharGrupo(ev.jid); } return; }
    // assunto de compra (responder o pedido com ok, ajustar itens) vai para o Comprador
    const compraAberta = await one(`SELECT id, msgs_aprovacao FROM sede.compras WHERE status IN ('aguardando_aprovacao','negociando','aguardando_diretoria') ORDER BY id DESC LIMIT 1`).catch(() => null);
    const citaCompra = ev.citado && await one(`SELECT 1 FROM sede.compras WHERE $1 = ANY(msgs_aprovacao) OR rascunho->>'id' = $1`, [ev.citado]).catch(() => null);
    if (citaCompra || (compraAberta && !/\?/.test(texto) && /\b(pedido|compra|tira|tirar|remove|aumenta|diminui|adiciona|coloca|caixa|cx|display|ds|cj|ok|aprovad|manda|pode mandar)\b/i.test(texto))) {
      liberarGrupo(ev.jid);
      try { return await aoMensagemGrupo({ ...ev, texto }); } finally { fecharGrupo(ev.jid); }
    }
    const anterior = fila.get(ev.jid) || Promise.resolve();
    const atual = anterior.then(async () => {
      console.log('[grupo-chat] pergunta:', JSON.stringify({ de: ev.nome, texto }));
      const dir = await one(`SELECT id, nome, papel FROM sede.usuarios WHERE papel='diretor' ORDER BY id LIMIT 1`).catch(() => null);
      const usuario = { id: dir?.id || null, nome: ev.nome || dir?.nome || 'Diretoria', papel: 'diretor' };
      liberarGrupo(ev.jid);
      const pulso = setInterval(() => digitando(ev.jid, true), 8000);
      await digitando(ev.jid, true);
      try {
        const resp = await conversar({ canal: 'geral', texto: `(pelo grupo do WhatsApp — responda curto, sem tabelas largas) ${texto}`, usuario });
        await responderTexto(ev.jid, paraWhatsApp(resp).slice(0, 3800) || 'Não consegui montar a resposta agora.', ev.id);
      } catch (e) {
        console.error('[grupo-chat]', e.message);
        await responderTexto(ev.jid, `Não consegui responder agora (${e.message.slice(0, 120)}). Tenta de novo em instantes ou pelo chat da Sede.`, ev.id);
      } finally { clearInterval(pulso); await digitando(ev.jid, false); fecharGrupo(ev.jid); }
    });
    fila.set(ev.jid, atual.catch(() => {}));
  });
}
