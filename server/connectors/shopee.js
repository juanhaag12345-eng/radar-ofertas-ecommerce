// Shopee (Central do Vendedor): pedidos lidos pela extensão coletora no Chrome da Diretoria.
// Cada pedido vira uma venda na Sede (canal 'shopee', conta 'SHOPEE'), com comissão, taxa de serviço
// e frete descontados exatamente como a Shopee mostra em "Renda do pedido".
import { one, q, many } from '../db.js';
import { produtoDoTitulo } from '../estoque.js';
import { evento, setConfig, getConfig } from '../core.js';

export const CONTA_SHOPEE = 'SHOPEE';
const r2 = (n) => Math.round(Number(n || 0) * 100) / 100;
const quando = (s) => (s ? new Date(Number(s) * 1000).toISOString() : null);

// status da Shopee: 1 não pago · 2 a enviar · 3 enviado · 4 concluído · 5 cancelado · 6+ devolução
function situacao(p) {
  const st = Number(p.status);
  if (st === 5) return { status: 'cancelled', fase: 'cancelada', aguardando: false };
  if (st === 1) return { status: 'pagamento_pendente', fase: 'aguardando_pagamento', aguardando: false };
  if (st === 2) return { status: 'paid', fase: 'pendente', aguardando: true };
  if (st === 3) return { status: 'paid', fase: 'em_transito', aguardando: false };
  if (st === 4) return { status: 'paid', fase: 'finalizada', aguardando: false };
  return { status: 'paid', fase: 'finalizada', aguardando: false };
}

// variação de kit (ex.: Kinder Bueno White: caixa 30 ou kit 10 no mesmo anúncio) → chave própria no estoque
async function aplicarKits(itens, kits) {
  for (const i of itens) {
    const regras = kits[String(i.item_id || '').split(':')[0]] || [];
    // a variação escolhida pelo comprador manda: "Kit C/10 Unidades" = 10 un
    const nv = Number((String(i.variacao || '').match(/(\d{1,3})\s*(?:unid|un\b)/i) || String(i.variacao || '').match(/c\/\s*(\d{1,3})/i) || [])[1]);
    const r = nv > 0 ? { unidades: nv, nome: i.variacao } : regras.find((k) => Number(i.preco_lista) <= Number(k.ate_preco));
    if (!r) continue;
    const base = String(i.item_id).split(':')[0];
    i.item_id = `${base}:kit${r.unidades}`; i.variacao = r.nome || `Kit ${r.unidades} un`;
    const vb = await one('SELECT produto_id FROM sede.estoque_vinculos WHERE chave=$1', [base]).catch(() => null);
    const prod = vb?.produto_id || produtoDoTitulo(i.titulo, await many('SELECT * FROM sede.estoque_produtos WHERE ativo'))?.id;
    if (prod) await q(`INSERT INTO sede.estoque_vinculos (chave, produto_id, unidades) VALUES ($1,$2,$3) ON CONFLICT (chave) DO NOTHING`, [i.item_id, prod, r.unidades]);
  }
}

