// Mercado Pago da conta principal (JD STORE) — usa a mesma autorização do Mercado Livre.
// • A RECEBER: vendas aprovadas com dinheiro ainda não liberado (/v1/payments/search), menos o frete
//   que o ML desconta na liberação. Mostra o calendário das próximas liberações.
// • SALDO DA CONTA: a API de saldo é fechada para apps comuns (403), então usamos o Relatório de
//   Liberações oficial: saldo inicial do período + liberações − saques/débitos até agora.
import { one, many, q } from '../db.js';
import { getConfig, setConfig, evento } from '../core.js';
import { mlApi, contaPrincipal, listarContas } from './ml.js';

const MP = 'https://api.mercadopago.com';
const comPrazo = (p, ms, oque) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`${oque}: o Mercado Pago não respondeu em ${ms / 1000}s`)), ms))]);
const mp = (path, opts = {}) => comPrazo(mlApi(`${MP}${path}`, opts), 45000, path.split('?')[0]);
const r2 = (n) => Math.round(Number(n || 0) * 100) / 100;

// Contas do Mercado Livre cujo Mercado Pago entra no "dinheiro" (o site cai no Mercado Pago da RADAR OFERTAS)
const normaliza = (t) => String(t || '').toLowerCase().replace(/\s+/g, '');
export async function contasMP() {
  const cfg = await getConfig();
  const nomes = cfg.mp_contas?.length ? cfg.mp_contas : ['JD STORE', 'RADAR OFERTAS', 'VENDAS NO RADAR'];
  const todas = await listarContas();
  const out = [];
  for (const n of nomes) {
    const c = todas.find((x) => normaliza(x.apelido) === normaliza(n) || normaliza(x.nickname) === normaliza(n));
    if (c && !out.some((o) => o.sellerId === c.sellerId)) out.push({ sellerId: String(c.sellerId), apelido: n, site: normaliza(n) === normaliza(cfg.mp_conta_site || 'RADAR OFERTAS') });
  }
  return out;
}

async function guardar(tipo, valor, detalhe) {
  await q('INSERT INTO sede.financeiro_fotos (tipo, valor, detalhe) VALUES ($1,$2,$3)', [tipo, valor, detalhe]);
}

// ---------------- A receber ----------------
export async function atualizarAReceber({ conta } = {}) {
  if (!conta) {
    const out = [];
    for (const c of await contasMP()) out.push(await atualizarAReceber({ conta: c }).catch((e) => ({ conta: c.apelido, erro: e.message })));
    return out;
  }
  const { sellerId } = conta;
  const mp = (path, opts = {}) => comPrazo(mlApi(`${MP}${path}`, { ...opts, conta: sellerId }), 45000, path.split('?')[0]);
  const ini = new Date(Date.now() - 150 * 864e5).toISOString().slice(0, 19) + 'Z';
  const pend = []; let emDisputa = 0; let nDisputa = 0; let off = 0; let total = 0;
  do {
    const r = await mp(`/v1/payments/search?collector.id=${sellerId}&range=date_created&begin_date=${ini}&end_date=NOW&sort=date_created&criteria=desc&limit=100&offset=${off}`);
    total = r.paging?.total || 0;
    for (const p of r.results || []) {
      if (p.status === 'in_mediation') { emDisputa += Number(p.transaction_amount || 0); nDisputa++; }
      if (p.status !== 'approved' || p.money_release_status === 'released') continue;
      pend.push({ id: p.id, pedido: p.order?.id ? String(p.order.id) : null, site: p.order?.type !== 'mercadolibre', bruto: Number(p.transaction_amount || 0),
        liquido: Number(p.transaction_details?.net_received_amount ?? p.transaction_amount ?? 0), libera_em: p.money_release_date, desc: p.description || '' });
    }
    off += 100;
    if (!(r.results || []).length) break;
  } while (off < total && off < 5000);

  // frete que o ML cobra do vendedor (descontado quando o dinheiro é liberado)
  const ids = pend.map((p) => p.pedido).filter(Boolean);
  const fretes = await many(`SELECT raw->'pedidos' pedidos, frete_vendedor FROM sede.pedidos WHERE canal='ml' AND frete_vendedor IS NOT NULL
    AND emitido_em > now() - interval '160 days' AND EXISTS (SELECT 1 FROM jsonb_array_elements_text(raw->'pedidos') x WHERE x = ANY($1))`, [ids]);
  const fretePorPedido = new Map();
  for (const f of fretes) { const ps = (f.pedidos || []).map(String); if (ps[0]) fretePorPedido.set(ps[0], Number(f.frete_vendedor || 0)); }
  let frete = 0;
  for (const p of pend) { const fr = p.pedido ? fretePorPedido.get(p.pedido) : 0; if (fr) { p.frete = fr; frete += fr; } }

  const porDia = new Map();
  for (const p of pend) {
    const d = (p.libera_em || '').slice(0, 10) || 'sem data';
    porDia.set(d, r2((porDia.get(d) || 0) + p.liquido));
  }
  const liquido = pend.reduce((a, p) => a + p.liquido, 0);
  const res = {
    a_receber: r2(liquido), liquido_antes_frete: r2(liquido), frete_estimado: r2(frete), apos_frete_estimado: r2(liquido - frete), bruto: r2(pend.reduce((a, p) => a + p.bruto, 0)),
    vendas: pend.length, em_disputa: r2(emDisputa), vendas_em_disputa: nDisputa,
    proximas_liberacoes: [...porDia.entries()].sort().map(([data, valor]) => ({ data, valor })),
    conta: conta.apelido,
    site: conta.site ? { a_receber: r2(pend.filter((p) => p.site).reduce((a, p) => a + p.liquido, 0)), vendas: pend.filter((p) => p.site).length } : null,
  };
  await guardar(`a_receber@${conta.apelido}`, res.a_receber, res);
  return res;
}

