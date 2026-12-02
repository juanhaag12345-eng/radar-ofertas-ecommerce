// Cartão "NOVA VENDA REALIZADA" (PNG) no modelo da Diretoria — enviado no grupo do WhatsApp a cada venda paga.
import { Resvg } from '@resvg/resvg-js';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fontes');
const FONTES = ['Inter-400.ttf', 'Inter-600.ttf', 'Inter-800.ttf'].map((f) => path.join(DIR, f));
const W = 1080;
const C = { amarelo: '#F2C230', fundo: '#12161D', card: '#1C2029', borda: '#2C313C', texto: '#ECEEF2', suave: '#9AA1AC', verde: '#4DC388', amareloTxt: '#F2C230', vermelho: '#F87171', escuro: '#1B1608' };

const x = (t) => String(t ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const fam = (peso) => (peso >= 700 ? 'Inter ExtraBold' : peso >= 600 ? 'Inter SemiBold' : 'Inter');
const txt = (xx, y, t, { tam = 34, peso = 400, cor = C.texto, ancora = 'start' } = {}) =>
  `<text x="${xx}" y="${y}" font-family="${fam(peso)}" font-size="${tam}" fill="${cor}" text-anchor="${ancora}">${x(t)}</text>`;
const brl = (n) => `R$ ${Number(n).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
// quebra em linhas pelo número aproximado de caracteres
function quebrar(t, max) {
  const pal = String(t || '').split(/\s+/); const linhas = []; let l = '';
  for (const p of pal) { if ((`${l} ${p}`).trim().length > max && l) { linhas.push(l); l = p; } else l = `${l} ${p}`.trim(); }
  if (l) linhas.push(l);
  return linhas;
}
const corMargem = (pct) => (pct == null ? C.suave : pct >= 10 ? C.verde : pct >= 5 ? C.amareloTxt : C.vermelho);

export function svgVenda(v) {
  const M = 48; const L = W - 2 * M; const P = [];
  // cabeçalho amarelo
  P.push(`<rect x="0" y="0" width="${W}" height="300" fill="${C.amarelo}"/>`);
  P.push(txt(64, 158, 'NOVA VENDA', { tam: 92, peso: 800, cor: C.escuro }));
  P.push(txt(64, 256, 'REALIZADA', { tam: 92, peso: 800, cor: C.escuro }));
  P.push(`<circle cx="956" cy="150" r="60" fill="${C.escuro}"/><path d="M930 152 l18 18 l36 -40" stroke="${C.amarelo}" stroke-width="9" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`);
  let y = 375;
  P.push(txt(64, y, `${v.conta}  ·  Pedido ${v.pedido}`, { tam: 37, peso: 700 }));
  y += 50; P.push(txt(64, y, v.data, { tam: 32, cor: C.suave }));
  y += 45;

  // card dos itens
  const itens = v.itens; const varios = itens.length > 1;
  const linhasItens = itens.map((it) => ({ ...it, titulo: quebrar(it.titulo, varios ? 42 : 38).slice(0, 2) }));
  let h = 0;
  if (!varios) h = 60 + linhasItens[0].titulo.length * 50 + 40 + 75 * 3 + 30;
  else h = 60 + linhasItens.reduce((a, it) => a + it.titulo.length * 42 + 52, 0) + 30 + 75 * 2 + 30;
  P.push(`<rect x="${M}" y="${y}" width="${L}" height="${h}" rx="22" fill="${C.card}" stroke="${C.borda}" stroke-width="2"/>`);
  let yy = y + 56;
  P.push(txt(88, yy, varios ? `ITENS (${itens.length})` : 'ITEM', { tam: 26, peso: 600, cor: C.amareloTxt }));
  if (!varios) {
    const it = linhasItens[0];
    it.titulo.forEach((l) => { yy += 50; P.push(txt(88, yy, l, { tam: 40, peso: 700 })); });
    yy += 35; P.push(`<line x1="88" y1="${yy}" x2="${W - 88}" y2="${yy}" stroke="${C.borda}" stroke-width="2"/>`);
    yy += 62; P.push(txt(88, yy, 'Quantidade', { tam: 30, cor: C.suave })); P.push(txt(W - 88, yy, it.qtdTxt, { tam: 36, peso: 600, ancora: 'end' }));
  } else {
    for (const it of linhasItens) {
      it.titulo.forEach((l, k) => { yy += 42; P.push(txt(88, yy, k === 0 ? `${it.quantidade}×  ${l}` : `     ${l}`, { tam: 32, peso: 600 })); });
      yy += 40; P.push(txt(88, yy, it.valor != null ? brl(it.valor) : 'não disponível', { tam: 28, cor: C.suave })); yy += 12;
    }
    yy += 20; P.push(`<line x1="88" y1="${yy}" x2="${W - 88}" y2="${yy}" stroke="${C.borda}" stroke-width="2"/>`);
  }
  yy += 75; P.push(txt(88, yy, varios ? 'Total do pedido' : 'Valor da venda', { tam: 30, cor: C.suave })); P.push(txt(W - 88, yy, brl(v.valor), { tam: 46, peso: 800, ancora: 'end' }));
  yy += 78; P.push(txt(88, yy, 'Margem', { tam: 30, cor: C.suave }));
  if (v.margem == null) P.push(txt(W - 88, yy, 'não disponível', { tam: 34, peso: 600, cor: C.suave, ancora: 'end' }));
  else {
    const cor = corMargem(v.margem_pct);
    const pctTxt = `${v.margem_pct.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
    const pw = 34 + pctTxt.length * 21;
    P.push(`<rect x="${W - 88 - pw}" y="${yy - 40}" width="${pw}" height="54" rx="27" fill="${cor}"/>`);
    P.push(txt(W - 88 - pw / 2, yy - 1, pctTxt, { tam: 34, peso: 800, cor: '#0E1A12', ancora: 'middle' }));
    P.push(txt(W - 88 - pw - 22, yy, brl(v.margem), { tam: 42, peso: 800, cor, ancora: 'end' }));
  }
  y += h + 40;

  // card do envio
  const h2 = 300;
  P.push(`<rect x="${M}" y="${y}" width="${L}" height="${h2}" rx="22" fill="${C.card}" stroke="${C.borda}" stroke-width="2"/>`);
  yy = y + 72; P.push(txt(88, yy, 'Comprador', { tam: 30, cor: C.suave })); P.push(txt(W - 88, yy, v.comprador || 'não disponível', { tam: 34, peso: 600, ancora: 'end' }));
  yy += 80; P.push(txt(88, yy, 'Envio', { tam: 30, cor: C.suave })); P.push(txt(W - 88, yy, v.envio || 'não disponível', { tam: 34, peso: 600, ancora: 'end' }));
  yy += 32; P.push(`<line x1="88" y1="${yy}" x2="${W - 88}" y2="${yy}" stroke="${C.borda}" stroke-width="2"/>`);
  yy += 72; P.push(txt(88, yy, 'DESPACHAR ATÉ', { tam: 30, peso: 800, cor: C.amareloTxt }));
  const desp = v.despachar || 'não disponível';
  P.push(txt(W - 88, yy, desp, { tam: desp.length > 14 ? 34 : 50, peso: 800, cor: C.amareloTxt, ancora: 'end' }));
  y += h2 + 70;
  P.push(txt(W / 2, y, 'Sede dos Agentes · Radar Ofertas', { tam: 28, cor: C.suave, ancora: 'middle' }));
  const H = y + 50;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="${W}" height="${H}" fill="${C.fundo}"/>${P.join('')}</svg>`;
}

export function imagemVenda(v) {
  return new Resvg(svgVenda(v), { font: { fontFiles: FONTES, loadSystemFonts: false, defaultFontFamily: 'Inter' }, fitTo: { mode: 'width', value: W } }).render().asPng();
}
