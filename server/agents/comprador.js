// Comprador (Otávio) — compras de reposição na Müller.
// 1) Calcula a venda média diária de cada produto do estoque e o ponto de pedido (entrega da Müller ~72h).
// 2) Pede aprovação no grupo do WhatsApp (Juan/Djow respondem "ok, pode fazer o pedido").
// 3) Manda o pedido em PDF para a Michele (vendedora da Müller) e negocia o prazo: 35 dias, depois 28.
//    Se ela não conseguir 28, avisa a Diretoria antes de qualquer coisa.
// 4) Acompanha a entrega: se em 72h a NF (XML) não chegar, pergunta a data de entrega.
import PDFDocument from 'pdfkit';
import { q, one, many } from '../db.js';
import { getConfig, setConfig, evento } from '../core.js';
import { cliente } from './cerebro.js';
import { enviarTexto, enviarImagem, enviarDocumento, digitando, quandoReceber, quandoStatus, statusWhatsApp, jidDoNumero } from '../connectors/whatsapp.js';
import { buscarProdutosMuller, exportarPedidoMuller } from '../connectors/muller.js';
import { imagemCompra } from '../cartaoCompra.js';
import { limparPDF } from '../documentos.js';
import { custoMullerDoTitulo, dadosVenda } from '../avisoVenda.js';
import { mlApi } from '../connectors/ml.js';

