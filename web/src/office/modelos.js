// Modelos 3D "quase reais" (estilo animação): pessoas articuladas, móveis,
// caminhão e empilhadeira. Tudo procedural — sem arquivos externos.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Junta as malhas filhas diretas de cada grupo que usam o mesmo material numa
// só (menos chamadas de desenho = fluido no celular). Recursivo; não mexe em
// juntas animadas, objetos interativos ou instanciados.
export function mesclar(grupo, excluir = () => false) {
  const porMat = new Map();
  for (const c of [...grupo.children]) {
    if (c.isMesh && !c.isInstancedMesh && !c.isSkinnedMesh && !Array.isArray(c.material) && !excluir(c) && !c.userData.hover && !c.userData.manter && c.children.length === 0) {
      if (!porMat.has(c.material)) porMat.set(c.material, []);
      porMat.get(c.material).push(c);
    } else if (c.isGroup || (c.isObject3D && !c.isMesh && c.children.length)) mesclar(c, excluir);
  }
  for (const [material, lista] of porMat) {
    if (lista.length < 2) continue;
    const geos = [];
    const todosIndexados = lista.every((m) => !!m.geometry.index);
    for (const m of lista) {
      m.updateMatrix();
      let g = todosIndexados ? m.geometry.clone() : (m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone());
      for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
      if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      if (!g.attributes.normal) g.computeVertexNormals();
      g.applyMatrix4(m.matrix);
      geos.push(g);
    }
    const geo = mergeGeometries(geos, false);
    if (!geo) continue;
    const novo = new THREE.Mesh(geo, material);
    novo.castShadow = lista.some((m) => m.castShadow); novo.receiveShadow = lista.some((m) => m.receiveShadow);
    novo.renderOrder = Math.max(...lista.map((m) => m.renderOrder));
    for (const m of lista) grupo.remove(m);
    grupo.add(novo);
  }
  return grupo;
}


const cacheMat = new Map();
const LEVE = typeof matchMedia !== 'undefined' && (matchMedia('(pointer: coarse)').matches || innerWidth < 760);
export function mat(cor, { r = 0.7, m = 0, e = null, ei = 0, t = null, o = 1, sheen = 0, cc = 0 } = {}) {
  const k = [cor, r, m, e, ei, o, sheen, cc].join('|');
  if (!t && cacheMat.has(k)) return cacheMat.get(k);
  const p = { color: cor, roughness: r, metalness: m, map: t || null };
  if (e) { p.emissive = e; p.emissiveIntensity = ei; }
  if (o < 1) { p.transparent = true; p.opacity = o; p.depthWrite = o > 0.5; }
  const material = (sheen || cc) && !LEVE ? new THREE.MeshPhysicalMaterial({ ...p, sheen, sheenRoughness: 0.8, sheenColor: new THREE.Color(cor).offsetHSL(0, 0, 0.15), clearcoat: cc, clearcoatRoughness: 0.2 }) : new THREE.MeshStandardMaterial(p);
  if (!t) cacheMat.set(k, material);
  return material;
}
const rbox = (w, h, d, rad = 0.02, seg = 1) => new RoundedBoxGeometry(w, h, d, seg, Math.min(rad, w / 2.01, h / 2.01, d / 2.01));
export function malha(geo, material, x = 0, y = 0, z = 0, { sombra = true } = {}) {
  const m = new THREE.Mesh(geo, material); m.position.set(x, y, z); m.castShadow = sombra; m.receiveShadow = true; return m;
}
function cap(r, len, material) { return new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 4, 10), material); }

