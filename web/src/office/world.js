import * as THREE from 'three';
import { MapControls } from 'three/addons/controls/MapControls.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { PREDIO, SALAS, centro, portaDe, mesaDe, ASSENTOS_REUNIAO, QUADRO_DIRETORIA } from './layout.js';
import * as MOD from './modelos.js';

export function textura(w, h, desenhar) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  desenhar(ctx, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  t.userData = { canvas: c, ctx };
  return t;
}

export function rotulo(html, classe = 'rotulo') {
  const el = document.createElement('div'); el.className = classe; el.innerHTML = html;
  return new CSS2DObject(el);
}

const M = {};
function mats() {
  if (M.ok) return M;
  const piso = textura(512, 512, (g, w, h) => {
    g.fillStyle = '#7b7f86'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 9000; i++) { g.fillStyle = `rgba(${Math.random() > 0.5 ? 255 : 0},${Math.random() > 0.5 ? 255 : 0},${Math.random() > 0.5 ? 255 : 0},0.035)`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
    g.strokeStyle = 'rgba(40,40,40,0.25)'; g.lineWidth = 2; g.strokeRect(0, 0, w, h);
  });
  piso.wrapS = piso.wrapT = THREE.RepeatWrapping; piso.repeat.set(10, 10);
  const madeira = textura(256, 256, (g, w, h) => {
    g.fillStyle = '#b48a5a'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 32) { g.fillStyle = y % 64 ? '#a87f51' : '#bd9465'; g.fillRect(0, y, w, 30); g.fillStyle = 'rgba(0,0,0,.12)'; g.fillRect(0, y + 30, w, 2); }
  });
  madeira.wrapS = madeira.wrapT = THREE.RepeatWrapping; madeira.repeat.set(3, 3);
  const papelao = textura(128, 128, (g, w, h) => {
    g.fillStyle = '#c69c6d'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#d8b07e'; g.fillRect(0, h * 0.44, w, h * 0.12);
    g.fillStyle = 'rgba(0,0,0,.08)'; g.fillRect(w * 0.48, 0, w * 0.04, h);
  });
  Object.assign(M, {
    ok: true,
    piso: new THREE.MeshStandardMaterial({ map: piso, roughness: 0.92, metalness: 0.02 }),
    pisoEscritorio: new THREE.MeshStandardMaterial({ map: madeira, roughness: 0.7 }),
    carpete: new THREE.MeshStandardMaterial({ color: '#3b4252', roughness: 1 }),
    paredeExt: new THREE.MeshStandardMaterial({ color: '#d9dde2', roughness: 0.9 }),
    vidro: new THREE.MeshStandardMaterial({ color: '#bfe3ff', transparent: true, opacity: 0.16, roughness: 0.05, metalness: 0.1, depthWrite: false }),
    aluminio: new THREE.MeshStandardMaterial({ color: '#9aa3ad', roughness: 0.35, metalness: 0.8 }),
    laranja: new THREE.MeshStandardMaterial({ color: '#f07a1a', roughness: 0.5, metalness: 0.3 }),
    azulViga: new THREE.MeshStandardMaterial({ color: '#2b5fb4', roughness: 0.5, metalness: 0.3 }),
    papelao: new THREE.MeshStandardMaterial({ map: papelao, roughness: 0.85 }),
    palete: new THREE.MeshStandardMaterial({ color: '#a77b4f', roughness: 0.9 }),
    mesa: new THREE.MeshStandardMaterial({ color: '#f2efe9', roughness: 0.5 }),
    mesaPerna: new THREE.MeshStandardMaterial({ color: '#30343b', roughness: 0.4, metalness: 0.6 }),
    cadeira: new THREE.MeshStandardMaterial({ color: '#1f2937', roughness: 0.6 }),
    tela: new THREE.MeshStandardMaterial({ color: '#0b1220', roughness: 0.3, emissive: '#0b1220' }),
    planta: new THREE.MeshStandardMaterial({ color: '#2f8f4e', roughness: 0.8 }),
    vaso: new THREE.MeshStandardMaterial({ color: '#e7e2d8', roughness: 0.6 }),
    amarelo: new THREE.MeshStandardMaterial({ color: '#ffd400', roughness: 0.6 }),
    preto: new THREE.MeshStandardMaterial({ color: '#16181d', roughness: 0.6 }),
    esteira: new THREE.MeshStandardMaterial({ color: '#2a2e35', roughness: 0.5, metalness: 0.4 }),
  });
  return M;
}

function caixa(w, h, d, mat, x, y, z, { sombra = true, recebe = true } = {}) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z); m.castShadow = sombra; m.receiveShadow = recebe;
  return m;
}

function faixaChao(grupo, x0, z0, x1, z1, cor = '#ffd400') {
  const mat = new THREE.MeshBasicMaterial({ color: cor });
  const e = 0.12;
  const add = (w, d, x, z) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat); m.rotation.x = -Math.PI / 2; m.position.set(x, 0.012, z); grupo.add(m); };
  add(x1 - x0, e, (x0 + x1) / 2, z0); add(x1 - x0, e, (x0 + x1) / 2, z1); add(e, z1 - z0, x0, (z0 + z1) / 2); add(e, z1 - z0, x1, (z0 + z1) / 2);
}

