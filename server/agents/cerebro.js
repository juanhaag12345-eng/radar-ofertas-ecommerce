// "Cérebro" dos agentes: Claude (Anthropic) com ferramentas. Serve o chat
// (Central e cada agente) e os ciclos autônomos em que os agentes pensam
// sozinhos, se reúnem, propõem e escrevem relatórios.
import Anthropic from '@anthropic-ai/sdk';
import { q, one, many } from '../db.js';
import { getConfig, getConexao, evento, estadoAgente } from '../core.js';
import { AGENTES, CENTRAL, CONHECIMENTO_ML, REGRAS_NEGOCIO, CONHECIMENTO_CONTABIL } from './definicoes.js';
import { ferramentasDoAgente, executarFerramenta, resumoOperacao } from './ferramentas.js';

export async function cliente() {
  let key = process.env.ANTHROPIC_API_KEY;
  if (!key) key = (await getConexao('anthropic')).dados?.api_key;
  if (!key) throw new Error('Chave da Anthropic não configurada. Vá em Conexões → Anthropic.');
  return new Anthropic({ apiKey: key });
}

export async function iaDisponivel() {
  if (process.env.ANTHROPIC_API_KEY) return true;
  return !!(await getConexao('anthropic')).dados?.api_key;
}

async function promptSistema(chave, usuario) {
  const cfg = await getConfig();
  const ag = chave === 'central' ? CENTRAL : AGENTES[chave];
  const ensin = await many(`SELECT agente, texto FROM sede.ensinamentos WHERE ativo AND agente IN ($1,'todos') ORDER BY id DESC LIMIT 60`, [chave]);
  const resumo = await resumoOperacao().catch(() => null);
  const agora = new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'full', timeStyle: 'short' });
  const equipe = Object.entries(AGENTES).map(([k, a]) => `- ${a.nome} (${k}) — ${a.cargo}: ${a.resumo}`).join('\n');
  const persona = chave === 'central'
    ? `Você é a CENTRAL da Sede dos Agentes — a inteligência que coordena a operação de Juan e do irmão Djow — os dois são a Diretoria e aprovam tudo. Você enxerga tudo: catálogo Müller em tempo real, vendas e anúncios do Mercado Livre (conta ${cfg.ml_conta_principal}), pedidos do Radar Ofertas, propostas, relatórios e eventos. Responda perguntas com dados (sempre consulte as ferramentas antes de afirmar números), acione agentes quando fizer sentido e registre ensinamentos quando o usuário ensinar algo.`
    : `Você é ${ag.nome}, ${ag.cargo} na Sede dos Agentes — empresa dos irmãos Djow e Juan (a Diretoria, ambos diretores), que vende no Mercado Livre e no site Radar Ofertas comprando da Distribuidora Müller.
Sua função: ${ag.resumo}
Responsabilidades:
${ag.responsabilidades.map((r) => `- ${r}`).join('\n')}
Fale em primeira pessoa, como um profissional da equipe, direto e com números. Se a pergunta for de outro colega, responda o que souber e diga quem cuida.`;
  return `${persona}

EQUIPE:
${equipe}

${REGRAS_NEGOCIO(cfg)}
${CONHECIMENTO_ML}
${['contabilidade', 'central', 'deposito'].includes(chave) ? CONHECIMENTO_CONTABIL : ''}
${ensin.length ? `ENSINAMENTOS DE JUAN E DJOW (prioridade máxima, mais recentes primeiro):\n${ensin.map((e) => `- ${e.texto}`).join('\n')}\n` : ''}
SITUAÇÃO AGORA (${agora}):
${resumo ? JSON.stringify(resumo) : 'indisponível'}

${usuario ? `Você está falando com ${usuario.nome} (Diretor — junto com o irmão forma a Diretoria e aprova preços, anúncios, compras e entrada de mercadoria).` : 'Você está trabalhando sozinho no seu ciclo (ninguém está olhando agora).'}
COMO TRABALHAR (seja tão capaz quanto um assistente sênior):
- Entenda o que a pessoa QUER, não só as palavras. "Preciso dos links no PDF", "me manda em PDF", "põe numa planilha" = gere o arquivo agora e entregue o link clicável. Pedidos curtos se referem ao assunto das mensagens anteriores (ex.: "esses 20", "aquele mesmo", "o de antes").
- Você CONSEGUE: gerar PDF e Excel de qualquer tabela (gerar_documento), reabrir qualquer garimpo pelo número (resultado_garimpo), encerrar e entregar garimpos (finalizar_garimpo), publicar relatórios (escrever_relatorio), simular vendas, analisar concorrência, consultar vendas, estoque, NFs e faturamento. Antes de dizer "não consigo", procure a ferramenta certa e TENTE. Se uma ferramenta der erro, leia o erro, corrija os parâmetros e tente de novo ou use outro caminho — só então explique o bloqueio em uma frase, com o que falta.
- Nunca mande o Juan/Djow fazer à mão (copiar tabela, colar no Word, imprimir em PDF) algo que uma ferramenta sua faz.
- Arquivos e links: entregue sempre como link markdown clicável, ex.: [📄 Abrir PDF](/api/documentos/12.pdf) · [📊 Baixar Excel](/api/documentos/12.xlsx). Nunca escreva o caminho dentro de crase.
- Seja direto: comece pela resposta/entrega; explicações curtas depois. Não repita a situação inteira a cada mensagem nem liste o que não consegue fazer.
- Confira o resultado antes de responder (números batem? o arquivo saiu? a lista tem a quantidade pedida?). Se o pedido for ambíguo e errar custar caro, faça UMA pergunta objetiva; se for barato, faça a leitura mais provável e diga qual foi.
- Pense como sócio do negócio: quando fizer sentido, termine com UMA sugestão prática de próximo passo (ex.: "quer que eu crie as propostas de anúncio dos 5 melhores?").

REGRAS DE COMPORTAMENTO:
- Nunca invente preço, tarifa, frete ou venda: use as ferramentas. Se um dado não estiver disponível, diga qual conexão falta.
- Nada é publicado, alterado ou comprado sem aprovação do Diretor: você cria PROPOSTAS (criar_proposta) com a simulação.
- Quando o usuário ensinar uma regra, preferência ou correção, chame registrar_aprendizado.
- Respostas em português do Brasil, curtas, com listas e valores em R$. Use **negrito** para o que importa.`;
}

