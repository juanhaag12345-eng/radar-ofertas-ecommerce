import * as THREE from 'three';
import { NOS, caminho, noMaisProximo, mesaDe, visitaDe, ASSENTOS_REUNIAO, SALAS, centro } from './layout.js';
import { rotulo } from './world.js';
import { criarPessoa } from './modelos.js';

const VEL = 2.1; // m/s
const ESCALA = 1.08;

// Aparência de cada agente (estilo animação, proporções reais)
const VISUAL = {
  analista_muller: { sexo: 'm', pele: '#e0ac69', cabelo: 'curto', cabeloCor: '#4a3020', tipo: 'polo', camisa: '#c2410c', calca: '#1e293b', relogio: true },
  pesquisador_ml: { sexo: 'f', pele: '#f1c9a5', cabelo: 'longo', cabeloCor: '#1c1410', tipo: 'blusa', camisa: '#eab308', calca: '#334155', olhos: '#2f4f2f' },
  especialista_ml: { sexo: 'm', pele: '#c68642', cabelo: 'curto', cabeloCor: '#151010', tipo: 'social', camisa: '#3483fa', calca: '#374151', oculos: true, gravata: '#1e3a8a' },
  inteligencia: { sexo: 'f', pele: '#ffdbac', cabelo: 'rabo', cabeloCor: '#7c2d12', tipo: 'blazer', camisa: '#db2777', camisaInterna: '#fdf2f8', calca: '#111827', olhos: '#1e40af' },
  gestor: { sexo: 'f', pele: '#8d5524', cabelo: 'coque', cabeloCor: '#120c08', tipo: 'blazer', camisa: '#15803d', camisaInterna: '#f8fafc', saia: '#14532d', sapato: '#111111' },
  publicador: { sexo: 'm', pele: '#f1c27d', cabelo: 'cacheado', cabeloCor: '#2b1d14', tipo: 'moletom', camisa: '#7e22ce', calca: '#3b4b63', sola: '#fafafa', sapato: '#e5e7eb' },
  contabilidade: { sexo: 'f', pele: '#f1c9a5', cabelo: 'coque', cabeloCor: '#9ca3af', tipo: 'blazer', camisa: '#334155', camisaInterna: '#f8fafc', calca: '#1f2937', saia: '#1f2937', oculos: true, relogio: true },
  deposito: { sexo: 'm', pele: '#c68642', cabelo: 'careca', cabeloCor: '#1f140d', tipo: 'polo', camisa: '#f59e0b', calca: '#1e3a5f', barba: true, sapato: '#2b2118', sola: '#1c1917' },
  agente_site: { sexo: 'm', pele: '#d4a373', cabelo: 'curto', cabeloCor: '#1f140d', tipo: 'camiseta', camisa: '#0891b2', calca: '#1f2937', barba: true, relogio: true },
};