function textoChao(grupo, texto, x, z, w = 8, cor = '#ffd400', rot = 0) {
  const t = textura(1024, 160, (g, W, H) => {
    g.clearRect(0, 0, W, H); g.fillStyle = cor; g.textAlign = 'center'; g.textBaseline = 'middle';
    let tam = 92; g.font = `700 ${tam}px Space Grotesk, Inter, sans-serif`;
    while (g.measureText(texto).width > W * 0.94 && tam > 30) { tam -= 4; g.font = `700 ${tam}px Space Grotesk, Inter, sans-serif`; }
    g.fillText(texto, W / 2, H / 2 + 4);
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, w * 160 / 1024), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; m.rotation.z = rot; m.position.set(x, 0.015, z);
  grupo.add(m);
  return m;
}

function paredeVidro(grupo, x0, z0, x1, z1, { porta = null, altura = 2.6 } = {}) {
  const m = mats();
  const horizontal = z0 === z1;
  const comp = horizontal ? Math.abs(x1 - x0) : Math.abs(z1 - z0);
  const segs = porta ? [[0, porta - 0.75], [porta + 0.75, comp]] : [[0, comp]];
  for (const [a, b] of segs) {
    if (b - a < 0.05) continue;
    const meio = (a + b) / 2; const tam = b - a;
    const px = horizontal ? Math.min(x0, x1) + meio : x0; const pz = horizontal ? z0 : Math.min(z0, z1) + meio;
    const v = new THREE.Mesh(new THREE.BoxGeometry(horizontal ? tam : 0.05, altura, horizontal ? 0.05 : tam), m.vidro);
    v.position.set(px, altura / 2, pz); v.renderOrder = 2; grupo.add(v);
    grupo.add(caixa(horizontal ? tam : 0.08, 0.08, horizontal ? 0.08 : tam, m.aluminio, px, altura, pz, { sombra: false }));
    grupo.add(caixa(horizontal ? tam : 0.08, 0.1, horizontal ? 0.08 : tam, m.aluminio, px, 0.05, pz, { sombra: false }));
    for (let i = a; i <= b + 0.01; i += Math.max(1.2, (b - a) / Math.ceil((b - a) / 2.4))) {
      const qx = horizontal ? Math.min(x0, x1) + i : x0; const qz = horizontal ? z0 : Math.min(z0, z1) + i;
      grupo.add(caixa(0.07, altura, 0.07, m.aluminio, qx, altura / 2, qz, { sombra: false }));
    }
  }
}

function planta(grupo, x, z, s = 1, tipo) {
  const p = MOD.planta(s, tipo || (Math.random() > 0.5 ? 'alta' : 'folhagem'));
  p.position.set(x, 0, z); p.rotation.y = Math.random() * 6; grupo.add(p);
}

function cadeira(grupo, x, z, rotY, tipo = 'escritorio', cor) {
  const g = tipo === 'reuniao' ? MOD.cadeiraReuniao(cor) : MOD.cadeiraEscritorio(cor);
  g.position.set(x, 0, z); g.rotation.y = rotY; grupo.add(g);
  return g;
}

export function telaMonitor(cor = '#3483fa') { return MOD.telaTextura(cor); }

export function escreverTela(tex, { titulo, linhas = [], cor = '#3483fa', status = 'ocioso' }) {
  const { ctx: g, canvas } = tex.userData; const w = canvas.width; const h = canvas.height;
  g.fillStyle = '#0b1220'; g.fillRect(0, 0, w, h);
  g.fillStyle = cor; g.fillRect(0, 0, w, 44);
  g.fillStyle = '#0b1220'; g.font = '700 26px Inter, sans-serif'; g.textBaseline = 'middle'; g.fillText(titulo || '', 14, 23);
  const corStatus = { trabalhando: '#22c55e', executando: '#22c55e', reuniao: '#f59e0b', levando_proposta: '#a855f7', conversando: '#38bdf8', alerta: '#ef4444' }[status] || '#64748b';
  g.fillStyle = corStatus; g.beginPath(); g.arc(w - 26, 23, 10, 0, Math.PI * 2); g.fill();
  g.font = '500 24px JetBrains Mono, monospace'; g.fillStyle = '#cbd5e1';
  linhas.slice(0, 7).forEach((l, i) => { g.fillText(String(l).slice(0, 34), 16, 78 + i * 34); });
  tex.needsUpdate = true;
}

// Tela grande na parede do fundo da sala, de frente para o agente (mostra o que ele está fazendo)
export function escreverTelaGrande(tex, { nome, cargo, cor = '#3483fa', status = 'ocioso', atividade, eventos = [], pendentes = 0, ultimoCiclo }) {
  const { ctx: g, canvas } = tex.userData; const w = canvas.width; const h = canvas.height;
  g.fillStyle = '#0b1220'; g.fillRect(0, 0, w, h);
  g.fillStyle = cor; g.fillRect(0, 0, w, 92);
  g.fillStyle = '#0b1220'; g.textBaseline = 'middle'; g.font = '800 46px Inter, sans-serif'; g.fillText(`${nome || ''}`, 28, 36);
  g.font = '600 28px Inter, sans-serif'; g.fillText(`${cargo || ''}`, 28, 70);
  const ativo = ['trabalhando', 'executando', 'reuniao', 'levando_proposta', 'conversando'].includes(status);
  const corStatus = { trabalhando: '#22c55e', executando: '#22c55e', reuniao: '#f59e0b', levando_proposta: '#a855f7', conversando: '#38bdf8', alerta: '#ef4444' }[status] || '#64748b';
  const rot = { trabalhando: 'TRABALHANDO', executando: 'EXECUTANDO', reuniao: 'EM REUNIÃO', levando_proposta: 'LEVANDO PROPOSTA', conversando: 'CONVERSANDO', alerta: 'ALERTA' }[status] || 'DISPONÍVEL';
  g.textAlign = 'right'; g.font = '800 30px Inter, sans-serif'; g.fillStyle = '#0b1220'; g.fillText(rot, w - 62, 46);
  g.textAlign = 'left'; g.fillStyle = corStatus; g.beginPath(); g.arc(w - 36, 46, ativo ? 13 : 10, 0, Math.PI * 2); g.fill();
  // agora
  g.fillStyle = '#94a3b8'; g.font = '700 24px Inter, sans-serif'; g.fillText('AGORA', 28, 128);
  g.fillStyle = '#f8fafc'; g.font = '600 40px Inter, sans-serif';
  const quebrar = (txt, max, n) => { const ps = String(txt || '').split(' '); const ls = []; let l = ''; for (const p of ps) { if ((l + ' ' + p).trim().length > max) { ls.push(l); l = p; } else l = (l + ' ' + p).trim(); } if (l) ls.push(l); return ls.slice(0, n); };
  quebrar(atividade || 'Disponível — aguardando a próxima tarefa', 44, 2).forEach((l, i) => g.fillText(l, 28, 170 + i * 50));
  // últimas ações
  g.fillStyle = '#94a3b8'; g.font = '700 24px Inter, sans-serif'; g.fillText('ÚLTIMAS AÇÕES', 28, 292);
  g.font = '500 30px JetBrains Mono, monospace';
  eventos.slice(0, 5).forEach((e, i) => { g.fillStyle = '#64748b'; g.fillText(e.hora, 28, 338 + i * 48); g.fillStyle = '#cbd5e1'; g.fillText(String(e.titulo).slice(0, 52), 150, 338 + i * 48); });
  if (!eventos.length) { g.fillStyle = '#475569'; g.fillText('Nenhuma ação registrada ainda.', 28, 338); }
  // rodapé
  g.fillStyle = '#111c33'; g.fillRect(0, h - 64, w, 64);
  g.fillStyle = pendentes ? '#fbbf24' : '#94a3b8'; g.font = '700 28px Inter, sans-serif'; g.fillText(`Propostas pendentes: ${pendentes}`, 28, h - 32);
  g.textAlign = 'right'; g.fillStyle = '#94a3b8'; g.font = '500 26px Inter, sans-serif'; g.fillText(`Último ciclo: ${ultimoCiclo || '—'}`, w - 28, h - 32); g.textAlign = 'left';
  tex.needsUpdate = true;
}

function telaParede(grupo, chave, cor, interativos) {
  const s = SALAS[chave]; const { mesa, zf } = mesaDe(chave);
  const c = document.createElement('canvas'); c.width = 1280; c.height = 640;
  const g = c.getContext('2d'); g.fillStyle = '#0b1220'; g.fillRect(0, 0, 1280, 640); g.fillStyle = cor; g.fillRect(0, 0, 1280, 92);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; tex.userData = { canvas: c, ctx: g, grande: true };
  const larg = s.compartilhada || chave === 'analista_muller' ? 2.8 : 3.4; const alt = larg / 2; const yc = 1.5;
  const norte = s.porta === 'norte'; const sinal = norte ? -1 : 1; // para dentro da sala
  const moldura = new THREE.Mesh(new THREE.BoxGeometry(larg + 0.16, alt + 0.16, 0.08), new THREE.MeshStandardMaterial({ color: '#0f1115', roughness: 0.5 }));
  moldura.position.set(mesa.x, yc, zf + sinal * 0.04); grupo.add(moldura);
  const mat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false });
  const dentro = new THREE.Mesh(new THREE.PlaneGeometry(larg, alt), mat);
  dentro.position.set(mesa.x, yc, zf + sinal * 0.085); if (norte) dentro.rotation.y = Math.PI;
  grupo.add(dentro); dentro.userData.hover = { tipo: 'agente', chave }; interativos.push(dentro);
  if (norte) { // a câmera olha do sul: espelha a tela pelo lado de fora da parede para ela também aparecer
    const fora = new THREE.Mesh(new THREE.PlaneGeometry(larg, alt), mat);
    fora.position.set(mesa.x, yc, zf + 0.085); grupo.add(fora); fora.userData.hover = { tipo: 'agente', chave }; interativos.push(fora);
  }
  return tex;
}

