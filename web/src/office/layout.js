// Planta da Sede (metros). X → direita, Z → frente (para a câmera), Y ↑.
// Depósito à esquerda (x < 0), escritórios à direita (x > 4), corredor
// vertical entre eles (0..4) e dois corredores horizontais nos escritórios.

export const PREDIO = { x0: -36, x1: 34, z0: -24, z1: 22 };

const W = 7.5;
export const SALAS = {
  // fileira norte (portas para o corredor C1, z = -4)
  analista_muller: { x0: 4, x1: 4 + W, z0: -12, z1: -4, porta: 'sul', titulo: 'Compras · Müller', mesa_dx: 1.9 },
  // comprador divide a sala de Compras com o analista (mesa do lado)
  comprador: { x0: 4, x1: 4 + W, z0: -12, z1: -4, porta: 'sul', titulo: 'Compras · Müller', compartilhada: 'analista_muller', mesa_dx: -1.3 },
  pesquisador_ml: { x0: 4 + W, x1: 4 + 2 * W, z0: -12, z1: -4, porta: 'sul', titulo: 'Pesquisa de Preços' },
  especialista_ml: { x0: 4 + 2 * W, x1: 4 + 3 * W, z0: -12, z1: -4, porta: 'sul', titulo: 'Especialista ML' },
  inteligencia: { x0: 4 + 3 * W, x1: 34, z0: -12, z1: -4, porta: 'sul', titulo: 'Inteligência de Mercado' },
  // fileira do meio (portas para C1, z = 0)
  gestor: { x0: 4, x1: 4 + W, z0: 0, z1: 8, porta: 'norte', titulo: 'Gestão Comercial' },
  publicador: { x0: 4 + W, x1: 4 + 2 * W, z0: 0, z1: 8, porta: 'norte', titulo: 'Publicação ML' },
  agente_site: { x0: 4 + 2 * W, x1: 4 + 3 * W, z0: 0, z1: 8, porta: 'norte', titulo: 'Site Radar Ofertas' },
  central: { x0: 4 + 3 * W, x1: 34, z0: 0, z1: 8, porta: 'norte', titulo: 'Central' },
  // fileira sul (portas para C2, z = 12)
  reuniao: { x0: 4, x1: 19, z0: 12, z1: 22, porta: 'norte', titulo: 'Sala de Reunião' },
  diretoria: { x0: 19, x1: 34, z0: 12, z1: 22, porta: 'norte', titulo: 'Diretoria · Djow & Juan' },
  // fundos (porta para o corredor da copa, z = -13)
  contabilidade: { x0: 20, x1: 34, z0: -24, z1: -14, porta: 'sul', zc: -13, titulo: 'Contabilidade' },
  // posto do encarregado dentro do depósito (sem paredes)
  deposito: { x0: -10, x1: -2, z0: -23, z1: -15, porta: 'sul', zc: -13, aberto: true, titulo: 'Encarregado do Depósito' },
};

export const centro = (s) => ({ x: (s.x0 + s.x1) / 2, z: (s.z0 + s.z1) / 2 });
export function portaDe(s) {
  const c = centro(s);
  if (s.porta === 'sul') return { x: c.x, z: s.z1 };
  return { x: c.x, z: s.z0 };
}

// Grafo de circulação (nós nomeados) — os bonecos andam sempre por aqui
export const NOS = {
  copa: { x: 10, z: -18 },
  v_copa: { x: 2, z: -18 },
  v_c1: { x: 2, z: -2 },
  v_entrada: { x: 2, z: 1 },
  v_c2: { x: 2, z: 10 },
  dep_entrada: { x: -2, z: 1 },
  dep_corredor: { x: -10, z: 1 },
  dep_expedicao: { x: -16, z: 8 },
  dep_estantes: { x: -20, z: -4 },
  dep_recebimento: { x: -27, z: -16 },
  dep_lateral: { x: -2.5, z: -13 },
  doca: { x: -11, z: -21.8 },
  copa_leste: { x: 17, z: -13 },
};
const ARESTAS = [
  ['copa', 'v_copa'], ['v_copa', 'v_c1'], ['v_c1', 'v_entrada'], ['v_entrada', 'v_c2'], ['v_entrada', 'dep_entrada'],
  ['dep_entrada', 'dep_corredor'], ['dep_entrada', 'dep_lateral'], ['dep_lateral', 'c_deposito'], ['c_deposito', 'doca'], ['copa', 'copa_leste'], ['copa_leste', 'c_contabilidade'], ['dep_corredor', 'dep_expedicao'], ['dep_corredor', 'dep_estantes'], ['dep_estantes', 'dep_recebimento'],
];
// nós de corredor diante de cada porta
for (const [k, s] of Object.entries(SALAS)) {
  const p = portaDe(s);
  const zc = s.zc ?? (s.porta === 'sul' || (s.porta === 'norte' && s.z0 === 0) ? -2 : 10);
  NOS[`c_${k}`] = { x: p.x, z: zc };
  NOS[`porta_${k}`] = { x: p.x, z: p.z };
  NOS[`dentro_${k}`] = { x: p.x, z: p.z + (s.porta === 'sul' ? -1.4 : 1.4) };
  ARESTAS.push([`c_${k}`, `porta_${k}`], [`porta_${k}`, `dentro_${k}`]);
}
// liga os nós de corredor em linha (C1 e C2) ao corredor vertical
for (const zc of [-2, 10]) {
  const lista = Object.entries(NOS).filter(([n, p]) => n.startsWith('c_') && p.z === zc).sort((a, b) => a[1].x - b[1].x).map(([n]) => n);
  const inicio = zc === -2 ? 'v_c1' : 'v_c2';
  [inicio, ...lista].forEach((n, i, arr) => { if (i) ARESTAS.push([arr[i - 1], n]); });
}