// ---------------- Saldo (Relatório de Liberações) ----------------
const COLUNAS = ['DATE', 'SOURCE_ID', 'EXTERNAL_REFERENCE', 'RECORD_TYPE', 'DESCRIPTION', 'NET_CREDIT_AMOUNT', 'NET_DEBIT_AMOUNT', 'GROSS_AMOUNT', 'MP_FEE_AMOUNT', 'SHIPPING_FEE_AMOUNT', 'ORDER_ID', 'SHIPPING_ID'];

const mpDa = (sellerId) => (path, opts = {}) => comPrazo(mlApi(`${MP}${path}`, { ...opts, conta: sellerId }), 45000, path.split('?')[0]);
export async function configRelatorio(sellerId) {
  const mp = sellerId ? mpDa(sellerId) : mpDa((await contaPrincipal()).sellerId);
  try { return await mp('/v1/account/release_report/config'); } catch (e) { if (e.status === 404) return null; throw e; }
}

// Cria a configuração do relatório na conta (só quando a Diretoria ativa)
export async function ativarRelatorioSaldo(contaSel) {
  const { sellerId } = contaSel || await contaPrincipal();
  const mp = mpDa(sellerId);
  const corpo = {
    file_name_prefix: `sede-saldo-${sellerId}`, include_withdrawal_at_end: true, execute_after_withdrawal: false,
    display_timezone: 'GMT-03', report_translation: 'pt',
    frequency: { hour: 0, value: 1, type: 'monthly' },
    columns: COLUNAS.map((key) => ({ key })),
  };
  const atual = await configRelatorio(sellerId);
  const r = await mp('/v1/account/release_report/config', { method: atual ? 'PUT' : 'POST', body: corpo });
  await setConfig({ mp_saldo_ativo: true });
  await evento('config', `Relatório de liberações do Mercado Pago ativado para mostrar o saldo da conta${contaSel?.apelido ? ` (${contaSel.apelido})` : ''}`);
  return r;
}

function lerCSV(txt) {
  const linhas = txt.replace(/^﻿/, '').split(/\r?\n/).filter((l) => l.trim());
  if (!linhas.length) return [];
  const sep = (linhas[0].match(/;/g) || []).length > (linhas[0].match(/,/g) || []).length ? ';' : ',';
  const quebra = (l) => { const out = []; let cur = ''; let aspas = false; for (const ch of l) { if (ch === '"') aspas = !aspas; else if (ch === sep && !aspas) { out.push(cur); cur = ''; } else cur += ch; } out.push(cur); return out.map((x) => x.trim()); };
  const cab = quebra(linhas[0]).map((h) => h.toUpperCase());
  return linhas.slice(1).map((l) => { const v = quebra(l); return Object.fromEntries(cab.map((h, i) => [h, v[i] ?? ''])); });
}
const num = (s) => { const t = String(s || '').trim(); if (!t) return 0; const n = Number(t.includes(',') && !t.includes('.') ? t.replace(',', '.') : t.replace(/,/g, '')); return Number.isFinite(n) ? n : 0; };

