// Relatório de vendas (faturamento, lucro líquido, margem, itens vendidos) — usado no
// envio automático para o grupo do WhatsApp e pelos agentes.
// Lucro líquido por venda = receita − tarifa ML − frete pago pelo vendedor − embalagem − imposto − custo do produto.
// Custo do produto = unidades que saíram do estoque nessa venda × custo unitário real (NF/negociado).
import { many } from './db.js';
import { getConfig } from './core.js';
import { filtroContas, resolverPeriodo, metaDoMes } from './faturamento.js';

const TZ = 'America/Sao_Paulo';
const hojeSP = () => new Date().toLocaleDateString('en-CA', { timeZone: TZ });
const r2 = (n) => Math.round(n * 100) / 100;
const brl = (n) => `R$ ${Number(n || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const brl0 = (n) => `R$ ${Number(n || 0).toLocaleString('pt-BR', { maximumFractionDigits: 0 })}`;
const pct = (n) => (n == null ? '—' : `${Number(n).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`);

export async function calcularVendas({ de, ate, contas = 'principal', ateAgora = false } = {}) {
  const cfg = await getConfig();
  const f = await filtroContas(contas, 3);
  const pedidos = await many(`SELECT id, canal, conta, numero, total, itens, frete_vendedor, emitido_em FROM sede.pedidos
    WHERE status NOT IN ('cancelled','cancelado','pagamento_pendente') AND ${f.sql}
      AND emitido_em >= ($1::date)::timestamp AT TIME ZONE '${TZ}' AND emitido_em < ($2::date + 1)::timestamp AT TIME ZONE '${TZ}'
    ORDER BY emitido_em`, [de, ate, ...f.params]);
  const custos = new Map((await many(`SELECT m.origem, sum(-m.quantidade)::int un, sum(-m.quantidade * coalesce(p.custo_unit,0))::numeric(14,2) custo,
      bool_and(p.custo_unit IS NOT NULL AND p.custo_unit > 0) tem_custo
    FROM sede.estoque_movimentos m JOIN sede.estoque_produtos p ON p.id = m.produto_id
    WHERE m.tipo='saida_venda' AND m.origem = ANY($1) GROUP BY m.origem`, [pedidos.map((p) => p.id)])).map((r) => [r.origem, r]));

  const t = { pedidos: 0, receita: 0, itens: 0, unidades: 0, lucro: 0, receita_com_custo: 0, com_custo: 0, sem_custo: 0, sem_frete: 0, tarifa: 0, frete: 0, custo: 0 };
  const porItem = new Map();
  for (const p of pedidos) {
    const itens = p.itens || [];
    const receita = p.canal !== 'radar' && itens.length ? itens.reduce((a, i) => a + Number(i.preco_unitario || 0) * Number(i.quantidade || 1), 0) : Number(p.total || 0);
    const tarifa = p.canal !== 'radar' ? itens.reduce((a, i) => a + Number(i.tarifa || 0) * Number(i.quantidade || 1), 0) : 0;
    const frete = p.canal !== 'radar' ? Number(p.frete_vendedor || 0) : 0;
    if (p.canal !== 'radar' && p.frete_vendedor == null) t.sem_frete++;
    const c = custos.get(p.id);
    t.pedidos++; t.receita += receita; t.tarifa += tarifa; t.frete += frete;
    t.itens += itens.reduce((a, i) => a + Number(i.quantidade || 1), 0);
    if (c) t.unidades += c.un;
    if (c && c.tem_custo) {
      const lucro = receita - tarifa - frete - Number(cfg.embalagem_por_despacho || 0) - receita * (Number(cfg.imposto_pct || 0) / 100) - Number(c.custo);
      t.lucro += lucro; t.receita_com_custo += receita; t.com_custo++; t.custo += Number(c.custo);
    } else t.sem_custo++;
    for (const i of itens) {
      const k = i.titulo || '—';
      const x = porItem.get(k) || { titulo: k, quantidade: 0, receita: 0 };
      x.quantidade += Number(i.quantidade || 1); x.receita += Number(i.preco_unitario || 0) * Number(i.quantidade || 1);
      porItem.set(k, x);
    }
  }
  return {
    de, ate, contas_rotulo: f.rotulo, ate_agora: ateAgora,
    pedidos: t.pedidos, faturamento: r2(t.receita), itens_vendidos: t.itens, unidades: t.unidades,
    lucro_liquido: r2(t.lucro), margem_pct: t.receita_com_custo ? r2((t.lucro / t.receita_com_custo) * 100) : null,
    tarifas: r2(t.tarifa), fretes: r2(t.frete), custo_produtos: r2(t.custo), receita_com_custo: r2(t.receita_com_custo),
    pedidos_com_lucro_calculado: t.com_custo, pedidos_sem_custo: t.sem_custo, pedidos_frete_pendente: t.sem_frete,
    mais_vendidos: [...porItem.values()].sort((a, b) => b.receita - a.receita).slice(0, 5).map((x) => ({ ...x, receita: r2(x.receita) })),
  };
}

const curto = (s, n = 42) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };

function bloco(titulo, v, { top = true } = {}) {
  const l = [`*${titulo}*`];
  if (!v.pedidos) { l.push('Nenhuma venda ainda.'); return l.join('\n'); }
  l.push(`🛒 Vendas: *${v.pedidos}* ${v.pedidos === 1 ? "pedido" : "pedidos"} · *${brl(v.faturamento)}*`);
  l.push(`💰 Lucro líquido: *${brl(v.lucro_liquido)}*`);
  l.push(`📈 Margem: *${pct(v.margem_pct)}*`);
  l.push(`📦 Itens vendidos: *${v.itens_vendidos}*${v.unidades ? ` (${v.unidades} un)` : ''}`);
  if (top && v.mais_vendidos.length) {
    l.push('', '🏆 Mais vendidos:');
    v.mais_vendidos.slice(0, 5).forEach((x, i) => l.push(`${i + 1}. ${x.quantidade}× ${curto(x.titulo)} — ${brl(x.receita)}`));
  }
  if (v.pedidos_sem_custo) l.push(`_Lucro/margem sobre ${v.pedidos_com_lucro_calculado} de ${v.pedidos} pedidos (${v.pedidos_sem_custo} sem custo de produto no estoque)._`);
  return l.join('\n');
}

// Texto pronto para o WhatsApp. De manhã (antes das 12h) traz o dia anterior fechado + o começo de hoje.
export async function textoRelatorioVendas({ contas = 'principal', agora = new Date() } = {}) {
  const cfg0 = await getConfig();
  const hoje = hojeSP();
  const hora = Number(agora.toLocaleString('en-US', { timeZone: TZ, hour: 'numeric', hour12: false })) % 24;
  const dataTxt = agora.toLocaleDateString('pt-BR', { timeZone: TZ, weekday: 'long', day: '2-digit', month: '2-digit' });
  const vHoje = await calcularVendas({ de: hoje, ate: hoje, contas, ateAgora: true });
  const mes = resolverPeriodo('mes');
  const vMes = await calcularVendas({ de: mes.de, ate: mes.ate, contas });
  const meta = (await metaDoMes(hoje)).valor;
  const dados = { contas: vHoje.contas_rotulo, data_txt: dataTxt, hora, hoje: vHoje, mes: vMes, mes_rotulo: mes.rotulo, meta, ontem: null, restam: null };
  const partes = [`📊 *Relatório de vendas — ${vHoje.contas_rotulo}*`, `_${dataTxt} · ${String(hora).padStart(2, '0')}h_`, ''];
  if (hora < 12) {
    const ontem = resolverPeriodo('ontem');
    const vOntem = await calcularVendas({ de: ontem.de, ate: ontem.ate, contas });
    dados.ontem = vOntem;
    partes.push(bloco('Ontem (dia fechado)', vOntem), '');
    partes.push(`*Hoje até agora:* ${vHoje.pedidos} pedidos · ${brl(vHoje.faturamento)}${vHoje.pedidos ? ` · lucro ${brl(vHoje.lucro_liquido)}` : ''}`);
  } else {
    partes.push(bloco(`Hoje até as ${hora}h`, vHoje));
  }
  partes.push('', `📅 *${mes.rotulo} até hoje*`, `Faturamento: *${brl0(vMes.faturamento)}*${meta ? ` de ${brl0(meta)} (${pct((vMes.faturamento / meta) * 100)} da meta)` : ''}`,
    `Lucro líquido: *${brl0(vMes.lucro_liquido)}* · margem ${pct(vMes.margem_pct)} · ${vMes.pedidos} pedidos`);
  if (meta && vMes.faturamento < meta) {
    const fim = new Date(`${hoje.slice(0, 7)}-01T12:00:00Z`); fim.setUTCMonth(fim.getUTCMonth() + 1); fim.setUTCDate(0);
    const restam = fim.getUTCDate() - Number(hoje.slice(8, 10)) + 1;
    dados.restam = restam;
    partes.push(`Faltam ${brl0(meta - vMes.faturamento)} → ${brl0((meta - vMes.faturamento) / restam)}/dia nos ${restam} dias que restam`);
  }
  // Contas com bloco próprio (ex.: Vendas no Radar)
  dados.extras = [];
  const nomes = cfg0.aviso_venda_nomes_contas || {};
  for (const conta of cfg0.whatsapp_relatorio_contas_extras || []) {
    const e = { conta, nome: nomes[conta] || conta };
    e.hoje = await calcularVendas({ de: hoje, ate: hoje, contas: conta, ateAgora: true });
    e.mes = await calcularVendas({ de: mes.de, ate: mes.ate, contas: conta });
    if (hora < 12) { const o = resolverPeriodo('ontem'); e.ontem = await calcularVendas({ de: o.de, ate: o.ate, contas: conta }); }
    dados.extras.push(e);
    const lin = (v) => (v.pedidos ? `${v.pedidos} ${v.pedidos === 1 ? 'pedido' : 'pedidos'} · ${brl(v.faturamento)} · lucro ${brl(v.lucro_liquido)} · margem ${pct(v.margem_pct)}` : 'nenhuma venda');
    partes.push('', `🏪 *${e.nome}*`);
    if (e.ontem) partes.push(`Ontem: ${lin(e.ontem)}`);
    partes.push(`Hoje: ${lin(e.hoje)}`, `${mes.rotulo}: ${lin(e.mes)}`);
  }
  partes.push('', '_Sede dos Agentes_ 🤖');
  return { texto: partes.join('\n'), hoje: vHoje, mes: vMes, dados };
}

// Dados dos outdoors da Sede (hoje + mês), com cache curto
let cachePainel = null;
export async function painelVendas({ contas = 'principal', forcar = false } = {}) {
  if (!forcar && cachePainel && Date.now() - cachePainel.t < 20000 && cachePainel.contas === contas) return cachePainel.d;
  const hoje = hojeSP();
  const mes = resolverPeriodo('mes');
  const [vHoje, vMes, meta] = await Promise.all([
    calcularVendas({ de: hoje, ate: hoje, contas, ateAgora: true }),
    calcularVendas({ de: mes.de, ate: mes.ate, contas }),
    metaDoMes(hoje).then((m) => m.valor),
  ]);
  const dia = Number(hoje.slice(8, 10));
  const fim = new Date(`${hoje.slice(0, 7)}-01T12:00:00Z`); fim.setUTCMonth(fim.getUTCMonth() + 1); fim.setUTCDate(0);
  const diasMes = fim.getUTCDate();
  const d = {
    contas: vHoje.contas_rotulo, atualizado_em: new Date().toISOString(),
    data_txt: new Date().toLocaleDateString('pt-BR', { timeZone: TZ, weekday: 'long', day: '2-digit', month: '2-digit' }),
    hoje: vHoje, mes: vMes, mes_rotulo: mes.rotulo, meta,
    restam: diasMes - dia + 1, projecao: dia ? r2((vMes.faturamento / dia) * diasMes) : null,
  };
  cachePainel = { t: Date.now(), contas, d };
  return d;
}
