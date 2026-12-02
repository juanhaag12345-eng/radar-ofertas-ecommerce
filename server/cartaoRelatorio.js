// Cartão (imagem PNG) do relatório de vendas — é o que vai para o grupo do WhatsApp.
// Desenhado em SVG e convertido em PNG (números sempre exatos, sem texto inventado).
import { Resvg } from '@resvg/resvg-js';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fontes');
const FONTES = ['Inter-400.ttf', 'Inter-600.ttf', 'Inter-800.ttf'].map((f) => path.join(DIR, f));

const W = 1080;
const C = { fundo1: '#0B1220', fundo2: '#16233F', card: '#1B2A4A', borda: '#2A3B60', texto: '#F1F5F9', suave: '#94A3B8', amarelo: '#FFE600', verde: '#34D399', vermelho: '#F87171', azul: '#60A5FA', barra: '#2D3F66' };

const x = (t) => String(t ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const brl = (n, dec = 2) => `R$ ${Number(n || 0).toLocaleString('pt-BR', { minimumFractionDigits: dec, maximumFractionDigits: dec })}`;
const pct = (n) => (n == null ? '—' : `${Number(n).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`);
const corta = (t, n) => { const s = String(t || '').replace(/\s+/g, ' ').trim(); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };
const cap = (s) => String(s || '').charAt(0).toUpperCase() + String(s || '').slice(1);

function txt(xx, y, t, { tam = 28, peso = 400, cor = C.texto, ancora = 'start', esp = 0 } = {}) {
  const fam = peso >= 700 ? 'Inter ExtraBold' : peso >= 600 ? 'Inter SemiBold' : 'Inter';
  return `<text x="${xx}" y="${y}" font-family="${fam}" font-size="${tam}" fill="${cor}" text-anchor="${ancora}"${esp ? ` letter-spacing="${esp}"` : ''}>${x(t)}</text>`;
}
const caixa = (xx, y, w, h, cor = C.card, r = 26) => `<rect x="${xx}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${cor}" stroke="${C.borda}" stroke-width="2"/>`;

function kpi(xx, y, w, h, rotulo, valor, { cor = C.texto, sub = null, tamValor = 54 } = {}) {
  return caixa(xx, y, w, h) + txt(xx + 30, y + 52, rotulo.toUpperCase(), { tam: 22, peso: 600, cor: C.suave, esp: 1.5 })
    + txt(xx + 30, y + 52 + tamValor + 18, valor, { tam: tamValor, peso: 800, cor })
    + (sub ? txt(xx + 30, y + h - 26, sub, { tam: 22, cor: C.suave }) : '');
}

export function svgRelatorio(d) {
  const manha = !!d.ontem;
  const v = manha ? d.ontem : d.hoje;
  const partes = []; let y = 0;
  const M = 56; const L = W - 2 * M;

  // Cabeçalho
  partes.push(`<rect x="${M}" y="64" width="12" height="96" rx="6" fill="${C.amarelo}"/>`);
  partes.push(txt(M + 34, 98, 'RELATÓRIO DE VENDAS', { tam: 26, peso: 800, cor: C.amarelo, esp: 3 }));
  partes.push(txt(M + 34, 150, d.contas, { tam: 46, peso: 800 }));
  partes.push(txt(W - M, 98, cap(d.data_txt), { tam: 26, peso: 600, cor: C.suave, ancora: 'end' }));
  partes.push(txt(W - M, 150, `${String(d.hora).padStart(2, '0')}h`, { tam: 46, peso: 800, cor: C.texto, ancora: 'end' }));
  y = 214;

  // Período principal
  partes.push(txt(M, y + 10, manha ? 'Ontem · dia fechado' : `Hoje até as ${d.hora}h`, { tam: 34, peso: 800 }));
  y += 40;
  const gw = (L - 24) / 2;
  if (!v.pedidos) {
    partes.push(caixa(M, y, L, 150) + txt(W / 2, y + 90, 'Nenhuma venda ainda neste período', { tam: 34, peso: 600, cor: C.suave, ancora: 'middle' }));
    y += 174;
  } else {
    partes.push(kpi(M, y, gw, 190, 'Faturamento', brl(v.faturamento), { sub: `${v.pedidos} ${v.pedidos === 1 ? 'pedido' : 'pedidos'}` }));
    partes.push(kpi(M + gw + 24, y, gw, 190, 'Lucro líquido', brl(v.lucro_liquido), { cor: v.lucro_liquido >= 0 ? C.verde : C.vermelho, sub: v.pedidos_sem_custo ? `em ${v.pedidos_com_lucro_calculado} de ${v.pedidos} pedidos` : 'tarifa, frete e custo descontados' }));
    y += 214;
    partes.push(kpi(M, y, gw, 190, 'Margem de lucro', pct(v.margem_pct), { cor: v.margem_pct == null ? C.suave : v.margem_pct >= 10 ? C.verde : v.margem_pct >= 0 ? C.amarelo : C.vermelho, tamValor: 50 }));
    partes.push(kpi(M + gw + 24, y, gw, 190, 'Itens vendidos', `${v.itens_vendidos}`, { tamValor: 50, sub: v.unidades ? `${v.unidades.toLocaleString('pt-BR')} unidades` : null }));
    y += 214;

    // Mais vendidos
    const top = v.mais_vendidos.slice(0, 5);
    if (top.length) {
      const h = 84 + top.length * 74;
      partes.push(caixa(M, y, L, h));
      partes.push(txt(M + 30, y + 54, 'MAIS VENDIDOS', { tam: 22, peso: 600, cor: C.suave, esp: 1.5 }));
      const max = Math.max(...top.map((t) => t.receita), 1);
      top.forEach((t, i) => {
        const yy = y + 100 + i * 74;
        partes.push(txt(M + 30, yy, `${t.quantidade}×`, { tam: 26, peso: 800, cor: C.amarelo }));
        partes.push(txt(M + 110, yy, corta(t.titulo, 44), { tam: 26, peso: 600 }));
        partes.push(txt(W - M - 30, yy, brl(t.receita), { tam: 26, peso: 800, ancora: 'end' }));
        const bw = L - 140;
        partes.push(`<rect x="${M + 110}" y="${yy + 14}" width="${bw}" height="10" rx="5" fill="${C.barra}"/>`);
        partes.push(`<rect x="${M + 110}" y="${yy + 14}" width="${Math.max(10, (bw * t.receita) / max)}" height="10" rx="5" fill="${C.azul}"/>`);
      });
      y += h + 24;
    }
  }

  // Manhã: começo de hoje
  if (manha) {
    const h = d.hoje;
    partes.push(caixa(M, y, L, 96, '#14243F'));
    partes.push(txt(M + 30, y + 60, 'Hoje até agora', { tam: 28, peso: 800 }));
    partes.push(txt(W - M - 30, y + 60, h.pedidos ? `${h.pedidos} ${h.pedidos === 1 ? 'pedido' : 'pedidos'} · ${brl(h.faturamento)} · lucro ${brl(h.lucro_liquido)}` : 'nenhuma venda ainda', { tam: 26, peso: 600, cor: C.suave, ancora: 'end' }));
    y += 120;
  }

  // Mês e meta
  const m = d.mes; const meta = Number(d.meta || 0);
  const hMes = meta ? 250 : 170;
  partes.push(caixa(M, y, L, hMes));
  partes.push(txt(M + 30, y + 54, `${d.mes_rotulo} até hoje`.toUpperCase(), { tam: 22, peso: 600, cor: C.suave, esp: 1.5 }));
  partes.push(txt(M + 30, y + 118, brl(m.faturamento, 0), { tam: 54, peso: 800 }));
  partes.push(txt(W - M - 30, y + 80, `Lucro ${brl(m.lucro_liquido, 0)}`, { tam: 30, peso: 800, cor: C.verde, ancora: 'end' }));
  partes.push(txt(W - M - 30, y + 118, `margem ${pct(m.margem_pct)} · ${m.pedidos} pedidos`, { tam: 24, peso: 600, cor: C.suave, ancora: 'end' }));
  if (meta) {
    const p = Math.max(0, m.faturamento / meta);
    const bw = L - 60; const by = y + 150;
    partes.push(`<rect x="${M + 30}" y="${by}" width="${bw}" height="22" rx="11" fill="${C.barra}"/>`);
    partes.push(`<rect x="${M + 30}" y="${by}" width="${Math.max(22, bw * Math.min(p, 1))}" height="22" rx="11" fill="${p >= 1 ? C.verde : C.amarelo}"/>`);
    partes.push(txt(M + 30, by + 66, `${pct(p * 100)} da meta de ${brl(meta, 0)}`, { tam: 24, peso: 600 }));
    const falta = meta - m.faturamento;
    partes.push(txt(W - M - 30, by + 66, falta > 0 && d.restam ? `faltam ${brl(falta, 0)} · ${brl(falta / d.restam, 0)}/dia` : 'meta batida', { tam: 24, peso: 600, cor: falta > 0 ? C.suave : C.verde, ancora: 'end' }));
  }
  y += hMes + 34;

  // Outras contas (bloco próprio por conta)
  for (const e of d.extras || []) {
    const linhas = [...(e.ontem ? [['Ontem', e.ontem]] : []), [manha ? 'Hoje até agora' : `Hoje até as ${d.hora}h`, e.hoje], [`${d.mes_rotulo} até hoje`, e.mes]];
    const h = 104 + linhas.length * 92;
    partes.push(caixa(M, y, L, h, '#14243F'));
    partes.push(`<rect x="${M + 30}" y="${y + 30}" width="8" height="34" rx="4" fill="${C.amarelo}"/>`);
    partes.push(txt(M + 52, y + 58, e.nome.toUpperCase(), { tam: 28, peso: 800, cor: C.amarelo, esp: 1.5 }));
    linhas.forEach(([rot, v], i) => {
      const yy = y + 120 + i * 92;
      partes.push(txt(M + 30, yy, rot, { tam: 24, peso: 600, cor: C.suave }));
      if (!v.pedidos) { partes.push(txt(W - M - 30, yy + 18, 'nenhuma venda', { tam: 28, peso: 600, cor: C.suave, ancora: 'end' })); return; }
      partes.push(txt(M + 30, yy + 38, `${brl(v.faturamento)}  ·  ${v.pedidos} ${v.pedidos === 1 ? 'pedido' : 'pedidos'}`, { tam: 30, peso: 800 }));
      const cor = v.margem_pct == null ? C.suave : v.margem_pct >= 10 ? C.verde : v.margem_pct >= 0 ? C.amarelo : C.vermelho;
      partes.push(txt(W - M - 30, yy + 38, `lucro ${brl(v.lucro_liquido)} · ${pct(v.margem_pct)}`, { tam: 28, peso: 800, cor, ancora: 'end' }));
    });
    y += h + 44;
  }

  // Rodapé
  const nota = v.pedidos_sem_custo ? `Lucro e margem calculados só nos pedidos com custo do produto no estoque (${v.pedidos_com_lucro_calculado} de ${v.pedidos}).` : 'Lucro líquido = venda − tarifa ML − frete pago pelo vendedor − embalagem − custo do produto.';
  partes.push(txt(M, y, nota, { tam: 20, cor: C.suave }));
  partes.push(txt(W - M, y + 40, 'Sede dos Agentes', { tam: 22, peso: 800, cor: C.amarelo, ancora: 'end' }));
  const H = y + 70;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${C.fundo2}"/><stop offset="1" stop-color="${C.fundo1}"/></linearGradient></defs>
  <rect width="${W}" height="${H}" fill="url(#g)"/>
  ${partes.join('\n  ')}
</svg>`;
}

export function imagemRelatorio(dados) {
  const r = new Resvg(svgRelatorio(dados), { font: { fontFiles: FONTES, loadSystemFonts: false, defaultFontFamily: 'Inter' }, fitTo: { mode: 'width', value: W } });
  return r.render().asPng();
}