const gerandoPor = new Map();
// todas as contas; cada uma é relida a cada ~2 h (forcar = já)
export async function atualizarSaldo({ esperarMin = 6, conta, forcar = true } = {}) {
  if (!conta) {
    const out = [];
    for (const c of await contasMP()) {
      if (!forcar) {
        const ult = await one(`SELECT criado_em FROM sede.financeiro_fotos WHERE tipo=$1 ORDER BY id DESC LIMIT 1`, [`saldo@${c.apelido}`]);
        if (ult && Date.now() - new Date(ult.criado_em).getTime() < 110 * 60000) continue;
      }
      out.push(await atualizarSaldo({ esperarMin, conta: c }).catch((e) => ({ conta: c.apelido, erro: e.message })));
    }
    return out;
  }
  if (gerandoPor.has(conta.sellerId)) return gerandoPor.get(conta.sellerId);
  const mp = mpDa(conta.sellerId);
  const gerando = (async () => {
    const cfg = await getConfig();
    if (!cfg.mp_saldo_ativo) return null;
    if (!(await configRelatorio(conta.sellerId))) await ativarRelatorioSaldo(conta);
    const arqs = cfg.mp_arquivos || {};
    const meu = arqs[conta.sellerId] || (conta.apelido === 'JD STORE' ? { arquivo: cfg.mp_ultimo_arquivo, em: cfg.mp_ultimo_arquivo_em } : {});
    const fim = new Date(Date.now() - 60e3);
    const ini = new Date(fim.getTime() - 7 * 864e5);
    const iso = (d) => d.toISOString().slice(0, 19) + 'Z';
    const pronto = (x) => x.file_name && !/pending|processing|waiting|error/i.test(x.status || '');
    const recente = (x) => { const t = Date.parse(x.date_created || x.generation_date || x.end_date || ''); return !t || Date.now() - t < 3 * 3600e3; };
    const lista0 = await mp('/v1/account/release_report/list').catch(() => []);
    // arquivo pedido no ciclo anterior que ficou pronto depois
    // só aproveita um arquivo MAIS NOVO que o último lido (antes pegava qualquer um diferente e voltava para um saldo antigo)
    const quandoArq = (x) => Date.parse(x.date_created || x.generation_date || '') || 0;
    const ultimoEm = Number(meu.em || 0);
    let arq = lista0.filter((x) => pronto(x) && recente(x) && x.file_name !== meu.arquivo && String(x.file_name).includes('sede-saldo') && quandoArq(x) > ultimoEm)
      .sort((a, b) => quandoArq(b) - quandoArq(a))[0] || null;
    if (!arq) {
      const antes = new Set(lista0.map((x) => x.file_name || x.id));
      console.log('[mp] saldo: pedindo relatório', iso(ini), '→', iso(fim), 'existentes', antes.size);
      const pedido = await mp('/v1/account/release_report', { method: 'POST', body: { begin_date: iso(ini), end_date: iso(fim) } });
      console.log('[mp] saldo: pedido aceito', JSON.stringify(pedido).slice(0, 300));
      for (let i = 0; i < esperarMin * 4 && !arq; i++) {
        await new Promise((r) => setTimeout(r, 15000));
        const lista = await mp('/v1/account/release_report/list').catch((e) => { console.log('[mp] saldo: lista falhou', e.message); return []; });
        if (i % 4 === 0) console.log('[mp] saldo: aguardando arquivo', lista.length, JSON.stringify(lista.slice(0, 2)).slice(0, 300));
        arq = lista.find((x) => !antes.has(x.file_name || x.id) && pronto(x)) || null;
      }
      if (!arq) throw new Error('O Mercado Pago ainda está gerando o relatório de saldo; leio no próximo ciclo.');
    }
    console.log('[mp] saldo: lendo', conta.apelido, arq.file_name);
    const res = await comPrazo(mlApi(`${MP}/v1/account/release_report/${encodeURIComponent(arq.file_name)}`, { raw: true, conta: conta.sellerId }), 60000, 'download do relatório');
    if (!res.ok) throw new Error(`Download do relatório falhou (${res.status})`);
    const linhas = lerCSV(await res.text());
    const tipo = (l) => String(l.RECORD_TYPE || '').toLowerCase();
    const validas = linhas.filter((l) => !['subtotal', 'total', 'available_balance'].includes(tipo(l)));
    const saldo = validas.reduce((a, l) => a + num(l.NET_CREDIT_AMOUNT) - num(l.NET_DEBIT_AMOUNT), 0);
    const tot = linhas.find((l) => tipo(l) === 'total');
    const inicial = linhas.filter((l) => tipo(l) === 'initial_available_balance').reduce((a, l) => a + num(l.NET_CREDIT_AMOUNT) - num(l.NET_DEBIT_AMOUNT), 0);
    const saques = validas.filter((l) => /payout|withdrawal|retiro|saque/i.test(`${tipo(l)} ${l.DESCRIPTION}`)).reduce((a, l) => a + num(l.NET_DEBIT_AMOUNT), 0);
    const liberado = validas.filter((l) => tipo(l) === 'release').reduce((a, l) => a + num(l.NET_CREDIT_AMOUNT) - num(l.NET_DEBIT_AMOUNT), 0);
    const r = { saldo: r2(saldo), ate: fim.toISOString(), saldo_inicial_7d: r2(inicial), liberado_7d: r2(liberado), saques_7d: r2(saques),
      total_relatorio: tot ? r2(num(tot.NET_CREDIT_AMOUNT) - num(tot.NET_DEBIT_AMOUNT)) : null, linhas: linhas.length, arquivo: arq.file_name, conta: conta.apelido };
    console.log('[mp] saldo', conta.apelido, r.saldo, 'total do relatório', r.total_relatorio, 'linhas', r.linhas);
    await guardar(`saldo@${conta.apelido}`, r.saldo, r);
    const atual = (await getConfig()).mp_arquivos || {};
    await setConfig({ mp_arquivos: { ...atual, [conta.sellerId]: { arquivo: arq.file_name, em: Date.parse(arq.date_created || arq.generation_date || '') || Date.now() } } });
    return r;
  })();
  gerandoPor.set(conta.sellerId, gerando);
  try { return await gerando; } finally { gerandoPor.delete(conta.sellerId); }
}

