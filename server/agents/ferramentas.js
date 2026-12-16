// Ferramentas que a IA dos agentes pode usar. Toda conta de dinheiro é feita
// aqui em código (determinística); a IA decide, explica e propõe.
import { q, one, many } from '../db.js';
import { evento, getConfig, estadoAgente } from '../core.js';
import { buscarProdutosMuller, produtoMuller } from '../connectors/muller.js';
import { concorrentesML, preverCategoria, maisVendidosCategoria, tendenciasML, vendasHistoricas, mudarStatusAnuncioML, mlApi, listarContas, contaPrincipal } from '../connectors/ml.js';
import { produtosRadar, montarProdutoRadar, marcaExcluida, precoRadar } from '../connectors/radar.js';
import { simularVendaML, compararFracoes } from '../calc/simulacao.js';
import { AGENTES } from './definicoes.js';

const STOP = new Set(['de', 'da', 'do', 'com', 'e', 'em', 'gr', 'g', 'un', 'und', 'cx', 'kg', 'ml', 'l', 'c', 'x', 'pct', 'pacote', 'caixa', 'unidade', 'unidades', 'kit']);
export function tokens(s) {
  return new Set(String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter((t) => t.length > 1 && !STOP.has(t)));
}
export function similaridade(a, b) {
  const A = tokens(a); const B = tokens(b);
  if (!A.size || !B.size) return 0;
  let inter = 0; for (const t of A) if (B.has(t)) inter++;
  return inter / Math.min(A.size, B.size);
}

const S = (props, required = []) => ({ type: 'object', properties: props, required });