export async function receberPedidosShopee(pedidos = []) {
  let novos = 0; let atualizados = 0;
  const kits = (await getConfig()).shopee_kits || {};
  for (const p of pedidos.slice(0, 60)) {
    const sn = String(p.order_sn || '').replace(/[^A-Z0-9]/gi, '');
    if (!sn) continue;
    const id = `shopee:${sn}`;
    const s = situacao(p);
    const rec = p.receita || null;
    const itens0 = (p.itens || []).map((i) => ({ titulo: String(i.titulo || '').slice(0, 200), item_id: i.item_id || null, variacao: i.variacao || null, model_id: i.model_id || null, sku: i.sku || null, quantidade: Number(i.quantidade || 1), preco_lista: Number(i.preco_unitario || 0) }));
    await aplicarKits(itens0, kits);
    const bruto = itens0.reduce((a, i) => a + i.preco_lista * i.quantidade, 0) || 1;
    // Valor da venda = subtotal dos produtos (o que a Shopee repassa como venda, já com descontos do vendedor)
    const venda = rec?.MERCHANDISE_SUBTOTAL != null ? Number(rec.MERCHANDISE_SUBTOTAL) : Number(p.total_pago || bruto);
    const taxas = rec?.FEES_AND_CHARGES != null ? -Number(rec.FEES_AND_CHARGES) : null;          // comissão + taxa de serviço
    const frete = rec?.SHIPPING_SUBTOTAL != null ? Math.max(0, -Number(rec.SHIPPING_SUBTOTAL)) : null; // frete que sobrou para o vendedor
    const itens = itens0.map((i) => {
      const parte = (i.preco_lista * i.quantidade) / bruto;
      return { ...i, preco_unitario: r2((venda * parte) / i.quantidade), tarifa: taxas == null ? null : r2((taxas * parte) / i.quantidade) };
    });
    const raw = {
      pedidos: [String(p.order_id || '')], order_id: String(p.order_id || ''), pago_em: quando(p.pago_em), canal_nome: 'Shopee',
      status_shopee: p.status, status_texto: p.status_texto || null, transportadora: p.transportadora || null,
      receita: rec ? { venda: r2(venda), taxas: taxas == null ? null : r2(taxas), comissao: rec.COMMISSION_FEE != null ? r2(-rec.COMMISSION_FEE) : null, taxa_servico: rec.SERVICE_FEE != null ? r2(-rec.SERVICE_FEE) : null, frete: frete == null ? null : r2(frete), liquido: rec.ESCROW_AMOUNT != null ? r2(rec.ESCROW_AMOUNT) : null } : null,
    };
    const antes = await one('SELECT fase FROM sede.pedidos WHERE id=$1', [id]);
    await q(`INSERT INTO sede.pedidos (id, canal, conta, numero, status, status_envio, aguardando_envio, total, itens, comprador, logistica, prazo_despacho, emitido_em, raw, frete_vendedor, fase, fase_em, atualizado_em)
      VALUES ($1,'shopee',$2,$3,$4,$5,$6,$7,$8,$9,'shopee',$10,$11,$12,$13,$14,now(),now())
      ON CONFLICT (id) DO UPDATE SET status=$4, status_envio=$5, aguardando_envio=$6, total=$7, itens=$8, comprador=$9, prazo_despacho=$10,
        raw = coalesce(sede.pedidos.raw,'{}'::jsonb) || $12::jsonb, frete_vendedor=coalesce($13, sede.pedidos.frete_vendedor),
        fase=$14, fase_em=CASE WHEN sede.pedidos.fase IS DISTINCT FROM $14 THEN now() ELSE sede.pedidos.fase_em END,
        despachado_em=CASE WHEN $14 IN ('em_transito','finalizada') THEN coalesce(sede.pedidos.despachado_em, now()) ELSE sede.pedidos.despachado_em END,
        entregue_em=CASE WHEN $14='finalizada' THEN coalesce(sede.pedidos.entregue_em, now()) ELSE sede.pedidos.entregue_em END,
        atualizado_em=now()`,
      [id, CONTA_SHOPEE, sn, s.status, p.status_texto || String(p.status), s.aguardando, r2(venda), JSON.stringify(itens), p.comprador || null,
        quando(p.despachar_ate), quando(p.criado_em), JSON.stringify(raw), frete == null ? null : r2(frete), s.fase]);
    if (!antes) novos++; else atualizados++;
    const resumo = `Shopee #${sn} — ${itens.map((i) => `${i.quantidade}× ${i.titulo}`).join('; ')}`;
    if (!antes && s.status === 'paid' && s.fase === 'pendente') await evento('venda', `Nova venda na Shopee: ${resumo}`, { agente: 'especialista_ml', detalhe: { id } });
    if (antes && antes.fase !== s.fase && s.fase === 'cancelada') await evento('envio_problema', `Atenção: venda cancelada na Shopee — ${resumo}`, { agente: 'especialista_ml', detalhe: { id } });
  }
  await setConfig({ shopee_visto_em: new Date().toISOString(), shopee_erro: null });
  return { novos, atualizados };
}
