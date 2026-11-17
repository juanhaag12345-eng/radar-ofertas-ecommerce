// Estoque físico (caixas com a foto real do produto) e doca de Recebimento
// (cada NF de fornecedor aguardando autorização vira um palete na doca).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const geoCaixa = new RoundedBoxGeometry(1.0, 0.62, 0.75, 1, 0.02);
const geoDisplay = new RoundedBoxGeometry(0.45, 0.3, 0.36, 1, 0.015);
const geoPalete = new THREE.BoxGeometry(2.3, 0.15, 1.75);
const matPalete = new THREE.MeshStandardMaterial({ color: '#a77b4f', roughness: 0.9 });

function canvasCaixa(cor, nome, img) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 320;
  const g = c.getContext('2d');
  g.fillStyle = '#c9a06c'; g.fillRect(0, 0, 512, 320);
  g.fillStyle = 'rgba(0,0,0,.06)'; for (let i = 0; i < 40; i++) g.fillRect(Math.random() * 512, 0, 2, 320);
  g.fillStyle = cor || '#ffffff'; g.fillRect(0, 0, 512, 34); g.fillRect(0, 286, 512, 34);
  if (img) {
    const s = 210; g.fillStyle = '#ffffff'; g.fillRect(256 - s / 2 - 8, 52, s + 16, s + 16);
    g.drawImage(img, 256 - s / 2, 60, s, s);
  }
  g.fillStyle = '#1f2937'; g.font = '700 22px Inter, sans-serif'; g.textAlign = 'center';
  g.fillText(String(nome || '').toUpperCase().slice(0, 34), 256, 26);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

function materiaisProduto(prod, cache) {
  if (cache.has(prod.id)) return cache.get(prod.id);
  const lado = new THREE.MeshStandardMaterial({ map: canvasCaixa(prod.cor, prod.nome, null), roughness: 0.85 });
  const topo = new THREE.MeshStandardMaterial({ color: '#d2a974', roughness: 0.85 });
  const mats = [lado, lado, topo, topo, lado, lado];
  cache.set(prod.id, mats);
  if (prod.imagem) {
    const img = new Image(); img.crossOrigin = 'anonymous';
    img.onload = () => { lado.map = canvasCaixa(prod.cor, prod.nome, img); lado.needsUpdate = true; };
    img.src = `/api/img?u=${encodeURIComponent(prod.imagem)}`;
  }
  return mats;
}

export class Estoque {
  constructor(mundo, rotuloFn, zona = { x0: -11.6, x1: -4.6, z0: -11.8, z1: -2.6 }) {
    this.grupo = new THREE.Group(); mundo.add(this.grupo);
    this.rotulo = rotuloFn; this.zona = zona; this.cache = new Map(); this.objs = [];
    const placa = rotuloFn('<span>ESTOQUE · pronto para venda</span>', 'placa-corredor');
    placa.position.set(zona.x0 + 1.5, 3.2, zona.z1 + 0.2); mundo.add(placa);
    const faixa = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(zona.x1 - zona.x0, 0.01, zona.z1 - zona.z0)), new THREE.LineBasicMaterial({ color: '#22c55e' }));
    faixa.position.set((zona.x0 + zona.x1) / 2, 0.02, (zona.z0 + zona.z1) / 2); mundo.add(faixa);
  }

  atualizar(produtos) {
    const assinatura = JSON.stringify(produtos.map((p) => [p.id, p.saldo]));
    if (assinatura === this._ass) return;
    this._ass = assinatura;
    this.grupo.clear(); this.objs = [];
    let linha = 0;
    for (const p of produtos.filter((x) => x.saldo > 0).slice(0, 4)) {
      const porCaixa = p.unidades_por_caixa || 120;
      const caixas = Math.min(36, Math.floor(p.saldo / porCaixa));
      const resto = p.saldo - caixas * porCaixa;
      const displays = Math.min(8, Math.ceil(resto / (p.unidades_por_display || 30)));
      const mats = materiaisProduto(p, this.cache);
      const z = this.zona.z0 + 1.3 + linha * 2.3;
      const total = caixas + (displays ? 1 : 0);
      const paletes = Math.max(1, Math.ceil(total / 12));
      for (let k = 0; k < paletes; k++) {
        const px = this.zona.x0 + 1.25 + k * 2.45;
        const pal = new THREE.Mesh(geoPalete, matPalete); pal.position.set(px, 0.075, z); pal.receiveShadow = pal.castShadow = true; this.grupo.add(pal);
      }
      for (let i = 0; i < caixas; i++) {
        const k = Math.floor(i / 12); const j = i % 12; const cam = Math.floor(j / 4); const q = j % 4;
        const m = new THREE.Mesh(geoCaixa, mats);
        m.position.set(this.zona.x0 + 1.25 + k * 2.45 + (q % 2 ? 0.52 : -0.52), 0.15 + 0.31 + cam * 0.63, z + (q > 1 ? 0.39 : -0.39));
        m.castShadow = m.receiveShadow = true; m.userData.hover = { tipo: 'estoque', produto: p };
        this.grupo.add(m); this.objs.push(m);
      }
      if (displays) {
        const k = Math.floor(caixas / 12); const cam = Math.floor((caixas % 12) / 4);
        for (let d = 0; d < displays; d++) {
          const m = new THREE.Mesh(geoDisplay, mats);
          m.position.set(this.zona.x0 + 1.25 + k * 2.45 - 0.75 + (d % 4) * 0.5, 0.15 + 0.15 + cam * 0.63 + Math.floor(d / 4) * 0.31, z + 0.55);
          m.castShadow = true; m.userData.hover = { tipo: 'estoque', produto: p };
          this.grupo.add(m); this.objs.push(m);
        }
      }
      const tag = this.rotulo(`<i style="background:${p.cor || '#22c55e'}"></i><b>${p.nome}</b> · ${p.saldo.toLocaleString('pt-BR')} un${p.caixas != null ? ` <small>(${p.caixas} cx${p.displays ? ` + ${p.displays} disp` : ''}${p.avulsas ? ` + ${p.avulsas} un` : ''})</small>` : ''}`, 'rotulo rotulo-estoque');
      tag.position.set(this.zona.x0 + 1.25 + ((paletes - 1) * 2.45) / 2, 2.6, z); this.grupo.add(tag);
      linha++;
    }
  }
}