export const DEFINICOES = {
  oportunidades: {
    description: 'Lista itens da Müller com preço que ainda NÃO estão anunciados na conta principal do ML, priorizando ranking de vendas e queda recente de preço. Ponto de partida para propor novos anúncios.',
    input_schema: S({ limite: { type: 'integer', description: 'máx. itens (padrão 25)' }, termo: { type: 'string', description: 'filtro opcional por nome/marca' } }),
  },
  buscar_produtos_muller: {
    description: 'Busca no catálogo Müller sincronizado (preço caixa, preço unitário, unidades por caixa, EAN, peso, dimensões, ranking).',
    input_schema: S({ termo: { type: 'string' }, limite: { type: 'integer' }, ordenar: { type: 'string', enum: ['relevancia', 'ranking', 'preco', 'recentes'] }, incluir_sem_preco: { type: 'boolean' } }),
  },
  detalhe_produto_muller: { description: 'Detalhe completo de um item Müller e histórico de preço.', input_schema: S({ id_erp: { type: 'string' } }, ['id_erp']) },
  simular_venda_ml: {
    description: 'Simulação REAL de venda no ML para um item Müller: tarifa (API listing_prices), frete (API shipping_options + média do histórico), embalagem, imposto, custo Müller × unidades, lucro e margem. Também devolve o preço mínimo que bate a margem mínima.',
    input_schema: S({ id_erp: { type: 'string' }, unidades: { type: 'integer', description: 'unidades no anúncio (1, display, caixa)' }, preco: { type: 'number' }, categoria: { type: 'string' }, tipo: { type: 'string', enum: ['gold_special', 'gold_pro'] }, logistica: { type: 'string', enum: ['drop_off', 'cross_docking', 'fulfillment', 'self_service'] } }, ['id_erp']),
  },
  comparar_fracoes: { description: 'Compara vender unidade × display × caixa fechada (lucro em R$ e margem %).', input_schema: S({ id_erp: { type: 'string' }, display: { type: 'integer' } }, ['id_erp']) },
  concorrentes_ml: { description: 'Busca concorrentes no ML por termo: preço, vendedor, logística, frete grátis, catálogo.', input_schema: S({ termo: { type: 'string' }, limite: { type: 'integer' } }, ['termo']) },
  prever_categoria_ml: { description: 'Prevê a categoria do ML para um título.', input_schema: S({ titulo: { type: 'string' } }, ['titulo']) },
  mais_vendidos_categoria_ml: { description: 'Mais vendidos de uma categoria do ML (ids MLB...).', input_schema: S({ categoria: { type: 'string' } }, ['categoria']) },
  tendencias_ml: { description: 'Buscas em alta no Mercado Livre (geral ou por categoria).', input_schema: S({ categoria: { type: 'string' } }) },
  vendas_historicas: { description: 'Histórico REAL de vendas no ML (Painel de Vendas): unidades, média/dia, preço médio, tarifa média, frete médio, custo médio por título.', input_schema: S({ termo: { type: 'string' }, dias: { type: 'integer' } }) },
  anuncios_ml: { description: 'Anúncios da conta principal (preço, estoque, vendidos, status, tipo, logística).', input_schema: S({ termo: { type: 'string' }, limite: { type: 'integer' } }) },
  pedidos_aguardando: { description: 'Vendas aguardando envio (ML e Radar) — as caixas do depósito.', input_schema: S({ canal: { type: 'string', enum: ['ml', 'radar', 'todos'] } }) },
  eventos_recentes: { description: 'Eventos recentes da operação (mudanças de preço Müller, itens novos, vendas, aprovações...).', input_schema: S({ tipo: { type: 'string' }, horas: { type: 'integer' }, limite: { type: 'integer' } }) },
  propostas: { description: 'Lista propostas (pendente, aprovada, recusada, executada, erro).', input_schema: S({ status: { type: 'string' }, limite: { type: 'integer' } }) },
  criar_proposta: {
    description: 'Cria uma proposta para o Diretor aprovar. Para publicar_ml informe id_erp, unidades e preco — a simulação é anexada automaticamente e a proposta é barrada se a margem ficar abaixo da mínima (exceto com justificativa_excecao). Para incluir_site informe id_erp e categoria_id do Radar. Para ajustar_preco_ml informe item_id e preco. Para compra_muller informe itens [{id_erp, caixas}].',
    input_schema: S({
      tipo: { type: 'string', enum: ['publicar_ml', 'ajustar_preco_ml', 'incluir_site', 'atualizar_site', 'compra_muller', 'outra'] },
      titulo: { type: 'string' }, resumo: { type: 'string', description: 'o porquê em linguagem simples' },
      id_erp: { type: 'string' }, unidades: { type: 'integer' }, preco: { type: 'number' }, titulo_anuncio: { type: 'string' },
      categoria: { type: 'string' }, tipo_anuncio: { type: 'string' }, estoque: { type: 'integer' },
      item_id: { type: 'string' }, categoria_id: { type: 'string' }, produto_radar_id: { type: 'string' },
      itens: { type: 'array', items: { type: 'object' } }, justificativa_excecao: { type: 'string' }, pontuacao: { type: 'number' },
    }, ['tipo', 'titulo', 'resumo']),
  },
  ranquear_propostas: {
    description: 'Gestor: atribui pontuação (0–100) e parecer a propostas pendentes. Pode recomendar descartar.',
    input_schema: S({ ranking: { type: 'array', items: { type: 'object', properties: { id: { type: 'integer' }, pontuacao: { type: 'number' }, parecer: { type: 'string' }, recomendacao: { type: 'string', enum: ['aprovar', 'revisar', 'descartar'] } }, required: ['id', 'pontuacao', 'parecer'] } } }, ['ranking']),
  },
  produtos_radar: { description: 'Produtos cadastrados no site Radar Ofertas (nome, preço, custo, estoque, status).', input_schema: S({ termo: { type: 'string' } }) },
  radar_faltantes: { description: 'TOP 100 de vendas da Müller que ainda NÃO está no Radar Ofertas (já sem as marcas excluídas), com preço calculado pela regra do site.', input_schema: S({ limite: { type: 'integer' } }) },
  reuniao: { description: 'Registra uma conversa/reunião com outro agente (aparece no escritório 3D e no histórico).', input_schema: S({ com: { type: 'string', enum: Object.keys(AGENTES) }, assunto: { type: 'string' }, conclusao: { type: 'string' } }, ['com', 'assunto']) },
  plano_compras: {
    description: 'COMPRAS de reposição na Müller: para cada produto do estoque mostra saldo, a caminho, VENDA MÉDIA DIÁRIA, dias de estoque, última compra, embalagem da Müller (caixa c/N) e — quando precisa repor — caixas sugeridas, unidades e valor. Considera entrega da Müller em 72h + segurança, para nunca deixar acabar. acao "pedir_aprovacao" monta o pedido e manda no grupo do WhatsApp para Juan/Djow aprovarem ("ok, pode fazer o pedido"). acao "pedidos" lista os pedidos de compra e a conversa com a Michele.',
    input_schema: S({ acao: { type: 'string', enum: ['plano', 'pedir_aprovacao', 'pedidos'] } }),
  },
  calcular_simples: {
    description: 'Calculadora do SIMPLES NACIONAL da empresa (planilha oficial da Diretoria, Anexos I a V): com o faturamento dos últimos 12 meses (RBT12) devolve faixa, alíquota nominal, parcela a deduzir, ALÍQUOTA EFETIVA, composição (IRPJ, CSLL, COFINS, PIS, CPP, ICMS/ISS/IPI) em % e R$, despesas operacionais, contabilidade e CUSTO TOTAL % sobre o faturamento. Sem rbt12, usa o faturamento real dos últimos 12 meses da Sede. Use para "quanto pagaríamos no Simples", "qual a alíquota", planejamento de saída do MEI e precificação.',
    input_schema: S({ rbt12: { type: 'number' }, faturamento_mensal: { type: 'number' }, anexo: { type: 'string', enum: ['I', 'II', 'III', 'IV', 'V'] } }),
  },
  radar_oportunidades: {
    description: 'Oportunidades que o RADAR (varredura contínua do Mercado Livre cruzada com o custo da Müller) já encontrou: produto, unidades do anúncio, preço para vender, custo do produto, tarifa ML, frete, embalagem, imposto, lucro, margem (sempre ≥ 10%), ranking no ML e link do anúncio/catálogo. Itens que sumiram da Müller (provável falta de estoque) saem sozinhos. Use ANTES de propor anúncios e quando perguntarem "quais oportunidades tem?". acao "varrer" pede uma nova rodada agora.',
    input_schema: S({ acao: { type: 'string', enum: ['listar', 'varrer'] }, limite: { type: 'integer' } }),
  },
  financeiro_mercado_pago: {
    description: 'Dinheiro da JD STORE no MERCADO PAGO e no estoque: saldo disponível na conta, quanto está A RECEBER (vendas aprovadas ainda não liberadas, já sem tarifa e com o frete estimado descontado), calendário das próximas liberações, valor em disputa, valor do estoque a preço de custo e o total (conta + a receber + estoque). Inclui também a SITUAÇÃO GERAL: boletos em aberto (duplicatas das NFs de fornecedores ainda não marcadas como pagas, com vencimento), estimativa do estoque vendido com a margem média do mês e o líquido (Mercado Pago + a receber + estoque − boletos). Use para "quanto tenho pra receber", "qual o saldo do Mercado Pago", "quanto tenho em estoque", "quanto devo de boleto", "como está a situação". acao "atualizar" busca na hora (o saldo pode levar até 2 min).',
    input_schema: S({ acao: { type: 'string', enum: ['resumo', 'atualizar'] } }),
  },
  lucro_vendas: {
    description: 'Vendas com LUCRO LÍQUIDO REAL de um período: pedidos, faturamento, lucro líquido (receita − tarifa ML − frete pago pelo vendedor − embalagem − imposto − custo real do produto que saiu do estoque), margem %, itens/unidades vendidos e mais vendidos. Use para "quanto lucramos hoje/ontem/no mês", "qual a margem da semana". Contas: principal (JD STORE + site, padrão), todas, site ou lista separada por vírgula.',
    input_schema: S({ periodo: { type: 'string', enum: ['hoje', 'ontem', '7d', '30d', 'mes', 'mes_anterior', 'custom'] }, de: { type: 'string', description: 'AAAA-MM-DD (custom)' }, ate: { type: 'string', description: 'AAAA-MM-DD (custom)' }, contas: { type: 'string' } }),
  },
  relatorio_vendas_whatsapp: {
    description: 'Relatório de vendas automático no GRUPO DO WHATSAPP "Mercado Livre", enviado como IMAGEM (cartão visual com vendas, lucro líquido, margem, itens vendidos, mais vendidos e meta do mês). acao: "status" (conexão, grupo, horários, últimos envios), "previa" (mostra o texto que seria enviado), "enviar_agora" (manda já no grupo), "configurar" (ativar/desativar, horários, grupo pelo nome). A conexão do WhatsApp (QR code) e a escolha inicial do grupo ficam em Conexões → WhatsApp.',
    input_schema: S({ acao: { type: 'string', enum: ['status', 'previa', 'enviar_agora', 'configurar'] }, ativo: { type: 'boolean' }, horarios: { type: 'array', items: { type: 'string' }, description: 'ex.: ["09:00","16:00","21:00"]' }, grupo: { type: 'string', description: 'nome (ou parte) do grupo' } }, ['acao']),
  },
  gerar_documento: {
    description: 'Gera NA HORA um PDF (A4) e um Excel no padrão visual da Diretoria (cabeçalho azul-marinho, linhas zebradas, links clicáveis "Abrir", página numerada) a partir de QUALQUER tabela que você montar: lista de itens, comparação, relatório, resumo de vendas, concorrentes, plano de compras etc. Use SEMPRE que pedirem "me manda em PDF/Excel/planilha", "com os links", "num arquivo", ou quando uma lista ficar grande demais para o chat. Para garimpos prefira os links prontos /api/garimpos/N.pdf (já trazem a coluna Catálogo com link) — use gerar_documento quando pedirem colunas, filtros ou formatos diferentes do padrão do garimpo. Retorna os links; entregue-os ao usuário exatamente como no campo entregar_assim.',
    input_schema: S({
      titulo: { type: 'string' }, subtitulo: { type: 'string', description: 'linha opcional abaixo do título (filtros, período, fonte)' },
      colunas: { type: 'array', description: 'colunas na ordem; tipo: texto | numero | moeda (R$) | pct (12.5 = 12,5%) | link (URL vira "Abrir" clicável) | simnao (Sim verde / Não vermelho)', items: { type: 'object', properties: { titulo: { type: 'string' }, tipo: { type: 'string', enum: ['texto', 'numero', 'moeda', 'pct', 'link', 'simnao'] } }, required: ['titulo'] } },
      linhas: { type: 'array', description: 'uma lista por linha, valores na mesma ordem das colunas (números sem "R$"; links com https://)', items: { type: 'array', items: {} } },
      observacoes: { type: 'array', items: { type: 'string' }, description: 'notas no fim do documento (premissas, avisos)' },
      orientacao: { type: 'string', enum: ['paisagem', 'retrato'] },
    }, ['titulo', 'colunas', 'linhas']),
  },
  escrever_relatorio: { description: 'Publica um relatório para Juan e Djow (markdown curto e objetivo, com números).', input_schema: S({ titulo: { type: 'string' }, conteudo: { type: 'string' } }, ['titulo', 'conteudo']) },
  registrar_aprendizado: { description: 'Guarda um ensinamento dado por Juan ou Djow para usar sempre daqui pra frente.', input_schema: S({ texto: { type: 'string' }, agente: { type: 'string', description: 'chave do agente ou "todos"' } }, ['texto']) },
  resumo_operacao: { description: 'Resumo: vendas aguardando envio, propostas, catálogo Müller, conexões, meta do mês.', input_schema: S({}) },
  notas_fiscais: { description: 'NF-e de fornecedores recebidas por e-mail (status aguardando/autorizada/recusada), com emitente, valor, impostos totais e se já tem análise contábil.', input_schema: S({ status: { type: 'string', enum: ['aguardando', 'autorizada', 'recusada'] }, limite: { type: 'integer' } }) },
  detalhe_nf: { description: 'Detalhe completo de uma NF-e: itens (NCM, CEST, CFOP, CST/CSOSN, ICMS, ST, IPI, PIS/COFINS), totais de impostos, duplicatas com vencimento, forma de pagamento, informações adicionais.', input_schema: S({ id: { type: 'integer' } }, ['id']) },
  registrar_analise_nf: { description: 'Contabilidade: grava a análise da NF (impostos, quando e quanto se paga, riscos e o que fazer). Aparece para a Diretoria na hora de autorizar a entrada.', input_schema: S({ id: { type: 'integer' }, analise: { type: 'string', description: 'markdown curto e objetivo' } }, ['id', 'analise']) },
  apuracao_fiscal: { description: 'Faturamento do mês e do ano (ML + Radar) contra o limite do MEI, % usado, projeção para o fim do ano, compras por NF no mês e duplicatas a vencer.', input_schema: S({}) },
  registrar_preco_negociado: { description: 'Registra um preço negociado com a Müller pelo WhatsApp (vale mais que o preço do site em todas as contas). Use quando Juan/Djow contarem um preço fechado.', input_schema: S({ id_erp: { type: 'string', description: 'código Müller, se souber (use buscar_produtos_muller)' }, descricao: { type: 'string' }, preco_unitario: { type: 'number', description: 'R$ por UNIDADE' }, validade: { type: 'string', description: 'AAAA-MM-DD (opcional)' }, observacao: { type: 'string' } }, ['descricao', 'preco_unitario']) },
  garimpar_anuncios: { description: 'GARIMPO: encontra N itens do catálogo Müller que dá para anunciar no Mercado Livre com a margem pedida e a demanda pedida. Para cada produto procura no ML os anúncios do mesmo produto (mesma gramatura/tamanho), pega o preço praticado, as vendas e as visitas, e simula a venda com tarifa e frete reais da API do ML e o custo real (preço negociado > custo do estoque/NF > preço do site Müller). Roda em segundo plano (alguns minutos) e entrega no chat uma tabela + links de Excel e PDF. Use quando pedirem "X itens com margem Y% e pelo menos Z vendas/visitas".', input_schema: S({ quantidade: { type: 'integer', description: 'quantos itens entregar (ex.: 50)' }, margem_min: { type: 'number', description: 'margem de lucro mínima em % (ex.: 15)' }, vendas_min: { type: 'integer', description: 'vendas mínimas do anúncio de referência no ML (ex.: 1000). 0 = sem filtro' }, visitas_min: { type: 'integer', description: 'visitas mínimas do anúncio no ML. 0 = sem filtro' }, termo: { type: 'string', description: 'opcional: só produtos com esse nome/marca (ex.: "Ferrero", "Nutella")' }, custo_max: { type: 'number', description: 'opcional: custo unitário máximo na Müller' } }, ['quantidade', 'margem_min']) },
  analisar_concorrencia_ml: { description: 'Analisa a concorrência dos NOSSOS anúncios ativos no ML (ou de um item_id): quem ganha a vitrine do catálogo e por quanto, que vantagens o vencedor tem (frete grátis, parcelamento sem juros = Premium, Full), nossas vantagens e as que faltam, preço para ganhar, preço sugerido e menor preço do ML, preços dos concorrentes, e simula lucro/margem com o nosso custo em cada combinação (Clássico x Premium, com/sem frete grátis, preço atual x preço para ganhar). Já devolve uma recomendação por anúncio.', input_schema: S({ item_id: { type: 'string', description: 'opcional: MLB… de um anúncio; sem isso analisa todos os ativos' }, margem_min: { type: 'number', description: 'margem mínima aceitável em % (padrão: a das Regras)' } }) },
  concorrentes_coletados: { description: 'Lê os concorrentes que a Diretoria coletou no navegador (favorito "📥 Sede: concorrentes" na página "Outras opções de compra" do ML): quantos vendedores, menor/mediano/maior preço, % com frete grátis, % Premium (parcelamento sem juros), % Full, % MercadoLíder, os 3 primeiros, e simula com o nosso custo Müller a margem em Clássico x Premium, com/sem frete grátis, empatando no menor preço e no mediano. Use para produtos que ainda NÃO anunciamos (ou para ver todos os vendedores).', input_schema: S({ termo: { type: 'string', description: 'parte do nome do produto' }, catalogo: { type: 'string', description: 'id MLB do produto de catálogo' }, margem_min: { type: 'number' }, limite: { type: 'integer' } }) },
  resultado_garimpo: { description: 'Consulta um garimpo pelo nº (ou o último): status (rodando/pronto/interrompido/erro), progresso e os itens JÁ ENCONTRADOS — inclusive enquanto ainda roda (resultado parcial). Use quando pedirem "como está o garimpo X" ou "me mostre o que já foi encontrado".', input_schema: S({ id: { type: 'integer' } }) },
  finalizar_garimpo: { description: 'Encerra um garimpo que está rodando, travado ou interrompido e ENTREGA no chat o que já foi encontrado, com Excel e PDF. Use quando pedirem "gere só o que já achou", "use aquele mesmo garimpo", "pare e me mande o que tem". NÃO inicie um garimpo novo nesses casos.', input_schema: S({ id: { type: 'integer' } }, ['id']) },
  vendas_por_fase: { description: 'Vendas do ML e do Radar por fase do ciclo: atrasada (prazo de despacho vencido — prioridade máxima), pendente (aguardando envio, está no depósito), despachada (já entregue ao ML/coleta), em_transito, finalizada (entregue ao comprador), nao_entregue, cancelada. Use fase "transito" para despachada+em_transito. Traz contagem por fase e a lista.', input_schema: S({ fase: { type: 'string', description: 'atrasada | pendente | transito | despachada | em_transito | finalizada | nao_entregue | cancelada | todas' }, dias: { type: 'number', description: 'janela em dias (padrão 30)' }, busca: { type: 'string', description: 'número do pedido, comprador ou produto' } }) },
  pausar_anuncio_ml: {
    description: 'PAUSA ou REATIVA anúncios do Mercado Livre (qualquer conta: JD STORE, RADAR OFERTAS, VENDAS NO RADAR...). Só executa quando a Diretoria pede no chat ou no grupo. Passo 1: chame com "busca" (palavras do título) para listar os anúncios encontrados com id, conta e status — se houver mais de um e não estiver claro qual, PERGUNTE antes. Passo 2: chame com "item_ids" e "acao" (pausar | reativar) para executar. Nunca pause tudo de uma busca genérica sem a Diretoria confirmar a lista. Anúncio finalizado (closed) não volta.',
    input_schema: S({ acao: { type: 'string', enum: ['buscar', 'pausar', 'reativar'] }, busca: { type: 'string' }, item_ids: { type: 'array', items: { type: 'string' }, description: 'ex.: ["MLB123..."]' }, conta: { type: 'string', description: 'filtra a busca por conta (opcional)' } }, ['acao']),
  },
  estoque_atual: { description: 'Estoque físico do depósito: saldo em unidades, caixas/displays, custo médio, valor parado, vendidos 7 dias, dias de cobertura.', input_schema: S({}) },
  acionar_agente: { description: 'Central: pede para um agente rodar seu ciclo de trabalho agora.', input_schema: S({ agente: { type: 'string', enum: Object.keys(AGENTES) }, instrucao: { type: 'string' } }, ['agente']) },
};

