// Coletor automático da Sede dos Agentes.
// A cada poucos minutos pergunta à Sede quais produtos do catálogo do Mercado Livre precisam de preço,
// abre a página do produto (como você abriria no navegador) e devolve à Sede o preço do anúncio
// ganhador e das outras ofertas. Não compra, não clica, não altera nada no Mercado Livre.
const SEDE = '__SEDE__';
const CHAVE = '__CHAVE__';
const POR_RODADA = 4;

const agendar = () => chrome.alarms.create('coletar', { periodInMinutes: 5 });
chrome.runtime.onInstalled.addListener(() => { agendar(); coletar(); });
chrome.runtime.onStartup.addListener(() => { agendar(); coletar(); });
chrome.alarms.onAlarm.addListener((a) => { if (a.name === 'coletar') coletar(); });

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
        await esperar(1500 + Math.random() * 2000);
        const h2 = await fetch(`${url}/s`, { credentials: 'include' }).then((r) => r.text()).catch(() => '');
        let outros = [...h2.matchAll(/"price":\s*([\d.]+)/g)].map((m) => Number(m[1])).filter((x) => x > 0);
        if (ganhador) outros = outros.filter((p) => p >= ganhador * 0.4 && p <= ganhador * 3);
        const ofertas = [];
        if (ganhador) ofertas.push({ preco: ganhador, ganhador: true });
        for (const p of [...new Set(outros)].slice(0, 40)) ofertas.push({ preco: p });
        await fetch(`${SEDE}/api/coletor/precos`, {
          method: 'POST', headers: { 'content-type': 'application/json', 'x-sede-chave': CHAVE },
          body: JSON.stringify({ catalogo: it.catalogo, titulo, url, ofertas }),
        });
      } catch (e) { /* tenta o próximo */ }
      await esperar(4000 + Math.random() * 4000);
    }
  } finally { rodando = false; }
}
async function avisar(corpo) {
  await fetch(`${SEDE}/api/coletor/precos`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-sede-chave': CHAVE }, body: JSON.stringify(corpo) }).catch(() => {});
}
