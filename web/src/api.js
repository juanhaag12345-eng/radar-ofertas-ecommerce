export async function api(path, { method = 'GET', body } = {}) {
  const r = await fetch(`/api${path}`, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
    credentials: 'same-origin',
  });
  const text = await r.text();
  let j; try { j = JSON.parse(text); } catch { j = { raw: text }; }
  if (!r.ok) {
    const e = new Error(j.erro || `Erro ${r.status}`);
    e.status = r.status;
    throw e;
  }
  return j;
}

export const brl = (v) => (v == null || v === '' || Number.isNaN(Number(v)) ? '—' : Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }));
export const pct = (v) => (v == null ? '—' : `${Number(v).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`);
export const hora = (d) => (d ? new Date(d).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '—');
export const dataHora = (d) => (d ? new Date(d).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—');
export function tempoRelativo(d) {
  if (!d) return '—';
  const s = (Date.now() - new Date(d).getTime()) / 1000;
  if (s < 60) return 'agora';
  if (s < 3600) return `há ${Math.floor(s / 60)} min`;
  if (s < 86400) return `há ${Math.floor(s / 3600)} h`;
  return `há ${Math.floor(s / 86400)} d`;
}
export function prazoTexto(d) {
  if (!d) return { txt: 'sem prazo informado', nivel: 'ok' };
  const h = (new Date(d).getTime() - Date.now()) / 3600000;
  if (h < 0) return { txt: `ATRASADO ${Math.abs(h).toFixed(0)} h`, nivel: 'atrasado' };
  if (h < 6) return { txt: `despachar em ${h < 1 ? Math.round(h * 60) + ' min' : h.toFixed(1) + ' h'}`, nivel: 'urgente' };
  if (h < 24) return { txt: `despachar até ${hora(d)}`, nivel: 'hoje' };
  return { txt: `despachar até ${dataHora(d)}`, nivel: 'ok' };
}
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function md(texto) {
  const linhas = esc(texto || '').split('\n');
  let html = ''; let lista = false; let tabela = [];
  const inline = (s) => s.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`(\/api\/[^`\s]+\.(?:pdf|xlsx))`/g, (m, u) => `<a href="${u}" target="_blank" rel="noopener">${u.endsWith('.pdf') ? '📄 Abrir PDF' : '📊 Baixar Excel'}</a>`).replace(/`(.+?)`/g, '<code>$1</code>')
    .replace(/\[([^\]]+)\]\(((?:https?:\/\/|\/api\/)[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>')
    .replace(/(^|[^"'>])(https?:\/\/[^\s)<]+)/g, '$1<a href="$2" target="_blank" rel="noopener">$2</a>');
  const fecharTabela = () => {
    if (!tabela.length) return;
    const rows = tabela.filter((r) => !/^\s*\|?\s*:?-{2,}/.test(r));
    html += '<table>' + rows.map((r, i) => '<tr>' + r.replace(/^\||\|$/g, '').split('|').map((c) => (i === 0 ? `<th>${inline(c.trim())}</th>` : `<td>${inline(c.trim())}</td>`)).join('') + '</tr>').join('') + '</table>';
    tabela = [];
  };
  for (const l of linhas) {
    if (/^\s*\|.*\|\s*$/.test(l)) { if (lista) { html += '</ul>'; lista = false; } tabela.push(l.trim()); continue; }
    fecharTabela();
    if (/^\s*[-*•]\s+/.test(l)) { if (!lista) { html += '<ul>'; lista = true; } html += `<li>${inline(l.replace(/^\s*[-*•]\s+/, ''))}</li>`; continue; }
    if (lista) { html += '</ul>'; lista = false; }
    if (/^#{1,3}\s/.test(l)) { html += `<h4>${inline(l.replace(/^#+\s/, ''))}</h4>`; continue; }
    if (!l.trim()) { html += '<br/>'; continue; }
    html += `<p>${inline(l)}</p>`;
  }
  fecharTabela();
  if (lista) html += '</ul>';
  return html;
}

export function statusEnvio(s) {
  const m = { 'pending:buffered': 'etiqueta libera amanhã', 'ready_to_ship:invoice_pending': 'falta nota fiscal', 'ready_to_ship:ready_to_print': 'pronto para imprimir etiqueta', 'ready_to_ship:printed': 'etiqueta impressa', 'handling': 'em preparação', 'pending': 'pendente' };
  return m[s] || m[String(s || '').split(':')[0]] || s || '';
}
