// Coletor automático da Sede dos Agentes.
// A cada poucos minutos pergunta à Sede quais produtos do catálogo do Mercado Livre precisam de preço,
// abre a página do produto (como você abriria no navegador) e devolve à Sede o preço do anúncio
// ganhador e das outras ofertas. Não compra, não clica, não altera nada no Mercado Livre.
const SEDE = '__SEDE__';
const CHAVE = '__CHAVE__';
const POR_RODADA = 4;

const agendar = () => { chrome.alarms.create('coletar', { periodInMinutes: 5 }); chrome.alarms.create('shopee', { periodInMinutes: 3 }); };
chrome.runtime.onInstalled.addListener(() => { agendar(); coletar(); shopee(); });
chrome.runtime.onStartup.addListener(() => { agendar(); coletar(); shopee(); });
chrome.alarms.onAlarm.addListener((a) => { if (a.name === 'coletar') coletar(); if (a.name === 'shopee') shopee(); });

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
let rodando = false;

async function coletar() {
  if (rodando) return; rodando = true;
  try {
    const fila = await fetch(`${SEDE}/api/coletor/fila?n=${POR_RODADA}`, { headers: { 'x-sede-chave': CHAVE } }).then((r) => r.json()).catch(() => null);
    for (const it of fila?.itens || []) {
      try {
        const url = `https://www.mercadolivre.com.br/p/${it.catalogo}`;
        const h1 = await fetch(url, { credentials: 'include' }).then((r) => r.text());
        if (/account-verification|suspicious-traffic|captcha/i.test(h1.slice(0, 20000))) { await avisar({ erro: 'O Mercado Livre pediu verificação. Abra mercadolivre.com.br no Chrome e faça a verificação.' }); break; }
        const ganhador = [...h1.matchAll(/"offers":\{[^}]*?"price":\s*([\d.]+)/g)].map((m) => Number(m[1])).find((x) => x > 0) || null;
        const titulo = ((h1.match(/<title>([^<]+)/) || [])[1] || '').replace(/\s*\|.*$/, '').trim();
        // vendidos: o ML mostra faixas (ex.: "+500 vendidos", "+2mil vendidos"); aceita também o número cru do JSON da página
        let vendidos = null; let vendidosTxt = null;
        const mv = h1.match(/\+?\s*(\d[\d.]*)\s*(mil|milh[ãa]o|milh[õo]es)?\s*vendidos/i);
        if (mv) { vendidosTxt = mv[0].replace(/\s+/g, ' ').trim(); vendidos = Number(mv[1].replace(/\./g, '')) * (/mil$/i.test(mv[2] || '') ? 1000 : /milh/i.test(mv[2] || '') ? 1000000 : 1); }
        else { const mj = h1.match(/"sold_quantity"\s*:\s*(\d+)/); if (mj) { vendidos = Number(mj[1]); vendidosTxt = String(vendidos); } }
        // condições do melhor preço (melhor esforço — o ML muda o HTML; campo fica vazio se não achar)
        const txt = h1.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
        const img = (h1.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)/i) || h1.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image/i) || [])[1] || null;
        const cond = [];
        if (/Full\b/.test(txt)) cond.push('Full');
        if (/(Chegar[áa] gr[áa]tis|Frete gr[áa]tis)/i.test(txt)) cond.push('Frete grátis');
        const pc = txt.match(/(\d{1,2})x\s*(?:de\s*)?R\$\s*[\d.,]+\s*(sem juros)?/i); if (pc) cond.push(`${pc[1]}x${pc[2] ? ' sem juros' : ''}`);
        const vd = txt.match(/Vendido por\s+([^.|·]{2,40}?)(?:\s{2,}|\s+(?:MercadoL|Loja|Ver|\d)|$)/i); if (vd) cond.push(`Vendedor: ${vd[1].trim()}`);
        const nv = (txt.match(/(\d+)\s*(?:op[çc][õo]es de compra|ofertas?|vendedores)/i) || [])[1];
        await esperar(1500 + Math.random() * 2000);
        const h2 = await fetch(`${url}/s`, { credentials: 'include' }).then((r) => r.text()).catch(() => '');
        let outros = [...h2.matchAll(/"price":\s*([\d.]+)/g)].map((m) => Number(m[1])).filter((x) => x > 0);
        if (ganhador) outros = outros.filter((p) => p >= ganhador * 0.4 && p <= ganhador * 3);
        const ofertas = [];
        if (ganhador) ofertas.push({ preco: ganhador, ganhador: true });
        for (const p of [...new Set(outros)].slice(0, 40)) ofertas.push({ preco: p });
        await fetch(`${SEDE}/api/coletor/precos`, {
          method: 'POST', headers: { 'content-type': 'application/json', 'x-sede-chave': CHAVE },
          body: JSON.stringify({ catalogo: it.catalogo, titulo, url, ofertas, vendidos, vendidos_txt: vendidosTxt, condicoes: cond.join(' · '), imagem: img, vendedores: nv ? Number(nv) : null }),
        });
      } catch (e) { /* tenta o próximo */ }
      await esperar(4000 + Math.random() * 4000);
    }
  } finally { rodando = false; }
}
async function avisar(corpo) {
  await fetch(`${SEDE}/api/coletor/precos`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-sede-chave': CHAVE }, body: JSON.stringify(corpo) }).catch(() => {});
}

// ---------------- Shopee: pedidos da Central do Vendedor ----------------
// Lê os pedidos recentes (lista, detalhe e receita: comissão, taxa de serviço, frete) usando a sua sessão
// já logada em seller.shopee.com.br e manda só o necessário para a Sede (sem endereço, CPF ou telefone).
// Não altera nada na Shopee.
async function lerPedidosShopee(jaVistos) {
  const api = async (caminho, corpo) => {
    const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), 20000);
    const r = await fetch(`https://seller.shopee.com.br${caminho}`, corpo
      ? { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corpo), signal: ctl.signal }
      : { credentials: 'include', signal: ctl.signal }).finally(() => clearTimeout(tm));
    const t = await r.text();
    let j; try { j = JSON.parse(t); } catch { throw new Error(`resposta inválida (${r.status})`); }
    if (j.code !== 0 && j.error) throw new Error(`erro ${j.error}${j.error_msg ? ' ' + j.error_msg : ''}`);
    return j.data;
  };
  const ix = await api('/api/v3/order/search_order_list_index', { order_list_tab: 100, entity_type: 1, pagination: { from_page_number: 1, page_number: 1, page_size: 40 }, filter: { fulfillment_type: 0, is_drop_off: 0, fulfillment_source: 0, action_filter: 0 }, sort: { sort_type: 3, ascending: false } });
  if (!ix || !Array.isArray(ix.index_list)) throw new Error('sessão da Shopee expirada — entre em seller.shopee.com.br');
  const pedidos = [];
  for (const o of ix.index_list) {
    const d = await api(`/api/v3/order/get_one_order?order_id=${o.order_id}`);
    if (!d) continue;
    const chave = `${d.order_sn}:${d.status}:${d.logistics_status}`;
    if (jaVistos[d.order_sn] === chave) continue; // nada mudou desde a última leitura
    let receita = null; let pagoEm = null;
    try {
      const inc = await api('/api/v4/accounting/pc/seller_income/income_detail/get_order_income_components', { order_id: o.order_id, components: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20] });
      const campos = {};
      const varre = (lista) => (lista || []).forEach((x) => { campos[x.field_name] = Number(x.amount) / 1e5; varre(x.sub_breakdown); });
      varre(inc?.seller_income_breakdown?.breakdown);
      receita = campos;
      const pg = (inc?.tracking_info_list || []).filter((t) => t.new_status === 2).map((t) => t.ctime).sort()[0];
      pagoEm = pg || null;
    } catch { /* receita fica para a próxima leitura */ }
    pedidos.push({
      order_id: String(o.order_id), order_sn: d.order_sn, status: d.status, logistics_status: d.logistics_status,
      status_texto: d.status_info?.status || null, criado_em: d.create_time, pago_em: pagoEm, despachar_ate: d.ship_by_date || null,
      transportadora: d.fulfillment_carrier_name || d.actual_carrier || null, total_pago: Number(d.total_price || 0),
      comprador: d.buyer_user?.user_name || null, chave,
      itens: (d.order_items || []).map((i) => ({ titulo: i.product?.name || '', item_id: String(i.item_id || i.product?.item_id || ''), variacao: i.item_model?.name || null, model_id: String(i.model_id || ''), sku: i.item_model?.sku || i.product?.sku || null, quantidade: Number(i.amount || 1), preco_unitario: Number(i.order_price || 0) })),
      receita,
    });
    await new Promise((r) => setTimeout(r, 400 + Math.random() * 400));
  }
  return pedidos;
}

