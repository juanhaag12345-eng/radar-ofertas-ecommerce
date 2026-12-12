// Nicolle — embaladora da expedição (função simbólica por enquanto).
// A cada venda nova: vai ao estoque, pega a caixa, embala na bancada e
// coloca no lugar de envio (a caixa só aparece no palete quando ela entrega).
import * as THREE from 'three';
import { criarPessoa } from './modelos.js';
import { rotulo } from './world.js';

const VISUAL = {
  sexo: 'f', pele: '#e9b99b', olhos: '#4a3222', cabelo: 'ondulado', cabeloCor: '#8a6646', mechas: '#d8b98c',
  batom: '#a3333c', colar: true, tipo: 'polo', camisa: '#f97316', calca: '#3b5b8a', sapato: '#f5f5f4', sola: '#e7e5e4', corCracha: '#ffe600',
};
const BANCADA = { x: -20.5, z: 3.25 };
const PEGAR = [{ x: -4.2, z: 2.7 }, { x: -4.2, z: -1.2 }, { x: -6.6, z: -2.1 }];
const VEL = 2.2;

export class Nicolle {
  constructor(mundo) {
    this.mundo = mundo;
    this.pessoa = criarPessoa(VISUAL);
    this.obj = new THREE.Group(); this.obj.add(this.pessoa.raiz); this.pessoa.raiz.scale.setScalar(1.04);
    this.obj.position.set(BANCADA.x, 0, BANCADA.z + 0.75); this.obj.rotation.y = 0;
    this.obj.traverse((o) => { o.userData.hover = { tipo: 'nicolle' }; });
    mundo.add(this.obj);
    this.tag = rotulo('<i style="background:#ffe600"></i><b>Auxiliar de Expedição</b><small>Nicolle · Embalagem</small>', 'rotulo rotulo-agente rotulo-nicolle');
    this.tag.position.set(0, 2.1, 0); this.obj.add(this.tag);
    this.balao = rotulo('', 'balao'); this.balao.position.set(0, 2.55, 0); this.balao.visible = false; this.obj.add(this.balao);
    // bancada de embalagem
    const b = new THREE.Group();
    const tampo = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.05, 0.9), new THREE.MeshStandardMaterial({ color: '#d6c3a5', roughness: 0.6 })); tampo.position.y = 0.88; b.add(tampo);
    const metal = new THREE.MeshStandardMaterial({ color: '#4b5563', roughness: 0.4, metalness: 0.7 });
    for (const [x, z] of [[-1.02, -0.4], [1.02, -0.4], [-1.02, 0.4], [1.02, 0.4]]) { const l = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.86, 0.06), metal); l.position.set(x, 0.43, z); b.add(l); }
    const prat = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.03, 0.8), metal); prat.position.y = 0.25; b.add(prat);
    for (let i = 0; i < 6; i++) { const cx = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.04, 0.3), new THREE.MeshStandardMaterial({ color: '#c69c6d', roughness: 0.85 })); cx.position.set(-0.7 + (i % 3) * 0.45, 0.29 + Math.floor(i / 3) * 0.045, 0); b.add(cx); }
    const etq = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.14, 0.2), new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.4 })); etq.position.set(0.85, 0.98, -0.2); b.add(etq);
    b.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    b.position.set(BANCADA.x, 0, BANCADA.z); mundo.add(b);
    const fita = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.025, 8, 18), new THREE.MeshStandardMaterial({ color: '#c8a46b', roughness: 0.4 }));
    fita.position.set(BANCADA.x - 0.7, 0.93, BANCADA.z); fita.rotation.x = Math.PI / 2; mundo.add(fita);
    const plastico = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.7, 20), new THREE.MeshStandardMaterial({ color: '#e0f2fe', roughness: 0.2, transparent: true, opacity: 0.75 }));
    plastico.rotation.z = Math.PI / 2; plastico.position.set(BANCADA.x + 0.2, 1.07, BANCADA.z - 0.22); mundo.add(plastico);
    const placa = rotulo('<span>Embalagem</span>', 'placa-corredor'); placa.position.set(BANCADA.x, 2.4, BANCADA.z - 0.6); mundo.add(placa);
    this.caixaMao = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.3, 0.32), new THREE.MeshStandardMaterial({ color: '#c69c6d', roughness: 0.85 }));
    this.caixaMao.position.set(0, 1.12, -0.36); this.caixaMao.visible = false; this.obj.add(this.caixaMao);
    this.carregarRosto();
    this.fila = []; this.rota = []; this.estado = 'parado'; this.t = 0; this.feitas = 0;
  }

  carregarRosto() {
    new THREE.TextureLoader().load(`/api/rosto/nicolle?v=${Date.now()}`,
      (tex) => { tex.anisotropy = 8; this.pessoa.definirRosto(tex); this.temFoto = true; },
      undefined,
      () => { this.pessoa.definirRosto(null); this.temFoto = false; });
  }

  falar(txt, ms = 4000) {
    this.balao.element.textContent = txt; this.balao.visible = true;
    clearTimeout(this._b); this._b = setTimeout(() => { this.balao.visible = false; }, ms);
  }

  // chamado pela expedição quando surge uma caixa nova
  novaCaixa(mesh, alvo) {
    mesh.visible = false;
    this.fila.push({ mesh, alvo: alvo.clone() });
    if (this.estado === 'parado') this.proxima();
  }

  andar(pts, estado, depois) { this.rota = pts.map((p) => new THREE.Vector3(p.x, 0, p.z)); this.estado = estado; this._depois = depois; }

  proxima() {
    const job = this.fila.shift();
    if (!job) {
      this.estado = 'parado';
      if (this.feitas) this.falar(`Tudo embalado! ${this.feitas} caixa(s) prontas para envio 📦`, 5000);
      this.feitas = 0;
      this.andar([{ x: BANCADA.x, z: BANCADA.z + 0.75 }], 'andando', () => { this.estado = 'parado'; this.olhar = { x: BANCADA.x, z: BANCADA.z }; });
      return;
    }
    this.falar('Venda nova! Vou buscar no estoque 🏃‍♀️');
    this.andar([{ x: -10, z: 2.8 }, ...PEGAR], 'andando', () => {
      this.olhar = { x: -6.6, z: -4 };
      this.estado = 'pegando';
      setTimeout(() => {
        this.caixaMao.visible = true;
        this.andar([...PEGAR].reverse().concat([{ x: -10, z: 2.8 }, { x: BANCADA.x, z: BANCADA.z + 0.75 }]), 'carregando', () => {
          this.olhar = { x: BANCADA.x, z: BANCADA.z };
          this.estado = 'embalando'; this.falar('Embalando com carinho 🎀', 3500);
          setTimeout(() => {
            const a = job.alvo;
            this.andar([{ x: BANCADA.x, z: BANCADA.z + 1.2 }, { x: a.x, z: Math.max(a.z - 0.95, 4.2) }], 'carregando', () => {
              this.olhar = { x: a.x, z: a.z };
              this.caixaMao.visible = false;
              job.mesh.position.copy(a); job.mesh.visible = true; job.mesh.scale.setScalar(0.6);
              job.chegou = performance.now(); this._crescendo = job.mesh;
              this.feitas++;
              setTimeout(() => this.proxima(), 600);
            });
          }, 3800);
        });
      }, 1100);
    });
  }

  tick(dt) {
    this.t += dt;
    const pos = this.obj.position;
    if (this.rota.length) {
      const alvo = this.rota[0]; const dir = new THREE.Vector3().subVectors(alvo, pos); dir.y = 0;
      const d = dir.length();
      if (d < 0.06) {
        this.rota.shift();
        if (!this.rota.length) { const fn = this._depois; this._depois = null; fn?.(); }
      } else {
        dir.normalize(); pos.addScaledVector(dir, Math.min(d, VEL * dt));
        const ang = Math.atan2(-dir.x, -dir.z);
        let dd = ang - this.obj.rotation.y; while (dd > Math.PI) dd -= Math.PI * 2; while (dd < -Math.PI) dd += Math.PI * 2;
        this.obj.rotation.y += dd * Math.min(1, dt * 8);
      }
    } else if (this.olhar) {
      const ang = Math.atan2(-(this.olhar.x - pos.x), -(this.olhar.z - pos.z));
      let dd = ang - this.obj.rotation.y; while (dd > Math.PI) dd -= Math.PI * 2; while (dd < -Math.PI) dd += Math.PI * 2;
      this.obj.rotation.y += dd * Math.min(1, dt * 6);
    }
    const pose = this.rota.length ? (this.estado === 'carregando' ? 'carregando' : 'andando')
      : this.estado === 'embalando' || this.estado === 'pegando' ? 'embalando' : (this.balao.visible ? 'falando' : (Math.sin(this.t * 0.25) > 0.2 ? 'embalando' : 'parado'));
    this.pessoa.animar(pose, this.t, dt);
    if (this._crescendo) { const m = this._crescendo; m.scale.setScalar(Math.min(1, m.scale.x + dt * 2)); if (m.scale.x >= 1) this._crescendo = null; }
  }
}
