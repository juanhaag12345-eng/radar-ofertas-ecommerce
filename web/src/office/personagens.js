import * as THREE from 'three';
import { NOS, caminho, noMaisProximo, mesaDe, visitaDe, ASSENTOS_REUNIAO, SALAS, centro } from './layout.js';
import { rotulo } from './world.js';

const VEL = 2.8; // m/s
const ESCALA = 1.45;
const SENTADO = -0.32 * ESCALA;

function boneco(cor, pele = '#f1c27d') {
  const g = new THREE.Group();
  const roupa = new THREE.MeshStandardMaterial({ color: cor, roughness: 0.55 });
  const calca = new THREE.MeshStandardMaterial({ color: '#273043', roughness: 0.7 });
  const peleM = new THREE.MeshStandardMaterial({ color: pele, roughness: 0.6 });
  const cabeloM = new THREE.MeshStandardMaterial({ color: '#2b1d14', roughness: 0.8 });
  const tronco = new THREE.Mesh(new THREE.CapsuleGeometry(0.26, 0.45, 6, 14), roupa); tronco.position.y = 1.12;
  const cabeca = new THREE.Mesh(new THREE.SphereGeometry(0.22, 20, 16), peleM); cabeca.position.y = 1.68;
  const cabelo = new THREE.Mesh(new THREE.SphereGeometry(0.235, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2.1), cabeloM); cabelo.position.y = 1.7;
  const olhoM = new THREE.MeshBasicMaterial({ color: '#111' });
  const o1 = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 8), olhoM); o1.position.set(-0.08, 1.7, -0.2);
  const o2 = o1.clone(); o2.position.x = 0.08;
  const mk = (geo, mat, x, y) => { const piv = new THREE.Group(); piv.position.set(x, y, 0); const m = new THREE.Mesh(geo, mat); m.position.y = -geo.parameters.length / 2 - 0.08; piv.add(m); return piv; };
  const bracoE = mk(new THREE.CapsuleGeometry(0.075, 0.42, 4, 8), roupa, -0.34, 1.38);
  const bracoD = mk(new THREE.CapsuleGeometry(0.075, 0.42, 4, 8), roupa, 0.34, 1.38);
  const pernaE = mk(new THREE.CapsuleGeometry(0.095, 0.5, 4, 8), calca, -0.13, 0.82);
  const pernaD = mk(new THREE.CapsuleGeometry(0.095, 0.5, 4, 8), calca, 0.13, 0.82);
  const cracha = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.16, 0.02), new THREE.MeshStandardMaterial({ color: '#ffffff' })); cracha.position.set(0.12, 1.2, -0.27);
  g.add(tronco, cabeca, cabelo, o1, o2, bracoE, bracoD, pernaE, pernaD, cracha);
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; } });
  const anel = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.52, 32), new THREE.MeshBasicMaterial({ color: cor, transparent: true, opacity: 0.0, depthWrite: false }));
  anel.rotation.x = -Math.PI / 2; anel.position.y = 0.02; g.add(anel);
  return { g, partes: { tronco, cabeca, bracoE, bracoD, pernaE, pernaD, anel } };
}

const PELES = ['#f1c27d', '#e0ac69', '#c68642', '#8d5524', '#f1c27d', '#ffdbac', '#d4a373'];

export class Personagem {
  constructor(mundo, dados, idx) {
    this.chave = dados.chave; this.dados = dados;
    const { g, partes } = boneco(dados.cor, PELES[idx % PELES.length]);
    this.obj = g; this.p = partes;
    this.obj.scale.setScalar(ESCALA);
    this.obj.userData.hover = { tipo: 'agente', chave: dados.chave };
    this.obj.traverse((o) => { o.userData.hover = { tipo: 'agente', chave: dados.chave }; });
    const m = mesaDe(dados.chave);
    this.obj.position.set(m.cadeira.x, 0, m.cadeira.z);
    this.no = m.no;
    this.rota = []; this.fila = []; this.t = Math.random() * 10; this.sentado = false; this.olharPara = m.olhar;
    this.tag = rotulo('', 'rotulo rotulo-agente');
    this.tag.position.set(0, 2.2, 0); this.obj.add(this.tag);
    this.balao = rotulo('', 'balao');
    this.balao.position.set(0, 2.75, 0); this.obj.add(this.balao);
    this.balao.visible = false;
    mundo.add(this.obj);
    this.atualizarTag();
    this.irPara('mesa');
  }

