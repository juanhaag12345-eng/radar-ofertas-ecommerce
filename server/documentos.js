// Documentos sob demanda: qualquer tabela/relatório que os agentes montarem
// vira PDF (A4 deitado) e Excel no mesmo padrão visual da Diretoria
// (cabeçalho azul-marinho, zebrado, links clicáveis, página numerada).
import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';
import { one } from './db.js';

const AZUL = '#1E2A45'; const ZEBRA = '#EEF2F8'; const LINHA = '#DDE3EC';
const TIPOS = ['texto', 'numero', 'moeda', 'pct', 'link', 'simnao'];

// Normaliza o que a IA mandou: colunas [{titulo, tipo}] e linhas [[...]] ou [{...}]
export function normalizarDocumento({ titulo, subtitulo, colunas, linhas, observacoes, orientacao }) {
  if (!titulo) throw new Error('Informe o título do documento');
  if (!Array.isArray(colunas) || !colunas.length) throw new Error('Informe as colunas');
  const cols = colunas.map((c) => (typeof c === 'string' ? { titulo: c } : c)).map((c) => ({
    titulo: String(c.titulo || c.nome || c.h || ''), tipo: TIPOS.includes(c.tipo) ? c.tipo : 'texto', chave: c.chave || null,
  }));
  const ls = (linhas || []).map((l) => (Array.isArray(l) ? l : cols.map((c, i) => l[c.chave || c.titulo] ?? Object.values(l)[i] ?? '')));
  return { titulo: String(titulo), subtitulo: subtitulo ? String(subtitulo) : null, colunas: cols, linhas: ls,
    observacoes: Array.isArray(observacoes) ? observacoes.map(String) : observacoes ? [String(observacoes)] : [],
    orientacao: orientacao === 'retrato' ? 'retrato' : 'paisagem' };
}

const numero = (v) => {
  if (v == null || v === '') return null;
  if (typeof v === 'number') return v;
  const s = String(v).replace(/R\$|\s|%/g, '');
  const n = Number(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s);
  return Number.isFinite(n) ? n : null;
};
// pct aceita 12.5 (=12,5%) ou "12,5%"
const fmt = (v, tipo) => {
  if (v == null || v === '') return '';
  if (tipo === 'moeda' || tipo === 'numero') { const n = numero(v); return n == null ? String(v) : `${tipo === 'moeda' ? 'R$ ' : ''}${n.toLocaleString('pt-BR', { minimumFractionDigits: tipo === 'moeda' ? 2 : 0, maximumFractionDigits: 2 })}`; }
  if (tipo === 'pct') { const n = numero(v); return n == null ? String(v) : `${n.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`; }
  return String(v);
};
// Helvetica do PDF só tem o alfabeto latino (WinAnsi): troca símbolos e tira emojis
const PERMITIDOS = new Set('€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ');
export const limparPDF = (t) => String(t ?? '').replace(/≥/g, '>=').replace(/≤/g, '<=').replace(/→/g, '->').replace(/×/g, 'x').replace(/[✓✔✅]/g, 'OK').replace(/[❌✗✘]/g, 'X')
  .split('').filter((c) => c.charCodeAt(0) <= 0xff || PERMITIDOS.has(c)).join('').replace(/\s{2,}/g, ' ').trim();
