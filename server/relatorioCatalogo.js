// Relatório semanal: produtos da Müller que estão em catálogo no Mercado Livre, com mercado, retorno e margem.
// Ordenado pelo que mais deixa lucro no mês = margem em R$ por unidade × vendas médias do mês.
import ExcelJS from 'exceljs';
import { many, one, q } from './db.js';
import { getConfig } from './core.js';
import { custoEfetivo } from './estoque.js';

export const MARGEM_MIN = 10; // % — decisão da Diretoria: no lugar de calcular imposto, exigir pelo menos 10% de margem

const num = (x) => (x == null || x === '' || Number.isNaN(Number(x)) ? null : Number(x));

export async function linhasCatalogo(idErp = null) {
  const ops = await many(`SELECT * FROM sede.oportunidades WHERE dados ? 'preco_mercado' AND ($1::text IS NULL OR id_erp = $1) ORDER BY id`, [idErp ? String(idErp) : null]);
  const catOf = (o) => o.dados?.catalogo || (String(o.dados?.link_ref || '').match(/\/p\/(MLB\d+)/) || [])[1] || null;
  const cats = [...new Set(ops.map(catOf).filter(Boolean))];
  const meta = new Map(); const desde = new Map();
  if (cats.length) {
    for (const r of await many(`SELECT DISTINCT ON (catalogo) catalogo, meta, criado_em FROM sede.concorrencia_coletas WHERE catalogo = ANY($1) ORDER BY catalogo, criado_em DESC`, [cats])) meta.set(r.catalogo, r);
    for (const r of await many(`SELECT catalogo, min(criado_em) p FROM sede.concorrencia_coletas WHERE catalogo = ANY($1) GROUP BY catalogo`, [cats])) desde.set(r.catalogo, r.p);
  }
  // dados reais: produto Müller atual + custo efetivo (negociado no WhatsApp > custo real do estoque > preço do site)
  const prods = new Map(); const custos = new Map();
  for (const id of [...new Set(ops.map((o) => String(o.id_erp)))]) {
    const p = await one('SELECT * FROM sede.muller_produtos WHERE id_erp=$1', [id]).catch(() => null);
    if (p) { prods.set(id, p); try { custos.set(id, await custoEfetivo(p)); } catch { /* usa o custo da última simulação */ } }
  }
  const linhas = ops.map((o) => {
    const d = o.dados || {}; const cat = catOf(o); const m = meta.get(cat)?.meta || {};
    const pr = prods.get(String(o.id_erp)) || {}; const ce = custos.get(String(o.id_erp));
    const un = o.unidades || 1;
    const preco = num(d.preco_mercado); const vendasMes = num(d.vendas_mes_est);
    const tarifa = num(d.tarifa_ml) ?? 0; const frete = num(d.frete) ?? 0; const emb = num(d.embalagem) ?? 0; const imp = num(d.imposto) ?? 0; const custo = ce ? ce.custo * un : (num(d.custo_total) ?? 0);
    // imposto fora da conta: a proteção é a margem mínima de 10% (MARGEM_MIN)
    const lucro = preco != null ? preco - tarifa - frete - emb - custo : null;
    return {
      id_erp: o.id_erp, imagem: pr.imagem || null, ean: pr.ean_unidade || null, dun: pr.dun || null, ncm: pr.ncm || null, fornecedor: pr.fornecedor || pr.marca || null,
      un_caixa: pr.unidades_caixa || null, preco_site: num(pr.preco_unitario), preco_caixa: num(pr.preco_caixa), custo_fonte: ce?.fonte || 'última simulação', custo_unit: ce ? ce.custo : null,
      produto: o.produto, unidades: un, catalogo: cat, link: cat ? `https://www.mercadolivre.com.br/p/${cat}` : '',
      preco, ganhador: num(d.preco_ganhador), faixa: d.vendidos_txt || (d.vendidos_catalogo != null ? `${d.vendidos_catalogo}` : null),
      dias: desde.get(cat) ? Math.max(1, Math.round((Date.now() - new Date(desde.get(cat))) / 86400000)) : null,
      vendedores: num(m.vendedores) ?? num(d.ofertas_mercado), condicoes: m.condicoes || '',
      vendasMes, vendasDia: vendasMes != null ? vendasMes / 30 : null,
      tarifa, frete, emb, imp, custo, lucro, ativa: o.ativa, coletado: meta.get(cat)?.criado_em || null,
      abaixoMin: preco ? (lucro / preco) * 100 < MARGEM_MIN : false,
      lucroMes: lucro != null && vendasMes != null ? lucro * vendasMes : null,
    };
  });
  // quem entrega mais lucro no mês primeiro; sem estimativa de venda vai depois, pelo lucro unitário
  linhas.sort((a, b) => {
    if ((a.lucroMes != null) !== (b.lucroMes != null)) return a.lucroMes != null ? -1 : 1;
    if (a.lucroMes != null) return b.lucroMes - a.lucroMes;
    return (b.lucro ?? -1e9) - (a.lucro ?? -1e9);
  });
  return linhas;
}

