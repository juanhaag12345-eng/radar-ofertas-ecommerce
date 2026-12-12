// Conversas entre agentes: reuniões curtas sobre o negócio (vendas, oportunidades,
// P&D, preços, site, estoque, jurídico/fiscal). Cada fala é gerada pelo próprio
// agente, transmitida ao vivo (balão no 3D + painel) e gravada. No fim, a equipe
// tira as ideias; as importantes vão para Aprovações da Diretoria.
import Anthropic from '@anthropic-ai/sdk';
import { q, one, many } from '../db.js';
import { getConfig, getConexao, evento, estadoAgente, transmitir } from '../core.js';
import { AGENTES, REGRAS_NEGOCIO } from './definicoes.js';
import { resumoOperacao, executarFerramenta, criarProposta } from './ferramentas.js';

export const TEMAS = {
  vendas: { nome: 'Como vender mais no Mercado Livre', quem: ['especialista_ml', 'pesquisador_ml', 'gestor'], foco: 'aumentar vendas e faturamento no ML: anúncios, preços, kits, frete, reputação, campanhas e destaques' },
  oportunidades: { nome: 'Oportunidades no catálogo Müller', quem: ['inteligencia', 'analista_muller', 'gestor'], foco: 'produtos da Müller com boa margem e procura que ainda não vendemos, tendências e sazonalidade' },
  pd: { nome: 'Pesquisa e desenvolvimento', quem: ['inteligencia', 'agente_site', 'especialista_ml'], foco: 'novos canais, novos formatos de kit, marca própria de kits, automações, melhorias na operação e no site' },
  precos: { nome: 'Preço e margem', quem: ['pesquisador_ml', 'analista_muller', 'especialista_ml'], foco: 'preços da concorrência, margem real com tarifas e frete, onde subir ou baixar preço com segurança' },
  site: { nome: 'Radar Ofertas (site próprio)', quem: ['agente_site', 'analista_muller', 'gestor'], foco: 'vendas no site próprio, produtos faltando, preços, caixa fechada, como atrair cliente e fugir das tarifas do ML' },
  juridico: { nome: 'Jurídico, fiscal e riscos', quem: ['contabilidade', 'gestor', 'especialista_ml'], foco: 'enquadramento (MEI/limite), impostos, notas fiscais, regras do ML e do CDC, riscos jurídicos de cada ideia de venda' },
  estoque: { nome: 'Estoque, compras e giro', quem: ['deposito', 'analista_muller', 'contabilidade'], foco: 'giro do estoque, cobertura, o que comprar e quando, capital parado, envios atrasados e expedição' },
  publicacao: { nome: 'Anúncios e publicação', quem: ['publicador', 'especialista_ml', 'pesquisador_ml'], foco: 'qualidade dos anúncios, títulos, fotos, atributos, categoria, o que publicar a seguir' },
};

let emAndamento = false;
export const conversaAtiva = () => emAndamento;

// Controle da reunião ao vivo pelo Diretor: pausar, passo a passo (próxima fala manual) e encerrar
const controle = { pausada: false, manual: false, parar: false, avancar: false };
export const estadoControle = () => ({ ...controle, ativa: emAndamento });
export function controlarConversa(acao) {
  if (!emAndamento) throw new Error('Não há reunião acontecendo agora.');
  if (acao === 'pausar') controle.pausada = true;
  else if (acao === 'retomar') { controle.pausada = false; controle.manual = false; }
  else if (acao === 'manual') controle.manual = true;
  else if (acao === 'auto') { controle.manual = false; controle.pausada = false; controle.avancar = true; }
  else if (acao === 'proxima') { controle.avancar = true; controle.pausada = false; }
  else if (acao === 'parar') { controle.parar = true; controle.pausada = false; controle.avancar = true; }
  else throw new Error('Ação desconhecida.');
  transmitir({ tipo: 'conversa_controle', ...estadoControle() });
  return estadoControle();
}
// espera o tempo de leitura, mas obedece pausa / passo a passo / encerrar
async function aguardarLeitura(ms) {
  const fim = Date.now() + ms;
  controle.avancar = false;
  for (;;) {
    if (controle.parar) return;
    if (controle.pausada || controle.manual) { if (controle.avancar) { controle.avancar = false; return; } }
    else if (controle.avancar || Date.now() >= fim) { controle.avancar = false; return; }
    await esperar(250);
  }
}