  atualizarTag() {
    const d = this.dados;
    const st = { trabalhando: '⚙️', executando: '🚀', reuniao: '🗣️', levando_proposta: '📄', conversando: '💬', alerta: '⚠️' }[d.status] || '';
    this.tag.element.innerHTML = `<i style="background:${d.cor}"></i><b>${d.nome}</b><small>${d.cargo}</small>${st ? `<em>${st}</em>` : ''}`;
    this.tag.element.dataset.status = d.status || 'ocioso';
  }

  falar(texto, ms = 6000) {
    if (!texto) return;
    const el = this.balao.element;
    el.textContent = texto.length > 90 ? texto.slice(0, 88) + '…' : texto;
    this.balao.visible = true;
    clearTimeout(this._balao);
    this._balao = setTimeout(() => { this.balao.visible = false; }, ms);
  }

  // destino: 'mesa' | 'reuniao' | 'gestor' | 'diretoria' | 'copa' | 'estantes' | 'expedicao' | 'recebimento' | {x,z,no}
  irPara(destino, { depois, espera = 0, olhar } = {}) {
    let alvo; let noAlvo; let olharFinal = olhar;
    if (destino === 'mesa') { const m = mesaDe(this.chave); alvo = m.cadeira; noAlvo = m.no; olharFinal = m.olhar; }
    else if (destino === 'reuniao') { const a = ASSENTOS_REUNIAO[Personagem.assento++ % ASSENTOS_REUNIAO.length]; alvo = a; noAlvo = 'dentro_reuniao'; olharFinal = a.olhar; }
    else if (destino === 'gestor') { const v = visitaDe('gestor'); alvo = v; noAlvo = v.no; olharFinal = v.olhar; }
    else if (destino === 'diretoria') { const c = centro(SALAS.diretoria); alvo = { x: c.x + (Math.random() - 0.5) * 1.6, z: SALAS.diretoria.z1 - 4.9 }; noAlvo = 'dentro_diretoria'; olharFinal = { x: c.x, z: SALAS.diretoria.z1 - 3 }; }
    else if (destino === 'copa') { alvo = { x: 7 + Math.random() * 6, z: -19 + Math.random() * 3 }; noAlvo = 'copa'; }
    else if (destino === 'estantes') { alvo = { x: -30 + Math.random() * 18, z: -10.5 + (Math.random() > 0.5 ? 0 : -6) }; noAlvo = 'dep_estantes'; olharFinal = { x: alvo.x, z: alvo.z + 3 }; }
    else if (destino === 'expedicao') { alvo = { x: -20 + Math.random() * 8, z: 4 }; noAlvo = 'dep_expedicao'; olharFinal = { x: alvo.x, z: 10 }; }
    else if (destino === 'recebimento') { alvo = { x: -29, z: -20.5 }; noAlvo = 'dep_recebimento'; olharFinal = { x: -31, z: -23 }; }
    else { alvo = destino; noAlvo = destino.no || noMaisProximo(destino.x, destino.z); }
    const nos = caminho(this.no || noMaisProximo(this.obj.position.x, this.obj.position.z), noAlvo);
    const pts = nos.map((n) => NOS[n]);
    pts.push(alvo);
    this.rota = pts.map((p) => new THREE.Vector3(p.x, 0, p.z));
    this.no = noAlvo; this.destino = destino; this.olharPara = olharFinal; this.sentado = false;
    this._depois = depois; this._espera = espera;
  }

  ocupado() { return this.rota.length > 0 || this._ocupadoAte > performance.now(); }

