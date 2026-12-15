import './style.css';
import { diag, nivel3D, definirNivel3D } from './diag.js';
import * as THREE from 'three';
import { api, brl, esc, pct, hora, dataHora, prazoTexto, tempoRelativo, statusEnvio } from './api.js';
import { criarMundo, escreverTela, escreverTelaGrande, escreverQuadro, escreverTV } from './office/world.js';
import { criarOutdoors, escreverOutdoorDia, escreverOutdoorOportunidades, linhaDoUV, LINHAS_OPORT } from './office/outdoor.js';
import { Personagem, Coreografia } from './office/personagens.js';
import { Expedicao } from './office/caixas.js';
import { Estoque, Recebimento } from './office/deposito3d.js';
import { Nicolle } from './office/nicolle.js';
import { Paineis } from './ui/paineis.js';

const app = {
  estado: null, mundo: null, personagens: [], coreo: null, expedicao: null, paineis: null, produtosEstante: [],
  toast(msg, tipo) {
    const t = document.createElement('div'); t.className = `toast ${tipo || ''}`; t.textContent = msg;
    document.querySelector('#toasts').appendChild(t);
    setTimeout(() => t.classList.add('sai'), 3800); setTimeout(() => t.remove(), 4300);
  },
  async recarregar() {
    this.estado = await api('/estado');
    aplicarEstado();
  },
};
window.sede = app;

// ======================= LOGIN / CADASTRO =======================
async function telaAcesso() {
  const info = await api('/auth/estado').catch(() => ({ usuarios: 0 }));
  const primeiro = !info.usuarios;
  document.querySelector('#app').innerHTML = `
    <div class="acesso">
      <div class="acesso-arte"><div class="logo-grande">SEDE<span>DOS AGENTES</span></div>
        <p>O depósito e o escritório da sua operação Mercado Livre · Radar Ofertas · Müller — com 7 agentes de IA trabalhando 24 h.</p>
        <ul><li>📦 Cada venda vira uma caixa esperando despacho</li><li>🧑‍💼 Agentes que pesquisam, calculam margem e propõem</li><li>✅ A Diretoria (Djow e Juan) aprova, eles executam</li></ul></div>
      <div class="acesso-form">
        <div class="abas-acesso"><button data-m="entrar" class="${primeiro ? '' : 'ativo'}">Entrar</button><button data-m="criar" class="${primeiro ? 'ativo' : ''}">Criar conta</button></div>
        <form id="f-acesso">
          <label class="so-criar">Nome<input name="nome" placeholder="Juan ou Djow"/></label>
          <label>E-mail<input name="email" type="email" required autocomplete="username"/></label>
          <label>Senha<input name="senha" type="password" required minlength="6" autocomplete="current-password"/></label>
          ${info.exige_convite ? '<label class="so-criar">Código de convite<input name="codigo" placeholder="peça para quem já tem conta"/></label>' : ''}
          <button class="btn laranja grande">Entrar na Sede</button>
          <p class="erro"></p>
        </form>
        ${primeiro ? '<p class="meta">Primeiro acesso: a primeira conta criada não precisa de convite.</p>' : ''}
      </div>
    </div>`;
  let modo = primeiro ? 'criar' : 'entrar';
  const f = document.querySelector('#f-acesso');
  const setModo = (m) => {
    modo = m; document.querySelectorAll('.abas-acesso button').forEach((b) => b.classList.toggle('ativo', b.dataset.m === m));
    f.classList.toggle('modo-criar', m === 'criar'); f.querySelector('.btn').textContent = m === 'criar' ? 'Criar conta e entrar' : 'Entrar na Sede';
  };
  setModo(modo);
  document.querySelectorAll('.abas-acesso button').forEach((b) => { b.onclick = () => setModo(b.dataset.m); });
  f.onsubmit = async (e) => {
    e.preventDefault();
    const dados = Object.fromEntries(new FormData(f));
    try {
      await api(modo === 'criar' ? '/auth/cadastro' : '/auth/login', { method: 'POST', body: dados });
      iniciar();
    } catch (err) { f.querySelector('.erro').textContent = err.message; }
  };
}

// ======================= APP =======================
function casca() {
  document.querySelector('#app').innerHTML = `
    <div id="cena"></div>
    <header class="topo">
      <div class="kpis" id="kpis"></div>
    </header>
    <div class="kpis-dots" id="kpis-dots"><i class="ativo"></i><i></i><i></i></div>
    <nav class="ferramentas">
      <div class="grupo-f"><small>Câmera</small>
        <button data-cam="geral" title="Visão geral">🏢</button><button data-cam="deposito" title="Depósito">📦</button><button data-cam="expedicao" title="Expedição">🚚</button><button data-cam="vendas" title="Outdoors de vendas e oportunidades">📊</button>
        <button data-cam="escritorios" title="Escritórios">🧑‍💼</button><button data-cam="reuniao" title="Sala de reunião">🗣️</button><button data-cam="diretoria" title="Diretoria">⭐</button></div>
      <div class="grupo-f"><button id="ocultar" title="Ocultar dados (números e etiquetas)">🙈</button><button id="ajuda-btn" title="Como navegar">?</button></div>
      <div class="grupo-f usuario"><span id="u-nome" class="avatar"></span><button id="sair" title="Sair da conta">⎋</button></div>
    </nav>
    <nav class="abas">
      <button class="aba-btn" data-aba="aprovacoes">✅<span>Aprovações</span><i id="badge-aprov"></i></button>
      <button class="aba-btn" data-aba="chat">💬<span>Conversar</span></button>
      <button class="aba-btn" data-aba="conversas">🗣️<span>Reuniões</span></button>
      <button class="aba-btn" data-aba="notas">🧾<span>Notas/Fiscal</span><i id="badge-nf"></i></button>
      <button class="aba-btn" data-aba="simples">🧮<span>Tributos</span></button>
      <button class="aba-btn" data-aba="estoque">🗃️<span>Estoque</span></button>
      <button class="aba-btn" data-aba="pedidos">📦<span>Expedição</span><i id="badge-ped"></i></button>
      <button class="aba-btn" data-aba="relatorios">📊<span>Relatórios</span></button>
      <button class="aba-btn" data-aba="muller">🏷️<span>Müller</span></button>
      <button class="aba-btn" data-aba="ensinar">🧠<span>Ensinar</span></button>
      <button class="aba-btn" data-aba="eventos">🕒<span>Linha do tempo</span></button>
      <button class="aba-btn" data-aba="conexoes">🔌<span>Conexões</span></button>
      <button class="aba-btn" data-aba="regras">⚙️<span>Regras</span></button>
    </nav>
    <aside id="gaveta"><div class="gaveta-cab"><div class="gaveta-titulo"></div><button class="fechar">✕</button></div><div class="gaveta-corpo"></div></aside>
    <div id="ticker"><span class="ao-vivo">AO VIVO</span><div class="faixa"></div></div>
    <div id="dica" class="dica"></div>
    <div id="toasts"></div>
    <div id="ajuda" class="ajuda oculto"><div><h3>Navegação</h3>
      <p class="so-pc"><b>Arrastar (botão esquerdo)</b> move a planta · <b>botão direito</b> gira · <b>roda</b> aproxima no ponto do mouse · <b>duplo clique</b> centraliza.</p>
      <p class="so-cel"><b>Um dedo</b> move a planta · <b>dois dedos</b> giram e aproximam · <b>toque</b> numa caixa, prateleira ou agente para ver detalhes · <b>toque duplo</b> centraliza.</p>
      <p><b>Passe o mouse</b> em caixas, prateleiras, agentes e quadros para ver detalhes. <b>Clique</b> num agente para conversar ou ensinar.</p>
      <p>🙈 esconde números e etiquetas (útil para mostrar a tela). Atalhos: <b>1–6</b> câmeras, <b>H</b> ocultar dados, <b>Esc</b> fecha painéis.</p>
      <button class="btn laranja">Entendi</button></div></div>
    <div id="carregando" class="carregando-tela"><div class="spinner"></div><p>Abrindo a Sede…</p></div>`;
}

// ---------------- Outdoors de vendas (hoje e mês) ----------------
let dadosOutdoor = null; let timerOutdoor = null; let dadosOport = null;
function desenharOutdoors() {
  if (!app.outdoors) return;
  try { if (dadosOutdoor) escreverOutdoorDia(app.outdoors.dia, dadosOutdoor); if (dadosOport) escreverOutdoorOportunidades(app.outdoors.oport, dadosOport); } catch (e) { console.warn('outdoor', e); }
}
async function atualizarOutdoors(forcar) {
  if (!app.outdoors) return;
  try { dadosOutdoor = await api(`/painel-vendas${forcar ? '?forcar=1' : ''}`); } catch { /* tenta no próximo ciclo */ }
  try { dadosOport = await api(`/oportunidades?limite=${LINHAS_OPORT}`); } catch { /* idem */ }
  desenharOutdoors();
}
function linhaOportunidade(uv) { return linhaDoUV(uv); }
async function abrirOportunidade(i) {
  const o = dadosOport?.itens?.[i];
  if (!o) { app.paineis.abrir('oportunidades'); return; }
  app.paineis.abrir('oportunidades', { id: o.id });
}
app.atualizarOutdoorsEmBreve = () => { clearTimeout(timerOutdoor); timerOutdoor = setTimeout(() => atualizarOutdoors(true), 4000); };