const TZ = 'America/Sao_Paulo';
const r2 = (n) => Math.round(Number(n || 0) * 100) / 100;
const brl = (n) => `R$ ${Number(n || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const dataBR = (d) => (d ? new Date(d).toLocaleDateString('pt-BR', { timeZone: TZ, day: '2-digit', month: '2-digit' }) : '—');
const soNum = (t) => String(t || '').replace(/\D/g, '');
const horaSP = () => Number(new Date().toLocaleString('en-US', { timeZone: TZ, hour: 'numeric', hour12: false })) % 24;
export const saudacao = () => { const h = horaSP(); return h >= 5 && h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite'; };
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const mesmoNumero = (a, b) => { const x = soNum(a); const y = soNum(b); return !!x && !!y && x.slice(-8) === y.slice(-8); };

export async function migrarCompras() {
  await q(`CREATE TABLE IF NOT EXISTS sede.compras (
    id serial PRIMARY KEY,
    status text NOT NULL DEFAULT 'aguardando_aprovacao', -- aguardando_aprovacao | aprovado | negociando | aguardando_diretoria | confirmado | entregue | cancelado
    itens jsonb NOT NULL, total numeric(14,2), prazo_tentado integer, prazo_acordado integer,
    aprovado_por text, aprovado_em timestamptz, enviado_em timestamptz, confirmado_em timestamptz,
    previsao_entrega timestamptz, entregue_em timestamptz, nf_id integer, cobrado_em timestamptz,
    conversa jsonb NOT NULL DEFAULT '[]', observacao text,
    criado_em timestamptz NOT NULL DEFAULT now(), atualizado_em timestamptz NOT NULL DEFAULT now()
  )`);
  await q(`ALTER TABLE sede.compras ADD COLUMN IF NOT EXISTS rascunho jsonb`);
  await q(`ALTER TABLE sede.compras ADD COLUMN IF NOT EXISTS michele_ultima jsonb`);
  await q(`ALTER TABLE sede.compras ADD COLUMN IF NOT EXISTS michele_resp_em timestamptz`);
  await q(`ALTER TABLE sede.compras ADD COLUMN IF NOT EXISTS cutucadas jsonb NOT NULL DEFAULT '{}'`);
  await q(`ALTER TABLE sede.compras ADD COLUMN IF NOT EXISTS msgs_aprovacao text[] NOT NULL DEFAULT '{}'`);
}

// ---------------- Planejamento (números, sem IA) ----------------
// Margem real das últimas vendas do produto, com o custo de compra de agora
// (preço de venda − tarifa do canal − frete pago por nós − embalagem − custo da mercadoria)
async function margemDoProduto(produtoId, custoUn, cfg) {
  const movs = await many(`SELECT m.origem, -m.quantidade un FROM sede.estoque_movimentos m
    WHERE m.produto_id=$1 AND m.tipo='saida_venda' AND m.criado_em > now() - interval '30 days'
      AND (SELECT count(*) FROM sede.estoque_movimentos x WHERE x.origem=m.origem AND x.tipo='saida_venda') = 1
    ORDER BY m.criado_em DESC LIMIT 12`, [produtoId]);
  let receita = 0; let lucro = 0; let un = 0; let vendas = 0; let precoAtual = null;
  const precos = new Map(); // preço de hoje do anúncio (se mudou, a margem usa o preço novo)
  for (const m of movs) {
    const p = await one('SELECT * FROM sede.pedidos WHERE id=$1', [m.origem]);
    if (!p) continue;
    const d = await dadosVenda(p, cfg).catch(() => null);
    if (!d || d.detalhe?.frete == null || !(d.valor > 0)) continue;
    const qtdItens = (p.itens || []).reduce((a, i) => a + Number(i.quantidade || 1), 0);
    let valor = d.valor; let tarifa = Number(d.detalhe.tarifa || 0);
    const it = (p.itens || [])[0];
    if (p.canal === 'ml' && it?.item_id && (p.itens || []).length === 1) {
      const informado = Number(cfg.compras_preco_anuncio?.[it.item_id] || 0); // preço novo informado pela Diretoria
      if (informado > 0) precos.set(it.item_id, informado);
      if (!precos.has(it.item_id)) precos.set(it.item_id, await mlApi(`/items/${it.item_id}`, { conta: p.raw?.seller_id ? String(p.raw.seller_id) : undefined }).then((x) => Number(x.price) || null).catch(() => null));
      const atual = precos.get(it.item_id);
      if (atual && Math.abs(atual - Number(it.preco_unitario)) > 0.01) {
        const f = atual / Number(it.preco_unitario); valor = r2(valor * f); tarifa = r2(tarifa * f); precoAtual = atual;
      }
    }
    lucro += valor - tarifa - Number(d.detalhe.frete || 0) - 0.35 * qtdItens - custoUn * m.un;
    d.valor = valor;
    receita += d.valor; un += m.un; vendas++;
  }
  if (!vendas || !un) return null;
  return { pct: Math.round((lucro / receita) * 1000) / 10, lucro_un: r2(lucro / un), vendas, preco_atual: precoAtual };
}

export async function planejarCompras() {
  const cfg = await getConfig();
  const lead = Number(cfg.compras_lead_dias ?? 3); const seg = Number(cfg.compras_seguranca_dias ?? 3); const cob = Number(cfg.compras_cobertura_dias ?? 7);
  const prods = await many(`SELECT p.*, coalesce(sum(m.quantidade),0)::int saldo,
      coalesce(-sum(m.quantidade) FILTER (WHERE m.tipo='saida_venda' AND m.criado_em > now() - interval '7 days'),0)::int v7,
      coalesce(-sum(m.quantidade) FILTER (WHERE m.tipo='saida_venda' AND m.criado_em > now() - interval '21 days'),0)::int v21,
      min(m.criado_em) FILTER (WHERE m.tipo='saida_venda') primeira_venda
    FROM sede.estoque_produtos p LEFT JOIN sede.estoque_movimentos m ON m.produto_id=p.id
    WHERE p.ativo GROUP BY p.id`);
  const abertas = await many(`SELECT itens FROM sede.compras WHERE status IN ('aguardando_aprovacao','aprovado','negociando','aguardando_diretoria','confirmado')`);
  const transito = new Map();
  for (const c of abertas) for (const it of c.itens || []) transito.set(it.produto_id, (transito.get(it.produto_id) || 0) + Number(it.unidades || 0));
  const out = [];
  for (const p of prods) {
    // dias de histórico (produto novo vende há menos de 21 dias)
    const dias21 = p.primeira_venda ? Math.max(1, Math.min(21, (Date.now() - new Date(p.primeira_venda)) / 864e5)) : 21;
    const media = Math.max(p.v7 / 7, p.v21 / dias21); // usa o ritmo mais forte: nunca deixar acabar
    if (!(media > 0)) continue;
    // produto do estoque sem código Müller: acha pelo nome (ex.: Kinder Bueno) e grava o vínculo
    if (!p.id_erp_muller) {
      const achou = await custoMullerDoTitulo(p.nome).catch(() => null);
      if (achou?.id_erp) { p.id_erp_muller = achou.id_erp; await q('UPDATE sede.estoque_produtos SET id_erp_muller=$2 WHERE id=$1', [p.id, achou.id_erp]); }
    }
    const mu = p.id_erp_muller ? await one('SELECT * FROM sede.muller_produtos WHERE id_erp=$1', [p.id_erp_muller]) : null;
    const neg = p.id_erp_muller ? await one(`SELECT preco_unitario FROM sede.precos_negociados WHERE id_erp=$1 AND (validade IS NULL OR validade >= current_date) ORDER BY criado_em DESC LIMIT 1`, [p.id_erp_muller]).catch(() => null) : null;
    // custo por unidade NOSSA: negociado > custo real do estoque (vem da NF) > tabela Müller
    const custoUn = Number(neg?.preco_unitario || p.custo_unit || mu?.preco_unitario || 0);
    // quantas unidades nossas vêm em cada caixa que a Müller vende (preço da caixa ÷ custo da unidade)
    let emb = Number(p.unidades_por_caixa || mu?.unidades_caixa || 1);
    if (mu?.preco_caixa > 0 && mu?.preco_unitario > 0 && custoUn > 0) {
      const mesmaUnidade = Math.abs(Number(mu.preco_unitario) / custoUn - 1) < 0.4; // a "unidade" da Müller é a nossa unidade
      if (mesmaUnidade && mu.unidades_caixa > 0) emb = Number(mu.unidades_caixa);
      else { const n = Math.round(Number(mu.preco_caixa) / custoUn); if (n >= 1) emb = n; } // a "unidade" da Müller é um display/kit
    }
    const tr = transito.get(p.id) || 0;
    const disponivel = p.saldo + tr;
    const ponto = media * (lead + seg); // pedir antes de chegar aqui (72h de entrega + segurança)
    const ult = await one(`SELECT criado_em, quantidade FROM sede.estoque_movimentos WHERE produto_id=$1 AND tipo='entrada_nf' ORDER BY criado_em DESC LIMIT 1`, [p.id]);
    const item = {
      produto_id: p.id, nome: p.nome, id_erp: p.id_erp_muller, saldo: p.saldo, transito: tr, media_dia: Math.round(media * 10) / 10,
      dias_estoque: Math.floor(Math.max(0, p.saldo) / media), embalagem: emb, label: mu?.label_unidade || (emb > 1 ? `CX c/${emb}` : 'UN'),
      ultima_compra: ult ? { em: ult.criado_em, unidades: ult.quantidade } : null,
      custo_un: custoUn, preco_negociado: !!neg,
      previsao_10d: Math.round(media * 10),
      margem: custoUn > 0 ? await margemDoProduto(p.id, custoUn, cfg).catch(() => null) : null,
    };
    if (disponivel > ponto) { out.push({ ...item, precisa: false }); continue; }
    const cobItem = Number(cfg.compras_cobertura_produto?.[p.id] ?? cob); // a Diretoria pode pedir menos dias para um item (ex.: preço novo)
    const alvo = media * (lead + cobItem) - disponivel; // cobre a entrega + os dias de cobertura (7)
    item.cobertura_dias = cobItem;
    const caixas = Math.max(1, Math.ceil(alvo / emb));
    out.push({ ...item, precisa: true, caixas, unidades: caixas * emb, valor: r2(caixas * emb * item.custo_un), sem_muller: !p.id_erp_muller });
  }
  // Itens vendidos sem estoque cadastrado, sem compra anterior e sem NF a entrar: sugere ≥50% do que vendeu (30 dias)
  const novos = await sugestoesSemEstoque(prods, abertas).catch((e) => { console.error('[compras] sem estoque:', e.message); return []; });
  out.push(...novos);
  return out.sort((a, b) => (b.precisa - a.precisa) || (a.dias_estoque - b.dias_estoque));
}

async function sugestoesSemEstoque(prods, abertas) {
  const peds = await many(`SELECT p.id, p.itens FROM sede.pedidos p
    WHERE p.emitido_em > now() - interval '30 days' AND coalesce(p.fase,'') NOT ILIKE 'cancel%' AND coalesce(p.status,'') NOT ILIKE '%cancel%'
      AND NOT EXISTS (SELECT 1 FROM sede.estoque_movimentos m WHERE m.origem=p.id AND m.tipo='saida_venda')`);
  const comEstoque = new Set(prods.map((p) => String(p.id_erp_muller || '')).filter(Boolean));
  const emCompra = new Set(abertas.flatMap((c) => (c.itens || []).map((i) => String(i.id_erp || ''))).filter(Boolean));
  const grupos = new Map(); const cache = new Map();
  for (const p of peds) for (const it of p.itens || []) {
    const titulo = `${it.titulo || ''} ${it.variacao || ''}`.trim();
    if (!cache.has(titulo)) cache.set(titulo, await custoMullerDoTitulo(titulo).catch(() => null));
    const m = cache.get(titulo); if (!m?.id_erp) continue;
    const id = String(m.id_erp);
    if (comEstoque.has(id) || emCompra.has(id)) continue;
    if (Number(m.confianca || 0) < 70) continue; // não tenho certeza de qual produto da Müller é
    const g = grupos.get(id) || { id_erp: id, vendidos: 0, titulos: new Set(), confianca: m.confianca };
    g.confianca = Math.min(g.confianca, m.confianca);
    g.vendidos += Number(it.quantidade || 1) * Number(m.unidades || 1); g.titulos.add(it.titulo); grupos.set(id, g);
  }
  const out = [];
  for (const g of grupos.values()) {
    // já comprou alguma vez (NF da Müller com esse código)? então não é item novo
    const nf = await one(`SELECT 1 FROM sede.nfes n, jsonb_array_elements(coalesce(n.itens,'[]'::jsonb)) i WHERE i->>'codigo' = $1 LIMIT 1`, [g.id_erp]).catch(() => null);
    if (nf) continue;
    const mp = await one('SELECT * FROM sede.muller_produtos WHERE id_erp=$1', [g.id_erp]);
    if (!mp || !(Number(mp.preco_caixa) > 0)) continue;
    const emb = Math.max(1, Number(mp.unidades_caixa || 1));
    const custoUn = r2(Number(mp.preco_caixa) / emb);
    const caixas = Math.max(1, Math.ceil(Math.ceil(g.vendidos * 0.5) / emb));
    out.push({ produto_id: null, nome: mp.nome, id_erp: g.id_erp, saldo: 0, transito: 0, media_dia: r2(g.vendidos / 30), dias_estoque: 0,
      embalagem: emb, label: mp.label_unidade || 'CX', ultima_compra: null, custo_un: custoUn, preco_negociado: false, previsao_10d: Math.round(g.vendidos / 3),
      margem: null, precisa: true, novo: true, vendidos_30d: g.vendidos, confianca: g.confianca, titulos: [...g.titulos].slice(0, 3),
      caixas, unidades: caixas * emb, valor: r2(caixas * emb * custoUn) });
  }
  return out;
}

// ---------------- Grupo: pedido de aprovação ----------------
function mensagemAbertura(c) {
  const alvos = (c.itens || []).filter((i) => i.preco_alvo);
  return `${saudacao()}, Michele! Tudo bem? Segue nosso pedido. Consegue fazer com prazo de 35 dias para pagamento?`
    + (alvos.length ? ` E conseguiria ${alvos.map((i) => `${i.nome.split(' ').slice(0, 4).join(' ')} a ${brl(i.preco_alvo)}/un`).join(', ')}?` : '');
}

function textoAprovacao(c) {
  const linhas = [`🛒 *Pedido de compra Müller #C${c.id} — preciso da aprovação*`, ''];
  c.itens.forEach((it, i) => {
    linhas.push(`*${i + 1}) ${it.nome}*`);
    linhas.push(`Estoque atual: ${it.saldo} un${it.transito ? ` (+${it.transito} a caminho)` : ''} · dá para ~${it.dias_estoque} dia(s)`);
    linhas.push(`Venda média: ${String(it.media_dia).replace('.', ',')} un/dia`);
    linhas.push(`Última compra: ${it.ultima_compra ? `${dataBR(it.ultima_compra.em)} · ${it.ultima_compra.unidades} un` : 'sem registro'}`);
    linhas.push(`Previsão de venda (10 dias): ~${it.previsao_10d ?? Math.round(it.media_dia * 10)} un`);
    linhas.push(it.margem ? `Margem: *${String(it.margem.pct).replace('.', ',')}%* · lucro de ${brl(it.margem.lucro_un)}/un (já tirando tarifa, frete e embalagem${it.margem.preco_atual ? `; com o preço novo de ${brl(it.margem.preco_atual)}` : ''}; últimas ${it.margem.vendas} vendas)` : 'Margem: sem vendas suficientes para calcular');
    if (it.cobertura_dias && it.cobertura_dias !== 7) linhas.push(`Comprando para ${it.cobertura_dias} dias (pedido da Diretoria)`);
    linhas.push(`Sugestão: *${it.caixas} ${it.embalagem > 1 ? `cx (c/${it.embalagem})` : 'un'} = ${it.unidades} un* · ${brl(it.custo_un)}/un · ${brl(it.valor)}`);
    if (it.preco_alvo) linhas.push(`🎯 Negociar com a Michele: ${brl(it.preco_alvo)}/un`);
    linhas.push('');
  });
  const prev = new Date(Date.now() + 72 * 3600e3);
  linhas.push(`💰 *Valor final do pedido: ${brl(c.total)}*`);
  const lucroPrev = c.itens.reduce((a, i) => a + (i.margem ? i.margem.lucro_un * i.unidades : 0), 0);
  if (lucroPrev) linhas.push(`📈 Lucro esperado vendendo tudo: ~${brl(lucroPrev)}`);
  linhas.push(`🚚 Previsão de entrega: ${dataBR(prev)} (Müller leva ~72h)`);
  linhas.push(`📅 Vou pedir prazo de 35 dias (se não der, 28).`);
  linhas.push('', `✉️ Mensagem que vou mandar para a Michele junto com o PDF:\n_${mensagemAbertura(c)}_`);
  linhas.push('', 'Para aprovar, responda: *ok, pode fazer o pedido*', 'Para mudar: diga o que ajustar (ex.: "diminui o Kinder Joy para 3 caixas", "tira o Pato", "adiciona 2 cx de Nutella", "negocia o Kinder a 5,10").');
  return linhas.join('\n');
}