// ===================================================================
// PESSOA
// ===================================================================
export function criarPessoa(o) {
  const pele = mat(o.pele, { r: 0.55, sheen: 0.25 });
  const roupa = mat(o.camisa, { r: 0.85, sheen: 0.6 });
  const roupa2 = mat(new THREE.Color(o.camisa).offsetHSL(0, -0.05, -0.12).getStyle(), { r: 0.85, sheen: 0.6 });
  const calca = mat(o.calca || '#2b3445', { r: 0.9, sheen: 0.5 });
  const sapato = mat(o.sapato || '#1b1410', { r: 0.35, cc: 0.6 });
  const cabelo = mat(o.cabeloCor || '#2b1d14', { r: 0.6, sheen: 0.4 });
  const branco = mat('#f8f8f6', { r: 0.3 });
  const iris = mat(o.olhos || '#3b2a1a', { r: 0.2 });
  const preto = mat('#0d0d0d', { r: 0.3 });
  const labio = mat(o.batom || new THREE.Color(o.pele).offsetHSL(-0.02, 0.1, -0.12).getStyle(), { r: o.batom ? 0.35 : 0.5 });
  const f = o.sexo === 'f';
  const mangaLonga = ['social', 'blazer', 'moletom'].includes(o.tipo);

  const raiz = new THREE.Group();
  const pelvis = new THREE.Group(); pelvis.position.y = 0.93; raiz.add(pelvis);
  const quadril = malha(new THREE.SphereGeometry(1, 20, 14), calca, 0, 0.02, 0); quadril.scale.set(f ? 0.165 : 0.155, 0.11, 0.11); pelvis.add(quadril);
  const cinto = malha(new THREE.TorusGeometry(0.145, 0.014, 6, 28), mat('#1f1a17', { r: 0.4 }), 0, 0.085, 0); cinto.rotation.x = Math.PI / 2; cinto.scale.set(1, f ? 0.78 : 0.76, 1);
  if (!o.saia) pelvis.add(cinto);

  // tronco
  const tronco = new THREE.Group(); tronco.position.y = 0.06; pelvis.add(tronco);
  const perfil = f
    ? [[0.001, 0], [0.13, 0.0], [0.12, 0.1], [0.125, 0.2], [0.15, 0.3], [0.155, 0.36], [0.15, 0.42], [0.11, 0.48], [0.055, 0.51]]
    : [[0.001, 0], [0.135, 0.0], [0.14, 0.1], [0.15, 0.22], [0.165, 0.33], [0.172, 0.4], [0.165, 0.45], [0.12, 0.5], [0.055, 0.52]];
  const torso = malha(new THREE.LatheGeometry(perfil.map(([r, y]) => new THREE.Vector2(r, y)), 28), roupa, 0, 0, 0);
  torso.scale.set(1.18, 1, 0.72); tronco.add(torso);
  if (f) { for (const s of [-1, 1]) { const b = malha(new THREE.SphereGeometry(0.058, 16, 12), roupa, s * 0.06, 0.33, -0.085); b.scale.set(1, 0.85, 0.75); tronco.add(b); } }
  // detalhes de roupa
  if (o.tipo === 'blazer' || o.tipo === 'social') {
    const camisaInt = mat(o.camisaInterna || '#f3f4f6', { r: 0.7 });
    const v = malha(new THREE.ConeGeometry(0.07, 0.24, 3), camisaInt, 0, 0.4, -0.112, { sombra: false }); v.rotation.set(Math.PI, 0, 0); v.scale.z = 0.2; tronco.add(v);
    if (o.gravata) { const g = malha(rbox(0.035, 0.26, 0.012, 0.005), mat(o.gravata, { r: 0.5, sheen: 0.3 }), 0, 0.33, -0.12); tronco.add(g); }
    if (o.tipo === 'blazer') {
      for (const s of [-1, 1]) { const l = malha(rbox(0.05, 0.22, 0.012, 0.004), roupa2, s * 0.045, 0.37, -0.118); l.rotation.z = s * 0.35; tronco.add(l); }
      for (let i = 0; i < 2; i++) tronco.add(malha(new THREE.SphereGeometry(0.008, 8, 6), preto, 0.02, 0.18 + i * 0.07, -0.122, { sombra: false }));
    }
  } else if (o.tipo === 'polo') {
    const gola = malha(new THREE.TorusGeometry(0.06, 0.016, 6, 20), roupa2, 0, 0.5, -0.01); gola.rotation.x = Math.PI / 2.4; tronco.add(gola);
    for (let i = 0; i < 2; i++) tronco.add(malha(new THREE.SphereGeometry(0.007, 8, 6), branco, 0, 0.43 - i * 0.04, -0.12, { sombra: false }));
  } else if (o.tipo === 'moletom') {
    const capuz = malha(new THREE.TorusGeometry(0.085, 0.035, 8, 20, Math.PI * 1.4), roupa2, 0, 0.5, 0.03); capuz.rotation.set(Math.PI / 2.3, 0, Math.PI * 0.8); tronco.add(capuz);
    const bolso = malha(rbox(0.18, 0.09, 0.02, 0.01), roupa2, 0, 0.12, -0.112); tronco.add(bolso);
    for (const s of [-1, 1]) tronco.add(malha(new THREE.CylinderGeometry(0.004, 0.004, 0.12, 6), branco, s * 0.03, 0.4, -0.12, { sombra: false }));
  } else {
    const gola = malha(new THREE.TorusGeometry(0.058, 0.01, 6, 20), roupa2, 0, 0.505, -0.005); gola.rotation.x = Math.PI / 2.3; tronco.add(gola);
  }
  // crachá
  const cordao = malha(new THREE.TorusGeometry(0.075, 0.004, 4, 24, Math.PI), mat(o.corCracha || '#f97316', { r: 0.6 }), 0, 0.43, -0.07, { sombra: false }); cordao.rotation.set(Math.PI * 0.62, 0, Math.PI); tronco.add(cordao);
  if (o.nomeCracha) {
    // crachá com o nome pessoal escrito (maior, para dar para ler de perto)
    tronco.add(malha(rbox(0.1, 0.12, 0.006, 0.008), branco, 0, 0.29, -0.124, { sombra: false }));
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 300;
    const g = cv.getContext('2d');
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, 256, 300);
    g.fillStyle = o.corCracha || '#f97316'; g.fillRect(0, 0, 256, 70);
    g.fillStyle = '#ffffff'; g.font = 'bold 34px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('SEDE', 128, 37);
    g.fillStyle = '#111827'; let tam = 92; g.font = `900 ${tam}px sans-serif`;
    while (g.measureText(o.nomeCracha).width > 230 && tam > 40) { tam -= 4; g.font = `900 ${tam}px sans-serif`; }
    g.fillText(o.nomeCracha, 128, 185);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const etiqueta = malha(new THREE.PlaneGeometry(0.092, 0.108), new THREE.MeshBasicMaterial({ map: tex }), 0, 0.29, -0.1275, { sombra: false });
    etiqueta.rotation.y = Math.PI; etiqueta.userData.manter = true; tronco.add(etiqueta);
  } else {
  const cracha = malha(rbox(0.055, 0.075, 0.006, 0.006), branco, 0, 0.31, -0.122, { sombra: false }); tronco.add(cracha);
  tronco.add(malha(new THREE.PlaneGeometry(0.045, 0.012), mat(o.corCracha || '#f97316', { r: 0.6 }), 0, 0.335, -0.126, { sombra: false }));
  }

  // pescoço e cabeça
  const pescoco = malha(new THREE.CylinderGeometry(0.048, 0.054, 0.1, 16), pele, 0, 0.54, 0); tronco.add(pescoco);
  const cabeca = new THREE.Group(); cabeca.position.y = 0.59; tronco.add(cabeca);
  const feicoes = new THREE.Group(); cabeca.add(feicoes);
  const cranio = malha(new THREE.SphereGeometry(0.1, 24, 18), pele, 0, 0.065, 0); cranio.scale.set(f ? 0.92 : 0.97, 1.13, 1.04); cabeca.add(cranio);
  const queixo = malha(new THREE.SphereGeometry(0.055, 20, 14), pele, 0, 0.008, -0.03); queixo.scale.set(f ? 0.95 : 1.05, 0.72, 0.92); cabeca.add(queixo);
  const nariz = malha(new THREE.CapsuleGeometry(0.012, 0.03, 4, 8), pele, 0, 0.055, -0.103); nariz.rotation.x = 0.35; feicoes.add(nariz);
  const narinas = malha(new THREE.SphereGeometry(0.016, 10, 8), pele, 0, 0.038, -0.105); narinas.scale.set(1.3, 0.7, 0.8); feicoes.add(narinas);
  for (const s of [-1, 1]) { const orelha = malha(new THREE.SphereGeometry(0.024, 12, 10), pele, s * 0.097, 0.062, 0.005); orelha.scale.set(0.45, 1, 0.75); cabeca.add(orelha); }
  const olhos = [];
  for (const s of [-1, 1]) {
    const g = new THREE.Group(); g.position.set(s * 0.036, 0.083, -0.085);
    const esclera = malha(new THREE.SphereGeometry(0.0155, 16, 12), branco, 0, 0, 0, { sombra: false });
    const ir = malha(new THREE.SphereGeometry(0.0085, 12, 10), iris, 0, 0, -0.011, { sombra: false });
    const pup = malha(new THREE.SphereGeometry(0.0045, 8, 6), preto, 0, 0, -0.0175, { sombra: false });
    const brilho = malha(new THREE.SphereGeometry(0.0016, 6, 4), mat('#ffffff', { e: '#ffffff', ei: 1 }), 0.003, 0.003, -0.02, { sombra: false });
    const palpebra = malha(new THREE.SphereGeometry(0.0168, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2.2), pele, 0, 0, 0, { sombra: false }); palpebra.rotation.x = -0.25;
    g.add(esclera, ir, pup, brilho, palpebra); feicoes.add(g); olhos.push(g);
    const sobr = malha(rbox(0.036, 0.007, 0.01, 0.003), mat(o.cabeloCor || '#2b1d14', { r: 0.8 }), s * 0.037, 0.108, -0.093, { sombra: false }); sobr.rotation.z = -s * 0.12; feicoes.add(sobr);
    if (f) { const cil = malha(rbox(0.03, 0.004, 0.006, 0.002), preto, s * 0.037, 0.095, -0.1, { sombra: false }); feicoes.add(cil); }
  }
  const boca = malha(new THREE.CapsuleGeometry(o.batom ? 0.0075 : 0.0055, 0.03, 4, 8), labio, 0, 0.02, -0.097, { sombra: false }); boca.rotation.z = Math.PI / 2; feicoes.add(boca);
  if (o.colar) { const c = malha(new THREE.TorusGeometry(0.06, 0.0022, 6, 32), mat('#e7c873', { r: 0.2, m: 1 }), 0, 0.5, -0.02, { sombra: false }); c.rotation.x = Math.PI / 2.15; tronco.add(c); }
  // máscara para foto real do rosto (fica escondida até receber a textura)
  const sx = f ? 0.92 : 0.97;
  const rostoGeo = new THREE.SphereGeometry(0.1035, 40, 30, Math.PI * 1.5 - 1.15, 2.3, 0.36, 1.6);
  const rosto = new THREE.Mesh(rostoGeo, new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.62, transparent: true, alphaTest: 0.02 }));
  rosto.position.set(0, 0.065, 0); rosto.scale.set(sx, 1.13, 1.04); rosto.visible = false; rosto.userData.manter = true; cabeca.add(rosto);
  if (o.barba) { const b = malha(new THREE.SphereGeometry(0.075, 20, 14, 0, Math.PI * 2, Math.PI / 2.1, Math.PI / 2.2), cabelo, 0, 0.04, -0.02); b.scale.set(1.18, 1, 1.12); cabeca.add(b); boca.position.z = -0.104; }
  // cabelo
  const est = o.cabelo || 'curto';
  if (est !== 'careca') {
    const topo = malha(new THREE.SphereGeometry(0.107, 22, 14, 0, Math.PI * 2, 0, est === 'curto' ? Math.PI / 2.3 : Math.PI / 2.05), cabelo, 0, 0.083, 0.012);
    topo.scale.set(f ? 0.97 : 1.0, 1.14, 1.08); topo.rotation.x = 0.32; cabeca.add(topo); topo.userData.manter = true; cabeca.userData.topo = topo;
    const nuca = malha(new THREE.SphereGeometry(0.1, 24, 14, 0, Math.PI * 2, Math.PI * 0.35, Math.PI * 0.32), cabelo, 0, 0.07, 0.016); nuca.scale.set(1.0, 1.1, 1.06); nuca.rotation.x = -0.5; cabeca.add(nuca);
    if (est === 'longo') {
      const tras = malha(rbox(0.2, 0.3, 0.07, 0.035), cabelo, 0, -0.04, 0.07); cabeca.add(tras);
      for (const s of [-1, 1]) { const lado = malha(rbox(0.04, 0.24, 0.08, 0.02), cabelo, s * 0.093, -0.01, 0.01); cabeca.add(lado); }
    } else if (est === 'ondulado') {
      const mecha = mat(o.mechas || '#d9b98a', { r: 0.55, sheen: 0.5 });
      // massa de cabelo atrás, caindo até os ombros/costas
      const massa = malha(new THREE.CapsuleGeometry(0.1, 0.2, 8, 20), cabelo, 0, -0.07, 0.055); massa.scale.set(1.18, 1, 0.58); cabeca.add(massa);
      // cortinas laterais emoldurando o rosto
      for (const sx of [-1, 1]) {
        const lado = malha(new THREE.CapsuleGeometry(0.042, 0.2, 6, 14), cabelo, sx * 0.093, -0.045, 0.012); lado.rotation.z = sx * 0.1; lado.scale.z = 0.8; cabeca.add(lado);
        const luz = malha(new THREE.CapsuleGeometry(0.022, 0.2, 4, 10), mecha, sx * 0.1, -0.06, -0.012); luz.rotation.z = sx * 0.14; cabeca.add(luz);
      }
      // mechas claras sobre a massa (luzes)
      for (let i = 0; i < 5; i++) {
        const x = -0.08 + i * 0.04;
        const m1 = malha(new THREE.CapsuleGeometry(0.016, 0.22, 4, 8), mecha, x, -0.08, 0.1 - Math.abs(x) * 0.25); m1.rotation.z = -x * 0.8; cabeca.add(m1);
      }
      // ondas nas pontas
      for (let i = 0; i < 11; i++) {
        const ang = -Math.PI * 0.62 + (i / 10) * Math.PI * 1.24;
        const r = 0.1;
        const cx = Math.sin(ang) * r * 1.12; const cz = Math.cos(ang) * r * 0.62 + 0.04;
        const onda = malha(new THREE.SphereGeometry(0.036, 12, 10), i % 3 === 1 ? mecha : cabelo, cx, -0.27 + Math.abs(Math.sin(i * 1.7)) * 0.03, cz);
        onda.scale.set(1, 1.25, 0.85); cabeca.add(onda);
      }
    } else if (est === 'rabo') {
      const pr = malha(new THREE.CapsuleGeometry(0.035, 0.18, 6, 12), cabelo, 0, 0.0, 0.13); pr.rotation.x = 0.35; cabeca.add(pr);
      cabeca.add(malha(new THREE.TorusGeometry(0.03, 0.008, 6, 14), mat('#e11d48', { r: 0.5 }), 0, 0.09, 0.11));
    } else if (est === 'coque') {
      cabeca.add(malha(new THREE.SphereGeometry(0.05, 18, 14), cabelo, 0, 0.13, 0.085));
    } else if (est === 'cacheado') {
      for (let i = 0; i < 26; i++) {
        const a = Math.random() * Math.PI * 2; const v = Math.random() * 0.9;
        const r = 0.11; const p = new THREE.Vector3(Math.cos(a) * Math.sin(v + 0.3) * r, 0.09 + Math.cos(v) * r * 0.9, Math.sin(a) * Math.sin(v + 0.3) * r + 0.01);
        if (p.z < -0.06 && p.y < 0.13) continue;
        cabeca.add(malha(new THREE.SphereGeometry(0.03, 10, 8), cabelo, p.x, p.y, p.z));
      }
    } else if (est === 'curto') {
      for (const s of [-1, 1]) { const c = malha(new THREE.SphereGeometry(0.04, 12, 10), cabelo, s * 0.085, 0.07, 0.03); c.scale.set(0.5, 1, 1.2); cabeca.add(c); }
    }
  }
  if (o.oculos) {
    const armacao = mat('#111827', { r: 0.3, m: 0.4 });
    for (const s of [-1, 1]) {
      const aro = malha(new THREE.TorusGeometry(0.021, 0.0028, 6, 20), armacao, s * 0.037, 0.083, -0.104, { sombra: false }); cabeca.add(aro);
      const lente = malha(new THREE.CircleGeometry(0.02, 18), mat('#bfdbfe', { r: 0.05, o: 0.25 }), s * 0.037, 0.083, -0.103, { sombra: false }); lente.rotation.y = Math.PI; cabeca.add(lente);
      const haste = malha(new THREE.BoxGeometry(0.003, 0.003, 0.1), armacao, s * 0.096, 0.085, -0.055, { sombra: false }); cabeca.add(haste);
    }
    cabeca.add(malha(new THREE.BoxGeometry(0.03, 0.003, 0.003), armacao, 0, 0.088, -0.106, { sombra: false }));
  }

  // braços
  const bracos = [];
  for (const s of [-1, 1]) {
    const ombro = new THREE.Group(); ombro.position.set(s * 0.195, 0.43, 0); tronco.add(ombro);
    ombro.add(malha(new THREE.SphereGeometry(0.052, 16, 12), roupa, -s * 0.008, -0.005, 0));
    const sup = cap(0.047, 0.2, roupa); sup.position.y = -0.14; sup.castShadow = true; ombro.add(sup);
    const cotovelo = new THREE.Group(); cotovelo.position.y = -0.28; ombro.add(cotovelo);
    const ante = cap(0.039, 0.19, mangaLonga ? roupa : pele); ante.position.y = -0.125; ante.castShadow = true; cotovelo.add(ante);
    if (mangaLonga) cotovelo.add(malha(new THREE.CylinderGeometry(0.036, 0.036, 0.04, 14), pele, 0, -0.245, 0));
    const pulso = new THREE.Group(); pulso.position.y = -0.27; cotovelo.add(pulso);
    const mao = malha(rbox(0.06, 0.09, 0.03, 0.014), pele, 0, -0.045, 0); pulso.add(mao);
    const dedos = malha(rbox(0.055, 0.05, 0.024, 0.011), pele, 0, -0.1, -0.006); dedos.rotation.x = 0.2; pulso.add(dedos);
    const polegar = cap(0.011, 0.03, pele); polegar.position.set(-s * 0.033, -0.04, -0.012); polegar.rotation.z = s * 0.6; pulso.add(polegar);
    if (s === 1 && o.relogio) pulso.add(malha(new THREE.TorusGeometry(0.036, 0.007, 6, 16), mat('#c0c4cc', { r: 0.2, m: 0.9 }), 0, 0.01, 0));
    bracos.push({ ombro, cotovelo, pulso });
  }
  // pernas
  const pernas = [];
  for (const s of [-1, 1]) {
    const quad = new THREE.Group(); quad.position.set(s * 0.088, 0, 0); pelvis.add(quad);
    const coxa = cap(f ? 0.066 : 0.07, 0.3, o.saia ? pele : calca); coxa.position.y = -0.2; coxa.castShadow = true; quad.add(coxa);
    const joelho = new THREE.Group(); joelho.position.y = -0.42; quad.add(joelho);
    joelho.add(malha(new THREE.SphereGeometry(0.058, 12, 10), o.saia ? pele : calca, 0, 0, 0));
    const canela = cap(0.05, 0.3, o.saia ? pele : calca); canela.position.y = -0.2; canela.castShadow = true; joelho.add(canela);
    const tornozelo = new THREE.Group(); tornozelo.position.y = -0.42; joelho.add(tornozelo);
    const pe = malha(rbox(0.09, 0.07, 0.25, 0.034), sapato, 0, -0.035, -0.045); tornozelo.add(pe);
    const sola = malha(rbox(0.094, 0.018, 0.255, 0.008), mat(o.sola || '#f5f5f4', { r: 0.8 }), 0, -0.07, -0.045); tornozelo.add(sola);
    pernas.push({ quad, joelho, tornozelo });
  }
  if (o.saia) {
    const saia = malha(new THREE.CylinderGeometry(0.16, 0.22, 0.4, 28, 1, true), mat(o.saia, { r: 0.85, sheen: 0.5 }), 0, -0.15, 0);
    saia.scale.z = 0.78; saia.material.side = THREE.DoubleSide; pelvis.add(saia);
  }
  boca.userData.manter = true;
  mesclar(raiz);
  raiz.traverse((m) => { if (m.isMesh && m.geometry.attributes.position.count < 200) m.castShadow = false; });

  return {
    raiz, pelvis, tronco, cabeca, bracos, pernas, olhos,
    definirRosto(tex) {
      if (tex) { tex.colorSpace = THREE.SRGBColorSpace; rosto.material.map = tex; rosto.material.needsUpdate = true; }
      rosto.visible = !!tex; feicoes.visible = !tex;
      if (cabeca.userData.topo) cabeca.userData.topo.rotation.x = tex ? 0.72 : 0.32; // libera a testa para a foto
    },
    // ---- poses ----
    animar(estado, t, dt) {
      const [bE, bD] = bracos; const [pE, pD] = pernas;
      const lerp = (obj, prop, alvo, k = 10) => { obj.rotation[prop] += (alvo - obj.rotation[prop]) * Math.min(1, dt * k); };
      // piscar
      const piscar = (t % 4.2) < 0.12 ? 0.1 : 1; olhos.forEach((g) => { g.scale.y = piscar; });
      if (estado === 'carregando') {
        const c = t * 7.6; const s = Math.sin(c);
        lerp(pE.quad, 'x', s * 0.42, 20); lerp(pD.quad, 'x', -s * 0.42, 20);
        lerp(pE.joelho, 'x', -Math.max(0, -Math.cos(c)) * 0.8 - 0.05, 20); lerp(pD.joelho, 'x', -Math.max(0, Math.cos(c)) * 0.8 - 0.05, 20);
        for (const b of bracos) { lerp(b.ombro, 'x', 0.75, 12); lerp(b.cotovelo, 'x', 0.75, 12); }
        bE.ombro.rotation.z = 0.22; bD.ombro.rotation.z = -0.22;
        pelvis.position.y = 0.93 + Math.abs(Math.cos(c)) * 0.02 - 0.01; lerp(tronco, 'x', -0.04);
        return;
      }
      if (estado === 'embalando') {
        pelvis.position.y += (0.93 - pelvis.position.y) * Math.min(1, dt * 8);
        for (const p of pernas) { lerp(p.quad, 'x', 0.02); lerp(p.joelho, 'x', -0.05); }
        bE.ombro.rotation.x = 0.42 + Math.sin(t * 5) * 0.1; bD.ombro.rotation.x = 0.38 + Math.sin(t * 5 + 2) * 0.14;
        bE.cotovelo.rotation.x = 0.55 + Math.cos(t * 5) * 0.12; bD.cotovelo.rotation.x = 0.5 + Math.sin(t * 7) * 0.18;
        bE.ombro.rotation.z = 0.12 + Math.sin(t * 2.5) * 0.08; bD.ombro.rotation.z = -0.12 - Math.sin(t * 2.5) * 0.08;
        lerp(tronco, 'x', 0.18); lerp(cabeca, 'x', 0.3); cabeca.rotation.y = Math.sin(t * 1.3) * 0.15;
        return;
      }
      if (estado === 'andando') {
        const c = t * 8.2; const s = Math.sin(c);
        lerp(pE.quad, 'x', s * 0.5, 20); lerp(pD.quad, 'x', -s * 0.5, 20);
        lerp(pE.joelho, 'x', -Math.max(0, -Math.cos(c)) * 0.9 - 0.05, 20); lerp(pD.joelho, 'x', -Math.max(0, Math.cos(c)) * 0.9 - 0.05, 20);
        lerp(pE.tornozelo, 'x', Math.max(0, s) * 0.25, 20); lerp(pD.tornozelo, 'x', Math.max(0, -s) * 0.25, 20);
        lerp(bE.ombro, 'x', -s * 0.42, 20); lerp(bD.ombro, 'x', s * 0.42, 20);
        lerp(bE.cotovelo, 'x', 0.25 + Math.max(0, -s) * 0.3, 20); lerp(bD.cotovelo, 'x', 0.25 + Math.max(0, s) * 0.3, 20);
        bE.ombro.rotation.z = 0.06; bD.ombro.rotation.z = -0.06;
        pelvis.position.y = 0.93 + Math.abs(Math.cos(c)) * 0.025 - 0.012; pelvis.rotation.y = s * 0.08; tronco.rotation.y = -s * 0.12;
        lerp(tronco, 'x', 0.04); lerp(cabeca, 'y', 0); lerp(cabeca, 'x', 0);
      } else if (estado === 'sentado' || estado === 'digitando' || estado === 'falando_sentado') {
        pelvis.position.y += (0.56 - pelvis.position.y) * Math.min(1, dt * 8); pelvis.rotation.y = 0;
        for (const p of pernas) { lerp(p.quad, 'x', 1.5); lerp(p.joelho, 'x', -1.45); lerp(p.tornozelo, 'x', 0.0); }
        pE.quad.rotation.z = 0.05; pD.quad.rotation.z = -0.05;
        if (estado === 'digitando') {
          lerp(bE.ombro, 'x', 0.55); lerp(bD.ombro, 'x', 0.55); lerp(bE.cotovelo, 'x', 1.05); lerp(bD.cotovelo, 'x', 1.05);
          bE.ombro.rotation.z = 0.12; bD.ombro.rotation.z = -0.12;
          bE.pulso.rotation.x = -0.2 + Math.sin(t * 17) * 0.12; bD.pulso.rotation.x = -0.2 + Math.cos(t * 15.5) * 0.12;
          lerp(tronco, 'x', 0.1); lerp(cabeca, 'x', 0.12); cabeca.rotation.y = Math.sin(t * 0.6) * 0.08;
        } else if (estado === 'falando_sentado') {
          lerp(bE.ombro, 'x', 0.45); lerp(bE.cotovelo, 'x', 0.9);
          bD.ombro.rotation.x = 0.7 + Math.sin(t * 2.6) * 0.25; bD.cotovelo.rotation.x = 1.0 + Math.sin(t * 3.1) * 0.3;
          lerp(tronco, 'x', 0.02); cabeca.rotation.y = Math.sin(t * 0.9) * 0.35; cabeca.rotation.x = Math.sin(t * 2.2) * 0.05;
          boca.scale.y = 1 + Math.abs(Math.sin(t * 11)) * 1.6;
        } else {
          lerp(bE.ombro, 'x', 0.35); lerp(bD.ombro, 'x', 0.35); lerp(bE.cotovelo, 'x', 0.9); lerp(bD.cotovelo, 'x', 0.9);
          lerp(tronco, 'x', -0.06); cabeca.rotation.y = Math.sin(t * 0.5) * 0.3;
        }
        tronco.rotation.y = 0;
      } else {
        // parado / falando em pé
        pelvis.position.y += (0.93 - pelvis.position.y) * Math.min(1, dt * 8);
        pelvis.rotation.y = Math.sin(t * 0.4) * 0.04;
        lerp(pE.quad, 'x', 0.02); lerp(pD.quad, 'x', -0.02); lerp(pE.joelho, 'x', -0.04); lerp(pD.joelho, 'x', -0.08);
        lerp(pE.tornozelo, 'x', 0); lerp(pD.tornozelo, 'x', 0);
        if (estado === 'falando') {
          bD.ombro.rotation.x = 0.5 + Math.sin(t * 2.4) * 0.3; bD.cotovelo.rotation.x = 1.1 + Math.sin(t * 3) * 0.3; lerp(bE.ombro, 'x', 0.05); lerp(bE.cotovelo, 'x', 0.2);
          boca.scale.y = 1 + Math.abs(Math.sin(t * 11)) * 1.6;
        } else {
          lerp(bE.ombro, 'x', 0.04 + Math.sin(t * 1.2) * 0.02); lerp(bD.ombro, 'x', 0.04 - Math.sin(t * 1.2) * 0.02); lerp(bE.cotovelo, 'x', 0.18); lerp(bD.cotovelo, 'x', 0.18);
          boca.scale.y += (1 - boca.scale.y) * Math.min(1, dt * 8);
        }
        bE.ombro.rotation.z = 0.07; bD.ombro.rotation.z = -0.07;
        tronco.rotation.y = 0; lerp(tronco, 'x', 0);
        tronco.scale.y = 1 + Math.sin(t * 1.6) * 0.006; // respiração
        cabeca.rotation.y = Math.sin(t * 0.45) * 0.4; cabeca.rotation.x = Math.sin(t * 0.3) * 0.06;
      }
    },
  };
}

