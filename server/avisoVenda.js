// Aviso de NOVA VENDA no grupo do WhatsApp: a cada pedido PAGO no Mercado Livre (contas da operação),
// gera o cartão (PNG) e envia com a legenda "Nova venda — pedido nº {id}". Nunca repete um pedido.
import { one, many, q } from './db.js';
import { getConfig, setConfig, evento } from './core.js';
import { imagemVenda } from './cartaoVenda.js';
import { enviarImagem, statusWhatsApp } from './connectors/whatsapp.js';
import { mlApi } from './connectors/ml.js';

const TZ = 'America/Sao_Paulo';
const EMBALAGEM_UN = 0.35;
const r2 = (n) => Math.round(n * 100) / 100;
const dataHora = (d) => {
  const t = new Date(d);
  return `${t.toLocaleDateString('pt-BR', { timeZone: TZ })} · ${t.toLocaleTimeString('pt-BR', { timeZone: TZ, hour: '2-digit', minute: '2-digit' })}`;
};
const ENVIO = { fulfillment: 'Full', self_service: 'Flex', cross_docking: 'Coleta', xd_drop_off: 'Agência', drop_off: 'Agência' };
const unidadeTxt = (titulo, q) => {
  const t = String(titulo || '').toLowerCase();
  if (/\bcaixa|\bcx\b/.test(t)) return `${q} ${q === 1 ? 'caixa' : 'caixas'}`;
  if (/display/.test(t)) return `${q} ${q === 1 ? 'display' : 'displays'}`;
  if (/\bkit\b/.test(t)) return `${q} ${q === 1 ? 'kit' : 'kits'}`;
  return `${q} ${q === 1 ? 'unidade' : 'unidades'}`;
};

// monta os dados do cartão a partir do pedido gravado pela sincronização do ML
export async function dadosVenda(p, cfg) {
  const nomes = cfg.aviso_venda_nomes_contas || {};
  const itens = (p.itens || []).map((i) => ({ titulo: i.titulo, quantidade: Number(i.quantidade || 1), valor: r2(Number(i.preco_unitario || 0) * Number(i.quantidade || 1)), tarifa: Number(i.tarifa || 0) * Number(i.quantidade || 1) }));
  itens.forEach((i) => { i.qtdTxt = unidadeTxt(i.titulo, i.quantidade); });
  const valor = r2(itens.reduce((a, i) => a + i.valor, 0));
  const qtd = itens.reduce((a, i) => a + i.quantidade, 0);
  const tarifa = itens.reduce((a, i) => a + i.tarifa, 0);
  // frete pago pelo vendedor (busca na hora se a sincronização ainda não leu)
  let frete = p.frete_vendedor != null ? Number(p.frete_vendedor) : null;
  if (frete == null && p.raw?.shipping_id) {
    try {
      const c = await mlApi(`/shipments/${p.raw.shipping_id}/costs`, { conta: p.raw?.seller_id ? String(p.raw.seller_id) : undefined });
      const s = (c.senders || []).find((x) => String(x.user_id) === String(p.raw?.seller_id)) || (c.senders || [])[0];
      if (s) { frete = Number(s.cost || 0); await q('UPDATE sede.pedidos SET frete_vendedor=$2 WHERE id=$1', [p.id, frete]); }
    } catch { /* fica não disponível */ }
  }
  if (!p.raw?.shipping_id) frete = 0; // sem envio do ML (retirada/combinar)
  // custo real dos produtos que saíram do estoque nesta venda (custo Müller)
  const c = await one(`SELECT sum(-m.quantidade * p.custo_unit)::numeric(14,2) custo, bool_and(p.custo_unit > 0) ok, count(*)::int n
    FROM sede.estoque_movimentos m JOIN sede.estoque_produtos p ON p.id=m.produto_id WHERE m.tipo='saida_venda' AND m.origem=$1`, [p.id]);
  const custo = c?.n && c.ok ? Number(c.custo) : null;
  let margem = null; let pct = null;
  if (custo != null && frete != null && valor > 0) {
    margem = r2(valor - custo - tarifa - frete - EMBALAGEM_UN * qtd);
    pct = Math.round((margem / valor) * 1000) / 10;
  }
  const full = p.logistica === 'fulfillment';
  const prazo = p.prazo_despacho ? new Date(p.prazo_despacho).toLocaleDateString('pt-BR', { timeZone: TZ }) : null;
  return {
    conta: nomes[p.conta] || p.conta, pedido: p.numero, data: dataHora(p.raw?.pago_em || p.emitido_em),
    itens, valor, margem, margem_pct: pct, comprador: p.comprador || null,
    envio: ENVIO[p.logistica] || (p.logistica ? p.logistica : null),
    despachar: full ? 'Full — envio pelo Mercado Livre' : prazo,
    detalhe: { custo, tarifa: r2(tarifa), frete, embalagem: r2(EMBALAGEM_UN * qtd) },
  };
}

