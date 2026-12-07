// Cartão "SUGESTÃO DE COMPRA" (PNG) — vai no grupo junto com o PDF oficial da Müller.
// Objetivo: só o porquê da compra (estoque, venda, previsão, margem). Quantidades e valores estão no PDF.
import { Resvg } from '@resvg/resvg-js';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fontes');
const FONTES = ['Inter-400.ttf', 'Inter-600.ttf', 'Inter-800.ttf'].map((f) => path.join(DIR, f));
const W = 1080; const M = 48; const L = W - 2 * M;
const C = { fundo: '#12161D', card: '#1C2029', borda: '#2C313C', texto: '#ECEEF2', suave: '#9AA1AC', azul: '#2DD4BF', escuro: '#062925', verde: '#4DC388', vermelho: '#F87171', laranja: '#FB923C' };
const x = (t) => String(t ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const fam = (p) => (p >= 700 ? 'Inter ExtraBold' : p >= 600 ? 'Inter SemiBold' : 'Inter');
const txt = (xx, y, t, { tam = 30, peso = 400, cor = C.texto, ancora = 'start' } = {}) => `<text x="${xx}" y="${y}" font-family="${fam(peso)}" font-size="${tam}" fill="${cor}" text-anchor="${ancora}">${x(t)}</text>`;
const corta = (t, n) => { const s = String(t || '').replace(/\s+/g, ' ').trim(); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };
const brl = (v) => `R$ ${Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const num = (v) => String(Math.round(Number(v || 0) * 10) / 10).replace('.', ',');

export function svgCompra(c) {
  const P = []; let y;
  P.push(`<rect x="0" y="0" width="${W}" height="230" fill="${C.azul}"/>`);
  P.push(txt(64, 110, 'SUGESTÃO DE COMPRA', { tam: 70, peso: 800, cor: C.escuro }));
  P.push(txt(64, 180, `Müller · pedido #C${c.id} · ${c.data_txt}`, { tam: 34, peso: 600, cor: C.escuro }));
  y = 270;
  for (const it of c.itens) {
    const dias = it.saldo <= 0 ? 'acabou' : `${it.dias_estoque} dia${it.dias_estoque === 1 ? '' : 's'}`;
    const corDias = it.saldo <= 0 || it.dias_estoque <= 1 ? C.vermelho : it.dias_estoque <= 3 ? C.laranja : C.texto;
    const mg = it.margem?.pct;
    const corMg = mg == null ? C.suave : mg < 0 ? C.vermelho : mg < 10 ? C.laranja : C.verde;
    const obs = [];
    if (it.novo) obs.push(`item novo: ${it.vendidos_30d} un vendidas em 30 dias, comprando ~50%${it.confianca < 85 ? ' · confira se é este produto' : ''}`);
    if (it.margem && it.margem.vendas < 3) obs.push(`só ${it.margem.vendas} venda${it.margem.vendas === 1 ? '' : 's'} no histórico`);
    if (it.cobertura_dias && it.cobertura_dias !== 7) obs.push(`compra só para ${it.cobertura_dias} dias`);
    if (it.margem?.preco_atual) obs.push(`margem com o preço novo de ${brl(it.margem.preco_atual)}`);
    const h = 200 + (obs.length ? 44 : 0);
    P.push(`<rect x="${M}" y="${y}" width="${L}" height="${h}" rx="22" fill="${C.card}" stroke="${C.borda}" stroke-width="2"/>`);
    P.push(txt(M + 32, y + 56, corta(it.nome, 46), { tam: 32, peso: 800 }));
    const col = (i, rot, val, cor) => {
      const xx = M + 32 + i * ((L - 64) / 4);
      P.push(txt(xx, y + 108, rot, { tam: 22, peso: 600, cor: C.suave }));
      P.push(txt(xx, y + 158, val, { tam: 38, peso: 800, cor }));
    };
    col(0, 'ESTOQUE', `${it.saldo} un`, it.saldo <= 0 ? C.vermelho : C.texto);
    col(1, 'DÁ PARA', dias, corDias);
    col(2, 'VENDA · 10 DIAS', `~${it.previsao_10d ?? Math.round(it.media_dia * 10)} un`, C.texto);
    col(3, 'MARGEM', mg == null ? '—' : `${num(mg)}%`, corMg);
    if (obs.length) P.push(txt(M + 32, y + 206, `Atenção: ${obs.join(' · ')}`, { tam: 23, peso: 600, cor: C.laranja }));
    y += h + 22;
  }
  // o que está no PDF, resumido: quantidade · produto · valor
  if (c.linhas?.length) {
    y += 10;
    const hL = 92 + c.linhas.length * 50;
    P.push(`<rect x="${M}" y="${y}" width="${L}" height="${hL}" rx="22" fill="${C.card}" stroke="${C.borda}" stroke-width="2"/>`);
    P.push(txt(M + 32, y + 56, 'NO PEDIDO (PDF)', { tam: 26, peso: 800, cor: C.azul }));
    let yy = y + 62;
    for (const l of c.linhas) {
      yy += 50;
      P.push(txt(M + 32, yy, `${String(l.quantidade).replace('.', ',')} ${l.label || ''}`, { tam: 30, peso: 800 }));
      P.push(txt(M + 170, yy, corta(l.nome, 38), { tam: 28 }));
      P.push(txt(W - M - 32, yy, brl(l.subtotal), { tam: 30, peso: 600, ancora: 'end' }));
    }
    y += hL + 22;
  }
  y += 10;
  P.push(`<rect x="${M}" y="${y}" width="${L}" height="${c.lucro ? 150 : 100}" rx="22" fill="${C.card}" stroke="${C.borda}" stroke-width="2"/>`);
  P.push(txt(M + 32, y + 62, 'Total do pedido', { tam: 30, peso: 600, cor: C.suave }));
  P.push(txt(W - M - 32, y + 62, brl(c.total), { tam: 40, peso: 800, ancora: 'end' }));
  if (c.lucro) {
    P.push(txt(M + 32, y + 120, 'Lucro esperado vendendo tudo', { tam: 30, peso: 600, cor: C.suave }));
    P.push(txt(W - M - 32, y + 120, `~${brl(c.lucro)}`, { tam: 40, peso: 800, cor: c.lucro > 0 ? C.verde : C.vermelho, ancora: 'end' }));
  }
  y += (c.lucro ? 150 : 100) + 50;
  P.push(txt(W / 2, y, 'Para aprovar: responda ESTA mensagem com "ok"', { tam: 30, peso: 800, cor: C.azul, ancora: 'middle' }));
  y += 46;
  P.push(txt(W / 2, y, 'Entrega ~72h · prazo pedido: 35 dias ', { tam: 24, cor: C.suave, ancora: 'middle' }));
  const H = y + 44;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="${W}" height="${H}" fill="${C.fundo}"/>${P.join('')}</svg>`;
}

export function imagemCompra(c) {
  return new Resvg(svgCompra(c), { font: { fontFiles: FONTES, loadSystemFonts: false, defaultFontFamily: 'Inter' }, fitTo: { mode: 'width', value: W } }).render().asPng();
}
