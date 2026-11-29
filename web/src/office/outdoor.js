// Dois outdoors (painéis de LED) do lado de fora da Sede, atrás do depósito e à direita do
// caminhão da Müller: VENDAS DE HOJE e VENDAS DO MÊS, sempre atualizados.
import * as THREE from 'three';
import { textura } from './world.js';

const CW = 2048; const CH = 1120;          // resolução do painel (px)
const PW = 32; const PH = PW * (CH / CW);  // tamanho do painel (m)
const BASE = 4.2;                           // altura do pé do painel
const INCL = -0.34;                         // inclinado para trás, de frente para a câmera aérea
const Z = -31;

const brl = (n, dec = 2) => `R$ ${Number(n || 0).toLocaleString('pt-BR', { minimumFractionDigits: dec, maximumFractionDigits: dec })}`;
const pct = (n) => (n == null ? '—' : `${Number(n).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`);
const corta = (t, n) => { const s = String(t || '').replace(/\s+/g, ' ').trim(); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };
const F = (peso, px) => `${peso} ${px}px Inter, "Space Grotesk", system-ui, sans-serif`;

function painel(scene, x, rotuloHover) {
  const tex = textura(CW, CH, (g, w, h) => { g.fillStyle = '#0B1220'; g.fillRect(0, 0, w, h); });
  tex.anisotropy = 16;
  const grupo = new THREE.Group(); grupo.position.set(x, 0, Z);
  const metal = new THREE.MeshStandardMaterial({ color: '#2b3340', roughness: 0.5, metalness: 0.7 });
  // postes
  // postes atrás do painel (não cruzam a tela)
  const hPoste = BASE + PH * 0.7;
  for (const s of [-1, 1]) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.8, hPoste, 0.8), metal);
    p.position.set(s * PW * 0.3, hPoste / 2, -(PH * 0.25) * Math.sin(-INCL) - 1.4); p.castShadow = true; grupo.add(p);
  }
  const quadro = new THREE.Group(); quadro.position.set(0, BASE + (PH / 2) * Math.cos(INCL), 0); quadro.rotation.x = INCL;
  const moldura = new THREE.Mesh(new THREE.BoxGeometry(PW + 1, PH + 1, 0.6), new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.4, metalness: 0.5 }));
  moldura.position.z = -0.32; moldura.castShadow = true; quadro.add(moldura);
  const tela = new THREE.Mesh(new THREE.PlaneGeometry(PW, PH), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, fog: false }));
  tela.userData.hover = { tipo: rotuloHover };
  quadro.add(tela);
  // passarela + refletores
  const pass = new THREE.Mesh(new THREE.BoxGeometry(PW + 1, 0.25, 1.4), metal);
  pass.position.set(0, -PH / 2 - 0.6, 0.6); quadro.add(pass);
  for (let i = -2; i <= 2; i++) {
    const r = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.35, 0.5), new THREE.MeshBasicMaterial({ color: '#fef3c7' }));
    r.position.set(i * (PW / 5), PH / 2 + 0.9, 0.7); quadro.add(r);
  }
  grupo.add(quadro); scene.add(grupo);
  return { tex, tela };
}

export function criarOutdoors(scene, interativos) {
  const dia = painel(scene, -10.5, 'outdoor');
  const mes = painel(scene, 23.5, 'outdoor');
  interativos.push(dia.tela, mes.tela);
  return { dia: dia.tex, mes: mes.tex };
}

// ---------- desenho ----------
function fundo(g, titulo, sub, cor) {
  const grad = g.createLinearGradient(0, 0, 0, CH); grad.addColorStop(0, '#16233F'); grad.addColorStop(1, '#0B1220');
  g.fillStyle = grad; g.fillRect(0, 0, CW, CH);
  g.fillStyle = cor; g.fillRect(0, 0, CW, 150);
  g.fillStyle = '#0B1220'; g.font = F(900, 96); g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillText(titulo, 60, 78);
  g.textAlign = 'right'; g.font = F(700, 60); g.fillText(sub, CW - 60, 78);
  g.textAlign = 'left'; g.textBaseline = 'alphabetic';
}
function bloco(g, x, y, w, h, rotulo, valor, cor = '#F1F5F9', tam = 150) {
  g.fillStyle = '#1B2A4A'; g.beginPath(); g.roundRect(x, y, w, h, 28); g.fill();
  g.fillStyle = '#94A3B8'; g.font = F(700, 54); g.fillText(rotulo, x + 40, y + 82);
  g.fillStyle = cor; let t = tam; g.font = F(900, t);
  while (g.measureText(valor).width > w - 80 && t > 60) { t -= 6; g.font = F(900, t); }
  g.fillText(valor, x + 40, y + h - 48);
}
const oculto = () => document.body.classList.contains('sem-dados');
const hora = (d) => new Date(d).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' });