// ---------------- Resumo para a tela e para os agentes ----------------
export async function resumoFinanceiro() {
  const cfg = await getConfig();
  const ult = async (tipo) => one('SELECT valor, detalhe, criado_em FROM sede.financeiro_fotos WHERE tipo=$1 ORDER BY id DESC LIMIT 1', [tipo]);
  const contas = await contasMP().catch(() => []);
  const porConta = await Promise.all(contas.map(async (c) => {
    const [a, s] = await Promise.all([ult(`a_receber@${c.apelido}`), ult(`saldo@${c.apelido}`)]);
    return { conta: c.apelido, saldo: s ? Number(s.valor) : null, saldo_em: s?.criado_em || null, a_receber: a ? Number(a.valor) : null, a_receber_em: a?.criado_em || null,
      a_receber_detalhe: a?.detalhe || null, site: a?.detalhe?.site || null, total: r2((s ? Number(s.valor) : 0) + (a ? Number(a.valor) : 0)) };
  }));
  const [est] = await Promise.all([(
    one(`SELECT coalesce(sum(s.saldo * coalesce(p.custo_unit,0)),0)::numeric(14,2) custo, coalesce(sum(s.saldo),0)::int unidades,
        count(*) FILTER (WHERE s.saldo > 0 AND coalesce(p.custo_unit,0) = 0)::int sem_custo
      FROM sede.estoque_produtos p JOIN (SELECT produto_id, sum(quantidade) saldo FROM sede.estoque_movimentos GROUP BY produto_id) s ON s.produto_id = p.id
      WHERE p.ativo AND s.saldo > 0`)),
  ]);
  const soma = (k) => (porConta.some((c) => c[k] != null) ? r2(porConta.reduce((a, c) => a + (c[k] || 0), 0)) : null);
  const minData = (k) => porConta.map((c) => c[k]).filter(Boolean).sort((a, b) => new Date(a) - new Date(b))[0] || null;
  // detalhe somado: próximas liberações de todas as contas
  const dias = new Map(); let vendas = 0, disputa = 0, nDisp = 0, frete = 0;
  for (const c of porConta) {
    const d = c.a_receber_detalhe || {};
    vendas += d.vendas || 0; disputa += d.em_disputa || 0; nDisp += d.vendas_em_disputa || 0; frete += d.frete_estimado || 0;
    for (const p of d.proximas_liberacoes || []) dias.set(p.data, r2((dias.get(p.data) || 0) + p.valor));
  }
  const aReceber = soma('a_receber'); const saldo = soma('saldo'); const estoque = Number(est?.custo || 0);
  return {
    saldo_conta: saldo, saldo_em: minData('saldo_em'), saldo_ativo: !!cfg.mp_saldo_ativo,
    a_receber: aReceber, a_receber_em: minData('a_receber_em'),
    a_receber_detalhe: { vendas, em_disputa: r2(disputa), vendas_em_disputa: nDisp, frete_estimado: r2(frete), apos_frete_estimado: r2((aReceber || 0) - frete), liquido_antes_frete: aReceber,
      proximas_liberacoes: [...dias.entries()].sort().map(([data, valor]) => ({ data, valor })) },
    contas: porConta.map(({ a_receber_detalhe, ...c }) => c),
    estoque_custo: estoque, estoque_unidades: est?.unidades || 0, estoque_itens_sem_custo: est?.sem_custo || 0,
    total: r2((saldo || 0) + (aReceber || 0) + estoque),
  };
}