// ===================================================================
// MÓVEIS
// ===================================================================
export function cadeiraEscritorio(cor = '#1f2937') {
  const g = new THREE.Group();
  const tecido = mat(cor, { r: 0.9, sheen: 0.7 }); const plast = mat('#18191c', { r: 0.45 }); const cromo = mat('#c9ced6', { r: 0.18, m: 1 });
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2; const braco = malha(rbox(0.05, 0.035, 0.32, 0.012), plast, Math.sin(a) * 0.15, 0.075, Math.cos(a) * 0.15); braco.rotation.y = a; g.add(braco);
    const rod = malha(new THREE.SphereGeometry(0.03, 10, 8), plast, Math.sin(a) * 0.3, 0.03, Math.cos(a) * 0.3); rod.scale.set(0.7, 1, 1); g.add(rod);
  }
  g.add(malha(new THREE.CylinderGeometry(0.045, 0.05, 0.06, 16), plast, 0, 0.1, 0));
  g.add(malha(new THREE.CylinderGeometry(0.022, 0.022, 0.28, 12), cromo, 0, 0.26, 0));
  g.add(malha(rbox(0.22, 0.04, 0.22, 0.01), plast, 0, 0.41, 0));
  g.add(malha(rbox(0.5, 0.08, 0.48, 0.04, 4), tecido, 0, 0.47, 0));
  const encosto = malha(rbox(0.46, 0.58, 0.07, 0.05, 4), tecido, 0, 0.84, 0.26); encosto.rotation.x = -0.12; g.add(encosto);
  g.add(malha(rbox(0.06, 0.3, 0.03, 0.015), plast, 0, 0.58, 0.27));
  const lombar = malha(rbox(0.36, 0.12, 0.03, 0.015), plast, 0, 0.72, 0.31); lombar.rotation.x = -0.12; g.add(lombar);
  const apoioCab = malha(rbox(0.28, 0.1, 0.05, 0.03), tecido, 0, 1.22, 0.31); apoioCab.rotation.x = -0.2; g.add(apoioCab);
  for (const s of [-1, 1]) {
    g.add(malha(rbox(0.03, 0.2, 0.03, 0.01), plast, s * 0.26, 0.58, 0.05));
    g.add(malha(rbox(0.07, 0.03, 0.26, 0.014), plast, s * 0.26, 0.69, 0.02));
  }
  return mesclar(g);
}