export function escreverOutdoorDia(tex, d) {
  const { ctx: g } = tex.userData; const v = d.hoje; const esc = oculto();
  fundo(g, 'VENDAS DE HOJE', `${d.data_txt} · ${hora(d.atualizado_em)}`, '#FFE600');
  const m = 50; const gap = 36; const w = (CW - 2 * m - gap) / 2; const h = 330;
  const X = (s) => (esc ? '•••' : s);
  bloco(g, m, 190, w, h, 'FATURAMENTO', X(brl(v.faturamento)));
  bloco(g, m + w + gap, 190, w, h, 'LUCRO LÍQUIDO', X(brl(v.lucro_liquido)), v.lucro_liquido >= 0 ? '#34D399' : '#F87171');
  const w3 = (CW - 2 * m - 2 * gap) / 3;
  const corM = v.margem_pct == null ? '#94A3B8' : v.margem_pct >= 10 ? '#34D399' : v.margem_pct >= 0 ? '#FFE600' : '#F87171';
  bloco(g, m, 190 + h + gap, w3, 300, 'MARGEM', X(pct(v.margem_pct)), corM, 130);
  bloco(g, m + w3 + gap, 190 + h + gap, w3, 300, 'PEDIDOS', `${v.pedidos}`, '#F1F5F9', 130);
  bloco(g, m + 2 * (w3 + gap), 190 + h + gap, w3, 300, 'ITENS VENDIDOS', `${v.itens_vendidos}`, '#F1F5F9', 130);
  const top = v.mais_vendidos?.[0];
  g.fillStyle = '#F1F5F9'; g.font = F(700, 58);
  const linha = top ? `🏆 ${top.quantidade}× ${corta(top.titulo, 46)}${esc ? '' : `  ·  ${brl(top.receita)}`}` : 'Nenhuma venda ainda hoje';
  g.fillText(linha, m, CH - 60);
  tex.needsUpdate = true;
}

export function escreverOutdoorMes(tex, d) {
  const { ctx: g } = tex.userData; const v = d.mes; const meta = Number(d.meta || 0); const esc = oculto();
  const X = (s) => (esc ? '•••' : s);
  fundo(g, `VENDAS DE ${String(d.mes_rotulo || '').toUpperCase()}`, `até hoje · ${hora(d.atualizado_em)}`, '#34D399');
  const m = 50;
  g.fillStyle = '#94A3B8'; g.font = F(700, 54); g.fillText('FATURAMENTO DO MÊS', m, 250);
  g.fillStyle = '#F1F5F9'; g.font = F(900, 200); g.fillText(X(brl(v.faturamento, 0)), m - 6, 440);
  if (meta) {
    const p = v.faturamento / meta;
    g.textAlign = 'right'; g.fillStyle = p >= 1 ? '#34D399' : '#FFE600'; g.font = F(900, 150); g.fillText(pct(p * 100), CW - m, 430);
    g.fillStyle = '#94A3B8'; g.font = F(700, 50); g.fillText(`da meta de ${X(brl(meta, 0))}`, CW - m, 250); g.textAlign = 'left';
    const by = 490; const bw = CW - 2 * m;
    g.fillStyle = '#2D3F66'; g.beginPath(); g.roundRect(m, by, bw, 56, 28); g.fill();
    g.fillStyle = p >= 1 ? '#34D399' : '#FFE600'; g.beginPath(); g.roundRect(m, by, Math.max(56, bw * Math.min(p, 1)), 56, 28); g.fill();
  }
  const gap = 36; const w3 = (CW - 2 * m - 2 * gap) / 3; const y = 600;
  bloco(g, m, y, w3, 280, 'LUCRO LÍQUIDO', X(brl(v.lucro_liquido, 0)), '#34D399', 120);
  bloco(g, m + w3 + gap, y, w3, 280, 'MARGEM', X(pct(v.margem_pct)), v.margem_pct >= 10 ? '#34D399' : '#FFE600', 120);
  bloco(g, m + 2 * (w3 + gap), y, w3, 280, 'PEDIDOS', `${v.pedidos}`, '#F1F5F9', 120);
  g.fillStyle = '#F1F5F9'; g.font = F(700, 58);
  let rod = '';
  if (meta && v.faturamento < meta && d.restam) rod = `Faltam ${X(brl(meta - v.faturamento, 0))}  →  ${X(brl((meta - v.faturamento) / d.restam, 0))} por dia`;
  else if (meta) rod = '🎉 Meta do mês batida!';
  if (d.projecao) rod += `${rod ? '   ·   ' : ''}Projeção: ${X(brl(d.projecao, 0))}`;
  g.fillText(rod, m, CH - 60);
  tex.needsUpdate = true;
}