let shopeeRodando = false;
// Lê dentro de uma aba da Central do Vendedor (mesma sessão do site — o jeito que a Shopee aceita).
// Se não houver aba aberta, abre uma em segundo plano e fecha no fim.
async function shopee() {
  if (shopeeRodando) return; shopeeRodando = true;
  let criada = null;
  try {
    const { vistos = {} } = await chrome.storage.local.get('vistos').catch(() => ({}));
    let [aba] = await chrome.tabs.query({ url: 'https://seller.shopee.com.br/*' });
    if (!aba) {
      criada = await chrome.tabs.create({ url: 'https://seller.shopee.com.br/portal/sale/order', active: false, pinned: true });
      aba = criada;
      for (let k = 0; k < 40; k++) { await esperar(1000); const t = await chrome.tabs.get(aba.id).catch(() => null); if (t?.status === 'complete') break; }
      await esperar(2500);
      const t = await chrome.tabs.get(aba.id).catch(() => null);
      if (!t || !/seller\.shopee\.com\.br\/portal/.test(t.url || '')) { await avisarShopee({ erro: 'A Central do Vendedor da Shopee pediu login — entre em seller.shopee.com.br no Chrome.' }); return; }
    }
    const exec = chrome.scripting.executeScript({ target: { tabId: aba.id }, world: 'MAIN', func: lerPedidosShopee, args: [vistos] });
    const [res] = await Promise.race([exec, esperar(170000).then(() => { throw new Error('a leitura da Shopee demorou demais'); })]);
    const pedidos = res?.result;
    if (!Array.isArray(pedidos)) { await avisarShopee({ erro: 'Não consegui ler os pedidos — entre de novo em seller.shopee.com.br.' }); return; }
    const r = await fetch(`${SEDE}/api/coletor/shopee`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-sede-chave': CHAVE }, body: JSON.stringify({ pedidos, modo: criada ? 'aba-auto' : 'aba' }) });
    if (r.ok) {
      for (const p of pedidos) if (p.receita) vistos[p.order_sn] = p.chave;
      await chrome.storage.local.set({ vistos });
    }
    if (Date.now() - ultimoEstoque > 9 * 60000) await shopeeEstoque(aba.id).catch(() => {}); // estoque dos anúncios = estoque físico
  } catch (e) { await avisarShopee({ erro: String(e.message || e).slice(0, 150) }); } finally {
    if (criada) await chrome.tabs.remove(criada.id).catch(() => {});
    shopeeRodando = false;
  }
}
async function avisarShopee(corpo) {
  await fetch(`${SEDE}/api/coletor/shopee`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-sede-chave': CHAVE }, body: JSON.stringify(corpo) }).catch(() => {});
}

// ---------------- Shopee: estoque dos anúncios = estoque físico da Sede ----------------
// Lê os anúncios (variações e estoque), pergunta à Sede quanto cada variação deve ter e ajusta (0 = esgotado; volta quando entra NF).
async function lerAnunciosShopee() {
  const ref = performance.getEntriesByType('resource').map((e) => e.name).find((u) => /[?&]SPC_CDS=/.test(u));
  const qs = ref ? new URL(ref).searchParams : null;
  const cds = qs ? ['SPC_CDS', 'SPC_CDS_VER'].filter((k) => qs.get(k)).map((k) => `${k}=${encodeURIComponent(qs.get(k))}`).join('&') : '';
  const out = [];
  for (let pg = 1; pg <= 20; pg++) {
    const j = await fetch(`/api/v3/opt/mpsku/list/v2/get_product_list?${cds}&page_number=${pg}&page_size=48&list_type=all&need_ads=false`, { credentials: 'include' }).then((r) => r.json());
    if (j.code !== 0) throw new Error(`lista de produtos: ${j.msg || j.code}`);
    const L = j.data?.products || [];
    for (const p of L) out.push({ id: p.id, name: p.name, status: p.status, models: (p.model_list || []).map((m) => ({ id: m.id, name: m.name || '', stock: Number(m.stock_detail?.total_seller_stock ?? 0) })) });
    if (L.length < 48) break;
  }
  return out;
}
async function ajustarEstoqueShopee(lista) {
  const porProduto = new Map();
  for (const x of lista) { if (!porProduto.has(x.product_id)) porProduto.set(x.product_id, []); porProduto.get(x.product_id).push(x); }
  const feitos = [];
  for (const [pid, ms] of porProduto) {
    try {
      const r = await fetch('/api/v3/product/update_product_info_for_quick_edit', { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ product_id: Number(pid), is_draft: false, product_info: { model_list: ms.map((m) => ({ id: Number(m.model_id), stock_setting_list: [{ sellable_stock: m.estoque }] })) } }) }).then((x) => x.json());
      for (const m of ms) feitos.push({ ...m, ok: r.code === 0, erro: r.code === 0 ? null : (r.user_message || r.msg || String(r.code)) });
    } catch (e) { for (const m of ms) feitos.push({ ...m, ok: false, erro: String(e.message || e) }); }
    await new Promise((r) => setTimeout(r, 500));
  }
  return feitos;
}
let estoqueRodando = false;
let ultimoEstoque = 0;
async function shopeeEstoque(abaId) {
  if (estoqueRodando) return; estoqueRodando = true;
  try {
    let aba = abaId ? { id: abaId } : (await chrome.tabs.query({ url: 'https://seller.shopee.com.br/*' }))[0];
    if (!aba) return; // sem aba aberta: roda junto com a leitura de pedidos
    ultimoEstoque = Date.now();
    const [lido] = await chrome.scripting.executeScript({ target: { tabId: aba.id }, world: 'MAIN', func: lerAnunciosShopee });
    const anuncios = lido?.result;
    if (!Array.isArray(anuncios) || !anuncios.length) return;
    const plano = await fetch(`${SEDE}/api/coletor/shopee-estoque`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-sede-chave': CHAVE }, body: JSON.stringify({ anuncios }) }).then((r) => r.json());
    if (!plano?.atualizar?.length) return;
    const [res] = await chrome.scripting.executeScript({ target: { tabId: aba.id }, world: 'MAIN', func: ajustarEstoqueShopee, args: [plano.atualizar] });
    await fetch(`${SEDE}/api/coletor/shopee-estoque/resultado`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-sede-chave': CHAVE }, body: JSON.stringify({ feitos: res?.result || [] }) }).catch(() => {});
  } catch (e) { await avisarShopee({ erro: `estoque: ${String(e.message || e).slice(0, 140)}` }); } finally { estoqueRodando = false; }
}