export async function verificarCompras({ forcar = false } = {}) {
  const cfg = await getConfig();
  if (!cfg.compras_ativo && !forcar) return { pulado: 'desligado' };
  if (!cfg.whatsapp_grupo_id) return { pulado: 'sem grupo' };
  if (await one(`SELECT 1 FROM sede.compras WHERE status='aguardando_aprovacao'`)) return { pulado: 'já existe pedido aguardando aprovação' };
  const plano = await planejarCompras();
  const itens = plano.filter((p) => p.precisa && !p.sem_muller && p.custo_un > 0);
  if (!itens.length) return { ok: true, itens: 0 };
  const total = r2(itens.reduce((a, i) => a + i.valor, 0));
  const c = await one(`INSERT INTO sede.compras (itens, total) VALUES ($1,$2) RETURNING *`, [JSON.stringify(itens), total]);
  await postarAprovacao(c);
  await evento('compra', `Otávio pediu aprovação da compra #C${c.id} (${itens.length} itens, ${brl(total)})`, { agente: 'comprador', detalhe: { id: c.id } });
  return { ok: true, compra: c.id, itens: itens.length, total };
}

// PDF oficial: exportado pelo site da Müller (mesmo do botão "Exportar" do carrinho). Se a loja falhar, usa o nosso.
export async function pdfDoPedido(c) {
  try { const r = await exportarPedidoMuller(c.itens); return { pdf: r.pdf, total: Number(r.total.toFixed(2)), linhas: r.linhas, oficial: true }; /* mesmo arredondamento do PDF da loja */ }
  catch (e) { console.error('[compras] exportação Müller:', e.message); return { pdf: await pdfPedido(c), total: Number(c.total), linhas: c.itens.map((i) => ({ nome: i.nome, quantidade: i.caixas, label: i.label, subtotal: i.valor })), oficial: false }; }
}