export async function montarPlanilha() {
  const linhas = await linhasCatalogo();
  const cfg = await getConfig();
  const wb = new ExcelJS.Workbook(); wb.creator = 'Sede dos Agentes';
  const ws = wb.addWorksheet('Catálogo Müller x ML');
  ws.columns = [
    { header: '#', width: 5 }, { header: 'Produto Müller', width: 46 }, { header: 'Unid. no anúncio', width: 11 },
    { header: 'Menor preço do catálogo (R$)', width: 17 }, { header: 'Preço do ganhador (R$)', width: 15 }, { header: 'Faixa de vendas (ML)', width: 14 },
    { header: 'Dias monitorado', width: 11 }, { header: 'Vendedores no catálogo', width: 12 }, { header: 'Condições do melhor preço', width: 34 },
    { header: 'Venda média/dia (est.)', width: 12 }, { header: 'Venda média/mês (est.)', width: 12 },
    { header: 'Tarifa ML (R$)', width: 12 }, { header: 'Frete (R$)', width: 11 }, { header: 'Retorno ML p/ nós (R$)', width: 15 },
    { header: 'Custo Müller (R$)', width: 14 }, { header: 'Embalagem (R$)', width: 13 }, { header: 'Margem por unid. (R$)', width: 14 }, { header: 'Margem %', width: 10 }, { header: 'Margem mín. 10%?', width: 12 },
    { header: 'Lucro estimado no mês (R$)', width: 17 }, { header: 'Último dado', width: 16 }, { header: 'Link do catálogo', width: 38 },
  ];
  const cab = ws.getRow(1); cab.font = { bold: true, color: { argb: 'FFFFFFFF' } }; cab.alignment = { wrapText: true, vertical: 'middle' }; cab.height = 44;
  cab.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F2937' } };
  linhas.forEach((l, i) => {
    const r = i + 2;
    ws.addRow([
      i + 1, l.produto, l.unidades, l.preco, l.ganhador, l.faixa || 'sem dado', l.dias, l.vendedores, l.condicoes || 'não coletado',
      l.vendasDia != null ? Math.round(l.vendasDia * 10) / 10 : 'sem estimativa', l.vendasMes != null ? l.vendasMes : 'sem estimativa',
      l.tarifa, l.frete, { formula: `D${r}-L${r}-M${r}` }, l.custo, l.emb,
      { formula: `N${r}-O${r}-P${r}` }, { formula: `IF(D${r}=0,0,Q${r}/D${r})` }, { formula: `IF(R${r}>=${MARGEM_MIN / 100},"OK","ABAIXO")` },
      { formula: `IF(ISNUMBER(K${r}),Q${r}*K${r},"sem estimativa")` }, l.coletado ? new Date(l.coletado) : null, l.link,
    ]);
    if (!l.ativa) ws.getRow(r).font = { color: { argb: 'FF9CA3AF' } };
  });
  for (const c of ['D', 'E', 'L', 'M', 'N', 'O', 'P', 'Q', 'T']) ws.getColumn(c).numFmt = '"R$" #,##0.00';
  ws.getColumn('R').numFmt = '0.0%'; ws.getColumn('U').numFmt = 'dd/mm/yyyy hh:mm';
  ws.views = [{ state: 'frozen', ySplit: 1, xSplit: 2 }]; ws.autoFilter = { from: 'A1', to: `V${linhas.length + 1}` };
  const ob = wb.addWorksheet('Como ler');
  [
    'Itens ordenados por LUCRO ESTIMADO NO MÊS = margem por unidade (R$) × venda média do mês. Itens sem estimativa de venda ficam no fim, pela margem unitária.',
    'Preço usado na conta: o MENOR preço do catálogo (cenário conservador). O preço do ganhador aparece ao lado.',
    'Retorno ML = preço − tarifa − frete. Margem por unidade = retorno − custo Müller − embalagem. O imposto NÃO entra na conta: no lugar dele vale a margem mínima de 10% (coluna “Margem mín. 10%?”).',
    `Embalagem por despacho: R$ ${cfg.embalagem_por_despacho}.`,
    'Faixa de vendas: o Mercado Livre só mostra faixas (ex.: +500 vendidos). A venda média/mês é ESTIMADA pela variação entre leituras do coletor (precisa de pelo menos 3 dias de leituras).',
    '“Dias monitorado” = dias desde a primeira leitura nossa, NÃO a idade do anúncio (o ML não mostra a idade do anúncio no catálogo).',
    'Condições do melhor preço e nº de vendedores: lidos da página do catálogo pelo coletor (melhor esforço). Se vier “não coletado”, o ML não exibiu o dado ou o coletor ainda não passou.',
    'Shopee: ainda não há coleta de preços/vendas de concorrentes na Shopee, então esta planilha cobre só o catálogo do Mercado Livre.',
  ].forEach((t) => ob.addRow([t]));
  ob.getColumn(1).width = 150;
  return { wb, total: linhas.length, linhas };
}