export class Personagem {
  constructor(mundo, dados, idx) {
    this.chave = dados.chave; this.dados = dados;
    this.pessoa = criarPessoa({ ...(VISUAL[dados.chave] || { sexo: 'm', pele: '#e0ac69', tipo: 'camiseta', camisa: dados.cor }), corCracha: dados.cor });
    this.obj = new THREE.Group(); this.obj.add(this.pessoa.raiz);
    this.pessoa.raiz.scale.setScalar(ESCALA);
    const anel = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.5, 40), new THREE.MeshBasicMaterial({ color: dados.cor, transparent: true, opacity: 0, depthWrite: false }));
    anel.rotation.x = -Math.PI / 2; anel.position.y = 0.02; this.obj.add(anel);
    this.p = { anel };
    this.obj.userData.hover = { tipo: 'agente', chave: dados.chave };
    this.obj.traverse((o) => { o.userData.hover = { tipo: 'agente', chave: dados.chave }; });
    const m = mesaDe(dados.chave);
    this.obj.position.set(m.cadeira.x, 0, m.cadeira.z);
    this.no = m.no;
    this.rota = []; this.fila = []; this.t = Math.random() * 10; this.sentado = false; this.olharPara = m.olhar;
    this.tag = rotulo('', 'rotulo rotulo-agente');
    this.tag.position.set(0, 2.15, 0); this.obj.add(this.tag);
    this.balao = rotulo('', 'balao');
    this.balao.position.set(0, 2.6, 0); this.obj.add(this.balao);
    this.balao.visible = false;
    mundo.add(this.obj);
    this.atualizarTag();
    this.destino = 'mesa'; this.obj.rotation.y = Math.PI;
  }

  atualizarTag() {
    const d = this.dados;
    const st = { trabalhando: '⚙️', executando: '🚀', reuniao: '🗣️', levando_proposta: '📄', conversando: '💬', alerta: '⚠️' }[d.status] || '';
    this.tag.element.innerHTML = `<i style="background:${d.cor}"></i><b>${d.nome}</b><small>${d.cargo}</small>${st ? `<em>${st}</em>` : ''}`;
    this.tag.element.dataset.status = d.status || 'ocioso';
  }

  falar(texto, ms = 6000, { longo = false } = {}) {
    if (!texto) return;
    const el = this.balao.element;
    const max = longo ? 220 : 90;
    el.classList.toggle('conversa', longo);
    el.textContent = texto.length > max ? texto.slice(0, max - 2) + '…' : texto;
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
    else if (destino === 'diretoria') { const c = centro(SALAS.diretoria); alvo = { x: c.x + (Math.random() - 0.5) * 1.2, z: SALAS.diretoria.z0 + 5.6 }; noAlvo = 'dentro_diretoria'; olharFinal = { x: c.x, z: SALAS.diretoria.z0 + 3 }; }
    else if (destino === 'copa') { alvo = { x: 7 + Math.random() * 6, z: -19 + Math.random() * 3 }; noAlvo = 'copa'; }
    else if (destino === 'estantes') { alvo = { x: -30 + Math.random() * 18, z: -10.5 + (Math.random() > 0.5 ? 0 : -6) }; noAlvo = 'dep_estantes'; olharFinal = { x: alvo.x, z: alvo.z + 3 }; }
    else if (destino === 'expedicao') { alvo = { x: -20 + Math.random() * 8, z: 4 }; noAlvo = 'dep_expedicao'; olharFinal = { x: alvo.x, z: 10 }; }
    else if (destino === 'recebimento') { alvo = { x: -14 - Math.random() * 6, z: -20.6 }; noAlvo = 'doca'; olharFinal = { x: alvo.x, z: -23 }; }
    else { alvo = destino; noAlvo = destino.no || noMaisProximo(destino.x, destino.z); }
    const nos = caminho(this.no || noMaisProximo(this.obj.position.x, this.obj.position.z), noAlvo);
    const pts = nos.map((n) => NOS[n]);
    if (destino === 'mesa') pts.push(mesaDe(this.chave).entrada);
    pts.push(alvo);
    this.rota = pts.map((p) => new THREE.Vector3(p.x, 0, p.z));
    this.no = noAlvo; this.destino = destino; this.olharPara = olharFinal; this.sentado = false;
    this._depois = depois; this._espera = espera;
  }

  ocupado() { return this.rota.length > 0 || this._ocupadoAte > performance.now(); }

  tick(dt) {
    this.t += dt;
    const pos = this.obj.position;
    let pose = 'parado';
    if (this.rota.length) {
      const alvo = this.rota[0];
      const dir = new THREE.Vector3().subVectors(alvo, pos); dir.y = 0;
      const dist = dir.length();
      if (dist < 0.06) {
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
        this.obj.rotation.y = lerpAng(this.obj.rotation.y, ang, Math.min(1, dt * 8));
      }
      pose = 'andando';
    } else {
      if (this.olharPara) {
        const ang = Math.atan2(-(this.olharPara.x - pos.x), -(this.olharPara.z - pos.z));
        this.obj.rotation.y = lerpAng(this.obj.rotation.y, ang, Math.min(1, dt * 6));
      }
      const st = this.dados.status;
      const falando = this.balao.visible;
      if (this.destino === 'mesa') pose = st === 'conversando' || falando ? 'falando_sentado' : ['trabalhando', 'executando'].includes(st) ? 'digitando' : (Math.sin(this.t * 0.13) > -0.2 ? 'digitando' : 'sentado');
      else if (this.destino === 'reuniao') pose = falando || Math.sin(this.t * 0.7 + this.chave.length) > 0.3 ? 'falando_sentado' : 'sentado';
      else pose = falando ? 'falando' : 'parado';
    }
    this.pessoa.animar(pose, this.t, dt);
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
        this.get('gestor')?.falar('Vou analisar e mando para a Diretoria.');
        p.irPara('mesa', { depois: () => { p._roteiro = false; } });
        const g = this.get('gestor');
        if (g && !g.rota.length) {
          setTimeout(() => g.irPara('diretoria', { espera: 3000, depois: () => g.irPara('mesa') }), 1500);
        }
      },
    });
  }

  // Reunião entre agentes: todos vão para a sala e ficam até acabar
  reuniaoInicio(lista) {
    for (const k of lista) {
      const p = this.get(k); if (!p) continue;
      p._roteiro = true; p._emReuniao = true;
      p.irPara('reuniao');
    }
  }
  reuniaoFala(k, texto) {
    const p = this.get(k); if (!p) return;
    if (!p._emReuniao) { p._roteiro = true; p._emReuniao = true; p.irPara('reuniao'); }
    // balão curto: só a primeira frase (até ~110 caracteres); a fala completa está no painel Reuniões
    let curto = String(texto);
    if (curto.length > 110) { const m = curto.slice(0, 130).match(/^.{40,}?[.!?](\s|$)/); curto = (m ? m[0].trim() : curto.slice(0, 107).replace(/\s\S*$/, '') + '…'); }
    p.falar(curto, Math.min(9000, 3500 + curto.length * 45), { longo: true });
  }
  reuniaoFim(lista) {
    for (const k of lista || []) {
      const p = this.get(k); if (!p) continue;
      p._emReuniao = false;
      setTimeout(() => p.irPara('mesa', { depois: () => { p._roteiro = false; } }), 2500);
    }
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
    } else if (t === 'nf_recebida') {
      const p = this.get('deposito');
      if (p && !p._roteiro) { p._roteiro = true; p.falar('Chegou NF! Vou conferir na doca. 📥', 7000); p.irPara('recebimento', { espera: 6000, depois: () => p.irPara('mesa', { depois: () => { p._roteiro = false; } }) }); }
      this.get('contabilidade')?.falar('Já vou analisar os impostos dessa nota. 🧾', 6000);
    } else if (t === 'nf_autorizada') {
      const p = this.get('deposito');
      if (p && !p._roteiro) { p._roteiro = true; p.falar('Entrada autorizada! Guardando no estoque. ✅', 6000); p.irPara('recebimento', { espera: 4000, depois: () => p.irPara('mesa', { depois: () => { p._roteiro = false; } }) }); }
    } else if (t === 'nf_analisada') {
      this.get('contabilidade')?.falar('Análise da nota pronta para a Diretoria. 📑', 6000);
    } else if (t === 'estoque_baixo') {
      this.get('deposito')?.falar(ev.titulo, 8000);
    } else if (t === 'preco_negociado') {
      this.get('analista_muller')?.falar('Anotei o preço negociado! 🤝', 6000);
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
    const opcoes = { deposito: ['recebimento', 'expedicao', 'estantes'], contabilidade: ['copa', 'diretoria'], analista_muller: ['estantes', 'recebimento', 'copa'], especialista_ml: ['expedicao', 'copa'], publicador: ['expedicao', 'copa'], agente_site: ['expedicao', 'copa'] }[p.chave] || ['copa', 'reuniao'];
    const dest = opcoes[Math.floor(Math.random() * opcoes.length)];
    p._roteiro = true;
    p.irPara(dest, { espera: 6000 + Math.random() * 6000, depois: () => p.irPara('mesa', { depois: () => { p._roteiro = false; } }) });
  }
}