export function cadeiraReuniao(cor = '#e5e7eb') {
  const g = new THREE.Group();
  const casco = mat(cor, { r: 0.4, cc: 0.4 }); const metal = mat('#9ca3af', { r: 0.2, m: 1 });
  g.add(malha(rbox(0.48, 0.06, 0.46, 0.03, 4), casco, 0, 0.46, 0));
  const enc = malha(rbox(0.46, 0.44, 0.05, 0.04, 4), casco, 0, 0.74, 0.23); enc.rotation.x = -0.15; g.add(enc);
  for (const [x, z] of [[-0.2, -0.18], [0.2, -0.18], [-0.2, 0.18], [0.2, 0.18]]) { const p = malha(new THREE.CylinderGeometry(0.012, 0.012, 0.45, 8), metal, x, 0.22, z); p.rotation.x = z > 0 ? -0.06 : 0.06; g.add(p); }
  return mesclar(g);
}

export function telaTextura(cor = '#3483fa') {
  const c = document.createElement('canvas'); c.width = 512; c.height = 300;
  const g = c.getContext('2d'); g.fillStyle = '#0b1220'; g.fillRect(0, 0, 512, 300); g.fillStyle = cor; g.fillRect(0, 0, 512, 36);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.userData = { canvas: c, ctx: g };
  return t;
}