const CAMERAS = {
  geral: { pos: [4, 84, 70], alvo: [4, 5, -12] },
  vendas: { pos: [6.5, 28, 20], alvo: [6.5, 12, -31] },
  oportunidades: { pos: [23.5, 22, 4], alvo: [23.5, 12, -31] },
  deposito: { pos: [-20, 30, 26], alvo: [-20, 0, -4] },
  expedicao: { pos: [-18, 18, 30], alvo: [-18, 0, 12] },
  escritorios: { pos: [19, 34, 26], alvo: [19, 0, -2] },
  reuniao: { pos: [11, 13, 30], alvo: [11.5, 0, 17] },
  diretoria: { pos: [26, 13, 30], alvo: [26.5, 0, 17] },
};
let animCam = null;
app.pararCamera = () => { animCam = null; };
function irCamera(nome, alvoCustom) {
  let c = alvoCustom || CAMERAS[nome]; if (!c) return;
  const aspecto = window.innerWidth / window.innerHeight;
  if (!alvoCustom && aspecto < 1 && nome === 'geral') {
    c = { pos: [62, 92, 2], alvo: [-1, 0, 0] };
  } else if (!alvoCustom && aspecto < 1) {
    const fator = Math.min(2.2, 1.15 / aspecto);
    c = { alvo: c.alvo, pos: c.pos.map((v, i) => c.alvo[i] + (v - c.alvo[i]) * fator) };
  }
  const { camera, controls } = app.mundo;
  animCam = { t: 0, de: camera.position.clone(), deAlvo: controls.target.clone(), para: new THREE.Vector3(...c.pos), paraAlvo: new THREE.Vector3(...c.alvo) };
}

// ---------------- Faturamento × meta (com filtro de período e meta definida pela Diretoria) ----------------
const PERIODOS = [['hoje', 'Hoje'], ['ontem', 'Ontem'], ['7d', '7 dias'], ['mes', 'Este mês'], ['mes_anterior', 'Mês passado'], ['30d', '30 dias'], ['ano', 'Este ano'], ['custom', 'Escolher datas']];
const fat = { periodo: (() => { try { return localStorage.getItem('sede-periodo') || 'mes'; } catch { return 'mes'; } })(), contas: (() => { try { const v = localStorage.getItem('sede-contas-fat') || 'principal'; if (v !== 'principal' && v !== 'todas' && !v.startsWith('excluir:')) { localStorage.setItem('sede-contas-fat', 'principal'); return 'principal'; } return v; } catch { return 'principal'; } })(), de: null, ate: null, dados: null, em: 0 };
// Seleção de contas: 'principal' (padrão: principal + site + Shopee), 'todas', 'excluir:A,B' (tudo menos as listadas; contas novas entram sozinhas)
function selecaoContas(principal, todas = []) {
  if (fat.contas === 'principal') return todas;
  if (fat.contas === 'todas') return todas;
  if (fat.contas.startsWith('excluir:')) { const ex = fat.contas.slice(8).split(','); return todas.filter((c) => !ex.includes(c)); }
  return fat.contas.split(',');
}
async function carregarFat(forcar) {
  if (!forcar && fat.dados && Date.now() - fat.em < 60000) return;
  const qs = new URLSearchParams({ periodo: fat.periodo, contas: fat.contas, ...(fat.periodo === 'custom' && fat.de ? { de: fat.de, ate: fat.ate } : {}) });
  try { fat.dados = await api(`/faturamento?${qs}`); fat.em = Date.now(); kpis(); if (document.querySelector('#meta-pop')) abrirMeta(true); } catch { /* mantém o último */ }
}
function kpiMeta(r) {
  const f = fat.dados;
  if (!f) return `<div class="kpi kpi-meta" id="kpi-meta"><small>Faturamento × meta ▾</small><b data-v>${brl(r.mes_corrente?.faturado)}</b><em data-v>${pct(r.mes_corrente?.pct_meta)} de ${brl(r.mes_corrente?.meta)}</em><div class="barra"><i style="width:${Math.min(100, r.mes_corrente?.pct_meta || 0)}%"></i></div></div>`;
  const ok = (f.pct || 0) >= 100;
  return `<div class="kpi kpi-meta ${ok ? 'batida' : ''}" id="kpi-meta" title="Toque para trocar o período ou definir a meta">
    <small>Faturamento · <u>${esc(f.rotulo)}</u>${f.contas && f.contas !== 'principal' ? ` · <u class="outra">${esc(f.contas_rotulo)}</u>` : ''} ▾</small><b data-v>${brl(f.realizado)}</b>
    <em data-v>Meta ${brl(f.meta)}${f.meta_proporcional ? '*' : ''} · <strong>${pct(f.pct)}</strong>${ok ? ' 🎯' : ''}</em>
    <div class="barra"><i style="width:${Math.min(100, f.pct || 0)}%"></i></div></div>`;
}
// ---------------- Mercado Pago: saldo, a receber e estoque ----------------
const fin = { dados: null, em: 0 };
async function carregarFin(forcar) {
  if (!forcar && Date.now() - fin.em < 60000) return;
  try { fin.dados = await api('/financeiro'); fin.em = Date.now(); kpis(); if (document.querySelector('#mp-pop')) abrirMP(true); } catch { /* mantém */ }
}
function kpiMP() {
  const d = fin.dados;
  if (!d) return '<div class="kpi" id="kpi-mp"><small>Mercado Pago ▾</small><b>…</b><em>carregando</em></div>';
  const saldo = d.saldo_conta != null ? brl(d.saldo_conta) : 'ativar saldo';
  return `<div class="kpi kpi-mp" id="kpi-mp" title="Saldo, a receber e estoque"><small>Mercado Pago ▾</small><b data-v>${d.saldo_conta != null ? saldo : brl(d.a_receber)}</b><em data-v>${d.saldo_conta != null ? `+ ${brl(d.a_receber)} a liberar` : 'a receber · toque p/ saldo'}</em></div>`;
}
// ---------------- Situação geral: dinheiro + estoque − boletos ----------------
const sit = { dados: null, em: 0 };
async function carregarSit(forcar) {
  if (!forcar && Date.now() - sit.em < 60000) return;
  try { sit.dados = await api(`/situacao${forcar ? '?forcar=1' : ''}`); sit.em = Date.now(); kpis(); if (document.querySelector('#sit-pop')) abrirSituacao(true); } catch { /* mantém */ }
}
const k = (n) => (Math.abs(n) >= 10000 ? `R$ ${(n / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}k` : `R$ ${Math.round(n || 0).toLocaleString('pt-BR')}`);
function kpiSituacao() {
  const d = sit.dados;
  if (!d) return '<div class="kpi kpi-sit" id="kpi-sit"><small>Situação geral ▾</small><b>…</b><em>carregando</em></div>';
  return `<div class="kpi kpi-sit" id="kpi-sit" title="Mercado Pago + a receber, estoque e boletos em aberto">
    <small>Situação geral ▾</small>
    <div class="sit-l" title="Saldo Mercado Pago + a receber"><span>💰 Dinheiro</span><b data-v>${k(d.mp_total)}</b></div>
    <div class="sit-l" title="Estoque a custo · vendido com a margem média ≈ ${d.estoque_venda_estimada ? brl(d.estoque_venda_estimada) : '—'}"><span>📦 Estoque${d.estoque_venda_estimada ? ` <i data-v>→${k(d.estoque_venda_estimada)}</i>` : ''}</span><b data-v>${k(d.estoque_custo)}</b></div>
    <div class="sit-l ${d.boletos_vencidos ? 'neg' : ''}" title="Boletos em aberto das NFs"><span>🧾 Boletos</span><b data-v>− ${k(d.boletos_abertos)}</b></div>
  </div>`;
}
function abrirSituacao(reabrir) {
  let pop = document.querySelector('#sit-pop');
  if (!pop) {
    if (reabrir) return;
    pop = document.createElement('div'); pop.id = 'sit-pop'; pop.className = 'pop-fin'; document.body.appendChild(pop);
    setTimeout(() => document.addEventListener('pointerdown', fecharFora), 0);
  }
  function fecharFora(e) { if (!pop.contains(e.target) && !e.target.closest('#kpi-sit')) { pop.remove(); document.removeEventListener('pointerdown', fecharFora); } }
  const d = sit.dados || {};
  const box = document.querySelector('#kpi-sit')?.getBoundingClientRect();
  if (box && innerWidth > 760) { pop.style.left = `${Math.max(8, Math.min(innerWidth - 368, box.left))}px`; pop.style.top = `${box.bottom + 8}px`; }
  const lm = (a, b, c = '') => `<div class="lm ${c}"><span>${a}</span><b data-v>${b}</b></div>`;
  const diretor = app.estado.usuario.papel === 'diretor';
  const dt = (v) => new Date(`${v}T12:00:00Z`).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit', timeZone: 'UTC' });
  pop.innerHTML = `<header><b>📊 Situação geral</b><button class="x" aria-label="Fechar">✕</button></header>
    <div class="resumo-meta">
      ${lm('Saldo Mercado Pago (todas as contas)', d.mp_saldo != null ? brl(d.mp_saldo) : 'ativar no card Mercado Pago')}
      ${lm('A receber (a liberar)', brl(d.mp_a_receber))}
      ${lm('<b>Dinheiro (conta + a receber)</b>', brl(d.mp_total), 'pos')}
      ${(d.mp_contas || []).length ? `<details class="mp-contas"><summary><small>Ver por conta ▾</small></summary>${(d.mp_contas || []).map((c) => `
        <div class="lm"><span><b>${esc(c.conta)}</b></span><b data-v>${brl(c.total)}</b></div>
        <div class="lm sub2"><span>saldo ${c.saldo != null ? brl(c.saldo) : '—'} · a receber ${c.a_receber != null ? brl(c.a_receber) : '—'}</span></div>
        ${c.site ? `<div class="lm sub2"><span>↳ do site no a receber: ${brl(c.site.a_receber)} (${c.site.vendas} venda${c.site.vendas === 1 ? '' : 's'})</span></div>` : ''}`).join('')}
        <small class="sub">O site recebe no Mercado Pago da RADAR OFERTAS. Shopee ainda não entra.</small></details>` : ''}
    </div>
    <div class="resumo-meta">
      ${lm(`Estoque a preço de custo · ${(d.estoque_unidades || 0).toLocaleString('pt-BR')} un`, brl(d.estoque_custo))}
      ${d.estoque_venda_estimada ? lm(`Se vender tudo (margem média ${pct(d.margem_media_pct)})`, `≈ ${brl(d.estoque_venda_estimada)}`) : ''}
      ${d.estoque_lucro_estimado != null ? lm('Lucro estimado nesse estoque', `≈ ${brl(d.estoque_lucro_estimado)}`, 'pos') : ''}
      <small class="sub">Margem média de ${esc(d.base_margem || '')}.</small>
    </div>
    <div class="resumo-meta">
      ${lm('<b>Boletos em aberto</b>', `− ${brl(d.boletos_abertos)}`, 'neg')}
      ${(d.boletos || []).map((b) => `<label class="boleto ${b.vencido ? 'vencido' : ''}">${diretor ? `<input type="checkbox" data-nf="${b.nf_id}" data-n="${esc(b.numero)}" data-nfnum="${esc(b.nf)}" title="Marcar como pago">` : ''}
        <span>${esc((b.fornecedor || '').split(' ').slice(0, 2).join(' '))} · NF ${esc(b.nf)}${b.numero ? `/${esc(b.numero)}` : ''}<small>${b.vencido ? `venceu ${dt(b.vencimento)} · já pagou? marque` : `vence ${dt(b.vencimento)} · em ${b.dias} dia${b.dias === 1 ? '' : 's'}`}</small></span><b data-v>${brl(b.valor)}</b></label>`).join('') || '<small class="sub">Nenhum boleto em aberto das NFs recebidas.</small>'}
      <small class="sub">Boletos vêm das duplicatas das NFs dos fornecedores. Marque ✓ quando pagar.</small>
    </div>
    <div class="resumo-meta total-fin">${lm('Dinheiro + estoque − boletos', brl(d.liquido), d.liquido >= 0 ? 'pos' : 'neg')}</div>`;
  pop.querySelector('.x').onclick = () => { pop.remove(); document.removeEventListener('pointerdown', fecharFora); };
  pop.querySelectorAll('input[data-nf]').forEach((c) => {
    c.onchange = async () => {
      if (!confirm(`Marcar o boleto da NF ${c.dataset.nfnum} como pago?`)) { c.checked = false; return; }
      try { sit.dados = await api('/boletos/pago', { method: 'POST', body: { nf_id: c.dataset.nf, numero: c.dataset.n, nf: c.dataset.nfnum } }); sit.em = Date.now(); app.toast('Boleto marcado como pago.'); kpis(); abrirSituacao(true); } catch (er) { app.toast(er.message, 'erro'); c.checked = false; }
    };
  });
}