export class Recebimento {
  constructor(mundo, rotuloFn, abrir) {
    this.grupo = new THREE.Group(); mundo.add(this.grupo);
    this.rotulo = rotuloFn; this.objs = [];
    const placa = rotuloFn('', 'placa-recebimento');
    placa.position.set(-22, 3.4, -22.2); mundo.add(placa);
    placa.element.onclick = () => abrir();
    this.placa = placa;
    const faixa = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(22, 0.01, 2.9)), new THREE.LineBasicMaterial({ color: '#22c55e' }));
    faixa.position.set(-23.5, 0.02, -22.2); mundo.add(faixa);
    this.matCaixa = new THREE.MeshStandardMaterial({ color: '#c69c6d', roughness: 0.85 });
    this.matFilme = new THREE.MeshStandardMaterial({ color: '#e0f2fe', roughness: 0.15, transparent: true, opacity: 0.35 });
  }

  atualizar(nfes) {
    const aguard = nfes.filter((n) => n.status === 'aguardando');
    this.placa.element.innerHTML = aguard.length
      ? `<b>RECEBIMENTO</b><span>${aguard.length} NF${aguard.length > 1 ? 's' : ''} aguardando sua autorização</span><em>toque para conferir e autorizar</em>`
      : '<b>RECEBIMENTO</b><span>nenhuma NF aguardando</span>';
    this.placa.element.classList.toggle('alerta', aguard.length > 0);
    const ass = aguard.map((n) => n.id).join(',');
    if (ass === this._ass) return;
    this._ass = ass;
    this.grupo.clear(); this.objs = [];
    aguard.slice(0, 8).forEach((n, i) => {
      const x = -32.6 + i * 2.7; const z = -22.2;
      const pal = new THREE.Mesh(geoPalete, matPalete); pal.position.set(x, 0.075, z); pal.castShadow = pal.receiveShadow = true;
      pal.userData.hover = { tipo: 'nf', nf: n }; this.grupo.add(pal); this.objs.push(pal);
      const camadas = Math.max(1, Math.min(4, Math.ceil(Number(n.valor_total) / 1500)));
      for (let c = 0; c < camadas; c++) for (let q = 0; q < 4; q++) {
        const m = new THREE.Mesh(geoCaixa, this.matCaixa);
        m.position.set(x + (q % 2 ? 0.52 : -0.52), 0.46 + c * 0.63, z + (q > 1 ? 0.39 : -0.39));
        m.castShadow = true; m.userData.hover = { tipo: 'nf', nf: n }; this.grupo.add(m); this.objs.push(m);
      }
      const filme = new THREE.Mesh(new THREE.BoxGeometry(2.15, camadas * 0.63 + 0.05, 1.62), this.matFilme);
      filme.position.set(x, 0.15 + (camadas * 0.63) / 2, z); filme.userData.hover = { tipo: 'nf', nf: n }; this.grupo.add(filme); this.objs.push(filme);
      const tag = this.rotulo(`<b>NF ${n.numero}</b><small>${String(n.emitente_nome || '').slice(0, 22)}</small><em>R$ ${Number(n.valor_total).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</em>`, 'rotulo rotulo-nf');
      tag.position.set(x, 0.15 + camadas * 0.63 + 0.6, z); this.grupo.add(tag);
    });
  }
}