export function monitor(tex, larg = 0.62) {
  const g = new THREE.Group();
  const preto = mat('#15171b', { r: 0.4, m: 0.2 }); const alu = mat('#b8bec7', { r: 0.25, m: 0.9 });
  const alt = larg * 0.58;
  g.add(malha(rbox(larg + 0.02, alt + 0.02, 0.025, 0.008), preto, 0, 0, 0));
  const tela = new THREE.Mesh(new THREE.PlaneGeometry(larg, alt), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
  tela.position.z = -0.0135; tela.rotation.y = Math.PI; g.add(tela);
  g.add(malha(rbox(larg * 0.4, alt * 0.5, 0.03, 0.01), preto, 0, 0, 0.025));
  const haste = malha(rbox(0.05, 0.3, 0.025, 0.008), alu, 0, -0.17, 0.05); haste.rotation.x = 0.1; g.add(haste);
  g.add(malha(rbox(0.24, 0.012, 0.18, 0.005), alu, 0, -alt / 2 - 0.12, 0.05));
  return g;
}

export function mesaEscritorio({ larg = 1.6, prof = 0.78, madeira = '#c8a27a', tex, corCaneca = '#f97316' } = {}) {
  const g = new THREE.Group();
  const tampo = mat(madeira, { r: 0.55, cc: 0.25 }); const metal = mat('#2b2f36', { r: 0.35, m: 0.8 });
  g.add(malha(rbox(larg, 0.035, prof, 0.012, 3), tampo, 0, 0.74, 0));
  for (const s of [-1, 1]) {
    g.add(malha(rbox(0.06, 0.7, 0.06, 0.01), metal, s * (larg / 2 - 0.1), 0.37, 0));
    g.add(malha(rbox(0.07, 0.03, prof - 0.08, 0.01), metal, s * (larg / 2 - 0.1), 0.015, 0));
    g.add(malha(rbox(0.06, 0.03, prof - 0.12, 0.01), metal, s * (larg / 2 - 0.1), 0.705, 0));
  }
  g.add(malha(rbox(larg - 0.3, 0.32, 0.015, 0.006), mat('#3a3f47', { r: 0.6 }), 0, 0.5, prof / 2 - 0.06));
  // gaveteiro
  g.add(malha(rbox(0.42, 0.55, 0.5, 0.01), mat('#e7e5e4', { r: 0.4 }), larg / 2 - 0.36, 0.3, -0.03));
  for (let i = 0; i < 3; i++) g.add(malha(rbox(0.16, 0.012, 0.01, 0.004), mat('#9ca3af', { r: 0.2, m: 1 }), larg / 2 - 0.36, 0.48 - i * 0.17, -0.285));
  // monitor, teclado, mouse
  if (tex) { const m = monitor(tex); m.position.set(0, 1.12, 0.17); g.add(m); }
  const teclado = new THREE.Group();
  teclado.add(malha(rbox(0.44, 0.018, 0.14, 0.006), mat('#2a2d33', { r: 0.5 }), 0, 0, 0));
  const tecTex = (() => { const c = document.createElement('canvas'); c.width = 256; c.height = 80; const x = c.getContext('2d'); x.fillStyle = '#2a2d33'; x.fillRect(0, 0, 256, 80); x.fillStyle = '#4b5059'; for (let r = 0; r < 5; r++) for (let k = 0; k < 15; k++) x.fillRect(4 + k * 16.8, 4 + r * 15, 14, 12); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
  const teclas = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.13), new THREE.MeshStandardMaterial({ map: tecTex, roughness: 0.6 })); teclas.rotation.x = -Math.PI / 2; teclas.position.y = 0.0095; teclado.add(teclas);
  teclado.position.set(0, 0.767, -0.16); g.add(teclado);
  const mouse = malha(new THREE.SphereGeometry(0.03, 14, 10), mat('#2a2d33', { r: 0.35 }), 0.32, 0.765, -0.16); mouse.scale.set(0.8, 0.45, 1.25); g.add(mouse);
  g.add(malha(rbox(0.24, 0.004, 0.2, 0.003), mat('#334155', { r: 0.9 }), 0.32, 0.759, -0.16, { sombra: false }));
  // caneca
  const caneca = malha(new THREE.CylinderGeometry(0.04, 0.036, 0.1, 20), mat(corCaneca, { r: 0.35, cc: 0.5 }), -0.55, 0.81, -0.12); g.add(caneca);
  const alca = malha(new THREE.TorusGeometry(0.025, 0.007, 8, 16, Math.PI), mat(corCaneca, { r: 0.35 }), -0.59, 0.81, -0.12); alca.rotation.z = Math.PI / 2; g.add(alca);
  // papéis e luminária
  for (let i = 0; i < 3; i++) { const p = malha(new THREE.BoxGeometry(0.21, 0.003, 0.297), mat('#fafafa', { r: 0.9 }), -0.48 + i * 0.01, 0.76 + i * 0.003, 0.16, { sombra: false }); p.rotation.y = 0.1 + i * 0.07; g.add(p); }
  const lum = new THREE.Group();
  lum.add(malha(new THREE.CylinderGeometry(0.06, 0.07, 0.02, 20), metal, 0, 0, 0));
  const b1 = malha(new THREE.CylinderGeometry(0.008, 0.008, 0.32, 8), metal, 0, 0.16, 0.02); b1.rotation.x = -0.25; lum.add(b1);
  const b2 = malha(new THREE.CylinderGeometry(0.008, 0.008, 0.26, 8), metal, 0, 0.34, -0.06); b2.rotation.x = 0.9; lum.add(b2);
  const cupula = malha(new THREE.ConeGeometry(0.06, 0.1, 20, 1, true), metal, 0, 0.36, -0.17); cupula.rotation.x = 0.6; lum.add(cupula);
  lum.position.set(larg / 2 - 0.15, 0.76, 0.25); g.add(lum);
  return mesclar(g);
}

export function planta(escala = 1, tipo = 'folhagem') {
  const g = new THREE.Group();
  const vaso = malha(new THREE.CylinderGeometry(0.2, 0.15, 0.38, 24), mat('#d6d3d1', { r: 0.6, cc: 0.2 }), 0, 0.19, 0); g.add(vaso);
  g.add(malha(new THREE.CylinderGeometry(0.205, 0.205, 0.03, 24), mat('#a8a29e', { r: 0.6 }), 0, 0.37, 0));
  g.add(malha(new THREE.CylinderGeometry(0.19, 0.19, 0.02, 20), mat('#3f2a1d', { r: 1 }), 0, 0.375, 0));
  const verde = [mat('#2f7d46', { r: 0.6, sheen: 0.4 }), mat('#3c9a57', { r: 0.6, sheen: 0.4 }), mat('#24663a', { r: 0.6, sheen: 0.4 })];
  const caule = mat('#4d3b2a', { r: 0.9 });
  const n = tipo === 'alta' ? 46 : 30;
  const folhaGeo = new THREE.SphereGeometry(1, 10, 6);
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2; const h = tipo === 'alta' ? 0.5 + Math.random() * 1.1 : 0.42 + Math.random() * 0.45;
    const r = tipo === 'alta' ? 0.05 + Math.random() * 0.3 : 0.05 + Math.random() * 0.28;
    const f = new THREE.Mesh(folhaGeo, verde[i % 3]);
    f.scale.set(0.035, 0.008, tipo === 'alta' ? 0.09 : 0.12);
    f.position.set(Math.cos(a) * r, h, Math.sin(a) * r); f.rotation.set(-0.5 + Math.random() * 0.4, -a + Math.PI / 2, (Math.random() - 0.5) * 0.6);
    f.castShadow = true; g.add(f);
  }
  if (tipo === 'alta') { const c = malha(new THREE.CylinderGeometry(0.015, 0.02, 1.2, 8), caule, 0, 0.95, 0); g.add(c); }
  g.scale.setScalar(escala);
  return mesclar(g);
}