function mesaTrabalho(grupo, chave, cor, interativos) {
  const s = SALAS[chave]; const { mesa, cadeira: cad, legado } = mesaDe(chave);
  const madeira = ['#c8a27a', '#b9875a', '#d9bf98'][Math.floor(Math.random() * 3)];
  const corCad = ['#1f2937', '#374151', '#1e3a5f'][Math.floor(Math.random() * 3)];
  if (legado) {
    const tex = telaMonitor(cor);
    const m = MOD.mesaEscritorio({ tex, corCaneca: cor, madeira });
    m.position.set(mesa.x, 0, mesa.z); m.rotation.y = 0; grupo.add(m);
    cadeira(grupo, cad.x, cad.z, Math.PI, 'escritorio', corCad);
    return { tela: tex };
  }
  const norte = s.porta === 'norte';
  const m = MOD.mesaEscritorio({ corCaneca: cor, madeira });
  m.position.set(mesa.x, 0, mesa.z); m.rotation.y = norte ? 0 : Math.PI; grupo.add(m);
  cadeira(grupo, cad.x, cad.z, norte ? Math.PI : 0, 'escritorio', corCad);
  return { tela: telaParede(grupo, chave, cor, interativos) };
}

export function criarMundo(container, nivel = 'normal') {
  const m = mats();
  const celular = matchMedia('(pointer: coarse)').matches || window.innerWidth < 760;
  const leve = celular || nivel === 'leve';
  const renderer = new THREE.WebGLRenderer({ antialias: !leve, depth: true, precision: 'highp', powerPreference: leve ? 'default' : 'high-performance', failIfMajorPerformanceCaveat: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, leve ? 1 : 2));
  renderer.setSize(container.clientWidth, container.clientHeight);
  renderer.shadowMap.enabled = !leve; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.92;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  container.appendChild(renderer.domElement);

  const labels = new CSS2DRenderer();
  labels.setSize(container.clientWidth, container.clientHeight);
  labels.domElement.className = 'camada-rotulos';
  container.appendChild(labels.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#0e1116');
  scene.fog = new THREE.Fog('#0e1116', 110, 190);
  if (!leve) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
  }

  const camera = new THREE.PerspectiveCamera(42, container.clientWidth / container.clientHeight, 1.5, 300);
  camera.position.set(-6, 62, 58);

  const controls = new MapControls(camera, labels.domElement);
  controls.enableDamping = true; controls.dampingFactor = 0.08;
  controls.screenSpacePanning = false; controls.zoomToCursor = true;
  controls.minDistance = 1.2; controls.maxDistance = 140; controls.maxPolarAngle = Math.PI * 0.46;
  controls.target.set(-2, 0, 0);
  controls.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.ROTATE };
  controls.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_ROTATE };
  controls.zoomSpeed = celular ? 1.4 : 1;

  scene.add(new THREE.HemisphereLight('#dfe8ff', '#3a3226', leve ? 1.35 : 0.75));
  if (leve) scene.add(new THREE.AmbientLight('#ffffff', 0.45)); // compensa a falta do reflexo de ambiente
  const sol = new THREE.DirectionalLight('#fff4e0', 2.1);
  sol.position.set(-30, 60, 35); sol.castShadow = !leve;
  sol.shadow.mapSize.set(celular ? 1024 : 4096, celular ? 1024 : 4096);
  Object.assign(sol.shadow.camera, { left: -60, right: 60, top: 50, bottom: -50, near: 1, far: 160 });
  sol.shadow.bias = -0.0004; sol.shadow.normalBias = 0.03;
  scene.add(sol);

  const mundo = new THREE.Group(); scene.add(mundo);
  const interativos = []; // objetos com userData.hover
  const telas = {}; const dinamico = { esteira: [], luzes: [] };

  // ----- terreno e pisos -----
  const terreno = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshStandardMaterial({ color: '#1a1f27', roughness: 1 }));
  terreno.rotation.x = -Math.PI / 2; terreno.position.y = -0.02; terreno.receiveShadow = true; scene.add(terreno);
  const pisoDep = new THREE.Mesh(new THREE.PlaneGeometry(PREDIO.x1 - PREDIO.x0, PREDIO.z1 - PREDIO.z0), m.piso);
  pisoDep.rotation.x = -Math.PI / 2; pisoDep.position.set((PREDIO.x0 + PREDIO.x1) / 2, 0, (PREDIO.z0 + PREDIO.z1) / 2); pisoDep.receiveShadow = true; mundo.add(pisoDep);
  const pisoOf = new THREE.Mesh(new THREE.PlaneGeometry(30, PREDIO.z1 - PREDIO.z0), m.pisoEscritorio);
  pisoOf.rotation.x = -Math.PI / 2; pisoOf.position.set(19, 0.006, (PREDIO.z0 + PREDIO.z1) / 2); pisoOf.receiveShadow = true; mundo.add(pisoOf);
  for (const k of Object.keys(SALAS)) {
    const s = SALAS[k];
    if (s.aberto || s.compartilhada) continue;
    const tapete = new THREE.Mesh(new THREE.PlaneGeometry(s.x1 - s.x0 - 0.3, s.z1 - s.z0 - 0.3), k === 'diretoria' || k === 'reuniao' ? new THREE.MeshStandardMaterial({ color: '#2c3446', roughness: 1 }) : m.carpete);
    tapete.rotation.x = -Math.PI / 2; tapete.position.set((s.x0 + s.x1) / 2, 0.01, (s.z0 + s.z1) / 2); tapete.receiveShadow = true; mundo.add(tapete);
  }

  // ----- paredes externas baixas (vista em corte) -----
  const hExt = 3.4;
  const ext = [
    [PREDIO.x0, PREDIO.z0, PREDIO.x1, PREDIO.z0], [PREDIO.x0, PREDIO.z0, PREDIO.x0, PREDIO.z1], [PREDIO.x1, PREDIO.z0, PREDIO.x1, PREDIO.z1],
  ];
  for (const [x0, z0, x1, z1] of ext) {
    const hor = z0 === z1; const comp = hor ? x1 - x0 : z1 - z0;
    mundo.add(caixa(hor ? comp : 0.35, hExt, hor ? 0.35 : comp, m.paredeExt, hor ? (x0 + x1) / 2 : x0, hExt / 2, hor ? z0 : (z0 + z1) / 2));
  }
  // frente baixa (mureta) para não esconder nada
  mundo.add(caixa(PREDIO.x1 - PREDIO.x0, 0.6, 0.3, m.paredeExt, (PREDIO.x0 + PREDIO.x1) / 2, 0.3, PREDIO.z1));
  // divisória depósito × escritórios com passagem
  mundo.add(caixa(0.3, hExt, -1 - PREDIO.z0, m.paredeExt, 0, hExt / 2, (PREDIO.z0 - 1) / 2));
  mundo.add(caixa(0.3, hExt, PREDIO.z1 - 3, m.paredeExt, 0, hExt / 2, (PREDIO.z1 + 3) / 2));
  const portal = caixa(0.4, 0.4, 4.4, m.amarelo, 0, hExt - 0.2, 1); mundo.add(portal);

  // ----- salas de escritório -----
  for (const [k, s] of Object.entries(SALAS)) {
    const p = portaDe(s);
    if (s.compartilhada) continue;
    if (s.aberto) { const pl = rotulo(`<span>${s.titulo}</span>`, 'placa-sala'); pl.position.set(centro(s).x, 2.6, s.z1); mundo.add(pl); continue; }
    const horizPorta = (s.porta === 'sul' ? s.z1 : s.z0);
    paredeVidro(mundo, s.x0, horizPorta, s.x1, horizPorta, { porta: p.x - s.x0 });
    const outra = s.porta === 'sul' ? s.z0 : s.z1;
    if (!(s.z0 === -12 && s.porta === 'sul') && !(s.z1 === 22)) paredeVidro(mundo, s.x0, outra, s.x1, outra);
    if (s.z0 === -12) paredeVidro(mundo, s.x0, s.z0, s.x1, s.z0);
    paredeVidro(mundo, s.x0, s.z0, s.x0, s.z1);
    // placa da sala
    const c = centro(s);
    const placa = rotulo(`<span>${s.titulo}</span>`, 'placa-sala');
    placa.position.set(c.x, 2.9, horizPorta); mundo.add(placa);
  }

  // mesas dos agentes
  const CORES = { analista_muller: '#e8a23a', pesquisador_ml: '#f5d90a', especialista_ml: '#3483fa', inteligencia: '#ec4899', gestor: '#22c55e', publicador: '#a855f7', agente_site: '#06b6d4', contabilidade: '#64748b', deposito: '#f59e0b', comprador: '#0ea5a4' };
  for (const [k, cor] of Object.entries(CORES)) {
    const { tela } = mesaTrabalho(mundo, k, cor, interativos);
    telas[k] = tela;
    const s = SALAS[k];
    if (s.aberto || s.compartilhada) continue;
    planta(mundo, s.x1 - 0.6, s.porta === 'sul' ? s.z0 + 0.6 : s.z1 - 0.6, 0.9);
    // estante/arquivo
    if (k !== 'analista_muller') { const e = MOD.estanteLivros(1.5); e.position.set(s.x0 + 1.15, 0, s.porta === 'sul' ? s.z0 + 0.3 : s.z1 - 0.3); e.rotation.y = s.porta === 'sul' ? Math.PI : 0; mundo.add(e); }
    // faixa de cor da sala
    const faixa = new THREE.Mesh(new THREE.PlaneGeometry(s.x1 - s.x0 - 0.4, 0.18), new THREE.MeshBasicMaterial({ color: cor }));
    faixa.rotation.x = -Math.PI / 2; faixa.position.set((s.x0 + s.x1) / 2, 0.02, s.porta === 'sul' ? s.z1 - 0.3 : s.z0 + 0.3); mundo.add(faixa);
  }

  // ----- Contabilidade: arquivos e calendário fiscal -----
  {
    const s = SALAS.contabilidade;
    for (let i = 0; i < 4; i++) {
      const arq = new THREE.Group();
      arq.add(new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.35, 0.62), new THREE.MeshStandardMaterial({ color: '#9ca3af', roughness: 0.35, metalness: 0.6 })));
      for (let g = 0; g < 4; g++) { const pux = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.025, 0.03), new THREE.MeshStandardMaterial({ color: '#e5e7eb', metalness: 1, roughness: 0.2 })); pux.position.set(0, 0.45 - g * 0.32, 0.32); arq.add(pux); }
      arq.position.set(s.x1 - 0.45, 0.675, s.z0 + 1.2 + i * 0.66); arq.rotation.y = -Math.PI / 2; arq.children.forEach((m) => { m.castShadow = true; }); mundo.add(arq);
    }
    { const e = MOD.estanteLivros(2.2); e.position.set(s.x0 + 1.4, 0, s.z0 + 0.3); e.rotation.y = Math.PI; mundo.add(e); }
    planta(mundo, s.x0 + 0.6, s.z1 - 0.7, 1.1, 'alta');
    const cal = textura(1200, 800, (g, w, h) => { g.fillStyle = '#fbfbf8'; g.fillRect(0, 0, w, h); });
    const cm = new THREE.Mesh(new THREE.BoxGeometry(4.2, 2.8, 0.06), [m.aluminio, m.aluminio, m.aluminio, m.aluminio, new THREE.MeshBasicMaterial({ map: cal }), m.aluminio]);
    cm.position.set(s.x0 + 6.2, 1.9, s.z0 + 0.3); mundo.add(cm);
    cm.userData.hover = { tipo: 'calendario' }; interativos.push(cm);
    telas.calendario = cal;
  }
  // ----- Posto do encarregado (depósito) -----
  {
    const s = SALAS.deposito;
    for (let i = 0; i < 5; i++) mundo.add(caixa(0.6, 0.45, 0.5, m.papelao, s.x0 + 0.8 + (i % 3) * 0.65, 0.225 + Math.floor(i / 3) * 0.45, s.z0 + 0.7));
    const quadroD = textura(512, 300, (g, w, h) => { g.fillStyle = '#1f2937'; g.fillRect(0, 0, w, h); });
    const qd = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.3, 0.05), [m.preto, m.preto, m.preto, m.preto, new THREE.MeshBasicMaterial({ map: quadroD }), m.preto]);
    qd.position.set(s.x0 + 4.2, 1.6, s.z0 + 0.15); mundo.add(qd);
    telas.quadroDeposito = quadroD;
    textoChao(mundo, 'DOCA DE RECEBIMENTO', -22, -20.5, 9, '#22c55e');
  }

  // ----- Sala de reunião -----
  {
    const s = SALAS.reuniao; const c = centro(s);
    const tampo = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 0.08, 40), new THREE.MeshStandardMaterial({ color: '#efe9df', roughness: 0.4 }));
    tampo.scale.set(4.6, 1, 1.2); tampo.position.set(c.x, 0.76, c.z); tampo.castShadow = tampo.receiveShadow = true; mundo.add(tampo);
    mundo.add(caixa(0.5, 0.72, 0.5, m.mesaPerna, c.x - 2.5, 0.36, c.z)); mundo.add(caixa(0.5, 0.72, 0.5, m.mesaPerna, c.x + 2.5, 0.36, c.z));
    ASSENTOS_REUNIAO.forEach((a) => cadeira(mundo, a.x, a.z, a.z < c.z ? Math.PI : 0, 'reuniao', '#f1f5f9'));
    // quadro (whiteboard) inteligente
    const quadro = textura(1600, 900, (g, w, h) => { g.fillStyle = '#fbfbf8'; g.fillRect(0, 0, w, h); });
    const qm = new THREE.Mesh(new THREE.BoxGeometry(6.2, 3.5, 0.08), [m.aluminio, m.aluminio, m.aluminio, m.aluminio, new THREE.MeshBasicMaterial({ map: quadro }), m.aluminio]);
    qm.position.set(c.x, 2.05, s.z1 - 0.25); qm.rotation.y = Math.PI; mundo.add(qm);
    qm.userData.hover = { tipo: 'quadro' }; interativos.push(qm);
    telas.quadro = quadro;
    planta(mundo, s.x0 + 0.7, s.z1 - 0.7, 1.2); planta(mundo, s.x1 - 0.7, s.z1 - 0.7, 1.2);
  }

  // ----- Diretoria (Djow & Juan) -----
  {
    const s = SALAS.diretoria; const c = centro(s);
    const tex = telaMonitor('#f97316'); telas.diretoria = tex;
    dinamico.diretores = [];
    const DIRETORES = [
      { nome: 'Djow', x: c.x - 2.6, visual: { sexo: 'm', pele: '#d9a066', cabelo: 'curto', cabeloCor: '#1a120c', tipo: 'polo', camisa: '#111827', calca: '#1f2937', barba: true, relogio: true, corCracha: '#f97316' } },
      { nome: 'Juan', x: c.x + 2.4, visual: { sexo: 'm', pele: '#e0ac69', cabelo: 'curto', cabeloCor: '#2b1d14', tipo: 'blazer', camisa: '#1e3a8a', camisaInterna: '#f8fafc', calca: '#1f2937', relogio: true, corCracha: '#f97316' } },
    ];
    DIRETORES.forEach((d, i) => {
      const md = MOD.mesaEscritorio({ larg: 2.0, prof: 0.95, madeira: '#5b3a24', tex: i === 0 ? tex : telaMonitor('#f97316'), corCaneca: '#111827' });
      md.position.set(d.x, 0, s.z0 + 3.6); md.rotation.y = 0; mundo.add(md);
      cadeira(mundo, d.x, s.z0 + 2.75, Math.PI, 'escritorio', '#111827').scale.setScalar(1.1);
      cadeira(mundo, d.x - 0.5, s.z0 + 4.75, 0, 'reuniao', '#e7e5e4');
      const pessoa = MOD.criarPessoa(d.visual);
      const obj = new THREE.Group(); obj.add(pessoa.raiz); pessoa.raiz.scale.setScalar(1.08);
      obj.position.set(d.x, 0, s.z0 + 2.75); obj.rotation.y = Math.PI; mundo.add(obj);
      const tag = rotulo(`<i style="background:#f97316"></i><b>${d.nome}</b><small>Diretor</small>`, 'rotulo rotulo-agente rotulo-diretor'); tag.position.set(0, 2.15, 0); obj.add(tag);
      obj.traverse((o) => { o.userData.hover = { tipo: 'diretor', nome: d.nome }; });
      dinamico.diretores.push({ pessoa, obj, fase: i * 7 });
    });
    { const so = MOD.sofa('#334155', 2.6); so.position.set(s.x0 + 2.2, 0, s.z0 + 1.8); mundo.add(so); }
    { const e = MOD.estanteLivros(2.0); e.position.set(c.x, 0, s.z1 - 0.3); e.rotation.y = Math.PI; mundo.add(e); }
    planta(mundo, s.x1 - 0.8, s.z1 - 0.8, 1.3, 'alta'); planta(mundo, s.x0 + 0.7, s.z1 - 0.7, 1.1, 'folhagem');
    // painel de aprovações (cartões físicos)
    const painel = new THREE.Group();
    const base = caixa(3.4, 2.2, 0.12, new THREE.MeshStandardMaterial({ color: '#1f2937', roughness: 0.5 }), 0, 1.75, 0);
    painel.add(base);
    const titulo = textura(512, 64, (g, w, h) => { g.fillStyle = '#f97316'; g.fillRect(0, 0, w, h); g.fillStyle = '#111'; g.font = '700 34px Space Grotesk, sans-serif'; g.textBaseline = 'middle'; g.fillText('APROVAÇÕES DA DIRETORIA', 16, 34); });
    const tt = new THREE.Mesh(new THREE.PlaneGeometry(3.3, 0.4), new THREE.MeshBasicMaterial({ map: titulo })); tt.position.set(0, 2.62, 0.07); painel.add(tt);
    painel.position.set(s.x1 - 0.3, 0, c.z - 1.5); painel.rotation.y = -Math.PI / 2;
    base.userData.hover = { tipo: 'aprovacoes' }; interativos.push(base);
    mundo.add(painel);
    dinamico.painelAprovacoes = painel;
  }

  // ----- Central (hub com holograma) -----
  {
    const s = SALAS.central; const c = centro(s);
    const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.3, 0.5, 32), new THREE.MeshStandardMaterial({ color: '#1f2937', metalness: 0.6, roughness: 0.3 }));
    pedestal.position.set(c.x, 0.25, c.z + 0.6); mundo.add(pedestal);
    const orb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.75, 3), new THREE.MeshStandardMaterial({ color: '#f97316', emissive: '#f97316', emissiveIntensity: 1.6, roughness: 0.2, wireframe: false, transparent: true, opacity: 0.85 }));
    orb.position.set(c.x, 1.9, c.z + 0.6); mundo.add(orb);
    const anel = new THREE.Mesh(new THREE.TorusGeometry(1.2, 0.03, 8, 64), new THREE.MeshBasicMaterial({ color: '#fdba74' }));
    anel.position.copy(orb.position); anel.rotation.x = Math.PI / 2.4; mundo.add(anel);
    const luz = new THREE.PointLight('#f97316', 6, 9, 1.6); luz.position.copy(orb.position); mundo.add(luz);
    orb.userData.hover = { tipo: 'central' }; interativos.push(orb);
    dinamico.orb = orb; dinamico.anel = anel; orb.userData.manter = true; anel.userData.manter = true;
    const tag = rotulo('<b>CENTRAL</b><small>IA que coordena tudo · clique para conversar</small>', 'rotulo rotulo-central');
    tag.position.set(c.x, 3.2, c.z + 0.6); mundo.add(tag);
    // TV de KPIs
    const tv = textura(1024, 576, (g, w, h) => { g.fillStyle = '#0b1220'; g.fillRect(0, 0, w, h); });
    const tvm = new THREE.Mesh(new THREE.BoxGeometry(3.6, 2.05, 0.08), [m.preto, m.preto, m.preto, m.preto, m.preto, new THREE.MeshBasicMaterial({ map: tv })]);
    tvm.position.set(c.x, 2.0, s.z1 - 0.2); tvm.rotation.y = Math.PI; mundo.add(tvm);
    tvm.userData.hover = { tipo: 'tv' }; interativos.push(tvm);
    telas.tv = tv;
  }

  // ----- Copa / café (destino de ociosos) -----
  {
    const cx = 10; const cz = -18;
    mundo.add(caixa(3.2, 0.92, 0.65, new THREE.MeshStandardMaterial({ color: '#e7e5e4', roughness: 0.4 }), cx - 3, 0.46, -23.3));
    mundo.add(caixa(3.25, 0.04, 0.7, new THREE.MeshStandardMaterial({ color: '#57534e', roughness: 0.3 }), cx - 3, 0.94, -23.3));
    { const mc = MOD.maquinaCafe(); mc.position.set(cx - 3.8, 0.96, -23.3); mc.rotation.y = Math.PI; mundo.add(mc); }
    { const b = MOD.bebedouro(); b.position.set(cx - 0.8, 0, -23.3); mundo.add(b); }
    const mesaCafe = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.04, 32), new THREE.MeshStandardMaterial({ color: '#f5f5f4', roughness: 0.3 })); mesaCafe.position.set(cx + 1, 1.05, cz); mesaCafe.castShadow = true; mundo.add(mesaCafe);
    mundo.add(caixa(0.06, 1.02, 0.06, m.mesaPerna, cx + 1, 0.51, cz));
    planta(mundo, cx + 6, -22.5, 1.4, 'alta'); planta(mundo, 5, -22.5, 1.1);
    textoChao(mundo, 'COPA', cx + 2, -14.5, 4, '#ffffff55');
  }

  // ----- DEPÓSITO -----
  const dep = new THREE.Group(); mundo.add(dep);
  textoChao(dep, 'DEPÓSITO', -18, -22.2, 12, '#ffd40088');
  // Estantes porta-palete (cada slot = 1 item do catálogo Müller)
  const ESTANTES = [];
  const fileiras = [{ z: -19.5, nome: 'A' }, { z: -13.5, nome: 'B' }, { z: -7.5, nome: 'C' }];
  const niveis = [0.15, 1.75, 3.35];
  const vaos = 9; const larguraVao = 2.3; const x0E = -33;
  for (const f of fileiras) {
    for (let v = 0; v <= vaos; v++) {
      const x = x0E + v * larguraVao;
      for (const dz of [-0.55, 0.55]) dep.add(caixa(0.1, 4.6, 0.1, m.laranja, x, 2.3, f.z + dz));
    }
    for (const y of niveis.slice(1).concat([4.6])) {
      for (const dz of [-0.55, 0.55]) dep.add(caixa(vaos * larguraVao, 0.12, 0.08, m.azulViga, x0E + (vaos * larguraVao) / 2, y - 0.08, f.z + dz, { sombra: false }));
    }
    const placa = rotulo(`<span>Corredor ${f.nome}</span>`, 'placa-corredor');
    placa.position.set(x0E - 1.2, 4.9, f.z); dep.add(placa);
    for (let v = 0; v < vaos; v++) for (const y of niveis) for (const lado of [0, 1]) {
      ESTANTES.push({ x: x0E + v * larguraVao + larguraVao / 2 + (lado ? 0.48 : -0.48), y: y + 0.45, z: f.z, corredor: f.nome });
    }
  }
  const geoSlot = new THREE.BoxGeometry(0.88, 0.85, 1.0);
  const slots = new THREE.InstancedMesh(geoSlot, new THREE.MeshStandardMaterial({ map: m.papelao.map, roughness: 0.85 }), ESTANTES.length);
  slots.castShadow = true; slots.receiveShadow = true;
  const dummy = new THREE.Object3D(); const corBase = new THREE.Color('#ffffff');
  ESTANTES.forEach((p, i) => { dummy.position.set(p.x, p.y, p.z); dummy.scale.set(1, 1, 1); dummy.updateMatrix(); slots.setMatrixAt(i, dummy.matrix); slots.setColorAt(i, corBase); });
  slots.userData.hover = { tipo: 'estante' }; interativos.push(slots);
  dep.add(slots);

  // Esteira até a expedição
  {
    const z = 1.2; const xa = -32; const xb = -6;
    dep.add(caixa(xb - xa, 0.12, 1.2, m.esteira, (xa + xb) / 2, 0.82, z));
    for (let x = xa; x <= xb; x += 3) { dep.add(caixa(0.12, 0.8, 0.12, m.mesaPerna, x, 0.4, z - 0.5)); dep.add(caixa(0.12, 0.8, 0.12, m.mesaPerna, x, 0.4, z + 0.5)); }
    const listra = textura(256, 32, (g, w, h) => { for (let i = 0; i < w; i += 32) { g.fillStyle = i % 64 ? '#333a44' : '#232830'; g.fillRect(i, 0, 32, h); } });
    listra.wrapS = THREE.RepeatWrapping; listra.repeat.set(14, 1);
    const fita = new THREE.Mesh(new THREE.PlaneGeometry(xb - xa, 1.0), new THREE.MeshStandardMaterial({ map: listra, roughness: 0.7 }));
    fita.rotation.x = -Math.PI / 2; fita.position.set((xa + xb) / 2, 0.885, z); dep.add(fita);
    dinamico.esteira = listra;
    textoChao(dep, 'ESTEIRA → EXPEDIÇÃO', -19, 2.7, 7, '#ffffff55');
  }

  // Zonas de expedição (pedidos aguardando envio)
  const ZONAS = {
    ml: { x0: -33, x1: -19, z0: 5, z1: 20, cor: '#ffe600', nome: 'EXPEDIÇÃO · MERCADO LIVRE' },
    radar: { x0: -17, x1: -5, z0: 5, z1: 20, cor: '#22d3ee', nome: 'EXPEDIÇÃO · RADAR OFERTAS' },
  };
  for (const zn of Object.values(ZONAS)) {
    faixaChao(dep, zn.x0, zn.z0, zn.x1, zn.z1, zn.cor);
    textoChao(dep, zn.nome, (zn.x0 + zn.x1) / 2, zn.z1 + 1.1, (zn.x1 - zn.x0) * 0.8, zn.cor);
  }
  dinamico.zonas = ZONAS;

  // Doca de recebimento + caminhão Müller
  {
    faixaChao(dep, -35.5, -24, -29, -22.5, '#22c55e');
    const logo = textura(1040, 400, (g, w, h) => { g.clearRect(0, 0, w, h); g.fillStyle = '#1d4ed8'; g.font = '800 210px Space Grotesk, Inter, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(':DMüller', w / 2, h / 2 - 20); g.fillStyle = '#334155'; g.font = '600 52px Inter, sans-serif'; g.fillText('Distribuidora · Blumenau', w / 2, h / 2 + 120); });
    const cam = MOD.caminhaoBau({ logo });
    cam.position.set(-31.5, 0, -28.9); cam.rotation.y = 0;
    scene.add(cam);
    cam.traverse((o) => { if (o.isMesh) o.userData.hover = { tipo: 'caminhao' }; });
    interativos.push(cam);
    const tag = rotulo('<span>Doca de recebimento · Müller</span>', 'placa-corredor');
    tag.position.set(-32, 4.2, -23.5); dep.add(tag);
    dinamico.doca = { x: -31, z: -21.3 };
  }

  // Empilhadeira (anda pelo corredor das estantes)
  {
    const g = MOD.empilhadeira(); g.position.set(-24, 0, -10.5); g.rotation.y = Math.PI / 2; dep.add(g);
    dinamico.empilhadeira = g;
  }

  // Bebedouro e lixeiras no corredor
  { const b = MOD.bebedouro(); b.position.set(3.4, 0, -10.5); mundo.add(b); }

  // junta geometrias estáticas (muito menos chamadas de desenho)
  MOD.mesclar(mundo);

  // ----- redimensionamento -----
  function redimensionar() {
    const w = container.clientWidth; const h = container.clientHeight;
    renderer.setSize(w, h); labels.setSize(w, h);
    camera.aspect = w / h; camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', redimensionar);

  return { THREE, celular, renderer, labels, scene, camera, controls, mundo, interativos, telas, dinamico, ESTANTES, slots, ZONAS, rotulo };
}

export function escreverQuadro(tex, { sugestoes = [], vendas = [], propostas = [] }) {
  const { ctx: g, canvas } = tex.userData; const w = canvas.width; const h = canvas.height;
  g.fillStyle = '#fbfbf8'; g.fillRect(0, 0, w, h);
  g.strokeStyle = '#d4d4d8'; g.lineWidth = 4; g.beginPath(); g.moveTo(w * 0.52, 40); g.lineTo(w * 0.52, h - 40); g.stroke();
  g.fillStyle = '#1e3a8a'; g.font = '700 54px Space Grotesk, sans-serif'; g.fillText('Propostas em pauta', 50, 90);
  g.font = '500 34px Inter, sans-serif';
  propostas.slice(0, 9).forEach((p, i) => {
    g.fillStyle = p.status === 'pendente' ? '#b91c1c' : '#15803d';
    g.fillText(`${p.status === 'pendente' ? '●' : '✓'} ${String(p.titulo).slice(0, 38)}`, 50, 160 + i * 66);
    if (p.pontuacao != null) { g.fillStyle = '#64748b'; g.fillText(`${Math.round(p.pontuacao)}`, w * 0.47, 160 + i * 66); }
  });
  if (!propostas.length) { g.fillStyle = '#64748b'; g.fillText('Sem propostas no momento', 50, 170); }
  g.fillStyle = '#065f46'; g.font = '700 54px Space Grotesk, sans-serif'; g.fillText('Vendas · 7 dias', w * 0.55, 90);
  const dias = [...new Set(vendas.map((v) => v.dia))];
  const tot = dias.map((d) => vendas.filter((v) => v.dia === d).reduce((a, v) => a + Number(v.total || 0), 0));
  const max = Math.max(1, ...tot);
  const bx = w * 0.56; const by = h * 0.62; const bw = (w * 0.4) / Math.max(1, dias.length);
  dias.forEach((d, i) => {
    const ml = vendas.filter((v) => v.dia === d && v.canal === 'ml').reduce((a, v) => a + Number(v.total || 0), 0);
    const ra = vendas.filter((v) => v.dia === d && v.canal === 'radar').reduce((a, v) => a + Number(v.total || 0), 0);
    const hml = (ml / max) * 360; const hra = (ra / max) * 360;
    g.fillStyle = '#facc15'; g.fillRect(bx + i * bw + 10, by - hml, bw - 20, hml);
    g.fillStyle = '#22d3ee'; g.fillRect(bx + i * bw + 10, by - hml - hra, bw - 20, hra);
    g.fillStyle = '#334155'; g.font = '500 28px Inter'; g.fillText(d, bx + i * bw + 12, by + 40);
    g.font = '600 24px Inter'; g.fillText(`${Math.round((ml + ra) / 1000 * 10) / 10}k`, bx + i * bw + 12, by - hml - hra - 12);
  });
  g.fillStyle = '#7c2d12'; g.font = '700 40px Space Grotesk, sans-serif'; g.fillText('Top Müller (mais vendidos)', w * 0.55, h * 0.73);
  g.font = '500 30px Inter';
  sugestoes.slice(0, 5).forEach((s, i) => { g.fillStyle = '#334155'; g.fillText(`${i + 1}. ${String(s.nome).slice(0, 34)} — R$ ${Number(s.preco_unitario).toFixed(2)}`, w * 0.55, h * 0.79 + i * 38); });
  tex.needsUpdate = true;
}

export function escreverTV(tex, { resumo, cfg }) {
  const { ctx: g, canvas } = tex.userData; const w = canvas.width; const h = canvas.height;
  g.fillStyle = '#0b1220'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#f97316'; g.fillRect(0, 0, w, 70);
  g.fillStyle = '#0b1220'; g.font = '700 40px Space Grotesk, sans-serif'; g.fillText('PAINEL DA OPERAÇÃO', 24, 48);
  const r = resumo || {};
  const cards = [
    ['Aguardando envio', `${(r.aguardando_envio?.ml || 0) + (r.aguardando_envio?.radar || 0)}`, '#facc15'],
    ['Urgentes (< 6 h)', `${r.aguardando_envio?.urgentes || 0}`, '#ef4444'],
    ['Propostas p/ aprovar', `${r.propostas?.pendentes || 0}`, '#a855f7'],
    ['Meta do mês', `${r.mes_corrente?.pct_meta ?? 0}%`, '#22c55e'],
    ['Itens Müller c/ preço', `${r.muller?.com_preco || 0}`, '#38bdf8'],
    ['Preços Müller 24 h', `${r.muller?.precos_24h || 0}`, '#fb923c'],
  ];
  cards.forEach(([t, v, c], i) => {
    const x = 24 + (i % 3) * 330; const y = 100 + Math.floor(i / 3) * 230;
    g.fillStyle = '#111a2e'; g.fillRect(x, y, 310, 200);
    g.fillStyle = c; g.fillRect(x, y, 8, 200);
    g.fillStyle = '#94a3b8'; g.font = '500 28px Inter'; g.fillText(t, x + 24, y + 48);
    g.fillStyle = '#f8fafc'; g.font = '700 84px Space Grotesk'; g.fillText(v, x + 24, y + 150);
  });
  tex.needsUpdate = true;
}