// Grupo: imagem objetiva (estoque, venda, previsão, margem) + PDF da Müller. Aprova respondendo a uma dessas mensagens com "ok".
async function postarAprovacao(c, prefixo = '') {
  const cfg = await getConfig();
  const { pdf, total, linhas, oficial } = await pdfDoPedido(c);
  if (Math.abs(total - Number(c.total)) > 0.01) c = await one('UPDATE sede.compras SET total=$2 WHERE id=$1 RETURNING *', [c.id, total]);
  const lucro = c.itens.reduce((a, i) => a + (i.margem ? i.margem.lucro_un * i.unidades : 0), 0);
  const png = imagemCompra({ ...c, total, linhas, lucro: Math.round(lucro * 100) / 100, data_txt: new Date().toLocaleDateString('pt-BR', { timeZone: TZ, day: '2-digit', month: '2-digit' }) });
  const ids = [];
  const a = await enviarImagem(cfg.whatsapp_grupo_id, png, `${prefixo}🛒 *Pedido #C${c.id}* — para aprovar, *responda esta mensagem* com *ok*.\nPara mudar, é só escrever no grupo (ex.: "tira o Pato", "Joy só 1 caixa").`);
  if (a?.id) ids.push(a.id);
  await esperar(1500);
  const b = await enviarDocumento(cfg.whatsapp_grupo_id, pdf, `Pedido Muller C${c.id}.pdf`, oficial ? '' : '(PDF da Sede — a loja da Müller não respondeu)');
  if (b?.id) ids.push(b.id);
  await q('UPDATE sede.compras SET msgs_aprovacao=$2 WHERE id=$1', [c.id, ids]);
}

export async function reenviarAprovacao(id) {
  const c = await one(`SELECT * FROM sede.compras WHERE id=$1 AND status='aguardando_aprovacao'`, [id]);
  if (!c) return { erro: 'pedido não está aguardando aprovação' };
  await postarAprovacao(c); return { ok: true };
}

// ---------------- PDF do pedido ----------------
export function pdfPedido(c) {
  return new Promise((resolve) => {
    const doc = new PDFDocument({ size: 'A4', margin: 40 }); const partes = [];
    doc.on('data', (b) => partes.push(b)); doc.on('end', () => resolve(Buffer.concat(partes)));
    doc.fontSize(16).font('Helvetica-Bold').text(limparPDF(`Pedido de compra - Radar Ofertas`));
    doc.moveDown(0.2).fontSize(10).font('Helvetica').text(limparPDF(`Pedido #C${c.id} · ${new Date().toLocaleDateString('pt-BR', { timeZone: TZ })} · Fornecedor: Distribuidora Muller`));
    doc.moveDown(0.8);
    const col = [40, 95, 330, 400, 455, 505]; let y = doc.y;
    doc.font('Helvetica-Bold').fontSize(9);
    ['Código', 'Produto', 'Embalagem', 'Qtd', 'Unid.', 'Total'].forEach((t, i) => doc.text(t, col[i], y, { width: (col[i + 1] || 560) - col[i] - 4 }));
    y += 16; doc.moveTo(40, y - 4).lineTo(555, y - 4).stroke('#999');
    doc.font('Helvetica').fontSize(9);
    for (const it of c.itens) {
      const h = Math.max(14, doc.heightOfString(limparPDF(it.nome), { width: 230 }));
      doc.text(String(it.id_erp || '-'), col[0], y); doc.text(limparPDF(it.nome), col[1], y, { width: 230 });
      doc.text(limparPDF(it.embalagem > 1 ? `CX c/${it.embalagem}` : 'UN'), col[2], y); doc.text(String(it.caixas), col[3], y);
      doc.text(String(it.unidades), col[4], y); doc.text(limparPDF(brl(it.valor)), col[5], y);
      y += h + 6;
    }
    doc.moveTo(40, y).lineTo(555, y).stroke('#999');
    doc.font('Helvetica-Bold').fontSize(11).text(limparPDF(`Total estimado: ${brl(c.total)}`), 40, y + 10);
    doc.font('Helvetica').fontSize(9).text(limparPDF('Valores pela tabela atual da Muller (podem variar na nota). Condição solicitada: prazo de 35 dias.'), 40, y + 30);
    doc.end();
  });
}

// ---------------- Conversa com a Michele ----------------
async function registrar(id, quem, texto) {
  await q(`UPDATE sede.compras SET conversa = conversa || $2::jsonb, atualizado_em=now() WHERE id=$1`, [id, JSON.stringify([{ quem, texto: String(texto).slice(0, 2000), em: new Date().toISOString() }])]);
}
async function falarComMichele(c, texto, { pdf = null } = {}) {
  const cfg = await getConfig(); const jid = await jidDoNumero(cfg.compras_michele);
  await digitando(jid, true);
  await esperar(Math.min(12000, 2500 + texto.length * 45)); // tempo de digitar, como uma pessoa
  const r = pdf ? await enviarDocumento(jid, pdf, `Pedido_Radar_Ofertas_C${c.id}.pdf`, texto) : await enviarTexto(jid, texto);
  await digitando(jid, false);
  await marcarUltimaParaMichele(c.id, r?.id);
  await registrar(c.id, 'otavio', texto);
}
async function avisarGrupo(texto) {
  const cfg = await getConfig();
  if (cfg.whatsapp_grupo_id) await enviarTexto(cfg.whatsapp_grupo_id, texto).catch((e) => console.error('[comprador] grupo', e.message));
}

