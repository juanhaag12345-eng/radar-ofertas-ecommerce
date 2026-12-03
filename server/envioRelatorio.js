// Envio do relatório de vendas para o grupo do WhatsApp (agendado e sob demanda)
import { one, q } from './db.js';
import { getConfig, setConfig, evento } from './core.js';
import { textoRelatorioVendas } from './relatorioVendas.js';
import { enviarImagem, statusWhatsApp, listarGrupos, quandoConectar } from './connectors/whatsapp.js';
import { imagemRelatorio } from './cartaoRelatorio.js';
import { dadosDespachos } from './despachosDia.js';
import { imagemDespachos } from './cartaoDespachos.js';

export const GRUPO_PADRAO = 'Mercado Livre';
// Ao conectar o número: se ainda não há grupo escolhido, usa o grupo "Mercado Livre" e liga o envio automático
quandoConectar(async () => {
  const cfg = await getConfig();
  if (cfg.whatsapp_grupo_id) return;
  const gs = await listarGrupos();
  const g = gs.find((x) => x.nome.trim().toLowerCase() === GRUPO_PADRAO.toLowerCase()) || gs.filter((x) => x.nome.toLowerCase().includes('mercado livre'))[0];
  if (!g) return;
  await setConfig({ whatsapp_grupo_id: g.id, whatsapp_grupo_nome: g.nome, whatsapp_relatorio_ativo: true });
  await evento('whatsapp', `Relatório de vendas ligado no grupo ${g.nome} (09h, 16h e 21h)`, { agente: 'gestor' });
});

export async function imagemRelatorioAtual(contas) {
  const cfg = await getConfig();
  const r = await textoRelatorioVendas({ contas: contas || cfg.whatsapp_relatorio_contas || 'principal' });
  return { png: imagemRelatorio(r.dados), texto: r.texto };
}

const TZ = 'America/Sao_Paulo';
const agoraSP = () => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false })
    .formatToParts(new Date()).map((x) => [x.type, x.value]));
  return { data: `${p.year}-${p.month}-${p.day}`, min: (Number(p.hour) % 24) * 60 + Number(p.minute) };
};
const paraMin = (h) => { const m = String(h).match(/^(\d{1,2}):?(\d{2})?$/); return m ? Number(m[1]) * 60 + Number(m[2] || 0) : null; };