async function cliente() {
  let key = process.env.ANTHROPIC_API_KEY;
  if (!key) key = (await getConexao('anthropic')).dados?.api_key;
  if (!key) throw new Error('Chave da Anthropic não configurada. Vá em Conexões → Anthropic.');
  return new Anthropic({ apiKey: key });
}

const texto = (r) => (r.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('').trim();
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

async function escolherTema() {
  const usados = await many(`SELECT tema, max(criado_em) m FROM sede.conversas GROUP BY tema`);
  const ult = new Map(usados.map((u) => [u.tema, new Date(u.m).getTime()]));
  return Object.keys(TEMAS).sort((a, b) => (ult.get(a) || 0) - (ult.get(b) || 0))[0];
}

async function contexto(tema) {
  const partes = {};
  const tentar = async (k, fn) => { try { partes[k] = await fn(); } catch { /* sem esse dado */ } };
  await tentar('situacao', () => resumoOperacao());
  await tentar('estoque', () => executarFerramenta('estoque_atual', {}, {}));
  await tentar('vendas_por_fase', async () => (await executarFerramenta('vendas_por_fase', { fase: 'atrasada', dias: 30 }, {})).contagem);
  if (['oportunidades', 'vendas', 'precos', 'pd', 'publicacao', 'site'].includes(tema)) await tentar('oportunidades', () => executarFerramenta('oportunidades', { limite: 10 }, {}));
  if (tema === 'juridico') await tentar('fiscal', () => executarFerramenta('apuracao_fiscal', {}, {}));
  return JSON.stringify(partes).slice(0, 9000);
}

export async function iniciarConversa({ tema, origem = 'agendada', pauta } = {}) {
  if (emAndamento) throw new Error('Já tem uma reunião acontecendo agora.');
  emAndamento = true;
  Object.assign(controle, { pausada: false, manual: false, parar: false, avancar: false });
  let conversaId = null;
  try {
    const cfg = await getConfig();
    tema = TEMAS[tema] ? tema : await escolherTema();
    const T = TEMAS[tema];
    const quem = T.quem.filter((k) => AGENTES[k]);
    const ai = await cliente();
    const dados = await contexto(tema);
    const anteriores = await many(`SELECT tema, resumo FROM sede.conversas WHERE status='concluida' AND resumo IS NOT NULL ORDER BY id DESC LIMIT 4`);
    const ensin = await many(`SELECT texto FROM sede.ensinamentos WHERE ativo AND agente='todos' ORDER BY id DESC LIMIT 15`);
    const jaPropostas = await many(`SELECT id, titulo, status FROM sede.propostas WHERE status <> 'descartada' AND (status='pendente' OR coalesce(decidido_em, criado_em) > now() - interval '21 days') ORDER BY id DESC LIMIT 30`);
    const titulo = pauta ? `${T.nome}: ${pauta}` : T.nome;
    const row = await one(`INSERT INTO sede.conversas (tema, titulo, participantes, origem) VALUES ($1,$2,$3,$4) RETURNING id`, [tema, titulo, quem, origem]);
    conversaId = row.id;
    for (const k of quem) await estadoAgente(k, 'reuniao', `Reunião: ${T.nome}`);
    transmitir({ tipo: 'conversa_inicio', conversa_id: conversaId, tema, titulo, participantes: quem });
    await evento('conversa', `Reunião na sala: ${quem.map((k) => AGENTES[k].nome).join(', ')} — ${titulo}`, { agente: quem[0], detalhe: { conversa_id: conversaId, participantes: quem } });

    const base = `${REGRAS_NEGOCIO(cfg)}
OBJETIVO DE TODA REUNIÃO: fazer a empresa (Djow e Juan) prosperar — vender mais, aumentar o faturamento e a margem, achar oportunidades, pesquisar e desenvolver, sem esquecer a parte jurídica/fiscal.
${jaPropostas.length ? `JÁ ESTÁ NAS APROVAÇÕES OU FOI DECIDIDO (NÃO REPITA ESTES ASSUNTOS; avance para outro tema ou traga fato novo):\n${jaPropostas.map((p) => `- #${p.id} [${p.status}] ${p.titulo}`).join('\n')}\n` : ''}ROTINA QUE NÃO É PAUTA: despachar/enviar mercadoria é feito sempre pela Diretoria — não discuta nem proponha "despachar pedidos", a não ser que existam vendas ATRASADAS nos dados.
${ensin.length ? `ENSINAMENTOS DA DIRETORIA:\n${ensin.map((e) => `- ${e.texto}`).join('\n')}\n` : ''}${anteriores.length ? `REUNIÕES ANTERIORES (não repita, avance):\n${anteriores.map((a) => `- [${a.tema}] ${a.resumo}`).join('\n')}\n` : ''}
DADOS REAIS DA OPERAÇÃO AGORA (use só estes números; se faltar dado, diga que falta):
${dados}`;

    const falas = [];
    const turnos = 7;
    for (let i = 0; i < turnos; i++) {
      if (controle.parar) break;
      const k = quem[i % quem.length];
      const ag = AGENTES[k];
      const transcricao = falas.map((f) => `${AGENTES[f.agente].nome}: ${f.texto}`).join('\n') || '(ninguém falou ainda — você abre a reunião)';
      const instrucao = i === 0
        ? `Abra a reunião sobre "${titulo}" (${T.foco}). Traga um ponto concreto com número dos dados e pergunte algo a um colega pelo nome.`
        : i === turnos - 1
          ? 'Feche a conversa: diga em 1–2 frases a ideia mais forte que surgiu e o próximo passo (quem faz o quê).'
          : 'Responda ao que foi dito: concorde, discorde com argumento, complemente com dado da sua área ou levante um risco (inclusive jurídico/fiscal se for o caso). Pode chamar outro colega pelo nome.';
      const r = await ai.messages.create({
        model: cfg.modelo_autonomo, max_tokens: 1200,
        system: `Você é ${ag.nome}, ${ag.cargo} da empresa de Djow e Juan (vendas no Mercado Livre conta ${cfg.ml_conta_principal} e no site Radar Ofertas, fornecedor Distribuidora Müller). Sua função: ${ag.resumo}
Você está numa reunião rápida com ${quem.filter((x) => x !== k).map((x) => `${AGENTES[x].nome} (${AGENTES[x].cargo})`).join(' e ')}.
Fale como gente numa reunião de equipe: 1 a 3 frases, português do Brasil, natural, direto, sem markdown, sem listas, sem se apresentar. Use números reais dos dados. Não invente preço, venda ou dado.

${base}`,
        messages: [{ role: 'user', content: `Conversa até agora:\n${transcricao}\n\nSua vez, ${ag.nome}. ${instrucao}` }],
      });
      const t = texto(r).replace(/^\s*[A-Za-zÀ-ú]+:\s*/, '').slice(0, 600);
      if (!t) { console.warn('[conversa] fala vazia', k, r.stop_reason, JSON.stringify((r.content || []).map((b) => b.type))); continue; }
      const fala = { agente: k, texto: t, em: new Date().toISOString() };
      falas.push(fala);
      await q(`UPDATE sede.conversas SET falas = falas || $2::jsonb WHERE id=$1`, [conversaId, JSON.stringify([fala])]);
      transmitir({ tipo: 'conversa_fala', conversa_id: conversaId, agente: k, texto: t });
      await aguardarLeitura(Math.min(9000, 2500 + t.length * 25)); // dá tempo de ler o balão (ou espera você)
    }

    if (controle.parar && falas.length < 2) throw new Error('Reunião encerrada por você.');
    if (falas.length < 2) throw new Error('A IA não devolveu as falas da reunião (veja os logs do servidor).');
    // Ata: resumo + ideias; as importantes vão para Aprovações
    const ata = await ai.messages.create({
      model: cfg.modelo_autonomo, max_tokens: 2500,
      system: `Você é a secretária da reunião. Responda SÓ com JSON válido, sem texto fora dele, no formato:
{"resumo":"resumo COMPLETO em texto corrido com linhas separadas por \\n, neste formato: 'Situação: ...\\nO que foi discutido: ...\\nDecisões: ...\\nPróximos passos: quem faz o quê\\nRiscos/dúvidas: ...' — use os números reais citados, sem inventar nada que não foi dito","ideias":[{"titulo":"curto","descricao":"o que fazer, concreto","por_que":"ganho esperado com números se houver","risco_juridico":"riscos legais/fiscais ou 'nenhum relevante'","importante":true,"agente":"chave do agente que defendeu"}]}
"importante": true só para ideias NOVAS (que não estejam na lista de aprovações acima), concretas, viáveis e que podem aumentar faturamento/margem ou evitar problema jurídico de verdade — no máximo 1. Nunca marque como importante: despachar/enviar pedidos (rotina), algo já pendente ou já decidido, ou "pedir parecer" genérico. Chaves válidas de agente: ${quem.join(', ')}.`,
      messages: [{ role: 'user', content: `Reunião "${titulo}":\n${falas.map((f) => `${AGENTES[f.agente].nome}: ${f.texto}`).join('\n')}` }],
    });
    let saida = { resumo: null, ideias: [] };
    try { saida = JSON.parse(texto(ata).replace(/^```(json)?|```$/g, '').trim()); } catch { saida = { resumo: texto(ata).slice(0, 400), ideias: [] }; }
    const ideias = (saida.ideias || []).slice(0, 5);
    for (const idea of ideias.filter((x) => x.importante).slice(0, 1)) {
      const autor = quem.includes(idea.agente) ? idea.agente : quem[0];
      const r = await criarProposta({
        tipo: 'ideia', titulo: `💡 ${idea.titulo}`.slice(0, 140),
        resumo: `${idea.descricao}${idea.por_que ? `\n\nPor quê: ${idea.por_que}` : ''}${idea.risco_juridico ? `\n\nJurídico/fiscal: ${idea.risco_juridico}` : ''}`,
        conversa_id: conversaId, tema,
      }, { agente: autor }).catch(() => null);
      if (r?.ok && r.id) idea.proposta_id = r.id; else if (r?.barrada) idea.barrada = r.motivo;
    }
    await q(`UPDATE sede.conversas SET resumo=$2, ideias=$3, status='concluida', concluida_em=now() WHERE id=$1`, [conversaId, saida.resumo || null, JSON.stringify(ideias)]);
    transmitir({ tipo: 'conversa_fim', conversa_id: conversaId, participantes: quem, resumo: saida.resumo, ideias: ideias.filter((x) => x.proposta_id).length });
    for (const k of quem) await estadoAgente(k, 'ocioso', null);
    return { id: conversaId, tema, falas: falas.length, ideias };
  } catch (e) {
    if (conversaId) {
      await q(`UPDATE sede.conversas SET status='erro', resumo=$2, concluida_em=now() WHERE id=$1`, [conversaId, `Interrompida: ${e.message.slice(0, 200)}`]);
      transmitir({ tipo: 'conversa_fim', conversa_id: conversaId, erro: e.message });
      const c = await one('SELECT participantes FROM sede.conversas WHERE id=$1', [conversaId]);
      for (const k of c?.participantes || []) await estadoAgente(k, 'ocioso', null);
    }
    console.error('[conversa] erro:', e.message);
    throw e;
  } finally {
    emAndamento = false;
  }
}

export async function listarConversas(limite = 30) {
  return many(`SELECT * FROM sede.conversas ORDER BY id DESC LIMIT $1`, [limite]);
}