  tick(dt) {
    this.t += dt;
    const pos = this.obj.position;
    if (this.rota.length) {
      const alvo = this.rota[0];
      const dir = new THREE.Vector3().subVectors(alvo, pos); dir.y = 0;
      const dist = dir.length();
      if (dist < 0.08) {
        this.rota.shift();
        if (!this.rota.length) {
          if (this._espera) this._ocupadoAte = performance.now() + this._espera;
          const fn = this._depois; this._depois = null;
          if (fn) setTimeout(fn, this._espera || 0);
        }
      } else {
        dir.normalize();
        pos.addScaledVector(dir, Math.min(dist, VEL * dt));
        const ang = Math.atan2(-dir.x, -dir.z);
        this.obj.rotation.y = lerpAng(this.obj.rotation.y, ang, Math.min(1, dt * 10));
      }
      const s = Math.sin(this.t * 9);
      this.p.pernaE.rotation.x = s * 0.6; this.p.pernaD.rotation.x = -s * 0.6;
      this.p.bracoE.rotation.x = -s * 0.5; this.p.bracoD.rotation.x = s * 0.5;
      this.obj.position.y = Math.abs(Math.cos(this.t * 9)) * 0.04;
    } else {
      if (this.olharPara) {
        const ang = Math.atan2(-(this.olharPara.x - pos.x), -(this.olharPara.z - pos.z));
        this.obj.rotation.y = lerpAng(this.obj.rotation.y, ang, Math.min(1, dt * 5));
      }
      const naMesa = this.destino === 'mesa';
      const trabalhando = ['trabalhando', 'executando', 'conversando'].includes(this.dados.status);
      this.obj.position.y = naMesa ? SENTADO : 0;
      this.p.pernaE.rotation.x = naMesa ? -1.45 : 0; this.p.pernaD.rotation.x = naMesa ? -1.45 : 0;
      if (naMesa && trabalhando) {
        this.p.bracoE.rotation.x = -1.1 + Math.sin(this.t * 18) * 0.12; this.p.bracoD.rotation.x = -1.1 + Math.cos(this.t * 17) * 0.12;
      } else if (this.dados.status === 'reuniao' || this.destino === 'reuniao') {
        this.p.bracoD.rotation.x = -0.4 + Math.sin(this.t * 3) * 0.35; this.p.bracoE.rotation.x = -0.1;
        this.obj.position.y = SENTADO; this.p.pernaE.rotation.x = -1.45; this.p.pernaD.rotation.x = -1.45;
      } else {
        this.p.bracoE.rotation.x = naMesa ? -0.9 : Math.sin(this.t * 1.5) * 0.05; this.p.bracoD.rotation.x = naMesa ? -0.9 : -Math.sin(this.t * 1.5) * 0.05;
      }
      this.p.cabeca.rotation.y = Math.sin(this.t * 0.7) * 0.25;
    }
    const realce = this.realcado ? 0.85 : this.dados.status && this.dados.status !== 'ocioso' ? 0.35 + Math.sin(this.t * 4) * 0.2 : 0;
    this.p.anel.material.opacity += (realce - this.p.anel.material.opacity) * Math.min(1, dt * 6);
  }
}
Personagem.assento = 0;

function lerpAng(a, b, t) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

// Comportamento: decide para onde cada agente vai conforme status e eventos
export class Coreografia {
  constructor(personagens) {
    this.ps = personagens;
    this.ultimoPasseio = performance.now();
  }
  get(chave) { return this.ps.find((p) => p.chave === chave); }

  aplicarEstado(agentes) {
    for (const a of agentes) {
      const p = this.get(a.chave);
      if (!p) continue;
      const antes = p.dados.status;
      p.dados = { ...p.dados, ...a };
      p.atualizarTag();
      if (antes === a.status) continue;
      if (a.status === 'reuniao') p.irPara('reuniao');
      else if (a.status === 'levando_proposta') this.levarProposta(p);
      else if (['trabalhando', 'executando', 'conversando'].includes(a.status) && p.destino !== 'mesa' && !p.rota.length) p.irPara('mesa');
      else if (a.status === 'ocioso' && p.destino !== 'mesa' && !p.rota.length && !p._roteiro) p.irPara('mesa');
      if (a.atividade) p.falar(a.atividade, 5000);
    }
  }