export function normalizarHorarios(lista) {
  const arr = (Array.isArray(lista) ? lista : String(lista || '').split(/[,;\s]+/)).map((h) => paraMin(String(h).replace(/h$/i, '')))
    .filter((m) => m != null && m >= 0 && m < 1440);
  return [...new Set(arr)].sort((a, b) => a - b).map((m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`);
}

export async function enviarRelatorioVendas({ slot = null, usuarioId = null, tipo = 'relatorio_vendas', destino } = {}) {
  const cfg = await getConfig();
  const jid = destino || cfg.whatsapp_grupo_id;
  if (!jid) throw new Error('Escolha o grupo do WhatsApp em Conexões → WhatsApp.');
  const { png, texto } = await imagemRelatorioAtual(cfg.whatsapp_relatorio_contas);
  try {
    await enviarImagem(jid, png);
    await q(`INSERT INTO sede.whatsapp_envios (tipo, slot, destino, destino_nome, texto, ok, usuario_id) VALUES ($1,$2,$3,$4,$5,true,$6)`,
      [tipo, slot, jid, cfg.whatsapp_grupo_nome || null, texto, usuarioId]);
    await evento('whatsapp', `Relatório de vendas enviado no grupo ${cfg.whatsapp_grupo_nome || ''}`.trim(), { agente: 'gestor' });
    return { ok: true, texto };
  } catch (e) {
    await q(`INSERT INTO sede.whatsapp_envios (tipo, slot, destino, destino_nome, texto, ok, erro, usuario_id) VALUES ($1,NULL,$2,$3,$4,false,$5,$6)`,
      [tipo, jid, cfg.whatsapp_grupo_nome || null, texto, e.message, usuarioId]);
    throw e;
  }
}

// Roda a cada minuto. Envia em cada horário configurado (tolerância de 30 min se o servidor estava reiniciando).
let avisouFalha = '';
export async function verificarAgendaRelatorio() {
  const cfg = await getConfig();
  if (!cfg.whatsapp_relatorio_ativo || !cfg.whatsapp_grupo_id) return;
  const { data, min } = agoraSP();
  for (const h of normalizarHorarios(cfg.whatsapp_relatorio_horarios)) {
    const alvo = paraMin(h);
    if (min < alvo || min > alvo + 30) continue;
    const slot = `${data} ${h}`;
    if (await one(`SELECT 1 FROM sede.whatsapp_envios WHERE slot=$1 AND ok`, [slot])) continue;
    if (statusWhatsApp().status !== 'conectado') {
      if (avisouFalha !== slot) { avisouFalha = slot; await evento('alerta', `Relatório das ${h} não foi para o WhatsApp: o WhatsApp da Sede está desconectado (Conexões → WhatsApp).`, { agente: 'gestor' }); }
      continue;
    }
    await enviarRelatorioVendas({ slot }).catch(async (e) => {
      if (avisouFalha !== slot) { avisouFalha = slot; await evento('alerta', `Falha ao enviar o relatório das ${h} no WhatsApp: ${e.message}`, { agente: 'gestor' }); }
    });
  }
}

// ---------- Despachos do dia (7h): pendentes, prazo e o que falta no estoque ----------
export async function imagemDespachosAtual() {
  const d = await dadosDespachos();
  return { png: imagemDespachos(d), dados: d };
}
export async function enviarDespachos({ slot = null, usuarioId = null } = {}) {
  const cfg = await getConfig();
  const jid = cfg.whatsapp_grupo_id;
  if (!jid) throw new Error('Escolha o grupo do WhatsApp em Conexões → WhatsApp.');
  const { png, dados } = await imagemDespachosAtual();
  const texto = `Despachos do dia: ${dados.hoje.length} para hoje, ${dados.atrasadas.length} atrasadas, ${dados.faltas.length} faltas no estoque`;
  try {
    await enviarImagem(jid, png);
    await q(`INSERT INTO sede.whatsapp_envios (tipo, slot, destino, destino_nome, texto, ok, usuario_id) VALUES ('despachos_dia',$1,$2,$3,$4,true,$5)`, [slot, jid, cfg.whatsapp_grupo_nome || null, texto, usuarioId]);
    await evento('whatsapp', `Despachos do dia enviados no grupo ${cfg.whatsapp_grupo_nome || ''}`.trim(), { agente: 'deposito' });
    return { ok: true, texto };
  } catch (e) {
    await q(`INSERT INTO sede.whatsapp_envios (tipo, slot, destino, destino_nome, texto, ok, erro, usuario_id) VALUES ('despachos_dia',NULL,$1,$2,$3,false,$4,$5)`, [jid, cfg.whatsapp_grupo_nome || null, texto, e.message, usuarioId]);
    throw e;
  }
}
let avisouDesp = '';
export async function verificarAgendaDespachos() {
  const cfg = await getConfig();
  if (!cfg.whatsapp_despachos_ativo || !cfg.whatsapp_grupo_id) return;
  const { data, min } = agoraSP();
  const h = normalizarHorarios(cfg.whatsapp_despachos_horario || '07:00')[0] || '07:00';
  const alvo = paraMin(h);
  if (min < alvo || min > alvo + 120) return; // tolerância de 2 h (servidor reiniciando)
  const slot = `${data} despachos ${h}`;
  if (await one(`SELECT 1 FROM sede.whatsapp_envios WHERE slot=$1 AND ok`, [slot])) return;
  if (statusWhatsApp().status !== 'conectado') {
    if (avisouDesp !== slot) { avisouDesp = slot; await evento('alerta', `Despachos do dia (${h}) não foram para o WhatsApp: WhatsApp da Sede desconectado.`, { agente: 'deposito' }); }
    return;
  }
  await enviarDespachos({ slot }).catch(async (e) => {
    if (avisouDesp !== slot) { avisouDesp = slot; await evento('alerta', `Falha ao enviar os despachos do dia: ${e.message}`, { agente: 'deposito' }); }
  });
}
