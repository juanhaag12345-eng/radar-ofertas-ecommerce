// Faturamento realizado × meta, por período. A meta é mensal (definida pela Diretoria);
// para outros períodos ela é somada/proporcionalizada pelos dias de cada mês.
import { one, many, q } from './db.js';
import { getConfig } from './core.js';

const TZ = 'America/Sao_Paulo';
const hojeSP = () => new Date().toLocaleDateString('en-CA', { timeZone: TZ }); // YYYY-MM-DD
const d = (s) => new Date(`${s}T12:00:00Z`);
const iso = (dt) => dt.toISOString().slice(0, 10);
const addDias = (s, n) => { const x = d(s); x.setUTCDate(x.getUTCDate() + n); return iso(x); };
const inicioMes = (s) => `${s.slice(0, 7)}-01`;
const fimMes = (s) => { const x = d(inicioMes(s)); x.setUTCMonth(x.getUTCMonth() + 1); x.setUTCDate(0); return iso(x); };
const diasEntre = (a, b) => Math.round((d(b) - d(a)) / 86400000) + 1;
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const nomeMes = (s) => MESES[Number(s.slice(5, 7)) - 1];
const br = (s) => `${s.slice(8, 10)}/${s.slice(5, 7)}`;

export function resolverPeriodo(periodo = 'mes', de, ate) {
  const hoje = hojeSP();
  switch (periodo) {
    case 'hoje': return { de: hoje, ate: hoje, rotulo: 'Hoje' };
    case 'ontem': { const o = addDias(hoje, -1); return { de: o, ate: o, rotulo: 'Ontem' }; }
    case '7d': return { de: addDias(hoje, -6), ate: hoje, rotulo: 'Últimos 7 dias' };
    case '30d': return { de: addDias(hoje, -29), ate: hoje, rotulo: 'Últimos 30 dias' };
    case 'mes_anterior': { const f = addDias(inicioMes(hoje), -1); return { de: inicioMes(f), ate: f, rotulo: `${nomeMes(f)[0].toUpperCase()}${nomeMes(f).slice(1)} (mês passado)` }; }
    case 'ano': return { de: `${hoje.slice(0, 4)}-01-01`, ate: hoje, rotulo: `Ano de ${hoje.slice(0, 4)}` };
    case 'custom': {
      const ok = (x) => /^\d{4}-\d{2}-\d{2}$/.test(x || '');
      if (ok(de) && ok(ate) && de <= ate) return { de, ate, rotulo: `${br(de)} a ${br(ate)}` };
      return resolverPeriodo('mes');
    }
    default: return { de: inicioMes(hoje), ate: hoje, rotulo: `${nomeMes(hoje)[0].toUpperCase()}${nomeMes(hoje).slice(1)}`, mes_corrente: true };
  }
}

export async function metaDoMes(mes) {
  const r = await one('SELECT valor FROM sede.metas WHERE mes=$1', [inicioMes(mes)]);
  if (r) return { valor: Number(r.valor), definida: true };
  const cfg = await getConfig();
  return { valor: Number(cfg.meta_mensal) || 0, definida: false };
}

// Meta do período: soma, mês a mês, a fração de dias do mês que cai dentro do período
async function metaDoPeriodo(de, ate) {
  let total = 0; let m = inicioMes(de); let inteiro = true;
  while (m <= ate) {
    const ini = m < de ? de : m; const fm = fimMes(m); const fim = fm > ate ? ate : fm;
    const frac = diasEntre(ini, fim) / diasEntre(m, fm);
    if (frac < 0.999) inteiro = false;
    total += (await metaDoMes(m)).valor * frac;
    m = addDias(fm, 1);
  }
  return { valor: Math.round(total * 100) / 100, proporcional: !inteiro };
}

// Faturamento principal = conta principal do ML (JD STORE) + site Radar Ofertas.
// As outras contas do ML ficam só para consulta (escolhendo "contas" no filtro).
export async function filtroContas(contas = 'principal', inicio = 1) {
  const cfg = await getConfig();
  const principal = cfg.ml_conta_principal || 'JD STORE';
  if (contas === 'todas') return { sql: 'true', params: [], rotulo: 'Todas as contas' };
  if (contas === 'site') return { sql: "canal = 'radar'", params: [], rotulo: 'Site Radar Ofertas' };
  // principal = conta principal do ML + site + Shopee (a operação toda, exceto contas com bloco à parte como Vendas no Radar)
  // padrão = TODAS as contas (ML de qualquer conta, Shopee e site): o faturamento soma tudo que vendeu; desmarque no filtro o que não quiser somar
  if (!contas || contas === 'principal') return { sql: 'true', params: [], rotulo: 'Todas as contas' };
  // exclusões: soma tudo, menos as contas listadas (contas novas entram sozinhas)
  if (String(contas).startsWith('excluir:')) {
    const ex = String(contas).slice(8).split(',').map((x) => x.trim()).filter(Boolean);
    const partes = [];
    if (ex.includes('site')) partes.push("canal <> 'radar'");
    const exMl = ex.filter((x) => x !== 'site');
    const params = [];
    if (exMl.length) { params.push(exMl); partes.push(`(canal = 'radar' OR NOT (coalesce(conta,'') = ANY($${inicio})))`); }
    return { sql: partes.length ? `(${partes.join(' AND ')})` : 'true', params, rotulo: ex.length ? `Todas, exceto ${ex.join(', ')}` : 'Todas as contas' };
  }
  // seleção livre: lista separada por vírgula de contas do ML e/ou "site"
  const lista = String(contas).split(',').map((x) => x.trim()).filter(Boolean);
  const site = lista.includes('site'); const ml = lista.filter((x) => x !== 'site');
  const partes = []; const params = [];
  if (site) partes.push("canal = 'radar'");
  if (ml.length) { params.push(ml); partes.push(`(canal <> 'radar' AND conta = ANY($${inicio}))`); }
  return { sql: partes.length ? `(${partes.join(' OR ')})` : 'false', params, rotulo: [...ml, ...(site ? ['site'] : [])].join(' + ') || 'nenhuma conta' };
}

