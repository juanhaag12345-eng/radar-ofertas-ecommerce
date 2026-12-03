// Cartão "DESPACHOS DO DIA" (PNG) — vai no grupo às 7h.
import { Resvg } from '@resvg/resvg-js';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fontes');
const FONTES = ['Inter-400.ttf', 'Inter-600.ttf', 'Inter-800.ttf'].map((f) => path.join(DIR, f));
const W = 1080; const M = 48; const L = W - 2 * M;
const C = { fundo: '#12161D', card: '#1C2029', borda: '#2C313C', texto: '#ECEEF2', suave: '#9AA1AC', amarelo: '#F2C230', escuro: '#1B1608', verde: '#4DC388', vermelho: '#F87171', laranja: '#FB923C' };
const x = (t) => String(t ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const fam = (p) => (p >= 700 ? 'Inter ExtraBold' : p >= 600 ? 'Inter SemiBold' : 'Inter');
const txt = (xx, y, t, { tam = 30, peso = 400, cor = C.texto, ancora = 'start' } = {}) => `<text x="${xx}" y="${y}" font-family="${fam(peso)}" font-size="${tam}" fill="${cor}" text-anchor="${ancora}">${x(t)}</text>`;
const corta = (t, n) => { const s = String(t || '').replace(/\s+/g, ' ').trim(); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };
const cap = (s) => String(s || '').charAt(0).toUpperCase() + String(s || '').slice(1);

export function svgDespachos(d) {
  const P = []; let y;
  P.push(`<rect x="0" y="0" width="${W}" height="250" fill="${C.amarelo}"/>`);
  P.push(txt(64, 118, 'DESPACHOS DO DIA', { tam: 76, peso: 800, cor: C.escuro }));
  P.push(txt(64, 190, cap(d.data_txt), { tam: 36, peso: 600, cor: C.escuro }));
  y = 290;
  // resumo
  const bloco = (xx, w, rot, val, cor, sub) => {
    P.push(`<rect x="${xx}" y="${y}" width="${w}" height="170" rx="22" fill="${C.card}" stroke="${C.borda}" stroke-width="2"/>`);
    P.push(txt(xx + 28, y + 48, rot, { tam: 22, peso: 600, cor: C.suave }));
    P.push(txt(xx + 28, y + 118, val, { tam: 60, peso: 800, cor }));
    if (sub) P.push(txt(xx + 28, y + 152, sub, { tam: 22, cor: C.suave }));
  };
  const w3 = (L - 40) / 3;
  bloco(M, w3, 'PARA HOJE', String(d.hoje.length), C.amarelo, d.limite_hoje ? `1º prazo: ${d.limite_hoje}` : 'nenhum prazo hoje');
  bloco(M + w3 + 20, w3, 'ATRASADAS', String(d.atrasadas.length), d.atrasadas.length ? C.vermelho : C.verde, d.atrasadas.length ? 'despachar primeiro' : 'nenhuma 👏');
  bloco(M + 2 * (w3 + 20), w3, 'PRÓXIMOS DIAS', String(d.depois.length), C.texto, `${d.total} aguardando no total`);
  y += 210;

  const lista = (titulo, cor, itens, max) => {
    if (!itens.length) return;
    const mostra = itens.slice(0, max);
    const linhas = mostra.reduce((a, p) => a + Math.min(2, p.itens.length), 0);
    const h = 100 + mostra.length * 50 + linhas * 40 + (itens.length > max ? 50 : 0);
    P.push(`<rect x="${M}" y="${y}" width="${L}" height="${h}" rx="22" fill="${C.card}" stroke="${C.borda}" stroke-width="2"/>`);
    P.push(`<rect x="${M + 28}" y="${y + 28}" width="8" height="34" rx="4" fill="${cor}"/>`);
    P.push(txt(M + 50, y + 56, titulo, { tam: 28, peso: 800, cor }));
    let yy = y + 80;
    for (const p of mostra) {
      yy += 44;
      P.push(txt(M + 32, yy, `${p.conta} · #${p.numero}`, { tam: 28, peso: 600 }));
      P.push(txt(W - M - 32, yy, p.prazo_txt, { tam: 28, peso: 800, cor, ancora: 'end' }));
      p.itens.slice(0, 2).forEach((t, k) => { yy += 40; P.push(txt(M + 52, yy, k === 1 && p.itens.length > 2 ? `${corta(t, 44)} +${p.itens.length - 2}` : corta(t, 54), { tam: 26, cor: C.suave })); });
      yy += 6;
    }
    if (itens.length > max) { yy += 44; P.push(txt(M + 32, yy, `+ ${itens.length - max} outros pedidos — veja na Expedição da Sede`, { tam: 26, peso: 600, cor: C.suave })); }
    y += h + 30;
  };
  lista('ATRASADAS — DESPACHAR JÁ', C.vermelho, d.atrasadas, 8);
  lista(`PARA HOJE${d.limite_hoje ? ` (primeiro prazo ${d.limite_hoje})` : ''}`, C.amarelo, d.hoje, 14);
  if (!d.atrasadas.length && !d.hoje.length) {
    P.push(`<rect x="${M}" y="${y}" width="${L}" height="110" rx="22" fill="${C.card}" stroke="${C.borda}" stroke-width="2"/>`);
    P.push(txt(W / 2, y + 68, 'Nenhum despacho com prazo para hoje ✓', { tam: 32, peso: 800, cor: C.verde, ancora: 'middle' }));
    y += 140;
  }

  // estoque
  const linhasE = d.faltas.length + Math.min(8, d.sem_controle.length) + (d.sem_controle.length ? 1 : 0) + (d.faltas.length ? 0 : 1);
  const hE = 90 + linhasE * 46 + 20;
  P.push(`<rect x="${M}" y="${y}" width="${L}" height="${hE}" rx="22" fill="${C.card}" stroke="${C.borda}" stroke-width="2"/>`);
  P.push(`<rect x="${M + 28}" y="${y + 28}" width="8" height="34" rx="4" fill="${d.faltas.length ? C.vermelho : C.verde}"/>`);
  P.push(txt(M + 50, y + 56, 'ESTOQUE PARA ESSES PEDIDOS', { tam: 28, peso: 800, cor: d.faltas.length ? C.vermelho : C.verde }));
  let yy = y + 66;
  if (!d.faltas.length) { yy += 46; P.push(txt(M + 32, yy, d.estoque.length ? 'Tudo que controlamos no estoque está disponível ✓' : 'Nenhum item controlado no estoque nesses pedidos', { tam: 27, peso: 600, cor: C.verde })); }
  for (const f of d.faltas) { yy += 46; P.push(txt(M + 32, yy, `FALTA ${f.falta} un · ${corta(f.nome, 34)}`, { tam: 27, peso: 800, cor: C.vermelho })); P.push(txt(W - M - 32, yy, `precisa ${f.precisa} · tem ${Math.max(0, f.tem)}`, { tam: 24, cor: C.suave, ancora: 'end' })); }
  if (d.sem_controle.length) {
    yy += 46; P.push(txt(M + 32, yy, 'Sem controle de estoque — conferir na prateleira:', { tam: 25, peso: 600, cor: C.laranja }));
    for (const s of d.sem_controle.slice(0, 8)) { yy += 46; P.push(txt(M + 52, yy, `${s.qtd}× ${corta(s.titulo, 52)}`, { tam: 25, cor: C.suave })); }
  }
  y += hE + 60;
  P.push(txt(W / 2, y, 'Sede dos Agentes · Radar Ofertas', { tam: 26, cor: C.suave, ancora: 'middle' }));
  const H = y + 44;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="${W}" height="${H}" fill="${C.fundo}"/>${P.join('')}</svg>`;
}

export function imagemDespachos(d) {
  return new Resvg(svgDespachos(d), { font: { fontFiles: FONTES, loadSystemFonts: false, defaultFontFamily: 'Inter' }, fitTo: { mode: 'width', value: W } }).render().asPng();
}