let rodando = false;
export async function verificarNovasVendas() {
  if (rodando) return; rodando = true;
  try {
    const cfg = await getConfig();
    if (!cfg.aviso_venda_ativo || !cfg.whatsapp_grupo_id) return;
    // primeira vez: só vendas daqui para frente (não despeja o histórico no grupo)
    if (!cfg.aviso_venda_desde) { await setConfig({ aviso_venda_desde: new Date().toISOString() }); return; }
    if (statusWhatsApp().status !== 'conectado') return;
    const excl = cfg.aviso_venda_contas_excluidas || [];
    const pend = await many(`SELECT p.* FROM sede.pedidos p LEFT JOIN sede.avisos_venda a ON a.pedido_id = p.id
      WHERE p.canal='ml' AND p.status='paid' AND NOT (p.conta = ANY($1))
        AND coalesce((p.raw->>'pago_em')::timestamptz, p.emitido_em) >= $2::timestamptz
        AND coalesce((p.raw->>'pago_em')::timestamptz, p.emitido_em) > now() - interval '24 hours'
        AND (a.pedido_id IS NULL OR (a.status='falhou' AND a.tentativas < 3 AND a.proxima_tentativa <= now()))
      ORDER BY coalesce((p.raw->>'pago_em')::timestamptz, p.emitido_em) LIMIT 10`, [excl, cfg.aviso_venda_desde]);
    for (const p of pend) {
      // trava: reserva o pedido antes de enviar (evita envio duplo)
      const reserva = await one(`INSERT INTO sede.avisos_venda (pedido_id, numero, status, tentativas) VALUES ($1,$2,'enviando',0)
        ON CONFLICT (pedido_id) DO UPDATE SET status='enviando' WHERE sede.avisos_venda.status='falhou' RETURNING tentativas`, [p.id, p.numero]);
      if (!reserva) continue;
      try {
        const d = await dadosVenda(p, cfg);
        const png = imagemVenda(d);
        await enviarImagem(cfg.whatsapp_grupo_id, png, `Nova venda — pedido nº ${p.numero}`);
        await q(`UPDATE sede.avisos_venda SET status='enviado', enviado_em=now(), erro=NULL, dados=$2 WHERE pedido_id=$1`, [p.id, { ...d, itens: d.itens.map(({ titulo, quantidade, valor }) => ({ titulo, quantidade, valor })) }]);
      } catch (e) {
        const t = (reserva.tentativas || 0) + 1;
        await q(`UPDATE sede.avisos_venda SET status=$2, tentativas=$3, erro=$4, proxima_tentativa=now() + interval '5 minutes' WHERE pedido_id=$1`,
          [p.id, t >= 3 ? 'erro' : 'falhou', t, String(e.message).slice(0, 300)]);
        console.error('[aviso-venda]', p.numero, e.message);
        if (t >= 3) await evento('alerta', `Aviso de venda do pedido ${p.numero} não foi para o WhatsApp após 3 tentativas: ${e.message}`, { agente: 'gestor' });
      }
    }
  } finally { rodando = false; }
}