async function enviarPedidoMichele(c) {
  await q(`UPDATE sede.compras SET status='negociando', prazo_tentado=35, enviado_em=now() WHERE id=$1`, [c.id]);
  const { pdf, total } = await pdfDoPedido(c);
  if (Math.abs(total - Number(c.total)) > 0.001) c = await one('UPDATE sede.compras SET total=$2 WHERE id=$1 RETURNING *', [c.id, total]);
  await falarComMichele(c, mensagemAbertura(c), { pdf });
  await avisarGrupo(`📤 Pedido #C${c.id} enviado para a Michele (PDF). Pedi prazo de 35 dias — aviso assim que ela responder.`);
}

const PERSONA = `Você é o Otávio, comprador da Radar Ofertas (loja de Juan e Djow), conversando pelo WhatsApp com a Michele, vendedora da Distribuidora Müller.
Seja educado, cordial e objetivo, como um comprador experiente: frases curtas, português do Brasil, sem formalidade exagerada, no máximo 1 emoji ocasional.
Cumprimente conforme o horário ("${'{SAUDACAO}'}") só no começo de uma conversa nova. Se ela perguntar "tudo bem?", responda "Tudo bem, e você?". Agradeça quando ela ajudar.
NEGOCIAÇÃO DE PRAZO (regra fixa): peça sempre 35 dias. Se ela disser que não consegue 35, peça 28 dias. Se ela disser que não consegue nem 28, NÃO aceite nada — diga que vai confirmar com a diretoria e já retorna, e marque escalar=true.
Se ela aceitar 35 ou 28, confirme o pedido de forma simpática e pergunte (se ela não disse) a previsão de entrega.
Não cite quantidade de itens nem valor total do pedido nas mensagens (está no PDF), a não ser que ela pergunte.
Nunca mude quantidades, produtos ou valores por conta própria; se ela propuser troca/falta de produto, diga que vai confirmar e marque escalar=true.
PREÇO: se o pedido tiver "preço-alvo" em algum item, negocie esse preço com educação (ex.: "consegue fazer o X a R$ Y?"). Se ela não conseguir o preço-alvo, não insista mais de uma vez: marque escalar=true e diga que vai confirmar com a diretoria.
Nunca diga que é uma pessoa/humano. Se ela perguntar se está falando com um robô, IA, assistente ou com uma pessoa: NÃO responda nada (resposta vazia) e marque pergunta_robo=true — a Diretoria decide o que dizer.
Responda SOMENTE com um JSON: {"resposta": "texto para a Michele ou vazio se não precisa responder", "prazo_aceito": 35|28|null, "recusou_28": true|false, "escalar": true|false, "pergunta_robo": true|false, "previsao_entrega": "AAAA-MM-DD"|null, "avisar_grupo": "resumo curto para a diretoria ou vazio"}`;

let fila = new Map(); // compraId -> timer (junta mensagens seguidas da Michele)
async function aoMensagemMichele(ev) {
  const c = await one(`SELECT * FROM sede.compras WHERE status IN ('negociando','aguardando_diretoria','confirmado') ORDER BY id DESC LIMIT 1`);
  const texto = ev.texto || (ev.tipo !== 'texto' ? `[${ev.tipo}]` : '');
  if (!c) { await avisarGrupo(`💬 *Michele (Müller):* ${texto}\n_(sem pedido em aberto — não respondi)_`); return; }
  await registrar(c.id, 'michele', texto);
  await avisarGrupo(`💬 *Michele (Müller) · pedido #C${c.id}:* ${texto}`);
  clearTimeout(fila.get(c.id));
  // espera ~15–25s após a última mensagem dela antes de responder
  fila.set(c.id, setTimeout(() => responderMichele(c.id).catch((e) => console.error('[comprador] responder', e.message)), 15000 + Math.random() * 10000));
}

