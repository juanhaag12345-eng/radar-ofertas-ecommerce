// Favorito ("bookmarklet") que lê a página "Outras opções de compra" de um produto no ML
// e manda as ofertas dos concorrentes para a Sede.
function coletar(SEDE) {
  if (!/mercadoli(v|b)re\.com/.test(location.host)) { alert('Abra a página de um produto no Mercado Livre.'); return; }
  const rows = [...document.querySelectorAll('.ui-pdp-s-table__row')];
  if (!rows.length) {
    const m = location.pathname.match(/^(.*\/p\/MLB\d+)/);
    if (m) { location.href = `${location.origin}${m[1]}/s`; return; }
    alert('Abra "Outras opções de compra" (todos os vendedores) deste produto e clique de novo no favorito.'); return;
  }
  const num = (el) => { if (!el) return null; const f = el.querySelector('.andes-money-amount__fraction'); const c = el.querySelector('.andes-money-amount__cents'); return f ? Number(f.textContent.replace(/\D/g, '') + '.' + (c ? c.textContent.replace(/\D/g, '') : '00')) : null; };
  const ofertas = rows.map((r) => {
    const t = r.innerText; const ls = t.split('\n').map((s) => s.trim()).filter(Boolean);
    const valores = [...r.querySelectorAll('.andes-money-amount')];
    const preco = num(valores[0]); const parcela = num(valores[1]); const n = Number((t.match(/(\d+)x/) || [])[1]) || null;
    const semJuros = /sem juros/i.test(t) || (n && parcela && preco && Math.abs(n * parcela - preco) <= preco * 0.01);
    const iv = ls.findIndex((l) => /MercadoL[ií]der|vendas$/i.test(l)); const ib = ls.findIndex((l) => /Comprar agora/i.test(l));
    return {
      item_id: r.querySelector('input[name=item_id]')?.value || null, preco, premium: !!semJuros, parcelas: n ? `${n}x ${semJuros ? 'sem juros' : 'com juros'}` : '',
      frete_gratis: /gr[aá]tis/i.test(t), full: /full/i.test(r.innerHTML), entrega: ls.filter((l) => /Chegar|Retire|Envio|Receba/i.test(l)).join(' / '),
      vendedor: iv > 0 ? ls[iv - 1] : (ib > 0 ? ls[ib - 1] : ''), lider: (t.match(/MercadoL[ií]der\s*(Platinum|Gold)?/i) || [''])[0], vendas_vendedor: (t.match(/\+\s?[\d.]+\s*(mil\s)?vendas/i) || [''])[0],
    };
  });
  const dados = { url: location.href.split('?')[0], catalogo: (location.pathname.match(/\/p\/(MLB\d+)/) || [])[1] || null, titulo: (document.querySelector('h1') || {}).innerText || document.title, ofertas };
  window.open(`${SEDE}/coleta#${encodeURIComponent(JSON.stringify(dados))}`, '_blank');
}

export function bookmarkletColetor() {
  return `javascript:(${coletar.toString()})(${JSON.stringify(location.origin)});void 0`;
}