export function ferramentasDoAgente(chave) {
  const nomes = chave === 'central'
    ? Object.keys(DEFINICOES)
    : [...new Set([...(AGENTES[chave]?.ferramentas || []), 'registrar_aprendizado', 'resumo_operacao', 'eventos_recentes', 'estoque_atual', 'vendas_por_fase', 'registrar_preco_negociado', 'garimpar_anuncios', 'resultado_garimpo', 'finalizar_garimpo', 'analisar_concorrencia_ml', 'concorrentes_coletados', 'gerar_documento', 'escrever_relatorio', 'lucro_vendas', 'relatorio_vendas_whatsapp', 'financeiro_mercado_pago', 'radar_oportunidades', 'calcular_simples'])];
  return nomes.filter((n) => DEFINICOES[n]).map((n) => ({ name: n, ...DEFINICOES[n] }));
}

async function anunciadosTitulos() {
  return (await many(`SELECT titulo FROM sede.ml_anuncios WHERE status IN ('active','paused')`)).map((r) => r.titulo);
}

export async function executarFerramenta(nome, input, ctx) {
  const cfg = await getConfig();
  switch (nome) {
    case 'oportunidades': {
      const titulos = await anunciadosTitulos();
      const pendentes = new Set((await many(`SELECT dados->>'id_erp' AS id FROM sede.propostas WHERE status IN ('pendente','aprovada','executada') AND tipo='publicar_ml'`)).map((r) => r.id));
      const base = await buscarProdutosMuller({ termo: input.termo || '', limite: 400, ordenar: 'ranking' });
      const quedas = new Set((await many(`SELECT detalhe->>'id_erp' AS id FROM sede.eventos WHERE tipo='muller_preco' AND (detalhe->>'var_pct')::numeric < 0 AND criado_em > now() - interval '7 days'`)).map((r) => r.id));
      const out = [];
      for (const p of base) {
        if (pendentes.has(p.id_erp)) continue;
        const ja = titulos.some((t) => similaridade(t, p.nome) >= 0.75);
        if (ja) continue;
        out.push({ ...p, queda_preco_7d: quedas.has(p.id_erp) });
        if (out.length >= (input.limite || 25)) break;
      }
      return { total_anuncios_conta: titulos.length, candidatos: out };
    }
    case 'buscar_produtos_muller':
      return buscarProdutosMuller({ termo: input.termo || '', limite: input.limite || 20, ordenar: input.ordenar, somenteComPreco: !input.incluir_sem_preco });
    case 'detalhe_produto_muller':
      return (await produtoMuller(input.id_erp)) || { erro: 'não encontrado' };
    case 'simular_venda_ml':
      return simularVendaML(input);
    case 'comparar_fracoes':
      return compararFracoes(input);
    case 'concorrentes_ml': {
      const r = await concorrentesML(input.termo, input.limite || 30);
      const precos = r.itens.map((i) => i.preco).filter(Boolean).sort((a, b) => a - b);
      return { ...r, itens: r.itens.slice(0, 20), menor_preco: precos[0] ?? null, mediana: precos[Math.floor(precos.length / 2)] ?? null };
    }
    case 'prever_categoria_ml': return preverCategoria(input.titulo);
    case 'mais_vendidos_categoria_ml': return maisVendidosCategoria(input.categoria);
    case 'tendencias_ml': return (await tendenciasML(input.categoria)).slice?.(0, 40) ?? [];
    case 'vendas_historicas': return vendasHistoricas({ termo: input.termo, dias: input.dias || 60 });
    case 'pausar_anuncio_ml': {
      if (input.acao === 'buscar' || !input.item_ids?.length) {
        const p = [`%${String(input.busca || '').trim().split(/\s+/).join('%')}%`]; let w = 'titulo ILIKE $1';
        if (input.conta) { p.push(`%${input.conta}%`); w += ` AND conta ILIKE $2`; }
        const lista = await many(`SELECT id, conta, titulo, preco, estoque, vendidos, status, link FROM sede.ml_anuncios WHERE ${w} AND status IN ('active','paused') ORDER BY conta, vendidos DESC NULLS LAST LIMIT 30`, p);
        // as outras contas não ficam salvas na Sede: busca direto no ML
        const princ = await contaPrincipal().catch(() => null);
        for (const c of await listarContas().catch(() => [])) {
          if (String(c.sellerId) === String(princ?.sellerId)) continue;
          if (input.conta && !String(c.apelido).toLowerCase().includes(String(input.conta).toLowerCase())) continue;
          try {
            const ids = [];
            for (const st of ['active', 'paused']) {
              const r = await mlApi(`/users/${c.sellerId}/items/search?status=${st}&limit=50${input.busca ? `&q=${encodeURIComponent(input.busca)}` : ''}`, { conta: String(c.sellerId) });
              ids.push(...(r.results || []));
            }
            for (let i = 0; i < ids.length && i < 40; i += 20) {
              const lote = await mlApi(`/items?ids=${ids.slice(i, i + 20).join(',')}&attributes=id,title,price,available_quantity,sold_quantity,status,permalink`, { conta: String(c.sellerId) });
              for (const { body: it } of lote) if (it?.id) lista.push({ id: it.id, conta: c.apelido, titulo: it.title, preco: it.price, estoque: it.available_quantity, vendidos: it.sold_quantity, status: it.status, link: it.permalink });
            }
          } catch (e) { lista.push({ conta: c.apelido, erro: e.message.slice(0, 120) }); }
        }
        return { encontrados: lista.length, lista, proximo_passo: 'Confirme com a Diretoria quais item_ids pausar/reativar (se não estiver claro) e chame de novo com item_ids e acao.' };
      }
      if (ctx.papel !== 'diretor') return { erro: 'Pausar/reativar anúncio só quando a Diretoria pede no chat ou no grupo. Crie uma proposta (tipo outra) explicando o motivo.' };
      const status = input.acao === 'reativar' ? 'active' : 'paused';
      const out = [];
      for (const id of input.item_ids.slice(0, 20)) {
        let a = await one('SELECT conta, titulo FROM sede.ml_anuncios WHERE id=$1', [id]);
        try {
          if (!a) { // anúncio de outra conta: descobre o dono pelo próprio anúncio
            const it = await mlApi(`/items/${id}?attributes=seller_id,title`);
            const dono = (await listarContas()).find((c) => String(c.sellerId) === String(it.seller_id));
            if (!dono) throw new Error('anúncio não é de nenhuma conta conectada');
            a = { conta: String(dono.sellerId), titulo: it.title, apelido: dono.apelido };
          }
          const r = await mudarStatusAnuncioML(id, status, a.conta);
          a.conta = a.apelido || a.conta;
          out.push({ id, conta: a?.conta, titulo: r.titulo || a?.titulo, status: r.status });
          await evento('anuncio', `${ctx.quem || 'Diretoria'} ${status === 'paused' ? 'pausou' : 'reativou'} no ML: ${r.titulo || a?.titulo || id}${a?.conta ? ` (${a.conta})` : ''}`, { detalhe: { id, status } });
        } catch (e) { out.push({ id, conta: a?.conta, titulo: a?.titulo, erro: e.message.slice(0, 200) }); }
      }
      return { resultado: out };
    }
    case 'anuncios_ml': {
      const p = []; let w = 'true';
      if (input.termo) { p.push(`%${input.termo}%`); w = 'titulo ILIKE $1'; }
      p.push(input.limite || 40);
      return many(`SELECT id, titulo, preco, estoque, vendidos, status, tipo_anuncio, logistica, sku, link FROM sede.ml_anuncios WHERE ${w} ORDER BY vendidos DESC NULLS LAST LIMIT $${p.length}`, p);
    }
    case 'pedidos_aguardando': {
      const canal = input.canal && input.canal !== 'todos' ? input.canal : null;
      return many(`SELECT id, canal, conta, numero, status_envio, total, itens, comprador, destino, logistica, prazo_despacho, emitido_em
                   FROM sede.pedidos WHERE aguardando_envio ${canal ? 'AND canal=$1' : ''} ORDER BY prazo_despacho NULLS LAST, emitido_em LIMIT 200`, canal ? [canal] : []);
    }
    case 'eventos_recentes': {
      const p = [input.horas || 24]; let w = `criado_em > now() - ($1 || ' hours')::interval`;
      if (input.tipo) { p.push(input.tipo); w += ` AND tipo = $${p.length}`; }
      p.push(input.limite || 40);
      return many(`SELECT tipo, agente, titulo, detalhe, criado_em FROM sede.eventos WHERE ${w} ORDER BY id DESC LIMIT $${p.length}`, p);
    }
    case 'propostas': {
      const p = []; let w = 'true';
      if (input.status) { p.push(input.status); w = 'status=$1'; }
      p.push(input.limite || 30);
      return many(`SELECT id, agente, tipo, titulo, resumo, pontuacao, status, criado_em, motivo, dados->'gestor' AS parecer_gestor,
                     dados->'simulacao'->'no_preco_informado' AS simulacao FROM sede.propostas WHERE ${w} ORDER BY criado_em DESC LIMIT $${p.length}`, p);
    }
    case 'criar_proposta': return criarProposta(input, ctx);
    case 'ranquear_propostas': {
      for (const r of input.ranking || []) {
        await q(`UPDATE sede.propostas SET pontuacao=$2, dados = dados || jsonb_build_object('gestor', $3::jsonb) WHERE id=$1 AND status='pendente'`,
          [r.id, r.pontuacao, JSON.stringify({ parecer: r.parecer, recomendacao: r.recomendacao || 'aprovar', em: new Date() })]);
      }
      await evento('ranking', `Gestora ranqueou ${input.ranking?.length || 0} propostas`, { agente: 'gestor' });
      return { ok: true };
    }
    case 'produtos_radar': {
      const lista = await produtosRadar();
      const f = input.termo ? lista.filter((p) => similaridade(p.nome, input.termo) > 0.5 || p.nome.toLowerCase().includes(input.termo.toLowerCase())) : lista;
      return { total: lista.length, produtos: f.slice(0, 60).map((p) => ({ id: p.id, nome: p.nome, preco: p.preco_original, custo: p.preco_custo, estoque: p.estoque_atual, status: p.status, categoria: p.categoria_nome })) };
    }
    case 'radar_faltantes': {
      const lista = await produtosRadar();
      const top = await many(`SELECT * FROM sede.muller_produtos WHERE com_preco ORDER BY ranking_vendas NULLS LAST, nome LIMIT 100`);
      const pend = new Set((await many(`SELECT dados->>'id_erp' AS id FROM sede.propostas WHERE tipo='incluir_site' AND status IN ('pendente','aprovada','executada')`)).map((r) => r.id));
      const falt = [];
      for (const p of top) {
        if (marcaExcluida(p.nome, cfg) || pend.has(p.id_erp)) continue;
        if (lista.some((r) => similaridade(r.nome, p.nome) >= 0.75)) continue;
        falt.push({ id_erp: p.id_erp, nome: p.nome, ranking: p.ranking_vendas, custo_unitario: Number(p.preco_unitario), unidades_caixa: p.unidades_caixa,
          preco_site: precoRadar(p.preco_unitario, cfg.radar_markup_pct), tem_foto: !!p.imagem });
      }
      const categorias = [...new Map(lista.map((p) => [p.categoria_id, p.categoria_nome])).entries()].map(([id, nome]) => ({ id, nome }));
      return { no_site: lista.length, faltantes: falt.slice(0, input.limite || 30), categorias_radar: categorias };
    }
    case 'reuniao': {
      await evento('reuniao', `${AGENTES[ctx.agente]?.nome || 'Central'} e ${AGENTES[input.com]?.nome}: ${input.assunto}`, { agente: ctx.agente, detalhe: { com: input.com, assunto: input.assunto, conclusao: input.conclusao } });
      return { ok: true };
    }
    case 'plano_compras': {
      const C = await import('./comprador.js');
      if (input.acao === 'pedir_aprovacao') return await C.verificarCompras();
      if (input.acao === 'pedidos') return { pedidos: await many(`SELECT id, status, total, prazo_acordado, aprovado_por, enviado_em, confirmado_em, previsao_entrega, entregue_em, itens, conversa FROM sede.compras ORDER BY id DESC LIMIT 10`) };
      return { itens: await C.planejarCompras() };
    }
    case 'calcular_simples': {
      const { calcularSimples } = await import('../../web/src/calc/simples.js');
      let rbt = input.rbt12;
      let origem = 'informado';
      if (!rbt) {
        const f = await one(`SELECT coalesce(sum(total),0)::numeric(14,2) v FROM sede.pedidos WHERE status NOT IN ('cancelled','cancelado','pagamento_pendente')
          AND emitido_em >= date_trunc('month', now() AT TIME ZONE 'America/Sao_Paulo') - interval '12 months' AND emitido_em < date_trunc('month', now() AT TIME ZONE 'America/Sao_Paulo')`);
        rbt = Number(f.v); origem = 'faturamento real dos 12 meses fechados (todas as contas + site, pelos pedidos na Sede)';
      }
      const r = calcularSimples({ anexo: input.anexo || cfg.simples_anexo || 'I', rbt12: rbt, faturamentoMensal: input.faturamento_mensal, contabilidadeMensal: cfg.simples_contabilidade_mensal, despesasPct: cfg.simples_despesas_pct });
      return { origem_rbt12: origem, ...r, tela: 'Calculadora completa na aba 🧮 Tributos.' };
    }
    case 'radar_oportunidades': {
      const R = await import('./radarOportunidades.js');
      if (input.acao === 'varrer') { R.cicloRadar().catch(() => {}); return { ok: true, aviso: 'Rodada iniciada; resultados em alguns minutos.' }; }
      const r = await R.listarOportunidades({ limite: input.limite || 20 });
      return { ...r, painel: 'Também aparecem no outdoor "Oportunidades" na frente da Sede (clicar abre o detalhe com o link).' };
    }
    case 'financeiro_mercado_pago': {
      const MPg = await import('../connectors/mercadopago.js');
      const erros = [];
      if (input.acao === 'atualizar') {
        await MPg.atualizarAReceber().catch((e) => erros.push(`a receber: ${e.message}`));
        if ((await getConfig()).mp_saldo_ativo) await MPg.atualizarSaldo({ esperarMin: 2 }).catch((e) => erros.push(`saldo: ${e.message}`));
      }
      const r = { ...(await MPg.resumoFinanceiro()), situacao_geral: await MPg.situacaoGeral({ forcar: input.acao === 'atualizar' }) };
      if (!r.saldo_ativo) r.aviso_saldo = 'O saldo da conta só aparece depois que a Diretoria ativar o Relatório de Liberações (card Mercado Pago no topo → Ativar leitura do saldo). A API de saldo direto é fechada pelo Mercado Pago.';
      return { ...r, erros };
    }
    case 'lucro_vendas': {
      const { resolverPeriodo } = await import('../faturamento.js');
      const { calcularVendas } = await import('../relatorioVendas.js');
      const p = resolverPeriodo(input.periodo || 'hoje', input.de, input.ate);
      return { periodo: p.rotulo, ...(await calcularVendas({ de: p.de, ate: p.ate, contas: input.contas || 'principal' })) };
    }
    case 'relatorio_vendas_whatsapp': {
      const wpp = await import('../connectors/whatsapp.js');
      const env = await import('../envioRelatorio.js');
      const { textoRelatorioVendas } = await import('../relatorioVendas.js');
      const cfg = await getConfig();
      if (input.acao === 'previa') return { imagem: '/api/relatorio-vendas/imagem.png', entregar_assim: '[🖼️ Ver a imagem do relatório](/api/relatorio-vendas/imagem.png)', conteudo_em_texto: (await textoRelatorioVendas({ contas: cfg.whatsapp_relatorio_contas })).texto };
      if (input.acao === 'enviar_agora') { const r = await env.enviarRelatorioVendas({ usuarioId: ctx.usuarioId, tipo: 'manual' }); return { ok: true, enviado_para: cfg.whatsapp_grupo_nome, texto: r.texto }; }
      if (input.acao === 'configurar') {
        const patch = {};
        if (input.grupo) {
          const gs = await wpp.listarGrupos();
          const alvo = gs.find((g) => g.nome.toLowerCase() === input.grupo.toLowerCase()) || gs.filter((g) => g.nome.toLowerCase().includes(input.grupo.toLowerCase()));
          const g = Array.isArray(alvo) ? (alvo.length === 1 ? alvo[0] : null) : alvo;
          if (!g) return { erro: Array.isArray(alvo) && alvo.length ? `Mais de um grupo com esse nome: ${alvo.map((x) => x.nome).join(', ')}` : 'Grupo não encontrado', grupos: gs.map((x) => x.nome) };
          patch.whatsapp_grupo_id = g.id; patch.whatsapp_grupo_nome = g.nome;
        }
        if (input.horarios) { const h = env.normalizarHorarios(input.horarios); if (h.length) patch.whatsapp_relatorio_horarios = h; }
        if (typeof input.ativo === 'boolean') patch.whatsapp_relatorio_ativo = input.ativo;
        const { setConfig } = await import('../core.js');
        const novo = await setConfig(patch);
        if (novo.whatsapp_relatorio_ativo && !novo.whatsapp_grupo_id) { await setConfig({ whatsapp_relatorio_ativo: false }); return { erro: 'Escolha o grupo antes de ativar (Conexões → WhatsApp ou informe o nome do grupo).' }; }
      }
      const c2 = await getConfig();
      const st = wpp.statusWhatsApp();
      return { whatsapp: st.status, numero: st.numero, ativo: !!c2.whatsapp_relatorio_ativo, grupo: c2.whatsapp_grupo_nome || null, horarios: env.normalizarHorarios(c2.whatsapp_relatorio_horarios),
        ultimos_envios: await many(`SELECT slot, destino_nome, ok, erro, criado_em FROM sede.whatsapp_envios ORDER BY id DESC LIMIT 5`) };
    }
    case 'gerar_documento': {
      const { salvarDocumento } = await import('../documentos.js');
      const r = await salvarDocumento(input, { agente: ctx.agente, usuarioId: ctx.usuarioId });
      await evento('documento', `Documento gerado: ${input.titulo}`, { agente: ctx.agente, detalhe: { id: r.id } });
      return r;
    }
    case 'escrever_relatorio': {
      const r = await one('INSERT INTO sede.relatorios (agente, titulo, conteudo) VALUES ($1,$2,$3) RETURNING id', [ctx.agente || 'central', input.titulo, input.conteudo]);
      await evento('relatorio', `Relatório: ${input.titulo}`, { agente: ctx.agente, detalhe: { id: r.id } });
      return { ok: true, id: r.id };
    }
    case 'registrar_aprendizado': {
      const alvo = input.agente || ctx.agente || 'todos';
      await q('INSERT INTO sede.ensinamentos (agente, texto, autor) VALUES ($1,$2,$3)', [alvo, input.texto, ctx.usuarioId || null]);
      await evento('aprendizado', `${AGENTES[alvo]?.nome || 'Todos os agentes'} aprendeu: ${input.texto.slice(0, 120)}`, { agente: alvo });
      return { ok: true };
    }
    case 'resumo_operacao': return resumoOperacao();
    case 'notas_fiscais': {
      const p = []; let w = "status <> 'ignorada'";
      if (input.status) { p.push(input.status); w = 'status=$1'; }
      p.push(input.limite || 30);
      return many(`SELECT id, numero, serie, emissao, emitente_nome, emitente_cnpj, emitente_uf, valor_total, impostos, jsonb_array_length(itens) itens, duplicatas,
                     status, (analise IS NOT NULL) analisada, recebida_em, conta_email FROM sede.nfes WHERE ${w} ORDER BY recebida_em DESC LIMIT $${p.length}`, p);
    }
    case 'detalhe_nf': {
      const n = await one('SELECT * FROM sede.nfes WHERE id=$1', [input.id]);
      if (!n) return { erro: 'NF não encontrada' };
      delete n.xml; return n;
    }
    case 'registrar_analise_nf': {
      const n = await one('UPDATE sede.nfes SET analise=$2, analisada_em=now() WHERE id=$1 RETURNING numero, emitente_nome', [input.id, input.analise]);
      if (!n) return { erro: 'NF não encontrada' };
      await evento('nf_analisada', `Contabilidade analisou a NF ${n.numero} de ${n.emitente_nome}`, { agente: 'contabilidade', detalhe: { id: input.id } });
      return { ok: true };
    }
    case 'apuracao_fiscal': return apuracaoFiscal();
    case 'registrar_preco_negociado': {
      await q('INSERT INTO sede.precos_negociados (id_erp, descricao, preco_unitario, validade, observacao, autor) VALUES ($1,$2,$3,$4,$5,$6)',
        [input.id_erp || null, input.descricao, input.preco_unitario, input.validade || null, input.observacao || null, ctx.usuarioId ? `usuário ${ctx.usuarioId}` : ctx.agente]);
      await evento('preco_negociado', `Preço negociado registrado: ${input.descricao} a R$ ${Number(input.preco_unitario).toFixed(2)}/un`, { agente: ctx.agente || 'analista_muller' });
      return { ok: true };
    }
    case 'garimpar_anuncios': {
      const { iniciarGarimpo } = await import('./garimpo.js');
      const params = { quantidade: input.quantidade || 20, margem_min: input.margem_min ?? cfg.margem_minima_pct, vendas_min: input.vendas_min || 0, visitas_min: input.visitas_min || 0, termo: input.termo || null, custo_max: input.custo_max || null };
      return iniciarGarimpo(params, { canal: ctx?.canal || 'geral', agente: ctx?.agente || 'pesquisador_ml', usuarioId: ctx?.usuarioId });
    }
    case 'analisar_concorrencia_ml': {
      const { analisarConcorrencia } = await import('./concorrencia.js');
      return analisarConcorrencia({ item_id: input.item_id, margem_min: input.margem_min });
    }
    case 'concorrentes_coletados': {
      const { concorrentesColetados } = await import('./concorrencia.js');
      return concorrentesColetados(input);
    }
    case 'resultado_garimpo': {
      const g = input.id ? await one('SELECT * FROM sede.garimpos WHERE id=$1', [input.id]) : await one('SELECT * FROM sede.garimpos ORDER BY id DESC LIMIT 1');
      if (!g) return { erro: 'Nenhum garimpo encontrado' };
      const parado = g.status === 'rodando' && g.atualizado_em && Date.now() - new Date(g.atualizado_em).getTime() > 3 * 60000;
      const status = parado ? 'travado' : g.status;
      return { id: g.id, status, params: g.params, progresso: g.progresso, erro: g.erro, parcial: g.status !== 'pronto', total_itens: g.resultado?.itens?.length || 0,
        itens: (g.resultado?.itens || []).slice(0, 60), avisos: g.resultado?.avisos,
        excel: g.resultado?.itens?.length ? `/api/garimpos/${g.id}.xlsx` : null, pdf: g.resultado?.itens?.length ? `/api/garimpos/${g.id}.pdf` : null,
        entregar_assim: g.resultado?.itens?.length ? `[📄 Abrir PDF](/api/garimpos/${g.id}.pdf) · [📊 Baixar Excel](/api/garimpos/${g.id}.xlsx)` : null, conteudo_dos_arquivos: 'PDF e Excel gerados na hora no layout padrão, com a coluna Catálogo trazendo o link (Abrir) de cada item.',
        dica: status === 'pronto' ? null : 'Para entregar o que já foi encontrado (com Excel/PDF), use finalizar_garimpo com este id.' };
    }
    case 'finalizar_garimpo': {
      const { finalizarGarimpo } = await import('./garimpo.js');
      return finalizarGarimpo(input.id, { canal: ctx?.canal });
    }
    case 'vendas_por_fase': {
      const { vendasPorFase } = await import('../vendas.js');
      const r = await vendasPorFase({ fase: input.fase, dias: input.dias || 30, busca: input.busca, limite: 60 });
      return { ...r, vendas: r.vendas.map((v) => ({ numero: v.numero, canal: v.canal, fase: v.fase, status_envio: v.status_envio, total: v.total, itens: (v.itens || []).map((i) => `${i.quantidade}× ${i.titulo}`).join('; '), comprador: v.comprador, destino: v.destino, prazo_despacho: v.prazo_despacho, emitido_em: v.emitido_em, despachado_em: v.despachado_em, entregue_em: v.entregue_em })) };
    }
    case 'estoque_atual': { const { resumoEstoque } = await import('../estoque.js'); return (await resumoEstoque()).map(({ palavras, excluir, imagem, ...r }) => r); }
    case 'acionar_agente': {
      const { rodarCiclo } = await import('./cerebro.js');
      rodarCiclo(input.agente, { instrucao: input.instrucao, origem: 'central' }).catch(() => {});
      return { ok: true, mensagem: `${AGENTES[input.agente].nome} começou a trabalhar nisso.` };
    }
    default:
      return { erro: `ferramenta desconhecida: ${nome}` };
  }
}