export function estanteLivros(larg = 1.4) {
  const g = new THREE.Group(); const m = mat('#e7e1d6', { r: 0.5 });
  const madeiraE = mat('#d8d1c4', { r: 0.6 });
  g.add(malha(rbox(larg, 1.6, 0.02, 0.005), madeiraE, 0, 0.8, 0.17));
  for (const s of [-1, 1]) g.add(malha(rbox(0.025, 1.6, 0.36, 0.005), madeiraE, s * (larg / 2 - 0.0125), 0.8, 0.0));
  for (let i = 0; i < 5; i++) g.add(malha(rbox(larg - 0.04, 0.025, 0.34, 0.006), m, 0, 0.03 + i * 0.39, 0));
  const cores = ['#1e3a8a', '#b91c1c', '#065f46', '#7c2d12', '#334155', '#f59e0b', '#6d28d9', '#0f766e', '#fafaf9'];
  for (let p = 0; p < 4; p++) {
    let x = -larg / 2 + 0.06;
    while (x < larg / 2 - 0.12) {
      const w = 0.025 + Math.random() * 0.03; const h = 0.22 + Math.random() * 0.1;
      if (Math.random() < 0.12) { x += 0.08; continue; }
      const l = malha(new THREE.BoxGeometry(w, h, 0.22), mat(cores[Math.floor(Math.random() * cores.length)], { r: 0.7 }), x + w / 2, 0.045 + p * 0.39 + h / 2, -0.02, { sombra: false });
      if (Math.random() < 0.08) l.rotation.z = 0.25;
      g.add(l); x += w + 0.004;
    }
  }
  return mesclar(g);
}