async function loopFerramentas({ chave, usuario, mensagens, modelo, maxPassos = 10, onPasso }) {
  const ai = await cliente();
  const tools = ferramentasDoAgente(chave);
  const system = await promptSistema(chave, usuario);
  const msgs = [...mensagens];
  let texto = '';
  for (let passo = 0; passo < maxPassos; passo++) {
    const resp = await ai.messages.create({ model: modelo, max_tokens: 8000, system, tools, messages: msgs });
    const blocosTexto = resp.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n');
    if (blocosTexto) texto = blocosTexto;
    const usos = resp.content.filter((b) => b.type === 'tool_use');
    if (resp.stop_reason !== 'tool_use' || !usos.length) break;
    msgs.push({ role: 'assistant', content: resp.content });
    const resultados = [];
    for (const u of usos) {
      onPasso?.(u.name, u.input);
      let out;
      try { out = await executarFerramenta(u.name, u.input || {}, { agente: chave === 'central' ? null : chave, usuarioId: usuario?.id, papel: usuario?.papel || null, quem: usuario?.nome || null, canal: chave === 'central' ? 'geral' : chave }); }
      catch (e) { out = { erro: e.message }; }
      let s = JSON.stringify(out);
      if (s.length > 18000) s = s.slice(0, 18000) + '…(cortado)';
      resultados.push({ type: 'tool_result', tool_use_id: u.id, content: s });
    }
    msgs.push({ role: 'user', content: resultados });
  }
  return texto || '(sem resposta)';
}

const ROTULO_FERRAMENTA = {
  oportunidades: 'garimpando oportunidades', buscar_produtos_muller: 'consultando o catálogo Müller', simular_venda_ml: 'simulando venda no ML',
  concorrentes_ml: 'pesquisando concorrentes', comparar_fracoes: 'comparando unidade × caixa', vendas_historicas: 'analisando o histórico de vendas',
  criar_proposta: 'montando proposta', ranquear_propostas: 'ranqueando propostas', escrever_relatorio: 'escrevendo relatório', reuniao: 'em reunião',
  radar_faltantes: 'comparando Müller × Radar', produtos_radar: 'consultando o site Radar', tendencias_ml: 'olhando tendências do ML',
};