// ---------------- Boletos (duplicatas das NFs de fornecedores) ----------------
export async function boletosAbertos() {
  const rows = await many(`SELECT n.id nf_id, n.numero nf, n.emitente_nome fornecedor, d->>'numero' numero, (d->>'vencimento')::date vencimento, (d->>'valor')::numeric valor
    FROM sede.nfes n, jsonb_array_elements(coalesce(n.duplicatas,'[]'::jsonb)) d
    WHERE n.status <> 'recusada' AND d->>'vencimento' IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM sede.boletos_pagos b WHERE b.nf_id = n.id AND b.numero = coalesce(d->>'numero',''))
    ORDER BY (d->>'vencimento')::date`);
  const hoje = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
  const lista = rows.map((r) => {
    const venc = r.vencimento instanceof Date ? r.vencimento.toISOString().slice(0, 10) : String(r.vencimento).slice(0, 10);
    const dias = Math.round((Date.parse(`${venc}T12:00:00Z`) - Date.parse(`${hoje}T12:00:00Z`)) / 864e5);
    return { nf_id: r.nf_id, nf: r.nf, fornecedor: r.fornecedor, numero: r.numero || '', vencimento: venc, valor: Number(r.valor || 0), dias, vencido: dias < 0 };
  });
  return { total: r2(lista.reduce((a, b) => a + b.valor, 0)), vencidos: r2(lista.filter((b) => b.vencido).reduce((a, b) => a + b.valor, 0)), lista };
}
export async function marcarBoletoPago(nfId, numero, usuarioId, pago = true) {
  if (pago) await q('INSERT INTO sede.boletos_pagos (nf_id, numero, usuario_id) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [nfId, numero || '', usuarioId || null]);
  else await q('DELETE FROM sede.boletos_pagos WHERE nf_id=$1 AND numero=$2', [nfId, numero || '']);
}

// ---------------- Situação geral (card do topo) ----------------
let cacheSit = null;
export async function situacaoGeral({ forcar = false } = {}) {
  if (!forcar && cacheSit && Date.now() - cacheSit.t < 30000) return cacheSit.d;
  const { calcularVendas } = await import('../relatorioVendas.js');
  const { resolverPeriodo } = await import('../faturamento.js');
  const mes = resolverPeriodo('mes');
  const [fin, bol, vMes] = await Promise.all([resumoFinanceiro(), boletosAbertos(), calcularVendas({ de: mes.de, ate: mes.ate })]);
  // margem média do mês: lucro/receita; e quanto a receita representa sobre o custo do produto
  const margem = vMes.margem_pct;
  const fator = vMes.custo_produtos > 0 ? vMes.receita_com_custo / vMes.custo_produtos : null;
  const vendaEst = fator ? r2(fin.estoque_custo * fator) : null;
  const lucroEst = vendaEst != null && margem != null ? r2(vendaEst * (margem / 100)) : null;
  const mpTotal = r2((fin.saldo_conta || 0) + (fin.a_receber || 0));
  const d = {
    mp_saldo: fin.saldo_conta, mp_a_receber: fin.a_receber, mp_total: mpTotal, saldo_em: fin.saldo_em, a_receber_em: fin.a_receber_em, mp_contas: fin.contas,
    estoque_custo: fin.estoque_custo, estoque_unidades: fin.estoque_unidades,
    estoque_venda_estimada: vendaEst, estoque_lucro_estimado: lucroEst, margem_media_pct: margem, base_margem: `${mes.rotulo} (${vMes.pedidos_com_lucro_calculado} pedidos com custo)`,
    boletos_abertos: bol.total, boletos_vencidos: bol.vencidos, boletos: bol.lista,
    liquido: r2(mpTotal + Number(fin.estoque_custo || 0) - bol.total),
  };
  cacheSit = { t: Date.now(), d };
  return d;
}
