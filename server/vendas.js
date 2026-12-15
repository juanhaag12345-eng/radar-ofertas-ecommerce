import { many } from './db.js';

// Fase "atrasada" é calculada na hora: pendente com prazo de despacho vencido.
export const FASE_SQL = `CASE WHEN aguardando_envio AND prazo_despacho < now() THEN 'atrasada'
  WHEN aguardando_envio THEN 'pendente' ELSE COALESCE(fase, 'em_transito') END`;

export const FASES = {
  atrasada: 'Atrasadas (despachar já)',
  pendente: 'Pendentes de envio',
  despachada: 'Despachadas (entregues ao ML)',
  em_transito: 'Em trânsito',
  finalizada: 'Finalizadas (entregues)',
  nao_entregue: 'Não entregues / devolução',
  cancelada: 'Canceladas',
  aguardando_pagamento: 'Aguardando pagamento',
  full: 'Full (estoque do ML)',
};

export async function vendasPorFase({ fase, dias = 30, busca, limite = 200 } = {}) {
  const contagem = await many(`SELECT ${FASE_SQL} AS fase, count(*)::int n, COALESCE(sum(total),0)::numeric(12,2) total
    FROM sede.pedidos WHERE emitido_em > now() - ($1 || ' days')::interval GROUP BY 1`, [String(dias)]);
  const params = [String(dias)]; let filtro = '';
  if (fase === 'transito') { filtro += ` AND (${FASE_SQL}) IN ('despachada','em_transito')`; }
  else if (fase && fase !== 'todas') { params.push(fase); filtro += ` AND (${FASE_SQL}) = $${params.length}`; }
  if (busca) { params.push(`%${busca}%`); filtro += ` AND (numero ILIKE $${params.length} OR comprador ILIKE $${params.length} OR itens::text ILIKE $${params.length})`; }
  params.push(Math.min(500, limite));
  const vendas = await many(`SELECT id, canal, conta, numero, status, status_envio, ${FASE_SQL} AS fase, total, itens, comprador, destino, logistica,
      prazo_despacho, emitido_em, despachado_em, entregue_em, fase_em
    FROM sede.pedidos WHERE emitido_em > now() - ($1 || ' days')::interval ${filtro}
    ORDER BY emitido_em DESC
    LIMIT $${params.length}`, params);
  return { dias, fase: fase || 'todas', contagem: Object.fromEntries(contagem.map((c) => [c.fase, { n: c.n, total: Number(c.total) }])), vendas };
}

// Só as contagens por fase (sem trazer as vendas) — usado pelo endpoint do widget.
export async function contagemPorFase(dias = 30) {
  const r = await many(`SELECT ${FASE_SQL} AS fase, count(*)::int n FROM sede.pedidos WHERE emitido_em > now() - ($1 || ' days')::interval GROUP BY 1`, [String(dias)]);
  return Object.fromEntries(r.map((c) => [c.fase, c.n]));
}