function abrirMP(reabrir) {
  let pop = document.querySelector('#mp-pop');
  if (!pop) {
    if (reabrir) return;
    pop = document.createElement('div'); pop.id = 'mp-pop'; pop.className = 'pop-fin'; document.body.appendChild(pop);
    setTimeout(() => document.addEventListener('pointerdown', fecharFora), 0);
  }
  function fecharFora(e) { if (!pop.contains(e.target) && !e.target.closest('#kpi-mp')) { pop.remove(); document.removeEventListener('pointerdown', fecharFora); } }
  const d = fin.dados || {};
  const box = document.querySelector('#kpi-mp')?.getBoundingClientRect();
  if (box && innerWidth > 760) { pop.style.left = `${Math.max(8, Math.min(innerWidth - 368, box.left))}px`; pop.style.top = `${box.bottom + 8}px`; }
  const quando = (t) => (t ? `atualizado ${dataHora(t)}` : 'ainda não lido');
  const lm = (a, b, c = '') => `<div class="lm ${c}"><span>${a}</span><b data-v>${b}</b></div>`;
  const det = d.a_receber_detalhe || {};
  const prox = (det.proximas_liberacoes || []).slice(0, 8);
  const diretor = app.estado.usuario.papel === 'diretor';
  pop.innerHTML = `<header><b>💰 Mercado Pago · ${(d.contas || []).length > 1 ? 'todas as contas' : 'JD STORE'}</b><button class="x" aria-label="Fechar">✕</button></header>
    <div class="resumo-meta">
      <div class="grande"><small>Saldo disponível na conta</small><b data-v>${d.saldo_conta != null ? brl(d.saldo_conta) : '—'}</b><em>${d.saldo_ativo ? quando(d.saldo_em) : 'precisa ativar o relatório de saldo'}</em></div>
      ${!d.saldo_ativo && diretor ? '<button class="btn mini laranja" data-ativar>Ativar leitura do saldo</button>' : ''}
    </div>
    <div class="resumo-meta">
      <div class="grande"><small>A receber · dinheiro a liberar (igual ao app do Mercado Pago)</small><b data-v>${brl(d.a_receber)}</b><em>${det.vendas || 0} vendas · ${quando(d.a_receber_em)}</em></div>
      ${det.frete_estimado ? lm('Se o ML ainda descontar o frete dos envios', `≈ ${brl(det.apos_frete_estimado ?? (det.liquido_antes_frete - det.frete_estimado))}`) : ''}
      ${det.vendas_em_disputa ? lm(`Em disputa (${det.vendas_em_disputa})`, brl(det.em_disputa), 'neg') : ''}
      ${prox.length ? `<small class="sub">Próximas liberações</small>${prox.map((p) => lm(new Date(`${p.data}T12:00:00Z`).toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit', timeZone: 'UTC' }), brl(p.valor))).join('')}` : ''}
    </div>
    ${(d.contas || []).length ? `<div class="resumo-meta"><small class="sub">Por conta</small>${d.contas.map((c) => `
      ${lm(`<b>${esc(c.conta)}</b>`, brl(c.total))}
      ${lm('saldo', c.saldo != null ? brl(c.saldo) : '—', 'sub2')}${lm('a receber', c.a_receber != null ? brl(c.a_receber) : '—', 'sub2')}
      ${c.site ? lm('↳ do site (no a receber)', brl(c.site.a_receber), 'sub2') : ''}`).join('')}</div>` : ''}
    <div class="resumo-meta">
      <div class="grande"><small>Estoque (a preço de custo)</small><b data-v>${brl(d.estoque_custo)}</b><em>${(d.estoque_unidades || 0).toLocaleString('pt-BR')} unidades${d.estoque_itens_sem_custo ? ` · ${d.estoque_itens_sem_custo} produto(s) sem custo` : ''}</em></div>
    </div>
    <div class="resumo-meta total-fin">${lm('Conta + a receber + estoque', brl(d.total), 'pos')}</div>
    <button class="btn mini" data-atualizar>↻ Atualizar agora</button>`;
  pop.querySelector('.x').onclick = () => { pop.remove(); document.removeEventListener('pointerdown', fecharFora); };
  pop.querySelector('[data-atualizar]').onclick = async (e) => {
    const b = e.currentTarget; b.disabled = true; b.textContent = 'Atualizando… (até 2 min)';
    try { const r = await api('/financeiro/atualizar', { method: 'POST' }); fin.dados = r; fin.em = Date.now(); if (r.erros?.length) app.toast(r.erros.join(' · '), 'erro'); kpis(); abrirMP(true); } catch (er) { app.toast(er.message, 'erro'); b.disabled = false; b.textContent = '↻ Atualizar agora'; }
  };
  const at = pop.querySelector('[data-ativar]');
  if (at) at.onclick = async () => {
    if (!confirm('Ativar o Relatório de Liberações na conta do Mercado Pago da JD? É o relatório oficial do Mercado Pago; a Sede gera um a cada 2 horas para ler o saldo. Não movimenta dinheiro.')) return;
    at.disabled = true; at.textContent = 'Ativando…';
    try { fin.dados = await api('/financeiro/ativar-saldo', { method: 'POST' }); app.toast('Ativado. O primeiro saldo chega em alguns minutos.'); abrirMP(true); } catch (er) { app.toast(er.message, 'erro'); at.disabled = false; at.textContent = 'Ativar leitura do saldo'; }
  };
}

function abrirMeta(reabrir) {
  let pop = document.querySelector('#meta-pop');
  if (!pop) {
    if (reabrir) return;
    pop = document.createElement('div'); pop.id = 'meta-pop'; document.body.appendChild(pop);
    setTimeout(() => document.addEventListener('pointerdown', fecharFora), 0);
  }
  function fecharFora(e) { if (!pop.contains(e.target) && !e.target.closest('#kpi-meta')) { pop.remove(); document.removeEventListener('pointerdown', fecharFora); } }
  const f = fat.dados || {};
  const hoje = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
  const mesAtual = hoje.slice(0, 7);
  const prox = (() => { const d = new Date(`${mesAtual}-15T12:00:00Z`); d.setUTCMonth(d.getUTCMonth() + 1); return d.toISOString().slice(0, 7); })();
  const nomeM = (m) => new Date(`${m}-15T12:00:00Z`).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const curtoM = (m) => { const n = nomeM(m).split(' de '); return `${n[0][0].toUpperCase()}${n[0].slice(1)}/${n[1]}`; };
  const metaDe = (m) => (f.metas || []).find((x) => x.mes === m);
  const linha = (a, b, c = '') => `<div class="lm ${c}"><span>${a}</span><b>${b}</b></div>`;
  const kpiBox = document.querySelector('#kpi-meta')?.getBoundingClientRect();
  if (kpiBox && innerWidth > 760) { pop.style.left = `${Math.max(8, Math.min(innerWidth - 348, kpiBox.left))}px`; pop.style.top = `${kpiBox.bottom + 8}px`; }
  pop.innerHTML = `
    <header><b>Faturamento × meta</b><button class="x">✕</button></header>
    <div class="periodos">${PERIODOS.map(([k, t]) => `<button class="chip ${fat.periodo === k ? 'ativo' : ''}" data-p="${k}">${t}</button>`).join('')}</div>
    <div class="contas-fat"><small>Contas somadas no faturamento (toque para marcar/desmarcar)</small>${(() => {
      const principal = f.contas_lista?.principal || 'JD STORE';
      const todas = [...new Set([principal, ...(f.contas_lista?.ml || [])])];
      const sel = selecaoContas(principal, [...todas, 'site']);
      return `${todas.map((c) => `<button class="chip ${sel.includes(c) ? 'ativo' : ''}" data-c="${esc(c)}">${esc(c)}${c === principal ? ' ★' : ''}</button>`).join('')}<button class="chip ${sel.includes('site') ? 'ativo' : ''}" data-c="site">Site Radar</button><button class="chip mini-link" data-c="__principal">↺ padrão (todas)</button><button class="chip mini-link" data-c="__todas">todas</button>`;
    })()}</div>
    <div class="datas ${fat.periodo === 'custom' ? '' : 'oculto'}"><label>De<input type="date" data-de value="${fat.de || f.de || ''}" max="${hoje}"></label><label>Até<input type="date" data-ate value="${fat.ate || f.ate || ''}" max="${hoje}"></label><button class="btn mini laranja" data-aplicar>Aplicar</button></div>
    <div class="resumo-meta">
      <div class="grande"><small>${esc(f.rotulo || '')} · ${f.de ? `${f.de.slice(8)}/${f.de.slice(5, 7)} a ${f.ate.slice(8)}/${f.ate.slice(5, 7)}` : ''}</small><b>${brl(f.realizado)}</b><em>${pct(f.pct)} da meta de ${brl(f.meta)}${f.meta_proporcional ? ' <i title="Proporcional aos dias do período">(proporcional)</i>' : ''}</em>
        <div class="barra"><i style="width:${Math.min(100, f.pct || 0)}%"></i></div></div>
      ${linha('Pedidos', (f.pedidos || 0).toLocaleString('pt-BR'))}${linha('Ticket médio', brl(f.ticket))}
      ${linha('Mercado Livre', brl(f.por_canal?.ml))}${linha('Radar Ofertas', brl(f.por_canal?.radar))}
      ${f.falta > 0 ? linha('Falta para a meta', brl(f.falta), 'neg') : linha('Meta', 'batida 🎯', 'pos')}
      ${f.projecao != null ? linha('Projeção do mês (no ritmo atual)', brl(f.projecao), f.projecao >= f.meta ? 'pos' : 'neg') : ''}
      ${f.projecao != null && f.falta > 0 && f.dias_restantes ? linha(`Para bater: por dia (${f.dias_restantes} dias)`, brl(f.por_dia_para_meta)) : ''}
    </div>
    <form class="definir-meta"><b>Definir meta (Diretoria)</b>
      <div class="linha-meta"><select data-mes><option value="${mesAtual}">${curtoM(mesAtual)}</option><option value="${prox}">${curtoM(prox)}</option></select>
      <input data-valor inputmode="decimal" placeholder="R$ 0,00" value="${metaDe(mesAtual) ? Number(metaDe(mesAtual).valor).toLocaleString('pt-BR', { minimumFractionDigits: 2 }) : ''}"><button class="btn mini laranja">Salvar</button></div>
      <small class="hist">${(f.metas || []).slice(0, 4).map((m) => `${nomeM(m.mes)}: <b>${brl(m.valor)}</b>${m.definido_por ? ` por ${esc(m.definido_por)}` : ''}`).join(' · ') || 'Nenhuma meta definida ainda — usando o padrão das Regras.'}</small>
    </form>`;
  pop.querySelector('.x').onclick = () => { pop.remove(); document.removeEventListener('pointerdown', fecharFora); };
  pop.querySelectorAll('[data-p]').forEach((b) => { b.onclick = () => {
    fat.periodo = b.dataset.p; try { localStorage.setItem('sede-periodo', fat.periodo); } catch { /* */ }
    if (fat.periodo === 'custom') { pop.querySelector('.datas').classList.remove('oculto'); pop.querySelectorAll('[data-p]').forEach((x) => x.classList.toggle('ativo', x === b)); return; }
    carregarFat(true);
  }; });
  pop.querySelectorAll('[data-c]').forEach((b) => { b.onclick = () => {
    const principal = f.contas_lista?.principal || 'JD STORE';
    const todas = [...new Set([principal, ...(f.contas_lista?.ml || []), 'site'])];
    let sel = selecaoContas(principal, todas);
    const c = b.dataset.c;
    if (c === '__principal') sel = [principal, 'site', 'SHOPEE'];
    else if (c === '__todas') sel = todas;
    else sel = sel.includes(c) ? sel.filter((x) => x !== c) : [...sel, c];
    if (!sel.length) { app.toast('Deixe pelo menos uma conta marcada.', 'erro'); return; }
    const ehPrincipal = c === '__principal';
    const excl = todas.filter((x) => !sel.includes(x));
    fat.contas = ehPrincipal ? 'principal' : excl.length ? `excluir:${excl.join(',')}` : 'todas';
    try { localStorage.setItem('sede-contas-fat', fat.contas); } catch { /* */ }
    carregarFat(true);
  }; });
  pop.querySelector('[data-aplicar]').onclick = () => {
    const de = pop.querySelector('[data-de]').value; const ate = pop.querySelector('[data-ate]').value;
    if (!de || !ate || de > ate) { app.toast('Escolha as duas datas (início antes do fim).', 'erro'); return; }
    fat.de = de; fat.ate = ate; carregarFat(true);
  };
  const selMes = pop.querySelector('[data-mes]'); const inp = pop.querySelector('[data-valor]');
  selMes.onchange = () => { const m = metaDe(selMes.value); inp.value = m ? Number(m.valor).toLocaleString('pt-BR', { minimumFractionDigits: 2 }) : ''; };
  pop.querySelector('.definir-meta').onsubmit = async (e) => {
    e.preventDefault();
    const valor = Number(String(inp.value).replace(/[^\d,.-]/g, '').replace(/\./g, '').replace(',', '.'));
    if (!(valor > 0)) { app.toast('Digite o valor da meta.', 'erro'); return; }
    try { await api('/metas', { method: 'PUT', body: { mes: selMes.value, valor } }); app.toast(`Meta de ${nomeM(selMes.value)} definida: ${brl(valor)}`); carregarFat(true); } catch (er) { app.toast(er.message, 'erro'); }
  };
}

function kpis() {
  const r = app.estado.resumo; const ag = r.aguardando_envio || {};
  const nfAg = (app.estado.nfes || []).filter((n) => n.status === 'aguardando').length;
  const con = Object.fromEntries((app.estado.conexoes || []).map((c) => [c.chave, c.status]));
  const dot = (k, nome) => `<span class="dot ${con[k] === 'conectado' ? 'ok' : con[k] === 'erro' ? 'erro' : ''}" title="${nome}: ${con[k] || 'desconectado'}"></span>`;
  const estUn = (app.estado.estoque || []).reduce((a, p) => a + p.saldo, 0);
  const estVal = (app.estado.estoque || []).reduce((a, p) => a + Number(p.valor || 0), 0);
  const m = (attrs, rotulo, valor, sub, extra = '') => `<div class="kpi ${attrs.cls || ''}" ${attrs.id ? `id="${attrs.id}"` : ''} ${attrs.aba ? `data-aba="${attrs.aba}"` : ''} title="${esc(attrs.title || rotulo)}"><small>${rotulo}</small><b data-v>${valor}</b><em data-v>${sub}</em>${extra}</div>`;
  document.querySelector('#kpis').innerHTML = `
    <section class="kgrupo dinheiro" aria-label="Dinheiro">
      ${kpiMeta(r)}
      ${kpiMP()}
      ${kpiSituacao()}
    </section>
    <section class="kgrupo operacao" aria-label="Operação">
      ${m({ cls: 'clic', aba: 'pedidos' }, 'A enviar', (ag.ml || 0) + (ag.radar || 0), `ML ${ag.ml || 0} · Radar ${ag.radar || 0}`)}
      ${m({ cls: `clic ${ag.urgentes ? 'alerta' : ''}`, aba: 'pedidos' }, 'Urgentes', ag.urgentes || 0, 'prazo &lt; 6 h')}
      ${m({ cls: `clic ${nfAg ? 'alerta' : ''}`, aba: 'notas' }, 'NF p/ autorizar', nfAg, app.estado.fiscal ? `MEI ${pct(app.estado.fiscal.pct_limite)}` : 'entradas')}
    </section>
    <section class="kgrupo gestao" aria-label="Gestão">
      ${m({ cls: 'clic', aba: 'aprovacoes' }, 'Aprovar', r.propostas?.pendentes || 0, `${r.propostas?.executadas_7d || 0} feitas 7 d`)}
      ${m({ cls: 'clic', aba: 'muller' }, 'Müller', r.muller?.com_preco || 0, `${r.muller?.precos_24h || 0} preços 24 h`)}
      <div class="kpi clic conexoes" data-aba="conexoes" title="Conexões"><small>Conexões</small><div>${dot('ml', 'Mercado Livre')}${dot('muller', 'Müller')}${dot('radar', 'Radar')}${dot('email', 'E-mail')}${dot('anthropic', 'IA')}</div><em>${app.estado.ia ? 'IA ligada' : 'IA desligada'}</em></div>
    </section>`;
  document.querySelectorAll('.kpi.clic').forEach((k) => { k.onclick = () => app.paineis.abrir(k.dataset.aba); });
  document.querySelector('#kpi-meta').onclick = (e) => { e.stopPropagation(); abrirMeta(); };
  const kc = document.querySelector('#kpis');
  if (kc && !kc.dataset.dots) {
    kc.dataset.dots = '1';
    kc.addEventListener('scroll', () => {
      const i = Math.round(kc.scrollLeft / Math.max(1, kc.clientWidth));
      document.querySelectorAll('#kpis-dots i').forEach((d, k) => d.classList.toggle('ativo', k === i));
    }, { passive: true });
  }
  const kmp = document.querySelector('#kpi-mp'); if (kmp) kmp.onclick = (e) => { e.stopPropagation(); abrirMP(); };
  const ksit = document.querySelector('#kpi-sit'); if (ksit) ksit.onclick = (e) => { e.stopPropagation(); abrirSituacao(); };
  const pend = r.propostas?.pendentes || 0;
  document.querySelector('#badge-aprov').textContent = pend || '';
  document.querySelector('#badge-nf').textContent = nfAg || '';
  document.querySelector('#badge-ped').textContent = (ag.ml || 0) + (ag.radar || 0) || '';
}

function ticker() {
  const evs = app.estado.eventos.slice(0, 20);
  document.querySelector('#ticker .faixa').innerHTML = evs.map((e) => `<span class="tk tk-${e.tipo}"><small>${hora(e.criado_em)}</small>${esc(e.titulo)}</span>`).join('');
}

function telas() {
  const { telas: T } = app.mundo;
  for (const a of app.estado.agentes) {
    if (!T[a.chave]) continue;
    const props = app.estado.propostas.filter((p) => p.agente === a.chave && p.status === 'pendente').length;
    if (T[a.chave].userData.grande) {
      escreverTelaGrande(T[a.chave], {
        nome: a.nome, cargo: a.cargo, cor: a.cor, status: a.status, atividade: a.atividade, pendentes: props,
        ultimoCiclo: a.ultimo_ciclo ? dataHora(a.ultimo_ciclo) : null,
        eventos: app.estado.eventos.filter((e) => e.agente === a.chave).slice(0, 5).map((e) => ({ hora: hora(e.criado_em), titulo: e.titulo })),
      });
      continue;
    }
    escreverTela(T[a.chave], {
      titulo: `${a.nome} · ${a.cargo}`.slice(0, 30), cor: a.cor, status: a.status,
      linhas: [a.atividade || 'Disponível', '', `Propostas pendentes: ${props}`, `Último ciclo: ${a.ultimo_ciclo ? dataHora(a.ultimo_ciclo) : '—'}`],
    });
  }
  const pend = app.estado.propostas.filter((p) => p.status === 'pendente');
  escreverTela(T.diretoria, { titulo: 'Diretoria · Djow & Juan', cor: '#f97316', status: pend.length ? 'levando_proposta' : 'ocioso', linhas: [`${pend.length} propostas aguardando`, ...pend.slice(0, 5).map((p) => `• ${p.titulo}`)] });
  escreverQuadro(T.quadro, { sugestoes: app.estado.quadro.sugestoes, vendas: app.estado.quadro.vendas, propostas: app.estado.propostas.slice(0, 9) });
  escreverTV(T.tv, { resumo: app.estado.resumo });
  escreverCalendario(T.calendario, app.estado);
  escreverQuadroDeposito(T.quadroDeposito, app.estado);
  // cartões físicos no painel de aprovações
  const painel = app.mundo.dinamico.painelAprovacoes;
  painel.children.filter((c) => c.userData.cartao).forEach((c) => painel.remove(c));
  pend.slice(0, 12).forEach((p, i) => {
    const cor = { publicar_ml: '#ffe600', incluir_site: '#22d3ee', ajustar_preco_ml: '#fde68a', atualizar_site: '#a5f3fc', compra_muller: '#fb923c' }[p.tipo] || '#e2e8f0';
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.42, 0.02), new THREE.MeshStandardMaterial({ color: cor, roughness: 0.6 }));
    m.position.set(-1.25 + (i % 4) * 0.83, 2.25 - Math.floor(i / 4) * 0.55, 0.08); m.rotation.z = (Math.random() - 0.5) * 0.08;
    m.userData.cartao = true; m.userData.hover = { tipo: 'proposta', proposta: p };
    painel.add(m);
  });
  app.cartoes = painel.children.filter((c) => c.userData.cartao);
}

function escreverCalendario(tex, est) {
  if (!tex) return;
  const { ctx: g, canvas } = tex.userData; const w = canvas.width; const h = canvas.height;
  g.fillStyle = '#fbfbf8'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#334155'; g.fillRect(0, 0, w, 90);
  g.fillStyle = '#fff'; g.font = '700 50px Space Grotesk, Inter, sans-serif'; g.fillText('CALENDÁRIO FISCAL', 30, 62);
  const f = est.fiscal || {};
  const hoje = new Date(); const das = new Date(hoje.getFullYear(), hoje.getMonth() + (hoje.getDate() > 20 ? 1 : 0), 20);
  const itens = [[das, 'DAS do MEI', null], ...((f.duplicatas_a_vencer || []).slice(0, 7).map((d) => [new Date(d.vencimento + 'T12:00:00'), `Boleto NF ${d.numero} · ${String(d.emitente_nome || '').slice(0, 18)}`, d.valor]))].sort((a, b) => a[0] - b[0]);
  g.font = '500 34px Inter, sans-serif';
  itens.slice(0, 8).forEach(([d, t, v], i) => {
    const y = 150 + i * 62; const dias = Math.ceil((d - hoje) / 86400000);
    g.fillStyle = dias <= 3 ? '#dc2626' : dias <= 7 ? '#d97706' : '#0f766e';
    g.fillText(d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }), 30, y);
    g.fillStyle = '#1f2937'; g.fillText(t, 160, y);
    if (v) g.fillText(`R$ ${Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`, w - 300, y);
  });
  const pctL = Math.min(100, f.pct_limite || 0);
  g.fillStyle = '#334155'; g.font = '600 32px Inter'; g.fillText(`Limite MEI 2026: ${pctL}% usado (R$ ${Number(f.faturamento_ano || 0).toLocaleString('pt-BR')} de R$ 81 mil)`, 30, h - 70);
  g.fillStyle = '#e5e7eb'; g.fillRect(30, h - 50, w - 60, 26);
  g.fillStyle = pctL > 90 ? '#dc2626' : pctL > 70 ? '#d97706' : '#16a34a'; g.fillRect(30, h - 50, (w - 60) * pctL / 100, 26);
  tex.needsUpdate = true;
}
function escreverQuadroDeposito(tex, est) {
  if (!tex) return;
  const { ctx: g, canvas } = tex.userData; const w = canvas.width; const h = canvas.height;
  g.fillStyle = '#111827'; g.fillRect(0, 0, w, h); g.fillStyle = '#f59e0b'; g.fillRect(0, 0, w, 44);
  g.fillStyle = '#111'; g.font = '700 26px Inter'; g.fillText('DEPÓSITO HOJE', 14, 31);
  const nf = (est.nfes || []).filter((n) => n.status === 'aguardando').length;
  const ag = est.resumo?.aguardando_envio || {};
  g.fillStyle = '#e5e7eb'; g.font = '600 26px Inter';
  [`NF para autorizar: ${nf}`, `Para despachar: ${(ag.ml || 0) + (ag.radar || 0)} (${ag.urgentes || 0} urgentes)`,
    ...(est.estoque || []).slice(0, 3).map((p) => `${p.nome.slice(0, 22)}: ${p.saldo} un`)].forEach((t, i) => g.fillText(t, 14, 84 + i * 40));
  tex.needsUpdate = true;
}

async function estantes() {
  if (!app.mundo) return;
  const lista = await api('/muller/produtos?ordenar=ranking&limite=200').catch(() => []);
  app.produtosEstante = lista;
  const { slots, ESTANTES } = app.mundo;
  const precosMudaram = new Map();
  for (const e of app.estado.eventos) if (e.tipo === 'muller_preco' && e.detalhe?.id_erp) precosMudaram.set(e.detalhe.id_erp, e.detalhe.var_pct);
  const c = new THREE.Color(); const dummy = new THREE.Object3D();
  ESTANTES.forEach((p, i) => {
    const prod = lista[i];
    if (!prod) { dummy.position.set(p.x, p.y, p.z); dummy.scale.set(0.001, 0.001, 0.001); dummy.updateMatrix(); slots.setMatrixAt(i, dummy.matrix); return; }
    const varp = precosMudaram.get(prod.id_erp);
    const novo = Date.now() - new Date(prod.primeira_vez).getTime() < 3 * 86400000 && app.estado.resumo.muller?.com_preco > 50;
    c.set(varp > 0 ? '#ff8a80' : varp < 0 ? '#86efac' : novo ? '#93c5fd' : '#ffffff');
    slots.setColorAt(i, c);
    const esc2 = 0.85 + Math.min(0.15, (prod.unidades_caixa || 1) / 300);
    dummy.position.set(p.x, p.y, p.z); dummy.scale.set(1, esc2, 1); dummy.updateMatrix(); slots.setMatrixAt(i, dummy.matrix);
  });
  slots.instanceMatrix.needsUpdate = true; if (slots.instanceColor) slots.instanceColor.needsUpdate = true;
}

function aplicarEstado() {
  if (!app.estado || !app.paineis) return;
  kpis(); ticker(); carregarFat(); carregarFin(); carregarSit();
  if (app.mundo) {
    try {
      telas();
      app.coreo.aplicarEstado(app.estado.agentes);
      app.expedicao.atualizar(app.estado.pedidos, prazoTexto);
      app.estoque3d?.atualizar(app.estado.estoque || []);
      app.receb?.atualizar(app.estado.nfes || []);
    } catch (e) { diag('aplicarEstado', e); }
  }
  app.paineis.atualizar();
}

// ---------------- Dica de hover ----------------
function htmlDica(h) {
  if (!h) return '';
  if (h.tipo === 'outdoor_oport') { const o = dadosOport?.itens?.[linhaOportunidade(h.uv)]; return o ? `<b>${esc(o.produto)}</b>${o.unidades > 1 ? ` · ${o.unidades} un` : ''}<br>Vender a <b>${brl(o.preco)}</b> → lucro <b>${brl(o.lucro)}</b> (${pct(o.margem_pct)})<br><small>Clique para ver cada custo e o link do anúncio.</small>` : '<b>Oportunidades no ML</b><br><small>Clique numa linha para ver o detalhe.</small>'; }
  if (h.tipo === 'outdoor') return '<b>Outdoor de vendas</b><br>Atualiza sozinho a cada venda e a cada minuto.<br><small>Clique para ver faturamento × meta e mudar o período.</small>';
  if (h.tipo === 'pedido') {
    const p = h.pedido; const pz = prazoTexto(p.prazo_despacho);
    return `<header><span class="canal-tag ${p.canal}">${p.canal === 'ml' ? `ML · ${esc(p.conta || '')}` : p.canal === 'shopee' ? 'Shopee' : 'Radar Ofertas'}</span><b>#${esc(p.numero)}</b></header>
      <div class="prazo nivel-${pz.nivel}">${pz.txt}</div>
      <ul>${(p.itens || []).map((i) => `<li><b>${i.quantidade}×</b> ${esc(i.titulo)}${i.variacao ? ` <small>(${esc(i.variacao)})</small>` : ''}</li>`).join('') || '<li>itens carregando…</li>'}</ul>
      <table data-v><tr><td>Total</td><td>${brl(p.total)}</td></tr><tr><td>Emitido</td><td>${dataHora(p.emitido_em)} <small>(${tempoRelativo(p.emitido_em)})</small></td></tr>
      <tr><td>Envio</td><td>${esc(statusEnvio(p.status_envio) || p.status || '')}${p.logistica ? ` · ${esc(p.logistica)}` : ''}</td></tr><tr><td>Destino</td><td>${esc(p.destino || '—')}</td></tr><tr><td>Comprador</td><td>${esc(p.comprador || '—')}</td></tr></table>`;
  }
  if (h.tipo === 'agente') {
    const a = app.estado.agentes.find((x) => x.chave === h.chave);
    const pend = app.estado.propostas.filter((p) => p.agente === h.chave && p.status === 'pendente').length;
    return `<header><span class="avatar" style="--c:${a.cor}">${a.nome[0]}</span><b>${esc(a.nome)}</b><small>${esc(a.cargo)}</small></header><p>${esc(a.atividade || a.resumo)}</p>
      <small>${pend} proposta(s) pendente(s) · clique para conversar, ensinar ou mandar trabalhar</small>`;
  }
  if (h.tipo === 'estante') {
    const p = app.produtosEstante[h.instancia];
    if (!p) return '<b>Posição vazia</b><p>Os itens da Müller com preço ocupam as prateleiras por ordem de vendas.</p>';
    const ev = app.estado.eventos.find((e) => e.tipo === 'muller_preco' && e.detalhe?.id_erp === p.id_erp);
    return `<header><img src="${esc(p.imagem || '')}" onerror="this.remove()"/><b>${esc(p.nome)}</b></header>
      <table data-v><tr><td>Unidade</td><td><b>${brl(p.preco_unitario)}</b></td></tr><tr><td>Caixa</td><td>${brl(p.preco_caixa)} · ${p.unidades_caixa} un</td></tr>
      <tr><td>Ranking</td><td>${p.ranking_vendas ? `#${p.ranking_vendas} na Müller` : '—'}</td></tr><tr><td>EAN</td><td>${esc(p.ean_unidade || '—')}</td></tr></table>
      ${ev ? `<div class="prazo ${ev.detalhe.var_pct > 0 ? 'nivel-atrasado' : 'nivel-ok'}">${ev.detalhe.var_pct > 0 ? '▲' : '▼'} ${pct(ev.detalhe.var_pct)} · ${tempoRelativo(ev.criado_em)}</div>` : ''}
      <small>clique para simular no Mercado Livre</small>`;
  }
  if (h.tipo === 'nf') {
    const n = h.nf; const imp = n.impostos || {};
    return `<header><span class="canal-tag radar">NF ${esc(n.numero)}</span><b>${esc(n.emitente_nome || '')}</b></header>
      <table data-v><tr><td>Valor</td><td><b>${brl(n.valor_total)}</b></td></tr><tr><td>Emissão</td><td>${dataHora(n.emissao)}</td></tr>
      <tr><td>Itens</td><td>${(n.itens || []).length} produto(s)</td></tr><tr><td>Impostos</td><td>ICMS ${brl(imp.icms)} · ST ${brl(imp.icms_st)} · IPI ${brl(imp.ipi)}</td></tr>
      <tr><td>Boletos</td><td>${(n.duplicatas || []).map((d) => `${new Date(d.vencimento + 'T12:00').toLocaleDateString('pt-BR')} ${brl(d.valor)}`).join(' · ') || '—'}</td></tr></table>
      <div class="prazo nivel-urgente">Aguardando autorização de entrada</div><small>${n.analise ? 'Contabilidade já analisou · ' : ''}clique para conferir e autorizar</small>`;
  }
  if (h.tipo === 'estoque') {
    const p = h.produto;
    return `<header><img src="/api/img?u=${encodeURIComponent(p.imagem || '')}" onerror="this.remove()"/><b>${esc(p.nome)}</b></header>
      <table data-v><tr><td>Saldo</td><td><b>${p.saldo.toLocaleString('pt-BR')} un</b>${p.caixas != null ? ` · ${p.caixas} cx${p.displays ? ` + ${p.displays} disp` : ''}${p.avulsas ? ` + ${p.avulsas} un` : ''}` : ''}</td></tr>
      <tr><td>Custo médio</td><td>${brl(p.custo_unit)} /un</td></tr><tr><td>Valor parado</td><td>${brl(p.valor)}</td></tr>
      <tr><td>Saída 7 dias</td><td>${p.vendidos_7d} un (${p.media_dia}/dia)</td></tr><tr><td>Cobertura</td><td>${p.dias_cobertura != null ? `${p.dias_cobertura} dias` : '—'}</td></tr></table>
      <small>clique para ver movimentos e ajustar</small>`;
  }
  if (h.tipo === 'calendario') return '<b>Calendário fiscal</b><p>DAS, boletos das NFs e o limite do MEI. Clique para abrir a Contabilidade.</p>';
  if (h.tipo === 'nicolle') return `<header><span class="avatar" style="--c:#ffe600">N</span><b>Auxiliar de Expedição</b><small>Nicolle · Embalagem</small></header><p>Quando chega venda, ela pega a caixa no estoque, embala na bancada e leva para o lugar de envio.</p><small>${app.nicolle.fila.length ? `${app.nicolle.fila.length} caixa(s) na fila para embalar` : 'Em dia com as embalagens'}</small>`;
  if (h.tipo === 'diretor') return `<b>${esc(h.nome)} · Diretor</b><p>A Diretoria (Djow e Juan) aprova propostas e autoriza a entrada de mercadoria.</p>`;
  if (h.tipo === 'proposta') return `<b>${esc(h.proposta.titulo)}</b><p>${esc(h.proposta.resumo || '')}</p><small>clique para decidir</small>`;
  if (h.tipo === 'quadro') return '<b>Quadro da sala de reunião</b><p>Propostas em pauta, vendas dos últimos 7 dias e o top da Müller. Clique para ver as propostas.</p>';
  if (h.tipo === 'aprovacoes') return `<b>Painel de aprovações da Diretoria</b><p>${app.estado.propostas.filter((p) => p.status === 'pendente').length} cartões esperando decisão.</p>`;
  if (h.tipo === 'central') return '<b>Central</b><p>A IA que enxerga toda a operação. Clique para perguntar qualquer coisa.</p>';
  if (h.tipo === 'tv') return '<b>Painel da operação</b><p>KPIs ao vivo.</p>';
  if (h.tipo === 'caminhao') return `<b>Caminhão Müller</b><p>Catálogo: ${app.estado.resumo.muller?.com_preco || 0} itens com preço · última varredura ${tempoRelativo(app.estado.resumo.muller?.ultima_varredura)}.</p>`;
  return '';
}

function configurarInteracao() {
  const { camera, labels, controls } = app.mundo;
  const ray = new THREE.Raycaster(); const mouse = new THREE.Vector2();
  const dica = document.querySelector('#dica');
  let atual = null; let ultimo = 0; let fixo = false;
  const alvos = () => [...app.mundo.interativos, ...app.expedicao.objetos(), ...(app.estoque3d?.objs || []), ...(app.receb?.objs || []), ...(app.cartoes || []), ...app.personagens.map((p) => p.obj), ...(app.mundo.dinamico.diretores || []).map((d) => d.obj), ...(app.nicolle ? [app.nicolle.obj] : [])];
  function pick(ev) {
    const r = labels.domElement.getBoundingClientRect();
    mouse.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(mouse, camera);
    const hits = ray.intersectObjects(alvos(), true);
    for (const h of hits) {
      let o = h.object; while (o && !o.userData.hover) o = o.parent;
      if (o?.userData.hover) return { ...o.userData.hover, instancia: h.instanceId, obj: o, uv: h.uv };
    }
    return null;
  }
  dica.addEventListener('click', () => { fixo = false; dica.classList.remove('vis', 'fixo'); });
  labels.domElement.addEventListener('pointermove', (ev) => {
    if (fixo || ev.pointerType === 'touch') return;
    const agora = performance.now(); if (agora - ultimo < 40) return; ultimo = agora;
    const h = pick(ev);
    const chave = h ? `${h.tipo}:${h.chave || h.pedido?.id || h.instancia || h.proposta?.id || ''}` : null;
    app.personagens.forEach((p) => { p.realcado = h?.tipo === 'agente' && h.chave === p.chave; });
    labels.domElement.style.cursor = h ? 'pointer' : 'grab';
    if (!h) { dica.classList.remove('vis'); atual = null; return; }
    if (chave !== atual) { dica.innerHTML = htmlDica(h); atual = chave; }
    dica.classList.add('vis');
    const w = dica.offsetWidth; const hh = dica.offsetHeight;
    dica.style.left = `${Math.min(window.innerWidth - w - 12, ev.clientX + 16)}px`;
    dica.style.top = `${Math.min(window.innerHeight - hh - 12, ev.clientY + 16)}px`;
  });
  let downPos = null;
  labels.domElement.addEventListener('pointerdown', (ev) => { downPos = [ev.clientX, ev.clientY]; });
  labels.domElement.addEventListener('pointerup', (ev) => {
    if (!downPos || Math.hypot(ev.clientX - downPos[0], ev.clientY - downPos[1]) > 5 || ev.button !== 0) return;
    const h = pick(ev);
    if (!h) { fixo = false; dica.classList.remove('vis', 'fixo'); return; }
    if (ev.pointerType === 'touch' && h.tipo !== 'agente') {
      dica.innerHTML = htmlDica(h); dica.classList.add('vis', 'fixo'); fixo = true;
      if (!['estante', 'quadro', 'aprovacoes', 'proposta', 'central', 'nf', 'calendario', 'outdoor', 'outdoor_oport'].includes(h.tipo)) return;
    }
    if (h.tipo === 'agente') app.paineis.abrir('agente', { chave: h.chave });
    else if (h.tipo === 'pedido' && ev.pointerType !== 'touch') { fixo = !fixo; dica.classList.toggle('fixo', fixo); }
    else if (h.tipo === 'estante' && app.produtosEstante[h.instancia]) app.paineis.abrir('produto', { id: app.produtosEstante[h.instancia].id_erp });
    else if (h.tipo === 'quadro' || h.tipo === 'aprovacoes' || h.tipo === 'proposta') app.paineis.abrir('aprovacoes');
    else if (h.tipo === 'central') app.paineis.abrir('chat', { canal: 'geral' });
    else if (h.tipo === 'tv') app.paineis.abrir('eventos');
    else if (h.tipo === 'nf') app.paineis.abrir('notas', { id: h.nf.id });
    else if (h.tipo === 'estoque') app.paineis.abrir('estoque');
    else if (h.tipo === 'calendario') app.paineis.abrir('notas', { secao: 'fiscal' });
    else if (h.tipo === 'diretor') app.paineis.abrir('aprovacoes');
    else if (h.tipo === 'nicolle') app.paineis.abrir('pedidos');
    else if (h.tipo === 'caminhao') app.paineis.abrir('muller');
    else if (h.tipo === 'outdoor') abrirMeta();
    else if (h.tipo === 'outdoor_oport') abrirOportunidade(linhaOportunidade(h.uv));
  });
  labels.domElement.addEventListener('dblclick', (ev) => {
    const r = labels.domElement.getBoundingClientRect();
    mouse.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(mouse, camera);
    const p = new THREE.Vector3(); ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), p);
    if (p) { const off = camera.position.clone().sub(controls.target); const d = Math.min(off.length(), 26); off.setLength(d); irCamera(null, { pos: p.clone().add(off).toArray(), alvo: p.toArray() }); }
  });
  labels.domElement.addEventListener('contextmenu', (e) => e.preventDefault());
}

// ---------------- Bolinha de orientação (girar / inclinar a vista) ----------------
const orbita = { x: 0, y: 0, ativo: false };
function criarOrbita() {
  const el = document.createElement('div');
  el.id = 'orbita';
  el.innerHTML = '<span class="seta s-n">▲</span><span class="seta s-s">▼</span><span class="seta s-o">◀</span><span class="seta s-l">▶</span><i></i>';
  document.body.appendChild(el);
  const bola = el.querySelector('i');
  let id = null; let ultimoToque = 0;
  const mover = (cx, cy) => {
    const r = el.getBoundingClientRect(); const raio = r.width / 2;
    let dx = cx - (r.left + raio); let dy = cy - (r.top + raio);
    const d = Math.hypot(dx, dy); const max = raio * 0.62;
    if (d > max) { dx *= max / d; dy *= max / d; }
    bola.style.transform = `translate(${dx}px, ${dy}px)`;
    orbita.x = dx / max; orbita.y = dy / max;
  };
  const soltar = () => { id = null; orbita.ativo = false; orbita.x = orbita.y = 0; bola.style.transform = ''; el.classList.remove('ativo'); };
  el.addEventListener('pointerdown', (e) => {
    e.preventDefault(); e.stopPropagation();
    const agora = Date.now();
    if (agora - ultimoToque < 320) { irCamera('geral'); soltar(); return; } // toque duplo: volta à vista inicial
    ultimoToque = agora;
    id = e.pointerId; el.setPointerCapture(id); orbita.ativo = true; animCam = null; el.classList.add('ativo'); mover(e.clientX, e.clientY);
  });
  el.addEventListener('pointermove', (e) => { if (e.pointerId === id) { e.preventDefault(); mover(e.clientX, e.clientY); } });
  el.addEventListener('pointerup', soltar); el.addEventListener('pointercancel', soltar);
}
const _sph = new THREE.Spherical();
function aplicarOrbita(dt) {
  if (!orbita.ativo || (!orbita.x && !orbita.y)) return;
  const { camera, controls } = app.mundo;
  const off = camera.position.clone().sub(controls.target);
  _sph.setFromVector3(off);
  _sph.theta -= orbita.x * dt * 1.5;
  _sph.phi = Math.min(controls.maxPolarAngle, Math.max(0.08, _sph.phi + orbita.y * dt * 0.8));
  off.setFromSpherical(_sph);
  camera.position.copy(controls.target).add(off);
}

function loop() {
  const { renderer, scene, camera, labels, controls, dinamico } = app.mundo;
  const relogio = new THREE.Clock();
  let perdido = false; let longe = null;
  renderer.domElement.addEventListener('webglcontextlost', (e) => {
    e.preventDefault(); perdido = true;
    const prox = nivel3D() === 'normal' ? 'leve' : 'off';
    diag('webglcontextlost', null, { nivel: nivel3D(), prox });
    definirNivel3D(prox);
    app.toast(prox === 'leve' ? 'O 3D ficou pesado para este aparelho. Recarregando no modo leve…' : 'Este aparelho não aguentou o 3D. Abrindo a versão sem 3D…', 'erro');
    setTimeout(() => location.reload(), 2500);
  });
  const frame = () => {
    if (perdido) return;
    const dist = camera.position.distanceTo(controls.target);
    // plano "near" acompanha o zoom: perto dá para ver rostos; longe evita listras (z-fighting) no celular
    const near = Math.min(2, Math.max(0.05, dist * 0.025));
    if (Math.abs(near - camera.near) > camera.near * 0.15) { camera.near = near; camera.far = Math.max(160, dist * 4); camera.updateProjectionMatrix(); }
    const eLonge = dist > (app.mundo.celular ? 38 : 70);
    if (eLonge !== longe) { longe = eLonge; document.body.classList.toggle('longe', eLonge); }
    const dt = Math.min(0.05, relogio.getDelta()); const t = relogio.elapsedTime;
    if (animCam) {
      animCam.t = Math.min(1, animCam.t + dt * 1.4);
      const k = 1 - Math.pow(1 - animCam.t, 3);
      camera.position.lerpVectors(animCam.de, animCam.para, k); controls.target.lerpVectors(animCam.deAlvo, animCam.paraAlvo, k);
      if (animCam.t >= 1) animCam = null;
    }
    aplicarOrbita(dt);
    controls.update();
    for (const p of app.personagens) p.tick(dt);
    app.nicolle?.tick(dt);
    for (const d of dinamico.diretores || []) d.pessoa.animar(Math.sin((t + d.fase) * 0.12) > -0.3 ? 'digitando' : 'falando_sentado', t + d.fase, dt);
    app.coreo.tick();
    app.expedicao.tick(dt, t);
    if (dinamico.esteira) dinamico.esteira.offset.x -= dt * 0.6;
    if (dinamico.orb) { dinamico.orb.rotation.y += dt * 0.6; dinamico.orb.position.y = 1.9 + Math.sin(t * 1.6) * 0.08; dinamico.anel.rotation.z += dt * 0.8; }
    if (dinamico.empilhadeira) { const e = dinamico.empilhadeira; e.position.x = -24 + Math.sin(t * 0.18) * 7; e.rotation.y = Math.cos(t * 0.18) > 0 ? -Math.PI / 2 : Math.PI / 2; }
    renderer.render(scene, camera); labels.render(scene, camera);
    requestAnimationFrame(frame);
  };
  frame();
}

// ---------------- Caixa de diálogo da reunião ao vivo ----------------
function conversaAoVivo(ev) {
  let box = document.querySelector('#reuniao-vivo');
  const ag = (k) => app.estado.agentes.find((a) => a.chave === k);
  if (ev.tipo === 'conversa_inicio') {
    app.coreo?.reuniaoInicio(ev.participantes);
    if (!box) { box = document.createElement('div'); box.id = 'reuniao-vivo'; document.body.appendChild(box); }
    const dir = app.estado.usuario?.papel === 'diretor';
    box.innerHTML = `<header><span class="ponto"></span><b>Reunião ao vivo</b><small>${esc(ev.titulo || '')}</small><button title="Minimizar">–</button></header><div class="linhas"></div>${dir ? '<div class="ctl"><button data-ac="pausar">⏸</button><button data-ac="proxima">⏭ Próxima</button><button data-ac="parar">⏹</button></div>' : ''}`;
    box.querySelectorAll('.ctl button').forEach((b) => { b.onclick = (e) => { e.stopPropagation(); const ac = b.dataset.ac === 'pausar' && b.textContent.startsWith('▶') ? 'retomar' : b.dataset.ac; api('/conversas/controle', { method: 'POST', body: { acao: ac } }).catch((x) => app.toast(x.message, 'erro')); }; });
    box.classList.remove('min', 'sai');
    box.querySelector('header button').onclick = (e) => { e.stopPropagation(); box.classList.toggle('min'); };
    box.onclick = () => app.paineis.abrir('conversas');
    app.toast(`🗣️ Reunião começou: ${ev.titulo}`);
  } else if (ev.tipo === 'conversa_fala') {
    app.coreo?.reuniaoFala(ev.agente, ev.texto);
    if (box) {
      const a = ag(ev.agente);
      const l = box.querySelector('.linhas');
      l.insertAdjacentHTML('beforeend', `<div class="linha"><span class="avatar" style="--c:${a?.cor || '#f97316'};width:22px;height:22px">${esc((a?.nome || '?')[0])}</span><p><b style="color:${a?.cor || '#fff'}">${esc(a?.nome || ev.agente)}:</b> ${esc(ev.texto)}</p></div>`);
      while (l.children.length > 3) l.firstElementChild.remove();
    }
    app.paineis?.falaAoVivo(ev);
  } else if (ev.tipo === 'conversa_controle') {
    const b = box?.querySelector('.ctl button[data-ac="pausar"]'); if (b) b.textContent = ev.pausada ? '▶' : '⏸';
    if (app.paineis?.aba === 'conversas') app.paineis.renderConversas();
  } else if (ev.tipo === 'conversa_fim') {
    app.coreo?.reuniaoFim(ev.participantes);
    if (box) {
      box.querySelector('.linhas').insertAdjacentHTML('beforeend', `<div class="linha fim"><p>${ev.erro ? `Reunião interrompida: ${esc(ev.erro)}` : `✅ Reunião encerrada${ev.ideias ? ` · ${ev.ideias} ideia(s) enviada(s) para Aprovações` : ''}`}</p></div>`);
      setTimeout(() => { box.classList.add('sai'); setTimeout(() => box.remove(), 600); }, 9000);
    }
    if (app.paineis?.aba === 'conversas') app.paineis.renderConversas();
    app.recarregar().catch(() => {});
  }
}

function conectarStream() {
  let pendente = null;
  const es = new EventSource('/api/stream');
  es.onmessage = (m) => {
    const ev = JSON.parse(m.data);
    if (ev.tipo === 'conversa_inicio' || ev.tipo === 'conversa_fala' || ev.tipo === 'conversa_fim' || ev.tipo === 'conversa_controle') { conversaAoVivo(ev); return; }
    if (ev.tipo === 'agente_estado') {
      const a = app.estado.agentes.find((x) => x.chave === ev.agente);
      if (a) { a.status = ev.status; a.atividade = ev.atividade; if (app.mundo) { app.coreo.aplicarEstado([a]); telas(); } }
      return;
    }
    app.estado.eventos.unshift(ev); ticker();
    app.coreo?.evento(ev);
    if (['venda_ml', 'venda_radar'].includes(ev.tipo)) { app.toast(`📦 ${ev.titulo}`); app.atualizarOutdoorsEmBreve?.(); }
    if (['envio_despachado', 'venda_finalizada', 'estoque', 'oportunidade', 'oportunidades', 'oportunidade_saiu'].includes(ev.tipo)) app.atualizarOutdoorsEmBreve?.();
    if (ev.tipo === 'proposta' && app.estado.usuario.papel === 'diretor') app.toast(`📄 ${ev.titulo}`);
    if (ev.tipo === 'whatsapp' && app.paineis?.aba === 'conexoes') { if (ev.status === 'conectado') app.toast('WhatsApp conectado ✅'); app.paineis.renderWhatsApp(); }
    if (ev.tipo === 'garimpo') { app.toast(`🔎 ${ev.titulo}`); if (app.paineis?.aba === 'chat') app.paineis.renderChat(); }
    clearTimeout(pendente); pendente = setTimeout(() => app.recarregar().then(() => { if (ev.tipo.startsWith('muller')) estantes(); }), 1500);
  };
  es.onerror = () => { es.close(); setTimeout(conectarStream, 5000); };
}

async function iniciar() {
  try { await api('/auth/me'); } catch { return telaAcesso(); }
  casca();
  app.estado = await api('/estado');
  { const u = document.querySelector('#u-nome'); u.textContent = (app.estado.usuario.nome || '?').trim().charAt(0).toUpperCase(); u.title = `${app.estado.usuario.nome} · Diretor`; }
  document.querySelector('#sair').onclick = async () => { await api('/auth/logout', { method: 'POST' }); location.reload(); };
  if (nivel3D() !== 'off') {
    try {
      app.mundo = criarMundo(document.querySelector('#cena'), nivel3D());
      app.personagens = app.estado.agentes.map((a, i) => new Personagem(app.mundo.mundo, a, i));
      app.coreo = new Coreografia(app.personagens);
      app.expedicao = new Expedicao(app.mundo.mundo, app.mundo.ZONAS, app.mundo.rotulo);
      app.nicolle = new Nicolle(app.mundo.mundo);
      app.expedicao.onNovaCaixa = (mesh, alvo) => app.nicolle.novaCaixa(mesh, alvo);
      app.estoque3d = new Estoque(app.mundo.mundo, app.mundo.rotulo);
      app.receb = new Recebimento(app.mundo.mundo, app.mundo.rotulo, () => app.paineis.abrir('notas'));
      app.outdoors = criarOutdoors(app.mundo.scene, app.mundo.interativos);
    } catch (e) {
      diag('criarMundo', e);
      app.mundo = null; app.personagens = []; app.coreo = null;
      document.querySelector('#cena').innerHTML = '';
    }
  }
  app.paineis = new Paineis(app);
  aplicarEstado();
  if (app.mundo) {
    try {
      await estantes();
      configurarInteracao();
      criarOrbita();
      loop();
      irCamera('geral');
      const ri = app.mundo.renderer.info;
      diag('3d_ok', null, { nivel: nivel3D(), tris: ri.render.triangles, calls: ri.render.calls, geos: ri.memory.geometries, texs: ri.memory.textures });
    } catch (e) { diag('loop', e); }
  } else {
    sem3D();
  }
  conectarStream();
  atualizarOutdoors(); setInterval(() => atualizarOutdoors(), 60000);
  setInterval(() => app.recarregar().catch(() => {}), 30000);
  // Expedição aberta: atualiza a cada 15 s
  setInterval(() => { if (app.paineis?.aba === 'pedidos' && document.visibilityState === 'visible') app.recarregar().catch(() => {}); }, 15000);
  setInterval(() => estantes().catch(() => {}), 120000);
  document.querySelector('#carregando').classList.add('sai');
  setTimeout(() => document.querySelector('#carregando')?.remove(), 600);

  document.querySelectorAll('[data-cam]').forEach((b) => { b.onclick = () => app.mundo && irCamera(b.dataset.cam); });
  document.querySelectorAll('.aba-btn').forEach((b) => { b.onclick = () => (app.paineis.aba === b.dataset.aba ? app.paineis.fechar() : app.paineis.abrir(b.dataset.aba)); });
  const ocultar = () => { document.body.classList.toggle('sem-dados'); document.querySelector('#ocultar').classList.toggle('ativo'); desenharOutdoors(); };
  document.querySelector('#ocultar').onclick = ocultar;
  const ajuda = document.querySelector('#ajuda');
  document.querySelector('#ajuda-btn').onclick = () => ajuda.classList.remove('oculto');
  ajuda.querySelector('button').onclick = () => { ajuda.classList.add('oculto'); try { localStorage.setItem('sede-ajuda', '1'); } catch { /* */ } };
  try { if (!localStorage.getItem('sede-ajuda')) ajuda.classList.remove('oculto'); } catch { /* */ }
  window.addEventListener('keydown', (e) => {
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
    const cams = Object.keys(CAMERAS);
    if (app.mundo && /^[1-6]$/.test(e.key)) irCamera(cams[Number(e.key) - 1]);
    if (e.key.toLowerCase() === 'h') ocultar();
    if (e.key === 'Escape') { app.paineis.fechar(); ajuda.classList.add('oculto'); }
  });
  if (!app.estado.ia || !(app.estado.conexoes || []).some((c) => c.chave === 'muller' && c.status === 'conectado')) {
    setTimeout(() => { app.paineis.abrir('conexoes'); app.toast('Bem-vindo! Conecte Müller, Radar e a IA para os agentes começarem.'); }, 1200);
  }
}

function sem3D() {
  document.body.classList.add('modo-2d');
  const c = document.querySelector('#cena');
  c.innerHTML = `<div class="aviso-2d"><b>Versão sem 3D</b><p>Este aparelho não conseguiu abrir o escritório 3D, então a Sede abriu na versão leve. Tudo funciona pelas abas: aprovações, chat, notas, estoque e pedidos.</p><button class="btn">Tentar o 3D de novo</button></div>`;
  c.querySelector('button').onclick = () => { definirNivel3D('leve'); location.reload(); };
  setTimeout(() => app.paineis.abrir('pedidos'), 300);
}

iniciar().catch((e) => { diag('iniciar', e); document.querySelector('#carregando')?.remove(); });