export async function resumoOperacao() {
  const { metaDoMes } = await import('../faturamento.js');
  const metaMes = (await metaDoMes(new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' }))).valor;
  const [aguard, props, muller, conexoes, mes] = await Promise.all([
    one(`SELECT count(*) FILTER (WHERE canal='ml')::int ml, count(*) FILTER (WHERE canal='radar')::int radar,
                count(*) FILTER (WHERE prazo_despacho < now() + interval '6 hours')::int urgentes FROM sede.pedidos WHERE aguardando_envio`),
    one(`SELECT count(*) FILTER (WHERE status='pendente')::int pendentes, count(*) FILTER (WHERE status='aprovada')::int aprovadas,
                count(*) FILTER (WHERE status='executada' AND decidido_em > now() - interval '7 days')::int executadas_7d FROM sede.propostas`),
    one(`SELECT count(*) FILTER (WHERE com_preco)::int com_preco, max(visto_em) ultima_varredura,
                count(*) FILTER (WHERE preco_alterado_em > now() - interval '24 hours')::int precos_24h FROM sede.muller_produtos`),
    many('SELECT chave, status, detalhe, ultimo_ok FROM sede.conexoes'),
    (async () => { const { filtroContas } = await import('../faturamento.js'); const f = await filtroContas('principal');
      return one(`SELECT coalesce(sum(total),0)::numeric(12,2) faturado, count(*)::int pedidos FROM sede.pedidos
         WHERE status NOT IN ('cancelled','cancelado','pagamento_pendente') AND ${f.sql} AND emitido_em >= (date_trunc('month', now() AT TIME ZONE 'America/Sao_Paulo')) AT TIME ZONE 'America/Sao_Paulo'`, f.params); })(),
  ]);
  return {
    aguardando_envio: aguard, propostas: props, muller, conexoes,
    mes_corrente: { ...mes, meta: metaMes, pct_meta: metaMes ? +((Number(mes.faturado) / metaMes) * 100).toFixed(1) : null },
  };
}

// ---------------- Porteiro das Aprovações ----------------
// Nada repetido, nada de rotina, fila curta: os agentes esperam a Diretoria responder.
const LIMITE_PENDENTES_AGENTE = 3;
const LIMITE_IDEIAS_PENDENTES = 10;
const ROTINA_ENVIO = /despach|expedi|envio|enviar|postar|postagem|etiqueta|coleta|separar pedido|embalar/i;
const semAcento = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
async function porteiroProposta(input, ctx) {
  const txt = `${input.titulo} ${input.resumo || ''}`;
  // 1) envio de mercadoria é rotina automática da Diretoria — só vira aprovação se houver venda ATRASADA de verdade
  if (input.tipo === 'ideia' || input.tipo === 'outra') {
    if (ROTINA_ENVIO.test(semAcento(txt))) {
      const atr = await one(`SELECT count(*)::int n FROM sede.pedidos WHERE aguardando_envio AND prazo_despacho IS NOT NULL AND prazo_despacho < now()`).catch(() => ({ n: 0 }));
      if (!/atras/i.test(semAcento(txt)) || !atr?.n) {
        return { barrada: true, motivo: 'Envio de mercadoria é rotina da Diretoria (sempre feito). Não vira aprovação — só avise se houver venda ATRASADA, e então diga quais.' };
      }
    }
  }
  // 2) exatamente o mesmo item/anúncio já pendente
  const mesmo = await one(`SELECT id FROM sede.propostas WHERE status='pendente' AND tipo=$1 AND coalesce(dados->>'id_erp', dados->>'item_id', titulo)=coalesce($2, $3, $4)`,
    [input.tipo, input.id_erp || null, input.item_id || null, input.titulo]);
  if (mesmo) return { barrada: true, duplicada: true, id: mesmo.id, motivo: `Já existe a proposta #${mesmo.id} pendente sobre isso. Aguarde a Diretoria responder — não crie outra.` };
  // 3) parecida com uma pendente ou decidida nos últimos 21 dias (mesmo assunto com outras palavras)
  const recentes = await many(`SELECT id, tipo, titulo, resumo, status, decidido_em, motivo FROM sede.propostas
    WHERE status NOT IN ('descartada') AND (status='pendente' OR coalesce(decidido_em, criado_em) > now() - interval '21 days') ORDER BY id DESC LIMIT 200`);
  const alvo = String(input.titulo || '').replace(/^💡\s*/, '');
  const parecida = recentes.find((p) => (p.tipo === input.tipo || input.tipo === 'ideia' || p.tipo === 'ideia') &&
    (similaridade(p.titulo.replace(/^💡\s*/, ''), alvo) >= 0.6 || similaridade(`${p.titulo} ${p.resumo || ''}`.slice(0, 220), txt.slice(0, 220)) >= 0.7));
  if (parecida) return { barrada: true, duplicada: true, id: parecida.id, motivo: parecida.status === 'pendente' ? `Igual à proposta #${parecida.id} ("${parecida.titulo}") que já aguarda a Diretoria. Não repita; espere a resposta.` : `A Diretoria já decidiu algo igual (#${parecida.id}, ${parecida.status}${parecida.motivo ? `: ${parecida.motivo}` : ''}). Não proponha de novo sem fato novo.` };
  // 4) checagem por IA (sentido igual, palavras diferentes) para ideias
  if (input.tipo === 'ideia' || input.tipo === 'outra') {
    const lista = recentes.filter((p) => p.tipo === 'ideia' || p.tipo === 'outra').slice(0, 40);
    if (lista.length) {
      try {
        const { cliente } = await import('./cerebro.js');
        const cfg = await getConfig(); const ai = await cliente();
        const r = await ai.messages.create({ model: cfg.modelo_autonomo, max_tokens: 60,
          system: 'Você compara propostas. Responda só JSON {"igual": <id ou null>}. "igual" = a nova proposta pede essencialmente a mesma ação/decisão que uma existente (mesmo assunto e mesmo objetivo), mesmo com outras palavras ou números diferentes.',
          messages: [{ role: 'user', content: `NOVA: ${txt.slice(0, 400)}\n\nEXISTENTES:\n${lista.map((p) => `#${p.id} [${p.status}] ${p.titulo} — ${String(p.resumo || '').slice(0, 140)}`).join('\n')}` }] });
        const j = JSON.parse((r.content || []).map((b) => b.text || '').join('').match(/\{[\s\S]*\}/)?.[0] || '{}');
        const ig = j.igual ? lista.find((p) => p.id === Number(j.igual)) : null;
        if (ig) return { barrada: true, duplicada: true, id: ig.id, motivo: `Mesmo assunto da proposta #${ig.id} ("${ig.titulo}", ${ig.status}). Não repita; ${ig.status === 'pendente' ? 'aguarde a Diretoria.' : 'só volte ao tema com fato novo.'}` };
      } catch (e) { console.warn('[porteiro] checagem por IA falhou', e.message); }
    }
  }
  // 5) fila curta: cada agente espera a Diretoria responder antes de mandar mais
  const ag = ctx.agente || 'central';
  const minhas = await one(`SELECT count(*)::int n FROM sede.propostas WHERE status='pendente' AND agente=$1`, [ag]);
  if (minhas.n >= LIMITE_PENDENTES_AGENTE) return { barrada: true, fila_cheia: true, motivo: `Você já tem ${minhas.n} propostas aguardando a Diretoria. Espere as respostas antes de mandar outra (priorize a melhor).` };
  if (input.tipo === 'ideia') {
    const ideias = await one(`SELECT count(*)::int n FROM sede.propostas WHERE status='pendente' AND tipo='ideia'`);
    if (ideias.n >= LIMITE_IDEIAS_PENDENTES) return { barrada: true, fila_cheia: true, motivo: `Já há ${ideias.n} ideias aguardando a Diretoria. Guarde esta para depois.` };
  }
  return null;
}

export async function criarProposta(input, ctx = {}) {
  const cfg = await getConfig();
  const dados = { ...input };
  delete dados.titulo; delete dados.resumo; delete dados.tipo; delete dados.pontuacao;
  if (input.tipo === 'publicar_ml') {
    if (!input.id_erp) return { erro: 'Informe id_erp do item Müller' };
    const sim = await simularVendaML({ id_erp: input.id_erp, unidades: input.unidades || 1, preco: input.preco, categoria: input.categoria, tipo: input.tipo_anuncio, titulo: input.titulo_anuncio });
    dados.simulacao = sim;
    dados.preco = input.preco || sim.no_preco_sugerido.preco;
    dados.categoria = sim.anuncio.categoria;
    const r = sim.no_preco_informado || sim.no_preco_sugerido;
    const piso = Math.max(10, Number(cfg.margem_minima_pct) || 0);
    if (r.margem_pct < piso) {
      return { barrada: true, motivo: `Margem ${r.margem_pct}% abaixo da mínima de ${piso}% (regra da Diretoria: nunca menos de 10%). Preço mínimo viável: R$ ${sim.no_preco_sugerido.preco}.`, simulacao: r };
    }
  }
  if (input.tipo === 'incluir_site') {
    const prod = await produtoMuller(input.id_erp);
    if (!prod) return { erro: 'Item Müller não encontrado' };
    if (marcaExcluida(prod.nome, cfg)) return { barrada: true, motivo: 'Marca fora do site por regra (Ki Pipoka, Bites, Slice, Ki Fritas).' };
    if (!prod.imagem) return { barrada: true, motivo: 'Produto sem foto — regra do site exige foto.' };
    dados.produto_radar = await montarProdutoRadar(prod, { categoria_id: input.categoria_id });
  }
  const porteiro = await porteiroProposta(input, ctx);
  if (porteiro) return porteiro;
  const row = await one(
    `INSERT INTO sede.propostas (agente, tipo, titulo, resumo, dados, pontuacao) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
    [ctx.agente || 'central', input.tipo, input.titulo, input.resumo, dados, input.pontuacao ?? null]
  );
  await evento('proposta', `${AGENTES[ctx.agente]?.nome || 'Central'} propôs: ${input.titulo}`, { agente: ctx.agente, detalhe: { id: row.id, tipo: input.tipo } });
  if (ctx.agente) await estadoAgente(ctx.agente, 'levando_proposta', `Levando proposta #${row.id} para a Gestora`);
  return { ok: true, id: row.id };
}

export async function apuracaoFiscal() {
  const limiteAno = 81000;
  const fat = await one(`SELECT
      coalesce(sum(total) FILTER (WHERE emitido_em >= date_trunc('month', now() AT TIME ZONE 'America/Sao_Paulo')),0)::numeric(14,2) mes,
      coalesce(sum(total) FILTER (WHERE emitido_em >= date_trunc('year', now() AT TIME ZONE 'America/Sao_Paulo')),0)::numeric(14,2) ano_pedidos
    FROM sede.pedidos WHERE status NOT IN ('cancelled','cancelado','pagamento_pendente')`);
  const hist = await one(`SELECT coalesce(sum(unit_price_snapshot*quantity),0)::numeric(14,2) ano_ml FROM public.sales
    WHERE source='mercadolivre' AND sale_date >= date_trunc('year', now())`).catch(() => ({ ano_ml: null }));
  const compras = await one(`SELECT count(*)::int notas, coalesce(sum(valor_total),0)::numeric(14,2) total FROM sede.nfes WHERE status <> 'ignorada' AND emissao >= date_trunc('month', now())`);
  const dups = await many(`SELECT n.id, n.numero, n.emitente_nome, d->>'vencimento' vencimento, (d->>'valor')::numeric valor
    FROM sede.nfes n, jsonb_array_elements(coalesce(n.duplicatas,'[]'::jsonb)) d
    WHERE n.status <> 'ignorada' AND (d->>'vencimento')::date >= current_date ORDER BY (d->>'vencimento')::date LIMIT 30`).catch(() => []);
  const anoBase = Math.max(Number(fat.ano_pedidos), Number(hist?.ano_ml || 0));
  const diaAno = Math.floor((Date.now() - new Date(new Date().getFullYear(), 0, 1)) / 86400000) + 1;
  const projecao = anoBase / diaAno * 365;
  return {
    regime: 'MEI', limite_anual: limiteAno, limite_2027: 110000,
    faturamento_mes: Number(fat.mes), faturamento_ano: anoBase, pct_limite: +(anoBase / limiteAno * 100).toFixed(1),
    projecao_ano: Math.round(projecao), alerta: anoBase > limiteAno * 1.2 ? 'ACIMA de 20% do limite — risco de desenquadramento retroativo' : anoBase > limiteAno ? 'acima do limite (até 20%) — desenquadra em janeiro e paga complemento' : projecao > limiteAno ? 'projeção ultrapassa o limite até dezembro' : anoBase > limiteAno * 0.7 ? 'acima de 70% do limite' : 'dentro do limite',
    compras_mes: compras, duplicatas_a_vencer: dups,
    observacao: 'Faturamento do ano usa o maior entre os pedidos sincronizados na Sede e o histórico do Painel de Vendas (ML).',
  };
}
