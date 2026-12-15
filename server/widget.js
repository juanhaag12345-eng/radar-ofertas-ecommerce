// Endpoint somente leitura para widget de celular: GET /api/widget/<CODIGO> devolve, em JSON, os números do topo do painel.
// O código vem da variável de ambiente SEDE_WIDGET_CODIGO (mínimo 32 caracteres). Código errado/ausente = 404 idêntico a uma rota que não existe.
// Usa as mesmas funções dos cards "Faturamento", "Mercado Pago" e "Situação geral" e da tela "Expedição". Só números agregados.
import crypto from 'node:crypto';
import { faturamento, metaDoMes } from './faturamento.js';
import * as MPago from './connectors/mercadopago.js';
import { contagemPorFase } from './vendas.js';

const TZ = 'America/Sao_Paulo';
const r2 = (n) => Math.round(Number(n || 0) * 100) / 100;
const num = (n) => (n == null ? null : r2(n));

function agoraSP() {
  const d = new Date();
  const local = d.toLocaleString('sv-SE', { timeZone: TZ }).replace(' ', 'T');
  const off = new Intl.DateTimeFormat('en', { timeZone: TZ, timeZoneName: 'longOffset' }).formatToParts(d).find((p) => p.type === 'timeZoneName')?.value || 'GMT';
  return `${local}${off === 'GMT' ? '+00:00' : off.replace('GMT', '')}`;
}

async function montar() {
  const hojeSP = new Date().toLocaleDateString('en-CA', { timeZone: TZ });
  const [fh, fo, fin, sit, cont] = await Promise.all([
    faturamento({ periodo: 'hoje', contas: 'principal' }),
    faturamento({ periodo: 'ontem', contas: 'principal' }),
    MPago.resumoFinanceiro(),
    MPago.situacaoGeral(),
    contagemPorFase(30),
  ]);
  // meta do dia = meta do mês ÷ dias do mês (a mesma proporção que o card usa no período "Hoje")
  const [ano, mes] = hojeSP.split('-').map(Number);
  const diasMes = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  const metaDia = r2((await metaDoMes(hojeSP)).valor / diasMes);
  const n = (k) => cont[k] || 0;
  return {
    atualizado_em: agoraSP(),
    faturamento_hoje: r2(fh.realizado),
    meta_hoje: metaDia,
    faturamento_ontem: r2(fo.realizado),
    mercado_pago: num(fin.saldo_conta ?? fin.a_receber), // igual ao número grande do card: saldo, ou a receber se o saldo não estiver ativo
    dinheiro: num(sit.mp_total),
    estoque: num(sit.estoque_custo),
    expedicao_pendentes: n('pendente') + n('atrasada'),
    expedicao_atrasadas: n('atrasada'),
    expedicao_em_transito: n('despachada') + n('em_transito'),
  };
}

let cache = null; let emVoo = null;
async function dados() {
  if (cache && Date.now() - cache.t < 60000) return cache.d;
  if (!emVoo) emVoo = montar().then((d) => { cache = { t: Date.now(), d }; return d; }).finally(() => { emVoo = null; });
  return emVoo;
}

const igual = (a, b) => { const x = crypto.createHash('sha256').update(a).digest(); const y = crypto.createHash('sha256').update(b).digest(); return crypto.timingSafeEqual(x, y); };

export function rotaWidget(req, res, next) {
  const codigo = process.env.SEDE_WIDGET_CODIGO || '';
  if (codigo.length < 32 || !igual(String(req.params.codigo || ''), codigo)) return next(); // cai no 404 padrão, sem pista
  dados().then((d) => {
    res.set({ 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'private, max-age=60', 'X-Robots-Tag': 'noindex', 'Referrer-Policy': 'no-referrer' });
    res.json(d);
  }).catch((e) => { console.error('[widget]', e.message); res.status(503).set('Cache-Control', 'no-store').json({ erro: 'indisponivel' }); });
}