export async function gerarRelatorioSemanal() {
  const { linhas } = await montarPlanilha();
  const brl = (x) => (x == null ? '—' : `R$ ${x.toFixed(2).replace('.', ',')}`);
  const comEst = linhas.filter((l) => l.lucroMes != null);
  const top = (comEst.length ? comEst : linhas).slice(0, 10);
  const md = `Planilha completa: **Relatórios → ⬇ Catálogo Müller × ML (Excel)** — sempre com os dados mais recentes.\n\n` +
    `Itens em catálogo analisados: **${linhas.length}** · com estimativa de venda: **${comEst.length}**.\n\n` +
    `### Top ${top.length} em lucro estimado no mês\n` +
    top.map((l, i) => `${i + 1}. **${l.produto}**${l.unidades > 1 ? ` (${l.unidades} un)` : ''} — menor preço ${brl(l.preco)} · margem ${brl(l.lucro)}/un${l.abaixoMin ? ' ⚠ abaixo de 10%' : ''}${l.lucroMes != null ? ` · ~${l.vendasMes} un/mês · **${brl(l.lucroMes)}/mês**` : ' · sem estimativa de venda ainda'}`).join('\n');
  await q('INSERT INTO sede.relatorios (agente, titulo, conteudo) VALUES ($1,$2,$3)', ['especialista_ml', `Catálogo Müller × ML — semana de ${new Date().toLocaleDateString('pt-BR')}`, md]);
  return linhas.length;
}

export async function verificarRelatorioSemanal() {
  const h = Number(new Date().toLocaleString('en-US', { timeZone: 'America/Sao_Paulo', hour: 'numeric', hour12: false })) % 24;
  if (h < 7) return;
  const ult = await one(`SELECT max(criado_em) m FROM sede.relatorios WHERE titulo LIKE 'Catálogo Müller × ML%'`);
  if (ult?.m && Date.now() - new Date(ult.m).getTime() < 7 * 86400000 - 3600000) return;
  await gerarRelatorioSemanal();
}

export const fichasCatalogo = linhasCatalogo;