export async function contasDisponiveis() {
  const cfg = await getConfig();
  const ml = (await many(`SELECT DISTINCT conta FROM sede.pedidos WHERE canal<>'radar' AND conta IS NOT NULL ORDER BY 1`)).map((r) => r.conta);
  return { principal: cfg.ml_conta_principal || 'JD STORE', ml };
}

export async function faturamento({ periodo, de, ate, contas } = {}) {
  const p = resolverPeriodo(periodo, de, ate);
  const f = await filtroContas(contas, 3);
  const r = await one(`SELECT coalesce(sum(total),0)::numeric(14,2) realizado, count(*)::int pedidos,
      coalesce(sum(total) FILTER (WHERE canal='ml'),0)::numeric(14,2) ml, coalesce(sum(total) FILTER (WHERE canal='radar'),0)::numeric(14,2) radar
    FROM sede.pedidos WHERE status NOT IN ('cancelled','cancelado','pagamento_pendente') AND ${f.sql}
      AND emitido_em >= ($1::date)::timestamp AT TIME ZONE '${TZ}' AND emitido_em < ($2::date + 1)::timestamp AT TIME ZONE '${TZ}'`, [p.de, p.ate, ...f.params]);
  const meta = await metaDoPeriodo(p.de, p.ate);
  const realizado = Number(r.realizado);
  const out = {
    periodo: periodo || 'mes', rotulo: p.rotulo, contas: contas || 'principal', contas_rotulo: f.rotulo, contas_lista: await contasDisponiveis(), de: p.de, ate: p.ate, realizado, pedidos: r.pedidos,
    ticket: r.pedidos ? Math.round((realizado / r.pedidos) * 100) / 100 : 0, por_canal: { ml: Number(r.ml), radar: Number(r.radar) },
    meta: meta.valor, meta_proporcional: meta.proporcional, pct: meta.valor ? Math.round((realizado / meta.valor) * 1000) / 10 : null,
    falta: Math.max(0, Math.round((meta.valor - realizado) * 100) / 100),
  };
  // Mês corrente: meta do mês, ritmo e projeção para o fim do mês
  const hoje = hojeSP();
  if (p.de === inicioMes(hoje) && p.ate === hoje) {
    const dm = diasEntre(inicioMes(hoje), fimMes(hoje)); const passados = diasEntre(inicioMes(hoje), hoje);
    const mm = await metaDoMes(hoje);
    out.meta = mm.valor; out.meta_definida = mm.definida; out.meta_proporcional = false;
    out.pct = mm.valor ? Math.round((realizado / mm.valor) * 1000) / 10 : null;
    out.falta = Math.max(0, Math.round((mm.valor - realizado) * 100) / 100);
    out.projecao = Math.round((realizado / passados) * dm * 100) / 100;
    out.dias_restantes = dm - passados;
    out.por_dia_para_meta = out.dias_restantes > 0 ? Math.round((out.falta / out.dias_restantes) * 100) / 100 : out.falta;
    out.mes = inicioMes(hoje).slice(0, 7); out.mes_nome = nomeMes(hoje);
  }
  return out;
}

export async function definirMeta(mes, valor, usuarioId) {
  if (!/^\d{4}-\d{2}$/.test(mes || '')) throw new Error('Mês inválido (use AAAA-MM).');
  const v = Number(valor);
  if (!(v > 0) || v > 1e9) throw new Error('Informe um valor de meta válido.');
  await q(`INSERT INTO sede.metas (mes, valor, definido_por, atualizado_em) VALUES ($1,$2,$3,now())
    ON CONFLICT (mes) DO UPDATE SET valor=$2, definido_por=$3, atualizado_em=now()`, [`${mes}-01`, v, usuarioId]);
  return { ok: true, mes, valor: v };
}

export async function metasDefinidas() {
  return many(`SELECT to_char(m.mes,'YYYY-MM') mes, m.valor, u.nome definido_por, m.atualizado_em FROM sede.metas m LEFT JOIN sede.usuarios u ON u.id=m.definido_por ORDER BY m.mes DESC LIMIT 24`);
}