export function sofa(cor = '#334155', larg = 2.2) {
  const g = new THREE.Group(); const t = mat(cor, { r: 0.95, sheen: 0.8 });
  g.add(malha(rbox(larg, 0.22, 0.9, 0.06, 4), t, 0, 0.22, 0));
  g.add(malha(rbox(larg, 0.55, 0.22, 0.08, 4), t, 0, 0.52, 0.34));
  for (const s of [-1, 1]) g.add(malha(rbox(0.2, 0.42, 0.9, 0.08, 4), t, s * (larg / 2 - 0.1), 0.4, 0));
  const n = Math.round((larg - 0.4) / 0.62);
  for (let i = 0; i < n; i++) {
    const x = -((n - 1) * 0.62) / 2 + i * 0.62;
    g.add(malha(rbox(0.6, 0.14, 0.62, 0.06, 4), t, x, 0.4, -0.06));
    const enc = malha(rbox(0.58, 0.42, 0.14, 0.06, 4), t, x, 0.64, 0.22); enc.rotation.x = -0.15; g.add(enc);
  }
  for (const s of [-1, 1]) for (const z of [-0.36, 0.36]) g.add(malha(new THREE.CylinderGeometry(0.025, 0.02, 0.1, 10), mat('#1c1917', { r: 0.4 }), s * (larg / 2 - 0.1), 0.05, z));
  return mesclar(g);
}

export function bebedouro() {
  const g = new THREE.Group();
  g.add(malha(rbox(0.32, 1.0, 0.32, 0.03), mat('#e5e7eb', { r: 0.35 }), 0, 0.5, 0));
  g.add(malha(rbox(0.2, 0.08, 0.05, 0.01), mat('#9ca3af', { r: 0.3, m: 0.6 }), 0, 0.82, -0.17));
  g.add(malha(new THREE.CylinderGeometry(0.13, 0.13, 0.42, 24), mat('#7dd3fc', { r: 0.05, o: 0.55 }), 0, 1.23, 0));
  return mesclar(g);
}

export function maquinaCafe() {
  const g = new THREE.Group();
  g.add(malha(rbox(0.36, 0.42, 0.38, 0.03), mat('#1f2328', { r: 0.3, m: 0.5 }), 0, 0.21, 0));
  g.add(malha(rbox(0.2, 0.08, 0.04, 0.01), mat('#93c5fd', { e: '#60a5fa', ei: 0.6 }), 0, 0.33, -0.19));
  g.add(malha(new THREE.CylinderGeometry(0.035, 0.03, 0.08, 14), mat('#ffffff', { r: 0.3 }), 0, 0.08, -0.12));
  return mesclar(g);
}

// ===================================================================
// CAMINHÃO BAÚ (Müller) e EMPILHADEIRA
// ===================================================================
function roda(r = 0.48, larg = 0.3, dupla = false) {
  const g = new THREE.Group();
  const pneu = mat('#16171a', { r: 0.95 }); const aro = mat('#c9ced6', { r: 0.2, m: 1 }); const cubo = mat('#6b7280', { r: 0.3, m: 0.9 });
  const fazer = (x) => {
    const p = malha(new THREE.TorusGeometry(r * 0.72, r * 0.28, 10, 24), pneu, x, 0, 0); p.rotation.y = Math.PI / 2; p.scale.z = larg / (r * 0.56); g.add(p);
    const disco = malha(new THREE.CylinderGeometry(r * 0.56, r * 0.56, larg * 0.6, 28), aro, x, 0, 0); disco.rotation.z = Math.PI / 2; g.add(disco);
    const c = malha(new THREE.CylinderGeometry(r * 0.18, r * 0.18, larg * 0.7, 16), cubo, x + (x >= 0 ? 0.01 : -0.01), 0, 0); c.rotation.z = Math.PI / 2; g.add(c);
    for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; const pf = malha(new THREE.CylinderGeometry(0.018, 0.018, larg * 0.72, 6), cubo, x, Math.cos(a) * r * 0.32, Math.sin(a) * r * 0.32); pf.rotation.z = Math.PI / 2; g.add(pf); }
  };
  fazer(0); if (dupla) fazer(-larg * 1.05);
  return g;
}

