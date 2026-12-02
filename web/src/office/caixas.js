import * as THREE from 'three';
import { textura } from './world.js';

// Cada venda aguardando envio vira uma caixa na zona de expedição do canal.
const geoCaixa = new THREE.BoxGeometry(1.15, 0.85, 1.15);
const geoPalete = new THREE.BoxGeometry(2.6, 0.18, 2.6);

function materialCaixa(canal, nivel) {
  const fita = canal === 'ml' ? '#ffe600' : canal === 'shopee' ? '#ee4d2d' : '#22d3ee';
  const etiqueta = { atrasado: '#ef4444', urgente: '#f97316', hoje: '#facc15', ok: '#22c55e' }[nivel] || '#22c55e';
  const lado = textura(128, 128, (g, w, h) => {
    g.fillStyle = '#c9a06c'; g.fillRect(0, 0, w, h);
    g.fillStyle = fita; g.fillRect(0, h * 0.42, w, h * 0.16);
    g.fillStyle = '#fff'; g.fillRect(w * 0.12, h * 0.66, w * 0.42, h * 0.22);
    g.fillStyle = etiqueta; g.fillRect(w * 0.12, h * 0.66, w * 0.1, h * 0.22);
    g.fillStyle = '#111'; for (let i = 0; i < 7; i++) g.fillRect(w * 0.26 + i * 4, h * 0.7, 2, h * 0.14);
  });
  const topo = textura(128, 128, (g, w, h) => {
    g.fillStyle = '#d2a974'; g.fillRect(0, 0, w, h);
    g.fillStyle = fita; g.fillRect(w * 0.42, 0, w * 0.16, h);
    g.fillStyle = etiqueta; g.beginPath(); g.arc(w * 0.22, h * 0.22, w * 0.12, 0, Math.PI * 2); g.fill();
  });
  const ml = new THREE.MeshStandardMaterial({ map: lado, roughness: 0.85 });
  const mt = new THREE.MeshStandardMaterial({ map: topo, roughness: 0.85 });
  return [ml, ml, mt, ml, ml, ml];
}

export class Expedicao {
  constructor(mundo, zonas, rotuloFn) {
    this.mundo = mundo; this.zonas = zonas; this.rotulo = rotuloFn;
    this.grupo = new THREE.Group(); mundo.add(this.grupo);
    this.caixas = new Map(); // id -> mesh
    this.cache = new Map();
    this.animando = [];
    this.paletes = { ml: [], radar: [] };
    this.contadores = {};
    for (const canal of ['ml', 'radar']) {
      const z = zonas[canal];
      const tag = rotuloFn('', 'contador-zona'); tag.position.set((z.x0 + z.x1) / 2, 3.2, z.z0 + 0.5); this.grupo.add(tag);
      this.contadores[canal] = tag;
    }
  }

  slot(canal, i) {
    const z = this.zonas[canal];
    const colunas = Math.max(1, Math.floor((z.x1 - z.x0 - 1) / 3.2));
    const porPalete = 12; // 2×2×3
    const p = Math.floor(i / porPalete); const k = i % porPalete;
    const px = z.x0 + 2.1 + (p % colunas) * 3.2; const pz = z.z0 + 2.4 + Math.floor(p / colunas) * 3.6;
    const camada = Math.floor(k / 4); const q = k % 4;
    return { x: px + (q % 2 ? 0.6 : -0.6), y: 0.18 + 0.43 + camada * 0.87, z: pz + (q > 1 ? 0.6 : -0.6), palete: p, px, pz };
  }

  garantirPalete(canal, p, px, pz) {
    while (this.paletes[canal].length <= p) {
      const i = this.paletes[canal].length; const s = this.slot(canal, i * 12);
      const m = new THREE.Mesh(geoPalete, new THREE.MeshStandardMaterial({ color: '#a77b4f', roughness: 0.9 }));
      m.position.set(s.px, 0.08, s.pz); m.castShadow = m.receiveShadow = true; this.grupo.add(m);
      this.paletes[canal].push(m);
    }
  }

  atualizar(pedidos, prazoTexto) {
    const atuais = new Set(pedidos.map((p) => p.id));
    for (const [id, mesh] of this.caixas) {
      if (!atuais.has(id)) { this.grupo.remove(mesh); this.caixas.delete(id); }
    }
    const porCanal = { ml: [], radar: [] };
    for (const p of pedidos) (porCanal[p.canal] || porCanal.ml).push(p);
    for (const [canal, lista] of Object.entries(porCanal)) {
      lista.sort((a, b) => new Date(a.prazo_despacho || a.emitido_em) - new Date(b.prazo_despacho || b.emitido_em));
      lista.forEach((p, i) => {
        const s = this.slot(canal, i);
        this.garantirPalete(canal, s.palete, s.px, s.pz);
        const nivel = prazoTexto(p.prazo_despacho).nivel;
        let mesh = this.caixas.get(p.id);
        const chaveMat = `${canal}:${nivel}`;
        if (!this.cache.has(chaveMat)) this.cache.set(chaveMat, materialCaixa(canal, nivel));
        if (!mesh) {
          mesh = new THREE.Mesh(geoCaixa, this.cache.get(chaveMat));
          mesh.castShadow = true; mesh.receiveShadow = true;
          const novo = !!this._iniciado;
          if (novo && this.onNovaCaixa) { mesh.position.set(s.x, s.y, s.z); this.onNovaCaixa(mesh, new THREE.Vector3(s.x, s.y, s.z)); }
          else if (novo) { mesh.position.set(-31, 1.25, 1.2); this.animando.push({ mesh, fase: 0, alvo: new THREE.Vector3(s.x, s.y, s.z) }); }
          else mesh.position.set(s.x, s.y, s.z);
          this.grupo.add(mesh); this.caixas.set(p.id, mesh);
        } else {
          mesh.material = this.cache.get(chaveMat);
          if (!this.animando.some((a) => a.mesh === mesh)) mesh.position.set(s.x, s.y, s.z);
          else this.animando.find((a) => a.mesh === mesh).alvo.set(s.x, s.y, s.z);
        }
        mesh.userData.hover = { tipo: 'pedido', pedido: p, nivel };
        mesh.userData.nivel = nivel;
      });
      const urg = lista.filter((p) => ['atrasado', 'urgente'].includes(prazoTexto(p.prazo_despacho).nivel)).length;
      this.contadores[canal].element.innerHTML = `<b>${lista.length}</b> aguardando envio${urg ? ` · <span class="urg">${urg} urgente${urg > 1 ? 's' : ''}</span>` : ''}`;
    }
    this._iniciado = true;
  }

  objetos() { return [...this.caixas.values()]; }

  tick(dt, t) {
    for (const a of [...this.animando]) {
      const m = a.mesh;
      if (a.fase === 0) {
        m.position.x += dt * 4.5;
        if (m.position.x >= -14) a.fase = 1;
      } else {
        m.position.lerp(a.alvo, Math.min(1, dt * 3));
        if (m.position.distanceTo(a.alvo) < 0.03) { m.position.copy(a.alvo); this.animando.splice(this.animando.indexOf(a), 1); }
      }
    }
    for (const m of this.caixas.values()) {
      if (m.userData.nivel === 'atrasado' || m.userData.nivel === 'urgente') {
        m.scale.setScalar(1 + Math.max(0, Math.sin(t * 5)) * 0.05);
      }
    }
  }
}