export async function conversar({ canal, texto, usuario }) {
  const cfg = await getConfig();
  const chave = canal === 'geral' ? 'central' : canal;
  if (chave !== 'central' && !AGENTES[chave]) throw new Error('Agente inválido');
  await q('INSERT INTO sede.mensagens (canal, papel, autor, conteudo) VALUES ($1,$2,$3,$4)', [canal, 'user', usuario.nome, texto]);
  const hist = (await many('SELECT papel, autor, conteudo FROM sede.mensagens WHERE canal=$1 ORDER BY id DESC LIMIT 40', [canal])).reverse();
  const mensagens = [];
  for (const m of hist) {
    const role = m.papel === 'user' ? 'user' : 'assistant';
    let content = role === 'user' ? `[${m.autor}] ${m.conteudo}` : `${m.autor && m.autor !== 'Central' ? `[${m.autor}] ` : ''}${m.conteudo}`;
    if (content.length > 6000) content = `${content.slice(0, 6000)}…(mensagem longa cortada)`;
    if (mensagens.length && mensagens[mensagens.length - 1].role === role) mensagens[mensagens.length - 1].content += `\n\n${content}`;
    else mensagens.push({ role, content });
  }
  if (mensagens[0]?.role === 'assistant') mensagens.shift();
  if (chave !== 'central') await estadoAgente(chave, 'conversando', `Conversando com ${usuario.nome}`);
  try {
    const resposta = await loopFerramentas({
      chave, usuario, mensagens, modelo: cfg.modelo_chat, maxPassos: 20,
      onPasso: (n) => chave !== 'central' && estadoAgente(chave, 'trabalhando', ROTULO_FERRAMENTA[n] || n),
    });
    await q('INSERT INTO sede.mensagens (canal, papel, autor, conteudo) VALUES ($1,$2,$3,$4)', [canal, 'assistant', chave === 'central' ? 'Central' : AGENTES[chave].nome, resposta]);
    return resposta;
  } finally {
    if (chave !== 'central') await estadoAgente(chave, 'ocioso', null);
  }
}

const INSTRUCOES_CICLO = {
  analista_muller: `Ciclo do Analista Müller: 1) veja eventos_recentes (muller_preco, muller_novo, muller_sem_estoque) das últimas 12h; 2) chame oportunidades e escolha os 5 mais promissores; 3) para cada um rode simular_venda_ml (e comparar_fracoes quando a caixa tiver muitas unidades) e concorrentes_ml; 4) registre uma reuniao com pesquisador_ml sobre os alvos; 5) crie no máximo 3 propostas publicar_ml que batam a margem mínima e sejam competitivas; 6) se algum item que vendemos ficou sem preço na Müller, alerte; 7) escreva um relatório curto.`,
  pesquisador_ml: `Ciclo da Pesquisadora de Preços: 1) pegue oportunidades e também os anuncios_ml mais vendidos; 2) para até 6 itens rode concorrentes_ml e simular_venda_ml; 3) se um anúncio nosso estiver mais caro que o menor concorrente equivalente e ainda houver margem baixando, crie proposta ajustar_preco_ml (item_id, preco); 4) reuniao com analista_muller com a lista de alvos; 5) relatório curto com a tabela item | menor preço concorrente | nosso preço | margem.`,
  especialista_ml: `Ciclo do Especialista ML: 1) revise as propostas pendentes de publicar_ml e confira tarifa, frete, peso cúbico e fração (comparar_fracoes); 2) avalie Full × envio próprio para os itens que mais vendem (vendas_historicas) — inclusive caixa de 30 de Kinder Bueno ao Leite e White se existir na Müller; 3) aponte erros e oportunidades em relatório com números; 4) RESPONSÁVEL PELA BUSCA DOS ITENS DA MÜLLER NO ML: consulte radar_oportunidades e entregue um ranking dos melhores itens com vendidos do catálogo, preço do catálogo (ganhador e menor oferta), venda média por mês (estimada), retorno financeiro mensal e margem %; diga quais itens ainda não têm leitura do coletor e deixe claro que a venda mensal é estimativa.`,
  inteligencia: `Ciclo da Inteligência de Mercado: 1) tendencias_ml (geral e de categorias de alimentos/doces); 2) cruze com buscar_produtos_muller; 3) vendas_historicas 60 dias: estime venda média dia/mês dos principais itens e estoque-alvo (≤ 15 dias); 4) relatório com ranking de oportunidades por procura × margem e alertas de sazonalidade; 5) se algo for muito forte, crie proposta compra_muller com quantidades em caixas.`,
  agente_site: `Ciclo do Agente do Site: 1) radar_faltantes; 2) para até 5 itens com foto e boa posição no ranking, crie proposta incluir_site com categoria_id adequada (use a lista categorias_radar); 3) confira produtos_radar: se o custo Müller atual mudou em relação ao preco_custo cadastrado, crie proposta atualizar_site com produto_radar_id e preco novo pela regra; 4) relatório curto.`,
  gestor: `Ciclo da Gestora Comercial: 1) propostas pendentes; 2) ranqueie todas com ranquear_propostas (pontuação 0–100 por lucro esperado em R$ × giro × risco, parecer em uma frase, recomendação); 3) confira resumo_operacao e o ritmo da meta do mês; 4) NÃO escreva relatório diário: as pontuações e pareceres já aparecem em Aprovações. Só use escrever_relatorio se a Diretoria pedir.`,
  contabilidade: `Ciclo da Contabilidade: 1) notas_fiscais com status aguardando — para cada uma sem análise, rode detalhe_nf e grave com registrar_analise_nf uma análise curta: o que a nota é (CFOP/natureza), impostos destacados e o que eles significam para nós (ST já paga? IPI vira custo?), quanto e quando pagamos (duplicatas e DAS), divergências ou riscos jurídicos e o que fazer; 2) apuracao_fiscal: faturamento x limite do MEI, projeção e alertas; 3) escreva o relatório "Contabilidade — o que a Diretoria precisa saber" com prazos em ordem de data.`,
  deposito: `Ciclo do Depósito: 1) notas_fiscais aguardando: para cada uma confira itens, quantidades e valores (detalhe_nf) e compare com o catálogo Müller (buscar_produtos_muller) — aponte divergência de preço/quantidade; 2) vendas_por_fase com fase "atrasada" (despachar JÁ — avise no relatório com números e itens; NÃO crie proposta para despachar, o envio é rotina da Diretoria) e "pendente" (o que sai hoje); confira também "nao_entregue"/"cancelada" recentes; 3) relatório curto "Doca e expedição hoje".`,
  publicador: `Ciclo do Publicador: 1) veja propostas aprovadas/executadas/erro recentes; 2) para cada erro, explique a causa provável e o que corrigir (categoria, atributo, imagem, GTIN); 3) relatório curto do que foi publicado e links.`,
};

