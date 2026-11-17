// Diagnóstico remoto: manda erros e informações do aparelho para o servidor
// (aparecem nos logs do Railway), para descobrirmos o que falha no celular.
const CHAVE = 'sede-3d';
const enviados = new Set();

export function nivel3D() {
  try {
    const q = new URLSearchParams(location.search).get('3d');
    if (q && ['normal', 'leve', 'off'].includes(q)) { localStorage.setItem(CHAVE, q); return q; }
    return localStorage.getItem(CHAVE) || 'normal';
  } catch { return 'normal'; }
}
export function definirNivel3D(n) { try { localStorage.setItem(CHAVE, n); } catch { /* */ } }

function infoAparelho() {
  let gl = null;
  try {
    const c = document.createElement('canvas');
    const g = c.getContext('webgl2') || c.getContext('webgl');
    if (g) {
      const ext = g.getExtension('WEBGL_debug_renderer_info');
      gl = {
        versao: g instanceof (window.WebGL2RenderingContext || Object) ? 2 : 1,
        gpu: ext ? g.getParameter(ext.UNMASKED_RENDERER_WEBGL) : g.getParameter(g.RENDERER),
        maxTex: g.getParameter(g.MAX_TEXTURE_SIZE),
      };
      g.getExtension('WEBGL_lose_context')?.loseContext();
    }
  } catch { /* */ }
  return { ua: navigator.userAgent, tela: `${screen.width}x${screen.height}@${devicePixelRatio}`, janela: `${innerWidth}x${innerHeight}`, mem: navigator.deviceMemory, gl };
}

export function diag(etapa, erro, extra) {
  const chave = `${etapa}:${erro?.message || ''}`;
  if (enviados.has(chave) || enviados.size > 20) return;
  enviados.add(chave);
  const corpo = {
    etapa, nivel: nivel3D(),
    erro: erro ? String(erro.stack || erro.message || erro).slice(0, 1500) : null,
    extra: extra || null,
    ...(etapa === '3d_ok' || erro ? infoAparelho() : {}),
  };
  try {
    fetch('/api/diag', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo), keepalive: true }).catch(() => {});
  } catch { /* */ }
}

window.addEventListener('error', (e) => diag('window.error', e.error || new Error(e.message)));
window.addEventListener('unhandledrejection', (e) => diag('promessa', e.reason instanceof Error ? e.reason : new Error(String(e.reason))));