const ADJ = {};
for (const [a, b] of ARESTAS) { (ADJ[a] ||= []).push(b); (ADJ[b] ||= []).push(a); }

export function caminho(de, para) {
  if (de === para) return [para];
  const fila = [de]; const veio = { [de]: null };
  while (fila.length) {
    const n = fila.shift();
    if (n === para) break;
    for (const v of ADJ[n] || []) if (!(v in veio)) { veio[v] = n; fila.push(v); }
  }
  if (!(para in veio)) return [para];
  const out = []; let n = para;
  while (n) { out.unshift(n); n = veio[n]; }
  return out;
}

export function noMaisProximo(x, z) {
  let melhor = null; let d = Infinity;
  for (const [n, p] of Object.entries(NOS)) {
    const dd = (p.x - x) ** 2 + (p.z - z) ** 2;
    if (dd < d) { d = dd; melhor = n; }
  }
  return melhor;
}

// Lugares de destino específicos
export function mesaDe(chave) {
  const s = SALAS[chave]; const c = centro(s);
  if (s.aberto) {
    // posto aberto (sem paredes): mantém o arranjo antigo
    const mx = c.x + (s.mesa_dx ?? 1.2); const mz = s.z1 - 2.4;
    return { mesa: { x: mx, z: mz }, cadeira: { x: mx, z: mz - 0.82 }, olhar: { x: mx, z: mz + 3 }, entrada: { x: c.x - 0.1, z: mz - 0.82 }, no: `dentro_${chave}`, legado: true, dir: 1 };
  }
  // agente de costas para a porta e de frente para a parede do fundo, onde fica a tela grande
  const dir = s.porta === 'sul' ? -1 : 1;            // sentido da porta para o fundo (eixo z)
  const zp = s.porta === 'sul' ? s.z1 : s.z0;        // parede da porta
  const zf = s.porta === 'sul' ? s.z0 : s.z1;        // parede do fundo (tela)
  const mx = c.x + (s.mesa_dx ?? 0);
  const mz = zf - dir * 2.3; const cz = mz - dir * 0.82;
  return { mesa: { x: mx, z: mz }, cadeira: { x: mx, z: cz }, olhar: { x: mx, z: mz + dir * 3 }, entrada: { x: mx, z: zp + dir * 1.4 }, no: `dentro_${chave}`, dir, zf, legado: false };
}
export function visitaDe(chave) {
  const m = mesaDe(chave);
  if (m.legado) return { x: m.mesa.x - 0.2, z: m.mesa.z + 1.0, olhar: m.cadeira, no: `dentro_${chave}` };
  return { x: m.mesa.x - 0.9, z: m.cadeira.z - m.dir * 1.0, olhar: m.cadeira, no: `dentro_${chave}` };
}
export const ASSENTOS_REUNIAO = (() => {
  const c = centro(SALAS.reuniao);
  const out = [];
  for (let i = 0; i < 4; i++) { out.push({ x: c.x - 3 + i * 2, z: c.z - 1.55, olhar: { x: c.x - 3 + i * 2, z: c.z } }); out.push({ x: c.x - 3 + i * 2, z: c.z + 1.55, olhar: { x: c.x - 3 + i * 2, z: c.z } }); }
  return out;
})();
export const QUADRO_DIRETORIA = { x: 31.5, z: 12.4 };