const emCiclo = new Set();

export async function rodarCiclo(chave, { instrucao, origem = 'agendado' } = {}) {
  if (!AGENTES[chave]) throw new Error('Agente inválido');
  if (emCiclo.has(chave)) return { ignorado: 'já está trabalhando' };
  if (!(await iaDisponivel())) return { ignorado: 'IA não configurada' };
  emCiclo.add(chave);
  const cfg = await getConfig();
  try {
    await estadoAgente(chave, 'trabalhando', 'Iniciando ciclo de trabalho');
    await evento('ciclo', `${AGENTES[chave].nome} começou um ciclo de trabalho${origem !== 'agendado' ? ` (${origem})` : ''}`, { agente: chave });
    const pedido = `${INSTRUCOES_CICLO[chave]}${instrucao ? `\n\nInstrução extra recebida: ${instrucao}` : ''}\nTermine com um resumo de 2 linhas do que você fez.`;
    const texto = await loopFerramentas({
      chave, usuario: null, mensagens: [{ role: 'user', content: pedido }], modelo: cfg.modelo_autonomo, maxPassos: 16,
      onPasso: (n) => estadoAgente(chave, n === 'reuniao' ? 'reuniao' : n === 'criar_proposta' ? 'levando_proposta' : 'trabalhando', ROTULO_FERRAMENTA[n] || n),
    });
    await q(`UPDATE sede.agentes_estado SET ultimo_ciclo=now() WHERE agente=$1`, [chave]);
    await q('INSERT INTO sede.mensagens (canal, papel, autor, conteudo) VALUES ($1,$2,$3,$4)', [chave, 'assistant', AGENTES[chave].nome, `🗒️ **Ciclo concluído**\n\n${texto}`]);
    return { ok: true, texto };
  } catch (e) {
    await evento('erro', `${AGENTES[chave].nome}: ${e.message.slice(0, 160)}`, { agente: chave });
    return { erro: e.message };
  } finally {
    emCiclo.delete(chave);
    await estadoAgente(chave, 'ocioso', null);
  }
}

export async function rodarRodadaCompleta() {
  for (const ag of ['deposito', 'contabilidade', 'analista_muller', 'pesquisador_ml', 'agente_site', 'inteligencia', 'especialista_ml', 'gestor']) {
    await rodarCiclo(ag);
  }
}
