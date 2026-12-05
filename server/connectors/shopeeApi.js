// Shopee Open Platform (API v2) — leitura oficial dos pedidos pelo servidor, 24h, sem depender do Chrome.
// Precisa das variáveis SHOPEE_PARTNER_ID e SHOPEE_PARTNER_KEY (app "Seller In House System").
import crypto from 'node:crypto';
import { getConfig, setConfig, evento } from '../core.js';
import { receberPedidosShopee } from './shopee.js';

const HOST = process.env.SHOPEE_HOST || 'https://partner.shopeemobile.com';
const PID = () => Number(process.env.SHOPEE_PARTNER_ID || 0);
const KEY = () => process.env.SHOPEE_PARTNER_KEY || '';
export const shopeeApiConfigurada = () => !!(PID() && KEY());
const agora = () => Math.floor(Date.now() / 1000);
const assinar = (base) => crypto.createHmac('sha256', KEY()).update(base).digest('hex');

export function linkAutorizacao(redirect) {
  const path = '/api/v2/shop/auth_partner'; const ts = agora();
  return `${HOST}${path}?partner_id=${PID()}&timestamp=${ts}&sign=${assinar(`${PID()}${path}${ts}`)}&redirect=${encodeURIComponent(redirect)}`;
}

async function publico(path, corpo) {
  const ts = agora();
  const r = await fetch(`${HOST}${path}?partner_id=${PID()}&timestamp=${ts}&sign=${assinar(`${PID()}${path}${ts}`)}`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...corpo, partner_id: PID() }),
  });
  const j = await r.json();
  if (j.error) throw new Error(`Shopee ${path}: ${j.error} ${j.message || ''}`.trim());
  return j;
}

export async function trocarCodigo(code, shopId) {
  const j = await publico('/api/v2/auth/token/get', { code, shop_id: Number(shopId) });
  await setConfig({ shopee_api: { shop_id: Number(shopId), access_token: j.access_token, refresh_token: j.refresh_token, expira: Date.now() + (j.expire_in || 14400) * 1000, conectado_em: new Date().toISOString() } });
  await evento('conexao', 'Loja da Shopee conectada pela API oficial — as vendas passam a entrar pelo servidor.', { agente: 'especialista_ml' });
}

async function token() {
  const cfg = await getConfig(); const t = cfg.shopee_api;
  if (!t?.refresh_token) throw new Error('loja da Shopee ainda não autorizada');
  if (t.access_token && t.expira - Date.now() > 10 * 60e3) return t;
  const j = await publico('/api/v2/auth/access_token/get', { refresh_token: t.refresh_token, shop_id: t.shop_id });
  const novo = { ...t, access_token: j.access_token, refresh_token: j.refresh_token, expira: Date.now() + (j.expire_in || 14400) * 1000 };
  await setConfig({ shopee_api: novo });
  return novo;
}

async function loja(path, params = {}) {
  const t = await token(); const ts = agora();
  const qs = new URLSearchParams({ partner_id: PID(), timestamp: ts, access_token: t.access_token, shop_id: t.shop_id, sign: assinar(`${PID()}${path}${ts}${t.access_token}${t.shop_id}`), ...params });
  const r = await fetch(`${HOST}${path}?${qs}`);
  const j = await r.json();
  if (j.error) throw new Error(`Shopee ${path}: ${j.error} ${j.message || ''}`.trim());
  return j.response || {};
}

const STATUS = { UNPAID: 1, READY_TO_SHIP: 2, PROCESSED: 2, RETRY_SHIP: 2, INVOICE_PENDING: 2, SHIPPED: 3, TO_CONFIRM_RECEIVE: 3, COMPLETED: 4, IN_CANCEL: 5, CANCELLED: 5, TO_RETURN: 6 };

export async function sincronizarShopeeApi() {
  if (!shopeeApiConfigurada() || !(await getConfig()).shopee_api?.refresh_token) return { pulado: true };
  const fim = agora(); const ini = fim - 3 * 86400; // últimos 3 dias (por atualização: pega status novos também)
  const sns = new Set(); let cursor = '';
  for (let k = 0; k < 10; k++) {
    const r = await loja('/api/v2/order/get_order_list', { time_range_field: 'update_time', time_from: ini, time_to: fim, page_size: 50, cursor });
    (r.order_list || []).forEach((o) => sns.add(o.order_sn));
    if (!r.more) break; cursor = r.next_cursor || '';
  }
  const lista = [...sns]; const pedidos = [];
  for (let i = 0; i < lista.length; i += 50) {
    const det = await loja('/api/v2/order/get_order_detail', { order_sn_list: lista.slice(i, i + 50).join(','),
      response_optional_fields: 'buyer_username,item_list,pay_time,shipping_carrier,total_amount,order_status,ship_by_date' });
    for (const o of det.order_list || []) {
      let receita = null;
      try {
        const e = (await loja('/api/v2/payment/get_escrow_detail', { order_sn: o.order_sn })).order_income || {};
        const taxas = Number(e.commission_fee || 0) + Number(e.service_fee || 0) + Number(e.seller_transaction_fee || 0);
        const frete = Number(e.buyer_paid_shipping_fee || 0) + Number(e.shopee_shipping_rebate || 0) - Number(e.actual_shipping_fee || 0);
        const liquido = Number(e.escrow_amount || 0);
        receita = { MERCHANDISE_SUBTOTAL: liquido + taxas - frete, SHIPPING_SUBTOTAL: frete, FEES_AND_CHARGES: -taxas, COMMISSION_FEE: -Number(e.commission_fee || 0), SERVICE_FEE: -Number(e.service_fee || 0), ESCROW_AMOUNT: liquido };
      } catch { /* sem repasse ainda: fica para a próxima leitura */ }
      pedidos.push({
        order_id: o.order_sn, order_sn: o.order_sn, status: STATUS[o.order_status] || 2, status_texto: o.order_status,
        criado_em: o.create_time, pago_em: o.pay_time || null, despachar_ate: o.ship_by_date || null, transportadora: o.shipping_carrier || null,
        total_pago: Number(o.total_amount || 0), comprador: o.buyer_username || null,
        itens: (o.item_list || []).map((it) => ({ titulo: it.item_name, item_id: String(it.item_id), variacao: it.model_name || null, model_id: String(it.model_id || ''),
          quantidade: Number(it.model_quantity_purchased || 1), preco_unitario: Number(it.model_discounted_price || it.model_original_price || 0) })),
        receita,
      });
    }
  }
  const r = pedidos.length ? await receberPedidosShopee(pedidos) : { novos: 0, atualizados: 0 };
  await setConfig({ shopee_api_lido_em: new Date().toISOString(), shopee_api_erro: null });
  return { ...r, lidos: pedidos.length };
}