async function responderMichele(id) {
  fila.delete(id);
  const c = await one('SELECT * FROM sede.compras WHERE id=$1', [id]);
  if (!c || c.status === 'aguardando_diretoria') return; // esperando Juan/Djow decidirem
  const cfg = await getConfig();
  const hist = (c.conversa || []).slice(-20).map((m) => `${m.quem === 'michele' ? 'Michele' : 'Otávio'}: ${m.texto}`).join('\n');
  const ctx = `Pedido #C${c.id}: ${c.itens.map((i) => `${i.caixas} cx ${i.nome} (tabela ${brl(i.custo_un)}/un${i.preco_alvo ? `, PREÇO-ALVO ${brl(i.preco_alvo)}/un` : ''})`).join('; ')} · total ${brl(c.total)}.\nSituação: ${c.status}${c.prazo_acordado ? `, prazo já acordado ${c.prazo_acordado} dias` : `, prazo pedido agora: ${c.prazo_tentado || 35} dias`}.\nConversa até agora:\n${hist}`;
  const ia = await cliente();
  const r = await ia.messages.create({ model: cfg.modelo_chat || 'claude-opus-5-5', max_tokens: 800,
    system: PERSONA.replace('{SAUDACAO}', saudacao()), messages: [{ role: 'user', content: ctx }] });
  const bruto = (r.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
  let d; try { d = JSON.parse(bruto.slice(bruto.indexOf('{'), bruto.lastIndexOf('}') + 1)); } catch { d = { resposta: '', escalar: true, avisar_grupo: 'Não entendi a última mensagem da Michele — podem olhar?' }; }
  if (d.pergunta_robo) {
    await q(`UPDATE sede.compras SET status='aguardando_diretoria' WHERE id=$1`, [c.id]);
    const ult = (c.conversa || []).filter((m) => m.quem === 'michele').slice(-1)[0]?.texto || '';
    await avisarGrupo(`🤖❓ *Pedido #C${c.id}:* a Michele perguntou se está falando com um robô: "${ult}"\nNão respondi. Digam o que responder com *manda assim: (texto)*, ou respondam vocês direto para ela.`);
    return;
  }
  if (d.prazo_aceito === 35 || d.prazo_aceito === 28) {
    const prev = d.previsao_entrega ? new Date(`${d.previsao_entrega}T18:00:00-03:00`) : new Date(Date.now() + 72 * 3600e3);
    await q(`UPDATE sede.compras SET status='confirmado', prazo_acordado=$2, confirmado_em=now(), previsao_entrega=$3 WHERE id=$1`, [c.id, d.prazo_aceito, prev]);
    await avisarGrupo(`✅ *Pedido #C${c.id} alinhado com a Michele:* prazo de ${d.prazo_aceito} dias · ${brl(c.total)} · entrega prevista ${dataBR(prev)}.`);
    await evento('compra', `Compra #C${c.id} confirmada com a Müller — prazo ${d.prazo_aceito} dias`, { agente: 'comprador', detalhe: { id: c.id } });
  } else if (d.recusou_28 || d.escalar) {
    await q(`UPDATE sede.compras SET status='aguardando_diretoria' WHERE id=$1`, [c.id]);
    await avisarGrupo(`⚠️ *Pedido #C${c.id} — preciso de vocês:* ${d.avisar_grupo || 'a Michele não conseguiu o prazo de 28 dias.'}\nRespondam aqui com, por exemplo, *ok, pode fechar com 21 dias* ou *cancelar o pedido #C${c.id}*.`);
  } else if (!c.prazo_acordado && /28/.test(d.resposta || '')) {
    await q(`UPDATE sede.compras SET prazo_tentado=28 WHERE id=$1`, [c.id]);
  }
  if (d.avisar_grupo && !(d.recusou_28 || d.escalar)) await avisarGrupo(`ℹ️ Pedido #C${c.id}: ${d.avisar_grupo}`);
  if (d.resposta && d.resposta.trim()) await enviarOuValidar(c, d.resposta.trim());
}

// Enquanto a Diretoria quiser validar, toda mensagem para a Michele passa antes pelo grupo
async function enviarOuValidar(c, texto) {
  const cfg = await getConfig();
  if (cfg.compras_validar_mensagens === false) return falarComMichele(c, texto);
  await q('UPDATE sede.compras SET rascunho=$2 WHERE id=$1', [c.id, JSON.stringify({ texto, em: new Date().toISOString() })]);
  await avisarGrupo(`✉️ *Pedido #C${c.id} — resposta para a Michele (aguardando vocês):*\n_${texto}_\n\nPara enviar: *ok, pode mandar* · para mudar: *manda assim: (texto)*`);
}

// ---------------- Ajustes pedidos pela Diretoria no grupo ----------------
async function ajustarPedido(c, ev) {
  const cfg = await getConfig();
  const lista = c.itens.map((i, k) => `${k}: ${i.nome} — ${i.caixas} cx de ${i.embalagem} un (${i.unidades} un) a ${brl(i.custo_un)}/un${i.preco_alvo ? `, preço-alvo ${brl(i.preco_alvo)}` : ''}`).join('\n');
  const ia = await cliente();
  const r = await ia.messages.create({ model: cfg.modelo_chat || 'claude-opus-5-5', max_tokens: 700,
    system: `Você é o Otávio, comprador. A Diretoria (Juan/Djow) mandou uma mensagem no grupo sobre o pedido de compra abaixo, que ainda NÃO foi aprovado. Entenda se ela pede ajuste e devolva SOMENTE JSON:
{"ajuste": true|false, "mudancas": [{"acao": "quantidade", "item": n, "caixas": n} | {"acao": "somar", "item": n, "caixas": n (pode ser negativo)} | {"acao": "remover", "item": n} | {"acao": "adicionar", "busca": "nome do produto na Müller", "caixas": n} | {"acao": "preco_alvo", "item": n, "preco_un": numero}], "resumo": "o que entendeu, curto"}
Quantidades são em CAIXAS/displays/conjuntos da Müller (cx, display, DS, CJ, fardo = mesma coisa: a embalagem da Müller), a não ser que falem "unidades" (aí converta dividindo pela embalagem e arredonde para cima). "Kit com 3" = 3 unidades. Aceite português informal e com erros de digitação (ex.: "joy cooque só 2 display" = Kinder Joy, quantidade 2). Se a mensagem não for sobre o pedido (conversa normal), ajuste=false.`,
    messages: [{ role: 'user', content: `Pedido #C${c.id}:\n${lista}\n\nMensagem: "${ev.texto}"` }] });
  const bruto = (r.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
  let d; try { d = JSON.parse(bruto.slice(bruto.indexOf('{'), bruto.lastIndexOf('}') + 1)); } catch { console.log('[compras] ajuste: resposta inválida', bruto.slice(0, 300)); return; }
  console.log('[compras] ajuste:', JSON.stringify(d));
  if (!d.ajuste || !Array.isArray(d.mudancas) || !d.mudancas.length) return;
  let itens = c.itens.map((i) => ({ ...i })); const remover = new Set(); const avisos = [];
  for (const mu of d.mudancas) {
    const it = itens[mu.item];
    if (mu.acao === 'quantidade' && it) it.caixas = Math.max(0, Math.round(mu.caixas));
    if (mu.acao === 'somar' && it) it.caixas = Math.max(0, it.caixas + Math.round(mu.caixas));
    if (mu.acao === 'remover' && it) remover.add(mu.item);
    if (mu.acao === 'preco_alvo' && it && mu.preco_un > 0) it.preco_alvo = r2(mu.preco_un);
    if (mu.acao === 'adicionar' && mu.busca) {
      const achados = await buscarProdutosMuller({ termo: mu.busca, limite: 5 }).catch(() => []);
      const pm = (achados || []).find((x) => Number(x.preco_unitario) > 0);
      if (!pm) { avisos.push(`não achei "${mu.busca}" com preço na Müller`); continue; }
      const emb = Number(pm.unidades_caixa || 1);
      itens.push({ produto_id: null, nome: pm.nome, id_erp: pm.id_erp, saldo: 0, transito: 0, media_dia: 0, dias_estoque: 0, embalagem: emb, label: `CX c/${emb}`,
        ultima_compra: null, custo_un: Number(pm.preco_unitario), precisa: true, caixas: Math.max(1, Math.round(mu.caixas || 1)), adicionado: true });
    }
  }
  itens = itens.filter((i, k) => !remover.has(k) && i.caixas > 0).map((i) => ({ ...i, unidades: i.caixas * i.embalagem, valor: r2(i.caixas * i.embalagem * i.custo_un) }));
  if (!itens.length) {
    await q(`UPDATE sede.compras SET status='cancelado', observacao='zerado pela Diretoria' WHERE id=$1`, [c.id]);
    await avisarGrupo(`🛑 Pedido #C${c.id} ficou sem itens — cancelei.`); return;
  }
  const total = r2(itens.reduce((a, i) => a + i.valor, 0));
  const novo = await one('UPDATE sede.compras SET itens=$2, total=$3, atualizado_em=now() WHERE id=$1 RETURNING *', [c.id, JSON.stringify(itens), total]);
  await postarAprovacao(novo, `✏️ Ajustei: ${d.resumo || 'pedido atualizado'}${avisos.length ? ` (${avisos.join('; ')})` : ''}\n\n`);
}

// ---------------- Grupo: aprovações e decisões da Diretoria ----------------
const normal = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
export async function ehDiretoria(ev) {
  const cfg = await getConfig();
  const aprov = (cfg.compras_aprovadores || []).map(soNum).filter(Boolean);
  if (ev.porSede) return false; // mensagem que a própria Sede mandou
  if (ev.deMim) return true; // o número da Sede é o do Juan: o que ele digita no celular vale
  if (!aprov.length) return true; // sem lista: qualquer integrante do grupo (Juan/Djow) aprova
  return (ev.fones || []).some((f) => aprov.some((a) => mesmoNumero(f, a)));
}
export async function aoMensagemGrupo(ev) {
  const t = normal(ev.texto);
  console.log('[compras] grupo:', JSON.stringify({ texto: ev.texto, deMim: ev.deMim, fones: ev.fones, citado: ev.citado }));
  if (!t || !(await ehDiretoria(ev))) return;
  // aprovação: só vale respondendo (citando) a imagem ou o PDF do pedido com "ok"
  const citada = ev.citado ? await one(`SELECT * FROM sede.compras WHERE status='aguardando_aprovacao' AND $1 = ANY(msgs_aprovacao)`, [ev.citado]) : null;
  if (!citada && /\bok\b.*pode fazer o pedido/.test(t) && await one(`SELECT 1 FROM sede.compras WHERE status='aguardando_aprovacao'`)) {
    await avisarGrupo('Para aprovar, *responda a mensagem do pedido* (a imagem ou o PDF) com *ok*.');
    return;
  }
  if (citada && /\b(ok|okay|aprovad[oa]|pode fazer|pode pedir|manda)\b/.test(t) && !/\bnao\b|\bnão\b/.test(t)) {
    const c = citada;
    await q(`UPDATE sede.compras SET status='aprovado', aprovado_por=$2, aprovado_em=now() WHERE id=$1`, [c.id, ev.nome || ev.fones?.[0] || 'Diretoria']);
    await evento('compra', `Compra #C${c.id} aprovada por ${ev.nome || 'Diretoria'}`, { agente: 'comprador' });
    const cfg = await getConfig();
    if (!cfg.compras_michele) { await avisarGrupo(`👍 Pedido #C${c.id} aprovado. Falta cadastrar o número da Michele na Sede (Conexões → WhatsApp → Compras) para eu mandar.`); return; }
    await esperar(3000);
    await enviarPedidoMichele(c);
    return;
  }
  // mensagem para a Michele validada pela Diretoria
  const ativo = await one(`SELECT * FROM sede.compras WHERE status IN ('negociando','aguardando_diretoria','confirmado') ORDER BY id DESC LIMIT 1`);
  if (ativo && /\bok\b.*pode mandar/.test(t) && ativo.rascunho?.texto) {
    await q('UPDATE sede.compras SET rascunho=NULL WHERE id=$1', [ativo.id]);
    await falarComMichele(ativo, ativo.rascunho.texto);
    await avisarGrupo(`📨 Enviado para a Michele (pedido #C${ativo.id}).`);
    return;
  }
  const ma = String(ev.texto || '').match(/manda assim\s*:\s*([\s\S]+)/i);
  if (ativo && ma) {
    await q(`UPDATE sede.compras SET rascunho=NULL, status=CASE WHEN status='aguardando_diretoria' THEN 'negociando' ELSE status END WHERE id=$1`, [ativo.id]);
    await falarComMichele(ativo, ma[1].trim());
    await avisarGrupo(`📨 Enviado para a Michele (pedido #C${ativo.id}).`);
    return;
  }
  // ajustes na sugestão antes da aprovação (quantidade, tirar, adicionar, preço-alvo)
  const pend = await one(`SELECT * FROM sede.compras WHERE status='aguardando_aprovacao' ORDER BY id DESC LIMIT 1`);
  if (pend) return ajustarPedido(pend, ev);
  const c = await one(`SELECT * FROM sede.compras WHERE status='aguardando_diretoria' ORDER BY id DESC LIMIT 1`);
  if (!c) return;
  const m = t.match(/fechar com (\d{1,3}) dias/);
  if (m) {
    const dias = Number(m[1]);
    await q(`UPDATE sede.compras SET status='negociando', prazo_tentado=$2 WHERE id=$1`, [c.id, dias]);
    await esperar(15000 + Math.random() * 8000);
    await falarComMichele(c, `Michele, falei aqui com a diretoria: pode ser com ${dias} dias então. Pode seguir com o pedido, por favor.`);
    return;
  }
  if (/cancel/.test(t)) {
    await q(`UPDATE sede.compras SET status='cancelado' WHERE id=$1`, [c.id]);
    await esperar(15000 + Math.random() * 8000);
    await falarComMichele(c, 'Michele, conversei aqui e vamos segurar esse pedido por enquanto. Obrigado pela atenção!');
    await avisarGrupo(`🛑 Pedido #C${c.id} cancelado e avisei a Michele.`);
  }
}

// Juan escreveu direto para a Michele: o Otávio para de responder nesse pedido e deixa com ele
async function assumidoPeloJuan(ev) {
  const c = await one(`SELECT * FROM sede.compras WHERE status IN ('negociando','aguardando_diretoria','confirmado') ORDER BY id DESC LIMIT 1`);
  if (!c) return;
  await registrar(c.id, 'juan', ev.texto || `[${ev.tipo}]`);
  clearTimeout(fila.get(c.id)); fila.delete(c.id);
  if (c.status === 'negociando') await q(`UPDATE sede.compras SET status='aguardando_diretoria', observacao='Juan assumiu a conversa' WHERE id=$1`, [c.id]);
}

// Última mensagem nossa para a Michele (para saber se ela visualizou) e quando ela respondeu
async function marcarUltimaParaMichele(compraId, msgId) {
  if (!msgId) return;
  await q('UPDATE sede.compras SET michele_ultima=$2 WHERE id=$1', [compraId, JSON.stringify({ id: msgId, em: new Date().toISOString(), lida: false })]);
}

const dentro = (hm, de, ate) => hm >= de && hm <= ate;
// Toque na Michele antes do faturamento (9h30): 8h50 "Bom dia" se nem abriu; 9h "Deu certo o pedido?" se visualizou e não confirmou
export async function cutucarMichele() {
  const cfg = await getConfig();
  if (!cfg.compras_ativo || statusWhatsApp().status !== 'conectado') return;
  const agora = new Date();
  const dow = new Date(agora.toLocaleString('en-US', { timeZone: TZ })).getDay();
  if (dow === 0 || dow === 6) return; // faturamento só em dia útil
  const hm = agora.toLocaleTimeString('pt-BR', { timeZone: TZ, hour: '2-digit', minute: '2-digit' });
  if (!dentro(hm, '08:50', '09:25')) return;
  const dia = agora.toLocaleDateString('en-CA', { timeZone: TZ });
  const c = await one(`SELECT * FROM sede.compras WHERE status='negociando' AND michele_ultima IS NOT NULL ORDER BY id DESC LIMIT 1`);
  if (!c) return;
  const ult = c.michele_ultima;
  if (c.michele_resp_em && new Date(c.michele_resp_em) > new Date(ult.em)) return; // ela já respondeu depois da nossa última mensagem
  const feitas = c.cutucadas || {};
  let texto = null; let chave = null;
  if (dentro(hm, '08:50', '08:59') && !ult.lida && !feitas[`${dia}:bomdia`]) { texto = 'Bom dia'; chave = `${dia}:bomdia`; }
  else if (dentro(hm, '09:00', '09:25') && ult.lida && !feitas[`${dia}:deucerto`]) { texto = 'Deu certo o pedido?'; chave = `${dia}:deucerto`; }
  if (!texto) return;
  await q(`UPDATE sede.compras SET cutucadas = cutucadas || $2::jsonb WHERE id=$1`, [c.id, JSON.stringify({ [chave]: new Date().toISOString() })]);
  await falarComMichele(c, texto);
  await avisarGrupo(`👋 Pedido #C${c.id}: a Michele ${texto === 'Bom dia' ? 'ainda não abriu a mensagem' : 'visualizou e não confirmou'} — mandei "${texto}" para lembrar antes do faturamento (9h30).`);
}

export function iniciarComprador() {
  quandoStatus(async ({ id, status }) => {
    if (status < 4) return; // 4 = lida
    await q(`UPDATE sede.compras SET michele_ultima = jsonb_set(michele_ultima, '{lida}', 'true') WHERE michele_ultima->>'id' = $1`, [id]).catch(() => {});
  });
  quandoReceber(async (ev) => {
    const cfg = await getConfig();
    if (!cfg.compras_ativo) return;
    if (ev.porSede) return;
    if (cfg.whatsapp_grupo_id && ev.jid === cfg.whatsapp_grupo_id) { if (ev.mencionaSede) return; return aoMensagemGrupo(ev); } // @Sede = pergunta para a Central (grupoChat.js)
    const mic = soNum(cfg.compras_michele);
    if (mic && !ev.jid.endsWith('@g.us') && (ev.fones || []).some((f) => mesmoNumero(f, mic))) {
      const atual = await one(`SELECT id FROM sede.compras WHERE status IN ('negociando','aguardando_diretoria','confirmado') ORDER BY id DESC LIMIT 1`);
      if (ev.deMim) { if (atual) await marcarUltimaParaMichele(atual.id, ev.id); return assumidoPeloJuan(ev); } // Juan respondeu ela pelo celular
      if (atual) await q('UPDATE sede.compras SET michele_resp_em=now() WHERE id=$1', [atual.id]);
      return aoMensagemMichele(ev);
    }
  });
}

// ---------------- Entrega: NF da Müller em até 72h ----------------
export async function acompanharEntregas() {
  const cfg = await getConfig();
  if (!cfg.compras_ativo) return;
  const abertas = await many(`SELECT * FROM sede.compras WHERE status='confirmado'`);
  for (const c of abertas) {
    const nf = await one(`SELECT id, numero FROM sede.nfes WHERE emitente_nome ILIKE '%muller%' AND recebida_em >= $1 ORDER BY recebida_em LIMIT 1`, [c.confirmado_em]);
    if (nf) {
      await q(`UPDATE sede.compras SET status='entregue', entregue_em=now(), nf_id=$2 WHERE id=$1`, [c.id, nf.id]);
      await avisarGrupo(`📦 A NF ${nf.numero} da Müller chegou — pedido #C${c.id} entregue/faturado. Confiram na doca.`);
      continue;
    }
    const venceu = Date.now() - new Date(c.confirmado_em) > 72 * 3600e3;
    const jaCobrou = c.cobrado_em && Date.now() - new Date(c.cobrado_em) < 24 * 3600e3;
    const h = horaSP();
    if (venceu && !jaCobrou && h >= 8 && h <= 18 && statusWhatsApp().status === 'conectado' && cfg.compras_michele) {
      await q('UPDATE sede.compras SET cobrado_em=now() WHERE id=$1', [c.id]);
      await avisarGrupo(`⏰ Pedido #C${c.id}: passaram 72h e a NF da Müller não chegou.`);
      await enviarOuValidar(c, `${saudacao()}, Michele! Tudo bem? O pedido que fechamos dia ${dataBR(c.confirmado_em)} ainda não chegou por aqui. Tem uma previsão de entrega?`);
    }
  }
}

export async function rotinaComprador() {
  const cfg = await getConfig();
  if (!cfg.compras_ativo) return;
  const h = `${String(horaSP()).padStart(2, '0')}:00`;
  const dia = new Date().toLocaleDateString('en-CA', { timeZone: TZ });
  const horarios = cfg.compras_horarios || ['09:30', '15:30'];
  const slot = horarios.find((x) => x.slice(0, 2) === h.slice(0, 2));
  if (slot && cfg.compras_ultimo_slot !== `${dia} ${slot}` && statusWhatsApp().status === 'conectado') {
    await setConfig({ compras_ultimo_slot: `${dia} ${slot}` });
    await verificarCompras().catch((e) => console.error('[comprador]', e.message));
  }
  await cutucarMichele().catch((e) => console.error('[comprador] cutucar', e.message));
  await acompanharEntregas().catch((e) => console.error('[comprador] entregas', e.message));
}