  levarProposta(p) {
    if (p._roteiro) return;
    p._roteiro = true;
    p.falar('Levando proposta para a Gestora…');
    p.irPara('gestor', {
      espera: 2500,
      depois: () => {
        this.get('gestor')?.falar('Vou analisar e mando para o Djow.');
        p.irPara('mesa', { depois: () => { p._roteiro = false; } });
        const g = this.get('gestor');
        if (g && !g.rota.length) {
          setTimeout(() => g.irPara('diretoria', { espera: 3000, depois: () => g.irPara('mesa') }), 1500);
        }
      },
    });
  }

  evento(ev) {
    const t = ev.tipo;
    if (t === 'reuniao' && ev.detalhe?.com) {
      const a = this.get(ev.agente); const b = this.get(ev.detalhe.com);
      for (const p of [a, b]) if (p && !p._roteiro) {
        p._roteiro = true;
        p.irPara('reuniao', { espera: 14000, depois: () => p.irPara('mesa', { depois: () => { p._roteiro = false; } }) });
      }
      a?.falar(ev.detalhe.assunto, 9000);
    } else if (t === 'proposta') {
      const p = this.get(ev.agente); if (p) this.levarProposta(p);
    } else if (t === 'muller_preco' || t === 'muller_novo') {
      const p = this.get('analista_muller');
      if (p && !p.rota.length && !p._roteiro) {
        p._roteiro = true; p.falar(ev.titulo, 7000);
        p.irPara(t === 'muller_novo' ? 'recebimento' : 'estantes', { espera: 4000, depois: () => p.irPara('mesa', { depois: () => { p._roteiro = false; } }) });
      }
    } else if (t === 'venda_ml' || t === 'venda_radar') {
      const p = this.get(t === 'venda_ml' ? 'especialista_ml' : 'agente_site');
      p?.falar('Venda nova! 📦', 4000);
    } else if (t === 'aprovada') {
      const exec = this.get(['publicar_ml', 'ajustar_preco_ml'].includes(ev.detalhe?.tipo) ? 'publicador' : ev.agente) || this.get('publicador');
      if (exec && !exec._roteiro) {
        exec._roteiro = true; exec.falar('Aprovado! Indo executar.');
        exec.irPara('diretoria', { espera: 1500, depois: () => exec.irPara('mesa', { depois: () => { exec._roteiro = false; } }) });
      }
    } else if (t === 'recusada') {
      this.get(ev.agente)?.falar('Entendido, vou rever. 📝', 6000);
    } else if (t === 'executada') {
      this.get(ev.agente)?.falar('Feito ✅', 5000);
    } else if (t === 'aprendizado') {
      this.get(ev.agente)?.falar('Anotado! Vou aplicar daqui pra frente. 🧠', 6000);
    } else if (t === 'relatorio') {
      this.get(ev.agente)?.falar('Relatório publicado 📊', 5000);
    }
  }

  // ociosos dão uma volta de vez em quando (copa, estantes, expedição)
  tick() {
    const agora = performance.now();
    if (agora - this.ultimoPasseio < 9000) return;
    this.ultimoPasseio = agora;
    const livres = this.ps.filter((p) => (!p.dados.status || p.dados.status === 'ocioso') && !p.rota.length && !p._roteiro && p.destino === 'mesa');
    if (!livres.length || Math.random() < 0.45) return;
    const p = livres[Math.floor(Math.random() * livres.length)];
    const opcoes = { analista_muller: ['estantes', 'recebimento', 'copa'], especialista_ml: ['expedicao', 'copa'], publicador: ['expedicao', 'copa'], agente_site: ['expedicao', 'copa'] }[p.chave] || ['copa', 'reuniao'];
    const dest = opcoes[Math.floor(Math.random() * opcoes.length)];
    p._roteiro = true;
    p.irPara(dest, { espera: 6000 + Math.random() * 6000, depois: () => p.irPara('mesa', { depois: () => { p._roteiro = false; } }) });
  }
}