const linkDe = (v) => (v && /^https?:\/\//.test(String(v)) ? String(v) : null);

// larguras proporcionais ao conteúdo, limitadas
function larguras(doc, d, W) {
  const base = d.colunas.map((c, k) => {
    if (c.tipo === 'link') return 34;
    if (c.tipo === 'simnao') return 34;
    let mx = doc.font('Helvetica-Bold').fontSize(7).widthOfString(c.titulo) + 8;
    for (const l of d.linhas.slice(0, 200)) mx = Math.max(mx, doc.font('Helvetica').fontSize(7).widthOfString(fmt(l[k], c.tipo)) + 8);
    return Math.min(Math.max(mx, 30), c.tipo === 'texto' ? 220 : 80);
  });
  const soma = base.reduce((a, b) => a + b, 0);
  if (soma <= W) { // distribui a sobra nas colunas de texto
    const textos = d.colunas.map((c, i) => (c.tipo === 'texto' ? i : -1)).filter((i) => i >= 0);
    const extra = (W - soma) / (textos.length || base.length);
    return base.map((b, i) => (textos.length ? (textos.includes(i) ? b + extra : b) : b + extra));
  }
  return base.map((b) => (b * W) / soma);
}

export function documentoPDF(res, d, { id, criadoEm } = {}) {
  const paisagem = d.orientacao !== 'retrato';
  const PW = paisagem ? 842 : 595; const PH = paisagem ? 595 : 842;
  const doc = new PDFDocument({ size: 'A4', layout: paisagem ? 'landscape' : 'portrait', margin: 0, bufferPages: true });
  doc.pipe(res);
  const X0 = 24; const W = PW - 48; const TOPO = d.subtitulo ? 46 : 34; const FUNDO = PH - 34;
  const ws = larguras(doc, d, W);
  const cabecalho = (y) => {
    doc.font('Helvetica-Bold').fontSize(6.8);
    const h = Math.max(20, ...d.colunas.map((c, i) => doc.heightOfString(limparPDF(c.titulo), { width: ws[i] - 6 }) + 10));
    doc.rect(X0, y, W, h).fill(AZUL);
    let x = X0;
    d.colunas.forEach((c, i) => { doc.font('Helvetica-Bold').fontSize(6.8).fillColor('#FFFFFF').text(limparPDF(c.titulo), x + 3, y + 5, { width: ws[i] - 6, align: c.tipo === 'texto' ? 'left' : 'center' }); x += ws[i]; });
    doc.y = y + h;
  };
  doc.font('Helvetica-Bold').fontSize(12).fillColor(AZUL).text(limparPDF(d.titulo), X0, 12, { width: W });
  if (d.subtitulo) doc.font('Helvetica').fontSize(8.5).fillColor('#4B5563').text(limparPDF(d.subtitulo), X0, 29, { width: W });
  cabecalho(TOPO);
  d.linhas.forEach((l, i) => {
    const vals = d.colunas.map((c, k) => limparPDF(fmt(l[k], c.tipo)));
    doc.font('Helvetica').fontSize(7);
    const hTxt = Math.max(...d.colunas.map((c, k) => (c.tipo === 'texto' ? doc.heightOfString(vals[k], { width: ws[k] - 6 }) : 8)));
    const h = Math.max(15, hTxt + 7);
    if (doc.y + h > FUNDO) { doc.addPage(); cabecalho(TOPO - (d.subtitulo ? 12 : 0)); }
    const y = doc.y;
    if (i % 2 === 1) doc.rect(X0, y, W, h).fill(ZEBRA);
    doc.moveTo(X0, y + h).lineTo(X0 + W, y + h).lineWidth(0.5).strokeColor(LINHA).stroke();
    let x = X0;
    d.colunas.forEach((c, k) => {
      const v = vals[k]; const url = c.tipo === 'link' ? linkDe(l[k]) : null;
      if (c.tipo === 'link') {
        if (url) doc.font('Helvetica').fontSize(7).fillColor('#2563EB').text('Abrir', x + 3, y + (h - 8) / 2, { width: ws[k] - 6, align: 'center', link: url, underline: true });
      } else {
        const sn = c.tipo === 'simnao'; const urlTxt = c.tipo === 'texto' ? linkDe(l[k]) : null;
        if (urlTxt) { doc.font('Helvetica').fontSize(7).fillColor('#2563EB').text(v, x + 3, y + 4, { width: ws[k] - 6, link: urlTxt, underline: true }); x += ws[k]; return; }
        const ok = /^(sim|s|true|ok|yes)$/i.test(v);
        doc.font(sn ? 'Helvetica-Bold' : 'Helvetica').fontSize(7).fillColor(sn ? (ok ? '#15803D' : '#B91C1C') : '#111827')
          .text(v, x + 3, c.tipo === 'texto' ? y + 4 : y + (h - 8) / 2, { width: ws[k] - 6, align: c.tipo === 'texto' ? 'left' : c.tipo === 'simnao' ? 'center' : 'right' });
      }
      x += ws[k];
    });
    doc.y = y + h;
  });
  if (!d.linhas.length) doc.font('Helvetica-Oblique').fontSize(8).fillColor('#6B7280').text('Sem linhas.', X0, doc.y + 8);
  for (const o0 of d.observacoes) {
    const o = limparPDF(o0);
    doc.font('Helvetica').fontSize(7.5);
    if (doc.y + doc.heightOfString(o, { width: W }) + 12 > FUNDO) doc.addPage();
    doc.fillColor('#374151').text(`• ${o}`, X0, doc.y + 6, { width: W });
  }
  const total = doc.bufferedPageRange().count;
  const quando = new Date(criadoEm || Date.now()).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
  for (let p = 0; p < total; p++) {
    doc.switchToPage(p);
    doc.font('Helvetica').fontSize(7.5).fillColor('#6B7280');
    doc.text(`${limparPDF(d.titulo)}${id ? ` — doc. #${id}` : ''} — gerado em ${quando}`, X0, PH - 22, { width: W - 80, lineBreak: false });
    doc.text(`Página ${p + 1} de ${total}`, X0 + W - 80, PH - 22, { width: 80, align: 'right', lineBreak: false });
  }
  doc.end();
}

export async function documentoXLSX(res, d) {
  const wb = new ExcelJS.Workbook(); wb.creator = 'Sede dos Agentes';
  const ws = wb.addWorksheet(d.titulo.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31) || 'Dados', { pageSetup: { orientation: d.orientacao === 'retrato' ? 'portrait' : 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 } });
  const n = d.colunas.length;
  ws.mergeCells(1, 1, 1, n); ws.getCell(1, 1).value = d.titulo; ws.getCell(1, 1).font = { bold: true, size: 13, color: { argb: 'FF1E2A45' } };
  ws.addRow(d.subtitulo ? [d.subtitulo] : []);
  const head = ws.getRow(3);
  d.colunas.forEach((c, i) => { const cell = head.getCell(i + 1); cell.value = c.titulo; cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10 }; cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E2A45' } }; cell.alignment = { vertical: 'middle', horizontal: c.tipo === 'texto' ? 'left' : 'center', wrapText: true }; });
  head.height = 30;
  d.linhas.forEach((l, i) => {
    const row = ws.addRow(d.colunas.map((c, k) => (['moeda', 'numero'].includes(c.tipo) ? numero(l[k]) ?? l[k] : c.tipo === 'pct' ? (numero(l[k]) == null ? l[k] : numero(l[k]) / 100) : l[k] ?? '')));
    d.colunas.forEach((c, k) => {
      const cell = row.getCell(k + 1);
      cell.font = { size: 10 }; cell.alignment = { vertical: 'middle', horizontal: c.tipo === 'texto' ? 'left' : c.tipo === 'simnao' || c.tipo === 'link' ? 'center' : 'right', wrapText: c.tipo === 'texto' };
      if (i % 2 === 1) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEEF2F8' } };
      if (c.tipo === 'moeda') cell.numFmt = '"R$" #,##0.00';
      if (c.tipo === 'numero') cell.numFmt = '#,##0.##';
      if (c.tipo === 'pct') cell.numFmt = '0.0%';
      if (c.tipo === 'simnao') cell.font = { size: 10, bold: true, color: { argb: /^(sim|s|true|ok)$/i.test(String(cell.value)) ? 'FF15803D' : 'FFB91C1C' } };
      const url = c.tipo === 'link' ? linkDe(l[k]) : null;
      if (url) { cell.value = { text: 'Abrir', hyperlink: url }; cell.font = { size: 10, color: { argb: 'FF2563EB' }, underline: true }; }
    });
  });
  d.colunas.forEach((c, i) => {
    let mx = c.titulo.length;
    for (const l of d.linhas.slice(0, 300)) mx = Math.max(mx, String(fmt(l[i], c.tipo)).length);
    ws.getColumn(i + 1).width = c.tipo === 'link' ? 10 : Math.min(Math.max(mx + 2, 8), c.tipo === 'texto' ? 60 : 18);
  });
  ws.views = [{ state: 'frozen', ySplit: 3 }];
  if (d.linhas.length) ws.autoFilter = { from: { row: 3, column: 1 }, to: { row: 3, column: n } };
  if (d.observacoes.length) { ws.addRow([]); for (const o of d.observacoes) ws.addRow([o]); }
  await wb.xlsx.write(res); res.end();
}

export async function salvarDocumento(entrada, { agente, usuarioId } = {}) {
  const d = normalizarDocumento(entrada);
  const r = await one('INSERT INTO sede.documentos (titulo, dados, agente, usuario_id) VALUES ($1,$2,$3,$4) RETURNING id', [d.titulo, d, agente || 'central', usuarioId || null]);
  return { id: r.id, linhas: d.linhas.length, pdf: `/api/documentos/${r.id}.pdf`, excel: `/api/documentos/${r.id}.xlsx`,
    entregar_assim: `[📄 Abrir PDF](/api/documentos/${r.id}.pdf) · [📊 Baixar Excel](/api/documentos/${r.id}.xlsx)` };
}