export function caminhaoBau({ logo, corCabine = '#f8fafc', corFaixa = '#1d4ed8' } = {}) {
  const g = new THREE.Group();
  const pintura = mat(corCabine, { r: 0.3, cc: 0.9 }); const faixa = mat(corFaixa, { r: 0.3, cc: 0.9 });
  const vidro = mat('#0f172a', { r: 0.05, m: 0.3, o: 0.85 }); const cromo = mat('#d1d5db', { r: 0.15, m: 1 }); const preto = mat('#111317', { r: 0.6 });
  const W = 2.4;
  // chassi
  for (const s of [-1, 1]) g.add(malha(rbox(0.16, 0.22, 7.6, 0.02), preto, s * 0.55, 0.78, 0.4));
  // cabine (frente em -z)
  const cab = new THREE.Group(); cab.position.z = -3.3; g.add(cab);
  cab.add(malha(rbox(W, 1.65, 1.9, 0.12, 4), pintura, 0, 1.95, 0.15));
  cab.add(malha(rbox(W - 0.05, 0.55, 0.5, 0.18, 4), pintura, 0, 1.2, -0.85));
  cab.add(malha(rbox(W - 0.2, 0.8, 0.06, 0.05), vidro, 0, 2.25, -0.79));
  const para = malha(rbox(W - 0.2, 0.9, 0.06, 0.05), vidro, 0, 2.2, -0.82); para.rotation.x = 0.12; cab.add(para);
  for (const s of [-1, 1]) {
    const jan = malha(rbox(0.04, 0.6, 0.85, 0.05), vidro, s * (W / 2 + 0.005), 2.3, -0.2); cab.add(jan);
    cab.add(malha(new THREE.BoxGeometry(0.01, 0.95, 0.02), preto, s * (W / 2 + 0.01), 1.6, 0.35));
    const mc = malha(rbox(0.03, 0.03, 0.02, 0.008), cromo, s * (W / 2 + 0.01), 1.75, 0.0); cab.add(mc);
    const braco = malha(new THREE.CylinderGeometry(0.015, 0.015, 0.4, 8), preto, s * (W / 2 + 0.2), 2.3, -0.7); braco.rotation.z = Math.PI / 2; cab.add(braco);
    cab.add(malha(rbox(0.08, 0.36, 0.2, 0.03), preto, s * (W / 2 + 0.4), 2.25, -0.7));
    cab.add(malha(rbox(0.5, 0.05, 0.28, 0.02), mat('#3f3f46', { r: 0.6, m: 0.6 }), s * (W / 2 - 0.1), 0.62, -0.15));
    // farol e seta
    cab.add(malha(rbox(0.42, 0.2, 0.06, 0.04), mat('#f8fafc', { r: 0.05, e: '#fff7d6', ei: 0.9 }), s * 0.8, 1.15, -1.11));
    cab.add(malha(rbox(0.14, 0.12, 0.05, 0.03), mat('#f59e0b', { r: 0.2, e: '#f59e0b', ei: 0.4 }), s * 1.1, 1.15, -1.1));
  }
  // grade e para-choque
  cab.add(malha(rbox(1.1, 0.4, 0.05, 0.03), preto, 0, 1.18, -1.115));
  for (let i = 0; i < 5; i++) cab.add(malha(rbox(1.0, 0.025, 0.02, 0.008), cromo, 0, 1.04 + i * 0.075, -1.14, { sombra: false }));
  cab.add(malha(rbox(W + 0.05, 0.3, 0.22, 0.06), mat('#27272a', { r: 0.5 }), 0, 0.8, -1.1));
  // placa Mercosul
  const placaTex = (() => { const c = document.createElement('canvas'); c.width = 256; c.height = 84; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 256, 84); x.fillStyle = '#1d4ed8'; x.fillRect(0, 0, 256, 20); x.fillStyle = '#111'; x.font = 'bold 50px monospace'; x.textAlign = 'center'; x.fillText('MLR4D26', 128, 72); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
  const placa = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.13), new THREE.MeshStandardMaterial({ map: placaTex, roughness: 0.4 })); placa.position.set(0, 0.8, -1.215); placa.rotation.y = Math.PI; cab.add(placa);
  // faixa lateral da cabine
  for (const s of [-1, 1]) cab.add(malha(new THREE.BoxGeometry(0.01, 0.12, 1.85), faixa, s * (W / 2 + 0.008), 1.45, 0.15));
  // baú
  const bau = new THREE.Group(); bau.position.z = 1.15; g.add(bau);
  bau.add(malha(rbox(W + 0.1, 2.7, 5.8, 0.05), mat('#f4f4f5', { r: 0.4, cc: 0.3 }), 0, 2.35, 0));
  for (let i = 0; i < 12; i++) for (const s of [-1, 1]) bau.add(malha(new THREE.BoxGeometry(0.03, 2.6, 0.06), mat('#d4d4d8', { r: 0.4, m: 0.4 }), s * (W / 2 + 0.07), 2.35, -2.7 + i * 0.49, { sombra: false }));
  bau.add(malha(rbox(W + 0.14, 0.1, 5.84, 0.02), mat('#a1a1aa', { r: 0.3, m: 0.8 }), 0, 3.72, 0));
  bau.add(malha(rbox(W + 0.14, 0.12, 5.84, 0.02), mat('#a1a1aa', { r: 0.3, m: 0.8 }), 0, 1.02, 0));
  // portas traseiras
  for (const s of [-1, 1]) {
    bau.add(malha(new THREE.BoxGeometry(1.18, 2.55, 0.02), mat('#e4e4e7', { r: 0.4 }), s * 0.6, 2.33, 2.915));
    for (let i = 0; i < 2; i++) bau.add(malha(new THREE.CylinderGeometry(0.02, 0.02, 2.4, 8), cromo, s * 0.25, 2.33, 2.94 + i * 0));
    bau.add(malha(rbox(0.25, 0.12, 0.04, 0.02), mat('#dc2626', { r: 0.2, e: '#dc2626', ei: 0.6 }), s * 1.0, 0.8, 2.95));
  }
  if (logo) for (const s of [-1, 1]) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 2.0), new THREE.MeshStandardMaterial({ map: logo, roughness: 0.4, transparent: true }));
    p.position.set(s * (W / 2 + 0.11), 2.45, 0); p.rotation.y = s * Math.PI / 2; bau.add(p);
  }
  // rodas
  for (const s of [-1, 1]) {
    const f = roda(0.5, 0.32); f.position.set(s * 1.0, 0.5, -3.3); g.add(f);
    const tr = roda(0.5, 0.32, true); tr.position.set(s * 1.0, 0.5, 2.6); if (s < 0) tr.rotation.y = Math.PI; g.add(tr);
    g.add(malha(rbox(0.45, 0.06, 1.2, 0.02), preto, s * 1.0, 1.05, -3.3));
    g.add(malha(rbox(0.6, 0.06, 1.4, 0.02), preto, s * 1.0, 1.05, 2.6));
    { const tanque = malha(new THREE.CylinderGeometry(0.28, 0.28, 0.9, 20), cromo, s * 0.9, 0.85, -1.6); tanque.rotation.x = Math.PI / 2; g.add(tanque); }
  }
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return mesclar(g);
}

export function empilhadeira() {
  const g = new THREE.Group();
  const amarelo = mat('#f5b301', { r: 0.4, cc: 0.6 }); const preto = mat('#1a1b1e', { r: 0.6 }); const metal = mat('#52525b', { r: 0.35, m: 0.8 });
  g.add(malha(rbox(1.1, 0.55, 1.9, 0.12, 4), amarelo, 0, 0.62, 0.1));
  g.add(malha(rbox(1.05, 0.7, 0.55, 0.2, 4), amarelo, 0, 0.9, 0.85));
  g.add(malha(rbox(0.5, 0.12, 0.45, 0.05), preto, 0, 1.0, 0.25));
  const encosto = malha(rbox(0.48, 0.5, 0.1, 0.05), preto, 0, 1.25, 0.47); g.add(encosto);
  const volante = malha(new THREE.TorusGeometry(0.15, 0.02, 8, 24), preto, 0, 1.25, -0.25); volante.rotation.x = -0.9; g.add(volante);
  { const col = malha(new THREE.CylinderGeometry(0.02, 0.02, 0.4, 8), preto, 0, 1.08, -0.28); col.rotation.x = -0.5; g.add(col); }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(malha(rbox(0.06, 1.45, 0.06, 0.01), preto, sx * 0.48, 1.55, sz * 0.45 + 0.05));
  g.add(malha(rbox(1.02, 0.05, 1.0, 0.01), preto, 0, 2.27, 0.05));
  for (let i = 0; i < 4; i++) g.add(malha(new THREE.BoxGeometry(0.03, 0.03, 0.95), preto, -0.36 + i * 0.24, 2.3, 0.05));
  const torre = new THREE.Group(); torre.position.set(0, 0, -0.95); g.add(torre);
  for (const s of [-1, 1]) torre.add(malha(rbox(0.1, 2.6, 0.12, 0.01), metal, s * 0.38, 1.35, 0));
  torre.add(malha(rbox(0.86, 0.08, 0.1, 0.01), metal, 0, 2.6, 0));
  const garfo = new THREE.Group(); torre.add(garfo);
  garfo.add(malha(rbox(0.9, 0.5, 0.05, 0.01), metal, 0, 0.45, -0.08));
  for (const s of [-1, 1]) garfo.add(malha(rbox(0.11, 0.05, 1.1, 0.01), metal, s * 0.25, 0.08, -0.6));
  const carga = new THREE.Group(); carga.position.set(0, 0.16, -0.62); garfo.add(carga);
  carga.add(malha(rbox(1.0, 0.12, 1.0, 0.01), mat('#a77b4f', { r: 0.9 }), 0, 0, 0));
  for (let i = 0; i < 4; i++) carga.add(malha(rbox(0.45, 0.4, 0.45, 0.02), mat('#c69c6d', { r: 0.85 }), (i % 2 - 0.5) * 0.48, 0.27, (Math.floor(i / 2) - 0.5) * 0.48));
  for (const s of [-1, 1]) { const r1 = roda(0.3, 0.24); r1.position.set(s * 0.52, 0.3, -0.5); g.add(r1); const r2 = roda(0.26, 0.2); r2.position.set(s * 0.5, 0.26, 0.7); g.add(r2); }
  const giroflex = malha(new THREE.CylinderGeometry(0.05, 0.06, 0.08, 14), mat('#f97316', { e: '#f97316', ei: 1.5, o: 0.9 }), 0.35, 2.34, 0.4); g.add(giroflex);
  giroflex.userData.manter = true;
  g.userData = { garfo, giroflex };
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return mesclar(g);
}
