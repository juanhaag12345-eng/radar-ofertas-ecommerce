// Mercado Pago da conta principal (JD STORE) — usa a mesma autorização do Mercado Livre.
// • A RECEBER: vendas aprovadas com dinheiro ainda não liberado (/v1/payments/search), menos o frete
//   que o ML desconta na liberação. Mostra o calendário das próximas liberações.
// • SALDO DA CONTA: a API de saldo é fechada para apps comuns (403), então usamos o Relatório de
//   Liberações oficial: saldo inicial do período + liberações − saques/débitos até agora.
import { one, many, q } from '../db.js';
import { getConfig, setConfig, evento } from '../core.js';
import { mlApi, contaPrincipal } from './ml.js';

const MP = 'https://api.mercadopago.com';
const comPrazo = (p, ms, oque) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`${oque}: o Mercado Pago não respondeu em ${ms / 1000}s`)), ms))]);
const mp = (path, opts = {}) => comPrazo(mlApi(`${MP}${path}`, opts), 45000, path.split('?')[0]);
const r2 = (n) => Math.round(Number(n || 0) * 100) / 100;

async function guardar(tipo, valor, detalhe) {
  await q('INSERT INTO sede.financeiro_fotos (tipo, valor, detalhe) VALUES ($1,$2,$3)', [tipo, valor, detalhe]);
}

// ---------------- A receber ----------------
export async function atualizarAReceber() {
  const { sellerId } = await contaPrincipal();
  const ini = new Date(Date.now() - 150 * 864e5).toISOString().slice(0, 19) + 'Z';
  const pend = []; let emDisputa = 0; let nDisputa = 0; let off = 0; let total = 0;
  do {
    const r = await mp(`/v1/payments/search?collector.id=${sellerId}&range=date_created&begin_date=${ini}&end_date=NOW&sort=date_created&criteria=desc&limit=100&offset=${off}`);
    total = r.paging?.total || 0;
    for (const p of r.results || []) {
      if (p.status === 'in_mediation') { emDisputa += Number(p.transaction_amount || 0); nDisputa++; }
      if (p.status !== 'approved' || p.money_release_status === 'released') continue;
      pend.push({ id: p.id, pedido: p.order?.id ? String(p.order.id) : null, bruto: Number(p.transaction_amount || 0),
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
  };
  await guardar('a_receber', res.a_receber, res);
  return res;
}

// ---------------- Saldo (Relatório de Liberações) ----------------
const COLUNAS = ['DATE', 'SOURCE_ID', 'EXTERNAL_REFERENCE', 'RECORD_TYPE', 'DESCRIPTION', 'NET_CREDIT_AMOUNT', 'NET_DEBIT_AMOUNT', 'GROSS_AMOUNT', 'MP_FEE_AMOUNT', 'SHIPPING_FEE_AMOUNT', 'ORDER_ID', 'SHIPPING_ID'];

export async function configRelatorio() {
  try { return await mp('/v1/account/release_report/config'); } catch (e) { if (e.status === 404) return null; throw e; }
}

// Cria a configuração do relatório na conta (só quando a Diretoria ativa)
export async function ativarRelatorioSaldo() {
  const { sellerId } = await contaPrincipal();
  const corpo = {
    file_name_prefix: `sede-saldo-${sellerId}`, include_withdrawal_at_end: true, execute_after_withdrawal: false,
    display_timezone: 'GMT-03', report_translation: 'pt',
    frequency: { hour: 0, value: 1, type: 'monthly' },
    columns: COLUNAS.map((key) => ({ key })),
  };
  const atual = await configRelatorio();
  const r = await mp('/v1/account/release_report/config', { method: atual ? 'PUT' : 'POST', body: corpo });
  await setConfig({ mp_saldo_ativo: true });
  await evento('config', 'Relatório de liberações do Mercado Pago ativado para mostrar o saldo da conta');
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

let gerando = null;
export async function atualizarSaldo({ esperarMin = 6 } = {}) {
  if (gerando) return gerando;
  gerando = (async () => {
    const cfg = await getConfig();
    if (!cfg.mp_saldo_ativo) return null;
    const fim = new Date(Date.now() - 60e3);
    const ini = new Date(fim.getTime() - 7 * 864e5);
    const iso = (d) => d.toISOString().slice(0, 19) + 'Z';
    const pronto = (x) => x.file_name && !/pending|processing|waiting|error/i.test(x.status || '');
    const recente = (x) => { const t = Date.parse(x.date_created || x.generation_date || x.end_date || ''); return !t || Date.now() - t < 3 * 3600e3; };
    const lista0 = await mp('/v1/account/release_report/list').catch(() => []);
    // arquivo pedido no ciclo anterior que ficou pronto depois
    let arq = lista0.filter((x) => pronto(x) && recente(x) && x.file_name !== cfg.mp_ultimo_arquivo && String(x.file_name).startsWith('sede-saldo'))
      .sort((a, b) => String(b.date_created || b.file_name).localeCompare(String(a.date_created || a.file_name)))[0] || null;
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
    console.log('[mp] saldo: lendo', arq.file_name);
    const res = await comPrazo(mlApi(`${MP}/v1/account/release_report/${encodeURIComponent(arq.file_name)}`, { raw: true }), 60000, 'download do relatório');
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
      total_relatorio: tot ? r2(num(tot.NET_CREDIT_AMOUNT) - num(tot.NET_DEBIT_AMOUNT)) : null, linhas: linhas.length, arquivo: arq.file_name };
    console.log('[mp] saldo', r.saldo, 'total do relatório', r.total_relatorio, 'linhas', r.linhas);
    await guardar('saldo', r.saldo, r);
    await setConfig({ mp_ultimo_arquivo: arq.file_name });
    return r;
  })();
  try { return await gerando; } finally { gerando = null; }
}

// ---------------- Resumo para a tela e para os agentes ----------------
export async function resumoFinanceiro() {
  const cfg = await getConfig();
  const ult = async (tipo) => one('SELECT valor, detalhe, criado_em FROM sede.financeiro_fotos WHERE tipo=$1 ORDER BY id DESC LIMIT 1', [tipo]);
  const [ar, sd, est] = await Promise.all([
    ult('a_receber'), ult('saldo'),
    one(`SELECT coalesce(sum(s.saldo * coalesce(p.custo_unit,0)),0)::numeric(14,2) custo, coalesce(sum(s.saldo),0)::int unidades,
        count(*) FILTER (WHERE s.saldo > 0 AND coalesce(p.custo_unit,0) = 0)::int sem_custo
      FROM sede.estoque_produtos p JOIN (SELECT produto_id, sum(quantidade) saldo FROM sede.estoque_movimentos GROUP BY produto_id) s ON s.produto_id = p.id
      WHERE p.ativo AND s.saldo > 0`),
  ]);
  const aReceber = ar ? Number(ar.valor) : null; const saldo = sd ? Number(sd.valor) : null; const estoque = Number(est?.custo || 0);
  return {
    saldo_conta: saldo, saldo_em: sd?.criado_em || null, saldo_ativo: !!cfg.mp_saldo_ativo,
    a_receber: aReceber, a_receber_em: ar?.criado_em || null, a_receber_detalhe: ar?.detalhe || null,
    estoque_custo: estoque, estoque_unidades: est?.unidades || 0, estoque_itens_sem_custo: est?.sem_custo || 0,
    total: r2((saldo || 0) + (aReceber || 0) + estoque),
  };
}
