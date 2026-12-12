import { bookmarkletColetor } from './coletor.js';
import { calcularSimples, ANEXOS } from '../calc/simples.js';
import { api, brl, pct, esc, md, tempoRelativo, dataHora, hora, prazoTexto } from '../api.js';

const TIPOS = {
  publicar_ml: ['Novo anúncio ML', '#ffe600'], ajustar_preco_ml: ['Preço ML', '#fde68a'], incluir_site: ['Incluir no site', '#22d3ee'],
  atualizar_site: ['Preço no site', '#a5f3fc'], compra_muller: ['Compra Müller', '#fb923c'], ideia: ['Ideia de reunião', '#a78bfa'], outra: ['Outra', '#cbd5e1'],
};
const STATUS = { pendente: 'Aguardando decisão', aprovada: 'Aprovada', executando: 'Executando…', executada: 'Executada', recusada: 'Recusada', descartada: 'Descartada', erro: 'Erro na execução' };

export class Paineis {
  constructor(app) {
    this.app = app;
    this.el = document.querySelector('#gaveta');
    this.corpo = this.el.querySelector('.gaveta-corpo');
    this.titulo = this.el.querySelector('.gaveta-titulo');
    this.aba = null;
    this.canal = 'geral';
    this.el.querySelector('.fechar').onclick = () => this.fechar();
  }

  get estado() { return this.app.estado; }
  agente(chave) { return this.estado.agentes.find((a) => a.chave === chave); }
  avatar(chave, tam = 28) {
    const a = this.agente(chave);
    if (!a) return `<span class="avatar" style="--c:#f97316;width:${tam}px;height:${tam}px">🏢</span>`;
    return `<span class="avatar" style="--c:${a.cor};width:${tam}px;height:${tam}px">${a.nome[0]}</span>`;
  }

  abrir(aba, opts = {}) {
    this.aba = aba; this.opts = opts;
    document.querySelectorAll('.aba-btn').forEach((b) => b.classList.toggle('ativo', b.dataset.aba === aba));
    this.el.classList.add('aberta');
    document.body.classList.add('gaveta-aberta');
    this.render();
  }
  fechar() { this.el.classList.remove('aberta'); document.body.classList.remove('gaveta-aberta'); this.aba = null; document.querySelectorAll('.aba-btn').forEach((b) => b.classList.remove('ativo')); }
  atualizar() { if (this.aba && !['chat', 'conexoes', 'regras', 'ensinar', 'muller', 'produto', 'notas', 'estoque', 'conversas', 'simples', 'oportunidades', 'catalogo_ml'].includes(this.aba)) this.render(); }

  render() {
    const fn = {
      aprovacoes: () => this.renderAprovacoes(), chat: () => this.renderChat(), relatorios: () => this.renderRelatorios(),
      muller: () => this.renderMuller(), produto: () => this.renderProduto(), ensinar: () => this.renderEnsinar(), conexoes: () => this.renderConexoes(),
      regras: () => this.renderRegras(), notas: () => this.renderNotas(), estoque: () => this.renderEstoque(), agente: () => this.renderAgente(), pedidos: () => this.renderPedidos(), eventos: () => this.renderEventos(), conversas: () => this.renderConversas(),
      oportunidades: () => this.renderOportunidades(), catalogo_ml: () => this.renderCatalogoMl(), simples: () => this.renderSimples(),
    }[this.aba];
    fn?.();
  }

  // ---------------- Aprovações ----------------
  renderAprovacoes() {
    const props = this.estado.propostas;
    const diretor = this.estado.usuario.papel === 'diretor';
    const pend = props.filter((p) => p.status === 'pendente');
    const outras = props.filter((p) => p.status !== 'pendente');
    this.titulo.innerHTML = `Aprovações <span class="pill">${pend.length} pendente${pend.length === 1 ? '' : 's'}</span>`;
    const card = (p) => {
      const [tn, tc] = TIPOS[p.tipo] || TIPOS.outra;
      const s = p.simulacao?.no_preco_informado || p.simulacao?.no_preco_sugerido;
      const pr = p.produto_radar?._calculo;
      const parecer = p.dados?.gestor;
      return `<article class="card-prop status-${p.status}" data-id="${p.id}">
        <header>${this.avatar(p.agente)}<div><b>${esc(p.titulo)}</b><small>${esc(this.agente(p.agente)?.nome || 'Central')} · ${tempoRelativo(p.criado_em)}</small></div>
          <span class="tag" style="--c:${tc}">${tn}</span></header>
        ${p.ref ? `<div class="prop-ref">${p.ref.imagem ? `<a href="${esc(p.ref.link || p.ref.imagem)}" target="_blank" rel="noopener" class="prop-foto"><img src="${esc(p.ref.imagem)}" alt="" onerror="this.parentNode.style.display='none'"/></a>` : ''}
          <div>${p.ref.link ? `<a class="btn laranja" href="${esc(p.ref.link)}" target="_blank" rel="noopener">🔗 Abrir o catálogo no Mercado Livre</a>` : '<small class="meta">Sem link de catálogo para este item.</small>'}
          ${p.ref.titulo_ref ? `<small class="meta">Anúncio de referência: ${esc(p.ref.titulo_ref)}</small>` : ''}${p.ref.imagem_fonte ? `<small class="meta">Foto: ${esc(p.ref.imagem_fonte)}</small>` : ''}</div></div>` : ''}
        ${p.resumo ? `<p class="resumo">${esc(p.resumo)}</p>` : ''}
        ${s ? `<table class="sim" data-v><tr><td>Preço</td><td>${brl(s.preco)}</td><td>Custo Müller</td><td>${brl(s.custo_muller)}</td></tr>
          <tr><td>Tarifa ML</td><td>${brl(s.tarifa)}${s.tarifa_pct ? ` <small>(${pct(s.tarifa_pct)})</small>` : ''}</td><td>Frete</td><td>${brl(s.frete)} <small>${esc(s.fonte_frete || '')}</small></td></tr>
          <tr><td>Embalagem</td><td>${brl(s.embalagem)}</td><td>Imposto</td><td>${brl(s.imposto)}</td></tr>
          <tr class="tot"><td>Lucro</td><td class="${s.lucro >= 0 ? 'pos' : 'neg'}">${brl(s.lucro)}</td><td>Margem</td><td class="${s.margem_pct >= this.estado.config.margem_minima_pct ? 'pos' : 'neg'}">${pct(s.margem_pct)}</td></tr></table>
          <small class="meta">${p.simulacao?.anuncio?.unidades || 1} un. no anúncio · categoria ${esc(p.simulacao?.anuncio?.categoria || '?')} · ${p.simulacao?.anuncio?.tipo === 'gold_pro' ? 'Premium' : 'Clássico'}</small>` : ''}
        ${pr ? `<table class="sim" data-v><tr><td>Custo unit. Müller</td><td>${brl(pr.custo_unitario)}</td><td>Preço no site</td><td><b>${brl(pr.preco_unitario_site)}</b></td></tr>
          ${pr.preco_caixa_site ? `<tr><td>Caixa fechada</td><td colspan="3">${brl(pr.preco_caixa_site)} (−${this.estado.config.radar_desconto_caixa_pct || 5}%)</td></tr>` : ''}</table>` : ''}
        ${p.dados?.preco && !s ? `<p class="meta" data-v>Preço proposto: <b>${brl(p.dados.preco)}</b>${p.dados.item_id ? ` · anúncio ${esc(p.dados.item_id)}` : ''}</p>` : ''}
        ${parecer ? `<div class="parecer">${this.avatar('gestor', 20)} <span><b>Gestora:</b> ${esc(parecer.parecer)} ${p.pontuacao != null ? `<em>${Math.round(p.pontuacao)} pts</em>` : ''}</span></div>` : ''}
        ${p.status === 'pendente' ? (diretor ? `<div class="acoes"><input class="motivo" placeholder="Comentário (opcional — os agentes aprendem com ele)"/>
          <button class="btn verde" data-acao="aprovar">Aprovar</button><button class="btn vermelho" data-acao="recusar">Recusar</button></div>` : '<div class="aguardando">Aguardando decisão</div>')
          : `<div class="status-linha">${STATUS[p.status] || p.status}${p.decidido_por ? ` por ${esc(p.decidido_por)}` : ''} ${p.decidido_em ? `· ${dataHora(p.decidido_em)}` : ''}
            ${p.motivo ? `<br/><small>“${esc(p.motivo)}”</small>` : ''}
            ${p.resultado?.link ? `<br/><a href="${esc(p.resultado.link)}" target="_blank">Ver anúncio publicado ↗</a>` : ''}
            ${p.resultado?.erro ? `<br/><small class="neg">${esc(p.resultado.erro)}</small>${diretor ? ' <button class="btn mini" data-acao="reexecutar">Tentar de novo</button>' : ''}` : ''}</div>`}
      </article>`;
    };
    this.corpo.innerHTML = `
      ${pend.length ? pend.map(card).join('') : '<div class="vazio">Nenhuma proposta esperando. Os agentes trazem novas a cada ciclo.</div>'}
      ${outras.length ? `<h3 class="sec">Histórico recente</h3>${outras.map(card).join('')}` : ''}`;
    this.corpo.querySelectorAll('[data-acao]').forEach((b) => {
      b.onclick = async () => {
        const art = b.closest('.card-prop'); const id = art.dataset.id;
        b.disabled = true;
        try {
          if (b.dataset.acao === 'reexecutar') await api(`/propostas/${id}/reexecutar`, { method: 'POST' });
          else await api(`/propostas/${id}/decidir`, { method: 'POST', body: { aprovar: b.dataset.acao === 'aprovar', motivo: art.querySelector('.motivo')?.value } });
          this.app.toast(b.dataset.acao === 'aprovar' ? 'Aprovado — o agente já está executando.' : b.dataset.acao === 'recusar' ? 'Recusado. O agente vai aprender com isso.' : 'Executando de novo…');
          await this.app.recarregar();
        } catch (e) { this.app.toast(e.message, 'erro'); b.disabled = false; }
      };
    });
  }

  // ---------------- Chat ----------------
  async renderChat() {
    const canais = [{ chave: 'geral', nome: 'Central', cor: '#f97316' }, ...this.estado.agentes];
    if (this.opts?.canal) { this.canal = this.opts.canal; this.opts.canal = null; }
    const atual = canais.find((c) => c.chave === this.canal) || canais[0];
    this.titulo.innerHTML = `Conversa · ${esc(atual.nome)}${atual.cargo ? ` <small>${esc(atual.cargo)}</small>` : ''}`;
    this.corpo.innerHTML = `<div class="canais">${canais.map((c) => `<button class="canal ${c.chave === this.canal ? 'ativo' : ''}" data-c="${c.chave}" style="--c:${c.cor}"><i class="av">${c.chave === 'geral' ? '🏢' : esc(c.nome[0])}</i><span>${esc(c.nome)}</span></button>`).join('')}</div>
      <div class="mensagens"><div class="carregando">Carregando conversa…</div></div>
      ${this.estado.ia ? '' : '<div class="aviso">A IA ainda não está ligada. Coloque a chave da Anthropic em <a href="#" data-ir="conexoes">Conexões</a>.</div>'}
      <form class="enviar"><textarea rows="2" placeholder="${this.canal === 'geral' ? 'Pergunte qualquer coisa: “quais itens da Müller subiram hoje?”, “simula Kinder Bueno caixa com 30”…' : `Fale com ${esc(atual.nome)} — pergunte, peça análise ou ensine uma regra…`}"></textarea><button class="btn laranja">Enviar</button></form>`;
    this.corpo.querySelectorAll('.canal').forEach((b) => { b.onclick = () => { this.canal = b.dataset.c; this.renderChat(); }; });
    this.corpo.querySelector('[data-ir]')?.addEventListener('click', (e) => { e.preventDefault(); this.abrir('conexoes'); });
    const box = this.corpo.querySelector('.mensagens');
    const pintar = (msgs) => {
      box.innerHTML = msgs.length ? msgs.map((m) => `<div class="msg ${m.papel}"><div class="autor">${esc(m.autor || '')} <small>${hora(m.criado_em)}</small></div><div class="txt">${m.papel === 'assistant' ? md(m.conteudo) : esc(m.conteudo)}</div></div>`).join('')
        : `<div class="vazio">${this.canal === 'geral' ? 'A Central enxerga tudo: Müller, Mercado Livre, Radar, propostas e relatórios. Pergunte ou dê uma ordem.' : `Comece a conversa com ${esc(atual.nome)}. Ensine regras, peça simulações ou relatórios.`}</div>`;
      box.scrollTop = box.scrollHeight;
    };
    try { pintar(await api(`/chat/${this.canal}`)); } catch (e) { box.innerHTML = `<div class="aviso">${esc(e.message)}</div>`; }
    const form = this.corpo.querySelector('.enviar'); const ta = form.querySelector('textarea');
    ta.onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); form.requestSubmit(); } };
    form.onsubmit = async (e) => {
      e.preventDefault();
      const texto = ta.value.trim(); if (!texto) return;
      ta.value = ''; const canal = this.canal;
      box.insertAdjacentHTML('beforeend', `<div class="msg user"><div class="autor">${esc(this.estado.usuario.nome)}</div><div class="txt">${esc(texto)}</div></div><div class="msg assistant pensando"><div class="txt"><span class="dots"><i></i><i></i><i></i></span> ${esc(atual.nome)} está pensando e consultando os dados…</div></div>`);
      box.scrollTop = box.scrollHeight;
      if (canal !== 'geral') this.app.coreo?.get(canal)?.falar('Deixa eu ver isso…', 4000);
      try { await api(`/chat/${canal}`, { method: 'POST', body: { texto } }); }
      catch (err) { this.app.toast(err.message, 'erro'); }
      if (this.aba === 'chat' && this.canal === canal) pintar(await api(`/chat/${canal}`));
    };
    ta.focus();
  }

  // ---------------- Relatórios ----------------
  async renderRelatorios() {
    this.titulo.innerHTML = 'Relatórios dos agentes';
    const lista = await api('/relatorios');
    const sel = this.opts?.id || lista[0]?.id;
    const r = lista.find((x) => x.id === sel);
    this.corpo.innerHTML = `<div class="rel-topo"><a class="btn laranja" href="/api/relatorio-catalogo.xlsx">⬇ Excel</a> <button class="btn" data-fichas>📋 Fichas / imprimir</button><span>Catálogo Müller × ML: Todo item Müller em catálogo no ML: preço, vendas, retorno, custo e margem — mais lucro no mês primeiro.</span></div><div class="rel-topo"><a class="btn" href="/api/prova-real.xlsx">⬇ Prova real (Excel)</a><span>Planilha com item, unidades, custo Müller, preço ML, frete, tarifa, embalagem e lucro final.</span></div>
      ${lista.length ? `<div class="rel-lista">${lista.map((x) => `<button class="${x.id === sel ? 'ativo' : ''}" data-id="${x.id}">${this.avatar(x.agente, 22)}<span><b>${esc(x.titulo)}</b><small>${esc(this.agente(x.agente)?.nome || '')} · ${dataHora(x.criado_em)}</small></span></button>`).join('')}</div>
      ${r ? `<article class="relatorio" data-v><h3>${esc(r.titulo)}</h3>${md(r.conteudo)}</article>` : ''}` : '<div class="vazio">Os relatórios aparecem aqui depois do primeiro ciclo dos agentes.</div>'}`;
    this.corpo.querySelector('[data-fichas]').onclick = () => this.abrir('catalogo_ml');
    this.corpo.querySelectorAll('.rel-lista button').forEach((b) => { b.onclick = () => { this.opts = { id: Number(b.dataset.id) }; this.renderRelatorios(); }; });
  }

  // ---------------- Catálogo Müller × ML em fichas (com impressão) ----------------
  fichaHtml(l, i, compacto = false) {
    const r2 = (x) => (x == null ? '—' : brl(x));
    const margemPct = l.preco ? ((l.lucro / l.preco) * 100).toFixed(1).replace('.', ',') + '%' : '—';
    const ret = l.preco != null ? l.preco - l.tarifa - l.frete : null;
    return `<article class="fch ${l.ativa ? '' : 'fch-off'}">
      <h4>${compacto ? '' : `<span class="fch-n">#${i + 1}</span> `}${esc(compacto ? (l.unidades > 1 ? `Anúncio com ${l.unidades} unidades` : 'Anúncio de 1 unidade') : l.produto)}${!compacto && l.unidades > 1 ? ` <small>(anúncio com ${l.unidades} un)</small>` : ''}</h4>
      ${compacto ? '' : `<div class="fch-img">${l.imagem ? `<img src="${esc(l.imagem)}" onerror="this.style.display='none'"/>` : ''}</div>`}
      <div class="fch-grande">${l.lucroMes != null ? `${r2(l.lucroMes)} <small>de lucro estimado no mês</small>` : `${r2(l.lucro)} <small>de margem por unidade · sem estimativa de venda ainda</small>`}</div>
      <div class="fch-linha">Margem: <b>${r2(l.lucro)}/un</b> (${margemPct})${l.abaixoMin ? ' <b style="color:#ef4444">⚠ abaixo de 10%</b>' : ' ✔ ≥ 10%'}${l.vendasMes != null ? ` · ~<b>${l.vendasMes}</b> un/mês (≈ ${(l.vendasDia).toFixed(1).replace('.', ',')}/dia)` : ''}</div>
      <div class="fch-linha">Catálogo ML: menor <b>${r2(l.preco)}</b>${l.ganhador ? ` · ganhador ${r2(l.ganhador)}` : ''} · vendas ${esc(l.faixa || 'sem dado')} · ${l.vendedores ?? '—'} vendedores</div>
      <div class="fch-linha">Condições do melhor preço: ${esc(l.condicoes || 'não coletado')}</div>
      <table class="fch-tab"><tr><td>Preço de venda (menor do catálogo)</td><td>${r2(l.preco)}</td></tr>
        <tr><td>− Tarifa ML</td><td>${r2(l.tarifa)}</td></tr><tr><td>− Frete</td><td>${r2(l.frete)}</td></tr>
        <tr class="fch-sub"><td>= Retorno do ML para nós</td><td>${r2(ret)}</td></tr>
        <tr><td>− Custo Müller${l.unidades > 1 ? ` (${l.unidades} un)` : ''}</td><td>${r2(l.custo)}</td></tr>
        <tr><td>− Embalagem</td><td>${r2(l.emb)}</td></tr>
        <tr class="fch-sub"><td>= Lucro por venda</td><td>${r2(l.lucro)}</td></tr></table>
      <div class="fch-meta">Custo unitário ${r2(l.custo_unit)} — ${esc(l.custo_fonte)}${l.preco_site != null ? ` · site Müller ${r2(l.preco_site)}/un` : ''}${l.preco_caixa != null ? ` · cx ${r2(l.preco_caixa)}` : ''}${l.un_caixa ? ` (${l.un_caixa} un/cx)` : ''}</div>
      <div class="fch-meta">Cód. ${esc(l.id_erp)} · EAN ${esc(l.ean || '—')} · DUN ${esc(l.dun || '—')} · NCM ${esc(l.ncm || '—')}${l.fornecedor ? ` · ${esc(l.fornecedor)}` : ''}${l.coletado ? ` · mercado lido em ${dataHora(l.coletado)}` : ''}</div>
    </article>`;
  }

  async renderCatalogoMl() {
    this.titulo.innerHTML = '<a href="#" class="voltar">←</a> Catálogo Müller × ML';
    this.titulo.querySelector('.voltar').onclick = (e) => { e.preventDefault(); this.abrir('relatorios'); };
    this.corpo.innerHTML = '<div class="vazio">Calculando com custos e preços atuais…</div>';
    let linhas;
    try { linhas = await api('/relatorio-catalogo'); } catch (e) { this.corpo.innerHTML = `<div class="vazio neg">${esc(e.message)}</div>`; return; }
    if (this.aba !== 'catalogo_ml') return;
    const html = linhas.map((l, i) => this.fichaHtml(l, i)).join('');
    this.corpo.innerHTML = `<div class="rel-topo"><button class="btn laranja" data-imp>🖨 Imprimir</button><a class="btn" href="/api/relatorio-catalogo.xlsx">⬇ Excel</a>
      <span>${linhas.length} itens · mais lucro no mês primeiro (margem × venda média). Custo = negociado no WhatsApp, senão custo real do estoque, senão preço do site Müller. Sem imposto na conta; margem mínima 10%.</span></div>
      ${html || '<div class="vazio">Nenhum item em catálogo ainda. O coletor precisa passar nos catálogos.</div>'}`;
    this.corpo.querySelector('[data-imp]').onclick = () => {
      const w = window.open('', '_blank');
      if (!w) { this.app.toast('O navegador bloqueou a janela de impressão. Permita pop-ups para este site.', 'erro'); return; }
      w.document.write(`<!doctype html><meta charset="utf-8"><title>Catálogo Müller × ML — ${new Date().toLocaleDateString('pt-BR')}</title><style>
        body{font-family:Inter,Arial,sans-serif;color:#111;margin:14px} h1{font-size:18px;margin:0 0 4px} .sub{color:#555;font-size:12px;margin-bottom:12px}
        .fch{border:1px solid #bbb;border-radius:8px;padding:10px 12px;margin:0 0 12px;page-break-inside:avoid;break-inside:avoid} .fch-off{opacity:.7}
        .fch h4{margin:0 0 6px;font-size:14px} .fch h4 small{font-weight:400;color:#555} .fch-n{color:#c2410c}
        .fch-img{text-align:center;height:120px} .fch-img img{max-height:120px;max-width:100%}
        .fch-grande{font-size:22px;font-weight:800;margin:6px 0} .fch-grande small{font-size:12px;font-weight:400;color:#555}
        .fch-linha{font-size:12.5px;margin:3px 0} .fch-tab{width:100%;border-collapse:collapse;font-size:12.5px;margin:6px 0} .fch-tab td{border-bottom:1px solid #e5e5e5;padding:3px 4px} .fch-tab td:last-child{text-align:right}
        .fch-sub td{font-weight:700;background:#f5f5f5} .fch-meta{font-size:11px;color:#555;margin-top:3px}
        @media print{body{margin:6mm}}</style><h1>Catálogo Müller × Mercado Livre</h1><div class="sub">${new Date().toLocaleString('pt-BR')} · ${linhas.length} itens · ordenado por lucro estimado no mês</div>${html}`);
      w.document.close(); w.focus(); setTimeout(() => w.print(), 600);
    };
  }

  // ---------------- Catálogo Müller ----------------
  async renderMuller() {
    this.titulo.innerHTML = 'Catálogo Müller <small>tempo real</small>';
    const termo = this.opts?.termo || '';
    this.corpo.innerHTML = `<form class="busca"><input placeholder="Buscar produto, marca, EAN…" value="${esc(termo)}"/><select><option value="ranking">Mais vendidos</option><option value="recentes">Novos</option><option value="preco">Menor preço</option></select></form><div class="lista-prod"><div class="carregando">Carregando…</div></div>`;
    const form = this.corpo.querySelector('form'); const sel = form.querySelector('select');
    sel.value = this.opts?.ordenar || 'ranking';
    const carregar = async () => {
      const lista = await api(`/muller/produtos?termo=${encodeURIComponent(form.querySelector('input').value)}&ordenar=${sel.value}&limite=80`);
      this.corpo.querySelector('.lista-prod').innerHTML = lista.length ? lista.map((p) => `<button class="prod" data-id="${esc(p.id_erp)}">
          <img loading="lazy" src="${esc(p.imagem || '')}" onerror="this.style.visibility='hidden'"/>
          <span><b>${esc(p.nome)}</b><small>${p.unidades_caixa > 1 ? `${p.unidades_caixa} un/cx · ` : ''}${p.ranking_vendas ? `#${p.ranking_vendas} vendas · ` : ''}cód. ${esc(p.id_erp)}</small></span>
          <span class="preco" data-v><b>${brl(p.preco_unitario)}</b><small>un · cx ${brl(p.preco_caixa)}</small>${p.preco_alterado_em && Date.now() - new Date(p.preco_alterado_em) < 86400000 ? '<em>mudou hoje</em>' : ''}</span></button>`).join('')
        : '<div class="vazio">Nada encontrado. Se o catálogo ainda não carregou, confira a conexão Müller.</div>';
      this.corpo.querySelectorAll('.prod').forEach((b) => { b.onclick = () => this.abrir('produto', { id: b.dataset.id }); });
    };
    form.onsubmit = (e) => { e.preventDefault(); this.opts = { termo: form.querySelector('input').value, ordenar: sel.value }; carregar(); };
    sel.onchange = () => form.requestSubmit();
    carregar().catch((e) => { this.corpo.querySelector('.lista-prod').innerHTML = `<div class="aviso">${esc(e.message)}</div>`; });
  }

  // ---------------- Oportunidades (radar ML × Müller) ----------------
  async renderOportunidades() {
    if (this.opts?.id) return this.renderOportunidade(this.opts.id);
    this.titulo.innerHTML = 'Oportunidades no ML';
    this.corpo.innerHTML = '<div class="vazio">Carregando…</div>';
    const r = await api('/oportunidades?limite=60');
    this.titulo.innerHTML = `Oportunidades no ML <span class="pill">${r.ativas || 0} ativas</span>`;
    this.corpo.innerHTML = `<p class="meta">O radar cruza o Mercado Livre com o custo da Müller o tempo todo. Só entra o que dá <b>${r.margem_minima}% ou mais</b> de margem líquida <b>vendendo no preço mais em conta do mercado</b> (anúncio ganhador / menor oferta). Produto que some da Müller (provável falta de estoque) sai sozinho. ${r.analisados_24h || 0} produtos analisados em 24 h · ${r.aguardando_preco || 0} aguardando o preço do mercado · ${r.coletas_24h || 0} preços lidos em 24 h.</p>
      <button class="btn mini" data-varrer>↻ Rodar o radar agora</button>
      <div class="lista-oport">${(r.itens || []).map((o) => `<button class="oport" data-id="${o.id}">
        <img src="${esc(o.imagem || '')}" onerror="this.style.visibility='hidden'"/>
        <span><b>${esc(o.produto)}</b>${o.unidades > 1 ? ` · ${o.unidades} un` : ''}<small>${o.ranking_ml ? `${o.ranking_ml}º mais vendido · ` : ''}${o.vendidos_txt ? `${esc(o.vendidos_txt)} · ` : ''}${o.vendas_mes_est != null ? `~${o.vendas_mes_est}/mês · ` : ''}${esc(o.categoria || '')}</small></span>
        <span class="dir"><b data-v>${brl(o.lucro)}</b><small>${pct(o.margem_pct)} · no preço do mercado ${brl(o.preco)}${o.retorno_mes_est != null ? ` · ~${brl(o.retorno_mes_est)}/mês` : ''}</small></span></button>`).join('') || `<div class="vazio">${r.aguardando_preco ? `${r.aguardando_preco} candidatos aguardando o preço do mercado. Instale o coletor automático em Conexões para confirmar.` : 'O radar ainda está analisando — as primeiras oportunidades aparecem em alguns minutos.'}</div>`}</div>`;
    this.corpo.querySelector('[data-varrer]').onclick = async (e) => { e.currentTarget.disabled = true; await api('/oportunidades/varrer', { method: 'POST' }); this.app.toast('Radar rodando; novas oportunidades aparecem em alguns minutos.'); };
    this.corpo.querySelectorAll('.oport').forEach((b) => { b.onclick = () => this.abrir('oportunidades', { id: b.dataset.id }); });
  }
  async renderOportunidade(id) {
    const o = await api(`/oportunidades/${id}`).catch(() => null);
    if (!o) { this.corpo.innerHTML = '<div class="vazio">Oportunidade não encontrada.</div>'; return; }
    this.titulo.innerHTML = `<a href="#" class="voltar">←</a> ${esc(o.produto)}`;
    this.titulo.querySelector('.voltar').onclick = (e) => { e.preventDefault(); this.abrir('oportunidades'); };
    const lin = (a, b, c = '') => `<tr class="${c}"><td>${a}</td><td data-v>${b}</td></tr>`;
    this.corpo.innerHTML = `<div class="prod-det">
        <img src="${esc(o.imagem || '')}" onerror="this.style.display='none'"/>
        <div><div class="grande" data-v>${brl(o.preco)} <small>preço de venda sugerido</small></div>
          <div>${o.unidades > 1 ? `Anúncio com <b>${o.unidades} unidades</b>` : 'Anúncio de <b>1 unidade</b>'}${o.un_caixa ? ` · caixa Müller com ${o.un_caixa} un` : ''}</div>
          <div class="meta">${o.ranking_ml ? `<b>${o.ranking_ml}º</b> mais vendido no ML em ${esc(o.categoria || 'sua categoria')}` : esc(o.categoria || '')}${o.concorrentes ? ` · ${o.concorrentes} anúncio(s) do mesmo produto no catálogo` : ''}</div>
          <div class="meta">${o.ativa ? '<span class="ok">● ativa</span>' : `<span class="neg">● fora do radar: ${esc(o.motivo_saida || '')}</span>`} · atualizada ${tempoRelativo(o.atualizada_em)}</div></div></div>
      <h3 class="sec">De onde sai o lucro (por venda)</h3>
      <table class="tab-custos">
        ${lin('Preço de venda', brl(o.preco))}
        ${lin(`Custo do produto na Müller (${o.unidades} × ${brl(o.custo_unitario)}${o.fonte_custo ? ` · ${esc(o.fonte_custo)}` : ''})`, `− ${brl(o.custo_produto)}`, 'neg')}
        ${lin('Tarifa do Mercado Livre (Clássico)', `− ${brl(o.tarifa_ml)}`, 'neg')}
        ${lin(`Frete${o.fonte_frete ? ` (${esc(o.fonte_frete)})` : ''}`, `− ${brl(o.frete)}`, 'neg')}
        ${lin('Embalagem', `− ${brl(o.embalagem)}`, 'neg')}
        ${lin('Imposto', `− ${brl(o.imposto)}`, 'neg')}
        ${lin('<b>Lucro líquido</b>', `<b>${brl(o.lucro)}</b>`, 'pos')}
        ${lin('<b>Margem</b>', `<b>${pct(o.margem_pct)}</b>`, 'pos')}
      </table>
      <h3 class="sec">Preço do mercado</h3>
      ${o.preco_mercado ? `<p>Anúncio ganhador: <b data-v>${o.preco_ganhador ? brl(o.preco_ganhador) : '—'}</b> · menor oferta: <b data-v>${brl(o.preco_mercado)}</b> (${o.ofertas_mercado} ofertas, lido ${tempoRelativo(o.mercado_em)}).<br>As contas acima já usam <b>o preço mais em conta do mercado</b>. Preço mínimo para 10%: ${brl(o.preco_minimo_10)}.</p>
        <p>Vendas do catálogo: <b data-v>${o.vendidos_txt ? esc(o.vendidos_txt) : '—'}</b> · venda média por mês (estimada): <b data-v>${o.vendas_mes_est != null ? `${o.vendas_mes_est} un` : 'aguardando 2ª leitura (3+ dias)'}</b> · retorno estimado por mês: <b data-v>${o.retorno_mes_est != null ? brl(o.retorno_mes_est) : '—'}</b>.<br><small>Estimativa: o Mercado Livre só mostra faixas de vendas; o número melhora conforme o coletor repete as leituras.</small></p>`
        : '<p class="meta">⏳ Ainda sem o preço do anúncio ganhador. O <b>coletor automático</b> (Conexões → Coletor de preços) busca sozinho; enquanto isso a oportunidade não aparece no outdoor.</p>'}
      ${o.anuncio_ref ? `<p class="meta">Anúncio de referência: ${esc(o.anuncio_ref)}</p>` : ''}
      <div class="acoes-oport">
        ${o.link ? `<a class="btn laranja" href="${esc(o.link)}" target="_blank" rel="noopener">🔗 Abrir anúncio no Mercado Livre</a>` : ''}
        <button class="btn" data-muller>Ver produto na Müller</button>
      </div>
      <p class="meta">Para publicar, peça no chat: "proponha o anúncio desta oportunidade" — a proposta vai para Aprovações com a simulação.</p>`;
    this.corpo.querySelector('[data-muller]').onclick = () => this.abrir('produto', { id: o.id_erp });
  }

  // ---------------- Calculadora do Simples Nacional ----------------
  async renderSimples() {
    this.titulo.innerHTML = '🧮 Calculadora tributária · Simples Nacional';
    this.corpo.innerHTML = '<div class="vazio">Carregando…</div>';
    const p = await api('/simples');
    const diretor = this.estado.usuario.papel === 'diretor';
    const moeda = (v) => (v == null || Number.isNaN(v) ? '' : Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
    const lerMoeda = (t) => { const s = String(t || '').replace(/[R$\s]/g, ''); if (!s) return null; const n = Number(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s); return Number.isFinite(n) ? n : null; };
    const pctf = (v, d = 2) => `${(v * 100).toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d })}%`;
    const st = { anexo: p.anexo || 'I', modo: 'anual', rbt: p.rbt12_sede > 0 ? p.rbt12_sede : 720000, media: null, mensal: null, contab: p.contabilidade_mensal, desp: p.despesas_pct };
    this.corpo.innerHTML = `<div class="simples">
      <div class="sim-entrada">
        <label>Anexo<select name="anexo">${Object.entries(ANEXOS).map(([k, a]) => `<option value="${k}" ${k === st.anexo ? 'selected' : ''}>${esc(a.nome)}</option>`).join('')}</select></label>
        <div class="modo"><button type="button" data-modo="anual" class="chip ativo">Faturamento 12 meses</button><button type="button" data-modo="media" class="chip">Média mensal × 12</button></div>
        <label class="campo-rbt">Faturamento bruto acumulado dos últimos 12 meses (RBT12)<div class="moeda"><span>R$</span><input name="rbt" inputmode="decimal" value="${moeda(st.rbt)}"/></div></label>
        <label class="campo-media" hidden>Faturamento médio mensal<div class="moeda"><span>R$</span><input name="media" inputmode="decimal" placeholder="ex.: 60.000,00"/></div></label>
        <label>Faturamento do mês considerado <small>(vazio = RBT12 ÷ 12)</small><div class="moeda"><span>R$</span><input name="mensal" inputmode="decimal" placeholder="automático"/></div></label>
        <div class="atalhos">${p.rbt12_sede > 0 ? `<button type="button" class="btn mini" data-real>Usar faturamento real da Sede (12 meses fechados): ${brl(p.rbt12_sede)}</button>` : ''}
          ${p.faturamento_mes_atual > 0 ? `<button type="button" class="btn mini" data-mesatual>Mês atual até agora: ${brl(p.faturamento_mes_atual)}</button>` : ''}</div>
        ${p.dados_desde ? `<small class="meta">Os pedidos na Sede começam em ${new Date(p.dados_desde).toLocaleDateString('pt-BR')} — se for menos de 12 meses, o RBT12 real fica subestimado; informe o valor do extrato/contador.</small>` : ''}
      </div>
      <div class="sim-saida"></div>
      ${diretor ? `<details class="sim-param"><summary>⚙️ Parâmetros (Diretoria)</summary>
        <div class="grade2"><label>Contabilidade (R$ por mês)<input name="contab" inputmode="decimal" value="${moeda(st.contab)}"/></label>
        <label>Despesas operacionais (% do faturamento)<input name="desp" inputmode="decimal" value="${String(st.desp).replace('.', ',')}"/></label></div>
        <button type="button" class="btn mini laranja" data-salvar>Salvar como padrão</button></details>` : ''}
      <p class="meta">Fonte de verdade: <b>PLANILHA_SIMPLES_NACIONAL</b> da empresa (tabelas, faixas, parcelas a deduzir, repartição e os mesmos arredondamentos). Conferido com a planilha em 60 cenários (5 anexos × 12 faturamentos): resultados idênticos.</p>
    </div>`;
    const c = this.corpo; const saida = c.querySelector('.sim-saida');
    const linha = (a, b, cls = '') => `<div class="lm ${cls}"><span>${a}</span><b>${b}</b></div>`;
    const calc = () => {
      const rbt = st.modo === 'media' ? (lerMoeda(c.querySelector('[name=media]').value) || 0) * 12 : lerMoeda(c.querySelector('[name=rbt]').value);
      const mensal = lerMoeda(c.querySelector('[name=mensal]').value);
      const r = calcularSimples({ anexo: st.anexo, rbt12: rbt, faturamentoMensal: mensal, contabilidadeMensal: st.contab, despesasPct: st.desp });
      if (r.erro) { saida.innerHTML = `<div class="aviso-erro">${esc(r.erro)}</div>`; return; }
      this._simples = r;
      saida.innerHTML = `
        <div class="destaques">
          <div class="destaque"><small>Alíquota efetiva de impostos</small><b>${pctf(r.aliquota_efetiva)}</b><em>${brl(r.custo_tributario)} por mês</em></div>
          <div class="destaque total"><small>Custo total tributário e operacional</small><b>${r.custo_total_pct.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}%</b><em>${brl(r.custo_total)} por mês</em></div>
        </div>
        <div class="resumo-meta">
          ${linha('Faturamento mensal considerado', brl(r.faturamento_mensal))}
          ${linha('Faturamento acumulado 12 meses (RBT12)', brl(r.rbt12))}
          ${linha('Anexo utilizado', esc(r.anexo_nome))}
          ${linha('Faixa de faturamento', `${r.faixa}ª · ${brl(r.faixa_de)} a ${brl(r.faixa_ate)}`)}
          ${linha('Alíquota nominal', pctf(r.aliquota_nominal))}
          ${linha('Parcela a deduzir', brl(r.parcela_deduzir))}
          ${linha('<b>Alíquota efetiva do Simples</b>', `${pctf(r.aliquota_efetiva)} · ${brl(r.custo_tributario)}`)}
          ${linha(`Despesas operacionais (${String(r.despesas_pct).replace('.', ',')}%)`, brl(r.despesas_operacionais))}
          ${linha('Contabilidade (fixo mensal)', `${brl(r.contabilidade)} · ${pctf(r.faturamento_mensal ? r.contabilidade / r.faturamento_mensal : 0)}`)}
          ${linha('<b>Custo total mensal</b>', brl(r.custo_total), 'neg')}
          ${linha('<b>% total sobre o faturamento</b>', `${r.custo_total_pct.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}%`, 'neg')}
        </div>
        <details class="composicao"><summary>VER COMPOSIÇÃO DOS IMPOSTOS</summary>
          <table class="tab-custos"><tr><td><b>Tributo</b></td><td><b>% da efetiva</b></td><td><b>Alíquota</b></td><td><b>R$ / mês</b></td></tr>
          ${r.composicao.map((t) => `<tr><td>${esc(t.tributo)}</td><td>${(t.pct_da_efetiva * 100).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%</td><td>${pctf(t.aliquota)}</td><td>${brl(t.valor_mensal)}</td></tr>`).join('')}
          <tr class="pos"><td><b>Total</b></td><td>100%</td><td><b>${pctf(r.soma_composicao)}</b></td><td><b>${brl(r.composicao.reduce((a, t) => a + t.valor_mensal, 0))}</b></td></tr></table>
          ${r.confere ? '<small class="meta">✓ A soma dos tributos fecha com a alíquota efetiva.</small>' : '<small class="neg">A soma não fechou — validar com o contador.</small>'}
        </details>
        ${r.avisos.length ? `<div class="meta">${r.avisos.map((a) => `• ${esc(a)}`).join('<br>')}</div>` : ''}
        ${diretor ? `<div class="aplicar"><button type="button" class="btn mini" data-aplicar>Usar ${pctf(r.aliquota_efetiva)} como imposto nas contas de margem</button><small class="meta">Hoje as simulações usam ${String(p.imposto_pct_atual).replace('.', ',')}%.</small></div>` : ''}`;
      const ap = saida.querySelector('[data-aplicar]');
      if (ap) ap.onclick = async () => {
        if (!confirm(`Passar a descontar ${pctf(r.aliquota_efetiva)} de imposto em todas as simulações de margem, radar e propostas?`)) return;
        await api('/simples', { method: 'PUT', body: { aplicar_imposto_pct: Math.round(r.aliquota_efetiva * 10000) / 100 } });
        p.imposto_pct_atual = Math.round(r.aliquota_efetiva * 10000) / 100; this.app.toast('Imposto atualizado nas contas de margem.'); calc();
      };
    };
    c.querySelector('[name=anexo]').onchange = (e) => { st.anexo = e.target.value; calc(); };
    c.querySelectorAll('[data-modo]').forEach((b) => { b.onclick = () => {
      st.modo = b.dataset.modo; c.querySelectorAll('[data-modo]').forEach((x) => x.classList.toggle('ativo', x === b));
      c.querySelector('.campo-rbt').hidden = st.modo === 'media'; c.querySelector('.campo-media').hidden = st.modo !== 'media'; calc();
    }; });
    c.querySelectorAll('input[name=rbt], input[name=media], input[name=mensal]').forEach((i) => { i.oninput = calc; i.onblur = () => { const v = lerMoeda(i.value); if (v != null) i.value = moeda(v); }; });
    const real = c.querySelector('[data-real]'); if (real) real.onclick = () => { c.querySelector('[data-modo=anual]').click(); c.querySelector('[name=rbt]').value = moeda(p.rbt12_sede); calc(); };
    const ma = c.querySelector('[data-mesatual]'); if (ma) ma.onclick = () => { c.querySelector('[name=mensal]').value = moeda(p.faturamento_mes_atual); calc(); };
    if (diretor) {
      c.querySelectorAll('[name=contab], [name=desp]').forEach((i) => { i.oninput = () => { st.contab = lerMoeda(c.querySelector('[name=contab]').value) || 0; st.desp = lerMoeda(c.querySelector('[name=desp]').value) || 0; calc(); }; });
      c.querySelector('[data-salvar]').onclick = async () => { await api('/simples', { method: 'PUT', body: { anexo: st.anexo, contabilidade_mensal: st.contab, despesas_pct: st.desp } }); this.app.toast('Parâmetros salvos.'); };
    }
    calc();
  }

  async renderProduto() {
    const p = await api(`/muller/produtos/${encodeURIComponent(this.opts.id)}`);
    if (!p) { this.corpo.innerHTML = '<div class="vazio">Produto não encontrado.</div>'; return; }
    this.titulo.innerHTML = `<a href="#" class="voltar">←</a> ${esc(p.nome)}`;
    this.titulo.querySelector('.voltar').onclick = (e) => { e.preventDefault(); this.abrir('muller'); };
    const hist = (p.historico || []).slice().reverse();
    const max = Math.max(...hist.map((h) => Number(h.preco_unitario)), 0.01); const min = Math.min(...hist.map((h) => Number(h.preco_unitario)), max);
    const spark = hist.length > 1 ? `<svg viewBox="0 0 300 60" class="spark"><polyline fill="none" stroke="#f97316" stroke-width="2.5" points="${hist.map((h, i) => `${(i / (hist.length - 1)) * 300},${55 - ((Number(h.preco_unitario) - min) / Math.max(0.01, max - min)) * 50}`).join(' ')}"/></svg>` : '<small>Sem variação registrada ainda.</small>';
    this.corpo.innerHTML = `<div class="prod-det">
      <img src="${esc(p.imagem || '')}" onerror="this.style.display='none'"/>
      <div data-v><div class="grande">${brl(p.preco_unitario)} <small>por unidade</small></div>
        <div>Caixa: <b>${brl(p.preco_caixa)}</b> · ${p.unidades_caixa} ${esc(p.label_unidade === 'CX' ? 'un/cx' : p.label_unidade || '')}</div>
        <div class="meta">Cód. ${esc(p.id_erp)} · EAN ${esc(p.ean_unidade || '—')} · DUN ${esc(p.dun || '—')}</div>
        <div class="meta">Peso cx ${p.peso_bruto_kg || '—'} kg · ${esc(p.dimensoes || '—')} cm · NCM ${esc(p.ncm || '—')} · ${esc(p.fornecedor || '')}</div>
        <div class="meta">${p.com_preco ? '<span class="ok">● com preço (em estoque)</span>' : '<span class="neg">● sem preço (sem estoque)</span>'} · visto ${tempoRelativo(p.visto_em)}</div></div></div>
      <h3 class="sec">No Mercado Livre — catálogo, venda e margem</h3><div class="ml-ficha"><div class="vazio">Buscando dados do catálogo…</div></div>
      <h3 class="sec">Preço negociado (WhatsApp)</h3>
      <form class="negociado"><label>R$ por unidade<input name="preco_unitario" type="number" step="0.0001" placeholder="ex.: 5,10"/></label>
        <label>Válido até (opcional)<input name="validade" type="date"/></label><label>Obs.<input name="observacao" placeholder="ex.: fechado com vendedor, pedido 10 cx"/></label>
        <button class="btn">Registrar preço negociado</button></form>
      <p class="meta">Vale mais que o preço do site em todas as contas (simulações, propostas, preço do Radar).</p>
      <h3 class="sec">Histórico de preço no site</h3>${spark}
      <h3 class="sec">Simular venda no Mercado Livre</h3>
      <form class="simular"><label>Unidades no anúncio<input name="unidades" type="number" min="1" value="1"/></label>
        <label>Preço de venda (vazio = sugerido)<input name="preco" type="number" step="0.01"/></label>
        <label>Tipo<select name="tipo"><option value="gold_special">Clássico</option><option value="gold_pro">Premium</option></select></label>
        <button class="btn laranja">Simular com taxas reais</button><button type="button" class="btn" data-fracoes>Unidade × display × caixa</button></form>
      <div class="sim-res"></div>`;
    api(`/relatorio-catalogo?id_erp=${encodeURIComponent(p.id_erp)}`).then((ls) => {
      const box = this.corpo.querySelector('.ml-ficha'); if (!box || this.aba !== 'produto') return;
      box.innerHTML = ls.length ? ls.map((l, i) => this.fichaHtml(l, i, true)).join('') : '<div class="vazio">Sem dados de catálogo do ML para este item ainda: ele não está entre os itens monitorados ou o coletor ainda não leu o catálogo.</div>';
    }).catch((e) => { const box = this.corpo.querySelector('.ml-ficha'); if (box) box.innerHTML = `<div class="vazio neg">${esc(e.message)}</div>`; });
    const res = this.corpo.querySelector('.sim-res');
    const fneg = this.corpo.querySelector('.negociado');
    fneg.onsubmit = async (e) => {
      e.preventDefault();
      const fd = Object.fromEntries(new FormData(fneg));
      try { await api('/precos-negociados', { method: 'POST', body: { ...fd, id_erp: p.id_erp, descricao: p.nome, preco_unitario: Number(String(fd.preco_unitario).replace(',', '.')) } }); this.app.toast('Preço negociado registrado.'); fneg.reset(); }
      catch (err) { this.app.toast(err.message, 'erro'); }
    };
    const form = this.corpo.querySelector('.simular');
    const linha = (r, rot) => `<tr><td>${rot}</td><td>${brl(r.preco)}</td><td>${brl(r.tarifa)}</td><td>${brl(r.frete)}</td><td>${brl(r.custo_muller)}</td><td class="${r.lucro >= 0 ? 'pos' : 'neg'}">${brl(r.lucro)}</td><td class="${r.margem_pct >= this.estado.config.margem_minima_pct ? 'pos' : 'neg'}">${pct(r.margem_pct)}</td></tr>`;
    form.onsubmit = async (e) => {
      e.preventDefault(); res.innerHTML = '<div class="carregando">Consultando tarifa e frete no Mercado Livre…</div>';
      const fd = Object.fromEntries(new FormData(form));
      try {
        const s = await api('/simular', { method: 'POST', body: { id_erp: p.id_erp, unidades: Number(fd.unidades), preco: fd.preco ? Number(fd.preco) : undefined, tipo: fd.tipo } });
        res.innerHTML = `<table class="tab" data-v><tr><th></th><th>Preço</th><th>Tarifa</th><th>Frete</th><th>Custo</th><th>Lucro</th><th>Margem</th></tr>
          ${s.no_preco_informado ? linha(s.no_preco_informado, 'Informado') : ''}${linha(s.no_preco_sugerido, 'Mínimo viável')}</table>
          <small class="meta"><b>Custo usado:</b> ${brl(s.produto.custo_unitario)}/un — ${esc(s.produto.fonte_custo || '')}${s.produto.preco_site && Math.abs(s.produto.preco_site - s.produto.custo_unitario) > 0.004 ? ` (site: ${brl(s.produto.preco_site)})` : ''}</small><br/>
          <small class="meta">Categoria ${esc(s.anuncio.categoria || '?')} · pacote ${s.anuncio.pacote.peso_g} g (cúbico ${s.anuncio.pacote.peso_cubico_g} g) · frete: ${esc((s.no_preco_informado || s.no_preco_sugerido).fonte_frete)}</small>
          ${s.avisos?.length ? `<div class="aviso">${s.avisos.map(esc).join('<br/>')}</div>` : ''}
          <button class="btn verde" data-propor>Mandar como proposta para a Diretoria</button>`;
        res.querySelector('[data-propor]').onclick = async () => {
          try {
            const r = await api('/propostas', { method: 'POST', body: { tipo: 'publicar_ml', titulo: `Anunciar ${p.nome}${Number(fd.unidades) > 1 ? ` (${fd.unidades} un)` : ''}`, id_erp: p.id_erp, unidades: Number(fd.unidades), preco: fd.preco ? Number(fd.preco) : undefined, tipo_anuncio: fd.tipo, agente: 'analista_muller' } });
            this.app.toast(`Proposta #${r.id} criada.`); this.app.recarregar();
          } catch (err) { this.app.toast(err.message, 'erro'); }
        };
      } catch (err) { res.innerHTML = `<div class="aviso">${esc(err.message)}</div>`; }
    };
    this.corpo.querySelector('[data-fracoes]').onclick = async () => {
      res.innerHTML = '<div class="carregando">Comparando frações…</div>';
      try {
        const f = await api('/simular/fracoes', { method: 'POST', body: { id_erp: p.id_erp } });
        res.innerHTML = `<table class="tab" data-v><tr><th>Opção</th><th>Preço mín.</th><th>Tarifa</th><th>Frete</th><th>Lucro R$</th><th>Margem</th></tr>
          ${f.opcoes.map((o) => `<tr class="${o.opcao === f.melhor_lucro_em_reais ? 'destaque' : ''}"><td>${esc(o.opcao)}</td><td>${brl(o.preco)}</td><td>${brl(o.tarifa)}</td><td>${brl(o.frete)}</td><td>${brl(o.lucro)}</td><td>${pct(o.margem_pct)}</td></tr>`).join('')}</table>
          <small class="meta">Destaque = maior lucro em reais por despacho (regra: aceita margem % menor se o lucro em R$ for maior).</small>`;
      } catch (err) { res.innerHTML = `<div class="aviso">${esc(err.message)}</div>`; }
    };
  }

  // ---------------- Ensinar ----------------
  async renderEnsinar() {
    this.titulo.innerHTML = 'Ensinar os agentes';
    const lista = await api('/ensinamentos');
    const alvo = this.opts?.agente || 'todos';
    this.corpo.innerHTML = `<form class="ensinar"><select>${['todos', ...this.estado.agentes.map((a) => a.chave)].map((k) => `<option value="${k}" ${k === alvo ? 'selected' : ''}>${k === 'todos' ? 'Todos os agentes' : `${this.agente(k).nome} — ${this.agente(k).cargo}`}</option>`).join('')}</select>
      <textarea rows="3" placeholder="Ex.: “Nunca anunciar unidade de item abaixo de R$ 8 — só display.” ou “Kinder Bueno vende mais em kit com 3.”"></textarea><button class="btn laranja">Ensinar</button></form>
      <p class="meta">Tudo que vocês ensinam entra no raciocínio dos agentes na hora. Também dá pra ensinar conversando no chat.</p>
      <div class="ensinamentos">${lista.map((e) => `<div class="ens">${this.avatar(e.agente === 'todos' ? null : e.agente, 22)}<span>${esc(e.texto)}<small>${esc(e.agente === 'todos' ? 'Todos' : this.agente(e.agente)?.nome || e.agente)} · ${esc(e.autor_nome || 'sistema')} · ${dataHora(e.criado_em)}</small></span><button data-id="${e.id}" title="Esquecer">✕</button></div>`).join('') || '<div class="vazio">Nada ensinado ainda.</div>'}</div>`;
    const f = this.corpo.querySelector('form');
    f.onsubmit = async (e) => {
      e.preventDefault();
      try { await api('/ensinamentos', { method: 'POST', body: { agente: f.querySelector('select').value, texto: f.querySelector('textarea').value } }); this.app.toast('Ensinado!'); this.renderEnsinar(); }
      catch (err) { this.app.toast(err.message, 'erro'); }
    };
    this.corpo.querySelectorAll('.ens button').forEach((b) => { b.onclick = async () => { await api(`/ensinamentos/${b.dataset.id}`, { method: 'DELETE' }); this.renderEnsinar(); }; });
  }

  // ---------------- Conexões ----------------
  async renderConexoes() {
    this.titulo.innerHTML = 'Conexões';
    const c = await api('/conexoes');
    const st = (x) => `<span class="st st-${x?.status || 'desconectado'}">${{ conectado: 'Conectado', erro: 'Erro', testando: 'Testando…', configurado: 'Configurado', desconectado: 'Desconectado' }[x?.status] || x?.status || 'Desconectado'}</span>`;
    this.corpo.innerHTML = `
      <section class="conexao"><header><b>Mercado Livre</b>${st(c.ml)}</header>
        <p class="meta">Usa a autorização que já existe no Painel de Vendas (mesmo app do ML) — não precisa logar de novo.</p>
        <p>${c.ml.principal?.erro ? `<span class="neg">${esc(c.ml.principal.erro)}</span>` : `Conta principal: <b>${esc(c.ml.principal?.apelido || '—')}</b> ${c.ml.principal?.nickname ? `(${esc(c.ml.principal.nickname)})` : ''}`}</p>
        <p class="meta">Contas autorizadas: ${(c.ml.contas || []).map((x) => esc(x.apelido || x.sellerId)).join(', ') || 'nenhuma'}</p>
        <p class="meta">Pedidos: ${esc(c.ml.detalhe || '—')}</p>
        <p class="meta">Anúncios: ${c.ml.anuncios?.status === 'erro' ? `<span class="neg">${esc(c.ml.anuncios.detalhe)}</span>` : esc(c.ml.anuncios?.detalhe || 'aguardando primeira leitura')}</p>
        <button class="btn" data-sync="ml">Sincronizar agora</button></section>
      <section class="conexao" id="wpp-box"><header><b>💬 WhatsApp · relatório de vendas no grupo</b><span class="st">…</span></header><p class="meta">Carregando…</p></section>
      <section class="conexao" id="compras-box"><header><b>🛒 Compras · Otávio (reposição Müller)</b><span class="st">…</span></header><p class="meta">Carregando…</p></section>
      <section class="conexao" id="coletor-box"><header><b>🤖 Coletor automático (Chrome) · preços ML + pedidos Shopee</b><span class="st">…</span></header>
        <p class="meta">O Mercado Livre não libera o preço dos concorrentes para o app. Esta extensão roda no seu Chrome e, a cada 5 minutos, lê o <b>preço do anúncio ganhador e das outras ofertas</b> dos produtos que o radar encontrou, e a cada 3 minutos lê os <b>pedidos da sua Central do Vendedor Shopee</b> (com comissão, taxa e frete) — sozinha, sem você abrir nada. Ela só lê; não compra nem altera nada.</p>
        <ol class="meta"><li><a class="btn mini laranja" href="/api/coletor/extensao.zip">Baixar o coletor (.zip)</a> e descompactar numa pasta.</li>
          <li>No Chrome, abra <b>chrome://extensions</b> e ligue o <b>Modo do desenvolvedor</b> (canto superior direito).</li>
          <li>Clique em <b>Carregar sem compactação</b> e escolha a pasta <b>sede-coletor</b>. Pronto — funciona enquanto o Chrome estiver aberto.</li></ol>
        <p class="meta coletor-status"></p></section>
      <section class="conexao"><header><b>📥 Coletor de concorrentes (favorito)</b></header>
        <p class="meta">O ML não entrega pela API a lista de vendedores de um produto. Com este favorito, você manda para os agentes, num clique, todos os concorrentes que aparecem na página "Outras opções de compra": preço, se é Premium (sem juros), frete grátis, Full, prazo, vendedor e volume de vendas.</p>
        <ol class="meta passos-coletor">
          <li>No computador, mostre a barra de favoritos do Chrome (Ctrl+Shift+B).</li>
          <li><b>Arraste</b> o botão abaixo até a barra de favoritos.</li>
          <li>No ML, abra o produto → "Outras opções de compra" (ou a lista de vendedores) → clique no favorito.</li>
          <li>Depois peça no chat: <i>"analise os concorrentes coletados"</i>.</li>
        </ol>
        <a class="btn laranja coletor" href="${esc(bookmarkletColetor())}" onclick="event.preventDefault(); alert('Arraste este botão para a barra de favoritos do Chrome (não é para clicar aqui).')">📥 Sede: concorrentes</a></section>
      <section class="conexao"><header><b>E-mail (Gmail)</b>${st(c.email)}</header>
        <p class="meta">A Sede lê os e-mails a cada 5 minutos: NF-e de fornecedor (XML) vira palete na doca para autorizar; e-mails fiscais e boletos vão para a Contabilidade.</p>
        <p>Caixas conectadas: ${(c.email.contas || []).map((x) => `<b>${esc(x.email)}</b>`).join(', ') || '<span class="neg">nenhuma</span>'}</p>
        <p class="meta">${esc(c.email.detalhe || '')}</p>
        ${c.email.conectar ? `<a class="btn laranja" href="${esc(c.email.conectar)}" target="_blank" rel="noopener">Conectar um Gmail</a>` : ''} <button class="btn" data-sync="email">Ler e-mails agora</button>
        <p class="meta">A conexão usa a mesma autorização de leitura (somente leitura) do Painel de Vendas. Para conectar a caixa do Djow, ele abre o botão logado no Gmail dele.</p></section>
      <section class="conexao"><header><b>Loja Müller</b>${st(c.muller)}</header>
        <form data-con="muller"><label>Login (CPF/CNPJ ou e-mail)<input name="login" value="${esc(c.muller.login || '')}" autocomplete="off"/></label>
        <label>Senha<input name="senha" type="password" placeholder="${c.muller.tem_senha ? '•••••••• (salva)' : ''}" autocomplete="new-password"/></label>
        ${c.muller.formas_pagamento?.length ? `<label>Tabela de preço<select name="formapagamento">${c.muller.formas_pagamento.map((f) => `<option value="${esc(f.id)}" ${f.id === c.muller.formapagamento ? 'selected' : ''}>${esc(f.descricao)}</option>`).join('')}</select></label>` : ''}
        <button class="btn laranja">Salvar e conectar</button> <button type="button" class="btn" data-sync="muller">Varrer catálogo agora</button></form>
        <p class="meta">${esc(c.muller.detalhe || 'Login salvo cifrado; a sessão é renovada sozinha.')}</p></section>
      <section class="conexao"><header><b>Radar Ofertas (admin)</b>${st(c.radar)}</header>
        <form data-con="radar"><label>E-mail do admin<input name="email" value="${esc(c.radar.login || '')}" autocomplete="off"/></label>
        <label>Senha<input name="senha" type="password" placeholder="${c.radar.tem_senha ? '•••••••• (salva)' : ''}" autocomplete="new-password"/></label>
        <button class="btn laranja">Salvar e conectar</button> <button type="button" class="btn" data-sync="radar">Sincronizar pedidos</button></form>
        <p class="meta">${esc(c.radar.detalhe || 'Uma vez só: o token é renovado automaticamente.')}</p></section>
      <section class="conexao"><header><b>IA · Anthropic (Claude)</b>${st(c.anthropic)}</header>
        <form data-con="anthropic"><label>Chave da API<input name="api_key" type="password" placeholder="${c.anthropic.tem_senha ? '•••••••• (salva)' : 'sk-ant-…'}" autocomplete="new-password"/></label>
        <button class="btn laranja">Salvar chave</button></form>
        <p class="meta">${esc(c.anthropic.detalhe || 'Cria em console.anthropic.com → API Keys. É o cérebro do chat e dos ciclos autônomos.')}</p></section>`;
    this.renderWhatsApp();
    this.renderCompras();
    api('/coletor/status').then((st) => {
      const box = this.corpo.querySelector('#coletor-box'); if (!box) return;
      const ativo = st.visto_em && Date.now() - new Date(st.visto_em).getTime() < 15 * 60000;
      box.querySelector('.st').className = `st st-${ativo ? 'conectado' : 'desconectado'}`; box.querySelector('.st').textContent = ativo ? 'Funcionando' : st.instalado ? 'Parado (Chrome fechado?)' : 'Não instalado';
      box.querySelector('.coletor-status').innerHTML = `${st.coletas_24h} preços lidos em 24 h${st.ultima ? ` · último ${tempoRelativo(st.ultima)}` : ''}${st.erro ? ` · <span class="neg">${esc(st.erro.msg)}</span>` : ''}`
        + `<br/><b>Shopee · API oficial</b>: ${st.shopee?.api?.conectada ? `conectada · lida ${st.shopee.api.lido_em ? tempoRelativo(st.shopee.api.lido_em) : '—'}${st.shopee.api.erro ? ` · <span class="neg">${esc(st.shopee.api.erro.msg)}</span>` : ''}` : st.shopee?.api?.configurada ? '<a class="btn mini laranja" href="/api/shopee/conectar">Autorizar a loja na Shopee</a>' : 'aguardando aprovação do app na Shopee Open Platform'}`
        + `<br/><b>Shopee</b>: ${st.shopee?.visto_em ? `${st.shopee.pedidos} pedidos na Sede · lido ${tempoRelativo(st.shopee.visto_em)}` : 'ainda não leu (entre em seller.shopee.com.br no Chrome)'}${st.shopee?.erro && (!st.shopee.visto_em || st.shopee.erro.em > st.shopee.visto_em) ? ` · <span class="neg">${esc(st.shopee.erro.msg)}</span>` : ''}`;
    }).catch(() => {});
    this.corpo.querySelectorAll('form[data-con]').forEach((f) => {
      f.onsubmit = async (e) => {
        e.preventDefault();
        const corpo = Object.fromEntries([...new FormData(f)].filter(([, v]) => v !== ''));
        const b = f.querySelector('.laranja'); b.disabled = true; b.textContent = 'Conectando…';
        try { await api(`/conexoes/${f.dataset.con}`, { method: 'POST', body: corpo }); this.app.toast('Conectado!'); }
        catch (err) { this.app.toast(err.message, 'erro'); }
        this.renderConexoes(); this.app.recarregar();
      };
    });
    this.corpo.querySelectorAll('[data-sync]').forEach((b) => {
      b.onclick = async () => {
        b.disabled = true; b.textContent = 'Sincronizando…';
        try { const r = await api(`/sync/${b.dataset.sync}`, { method: 'POST' }); this.app.toast(r.erro ? r.erro : 'Sincronizado.', r.erro ? 'erro' : undefined); }
        catch (err) { this.app.toast(err.message, 'erro'); }
        this.renderConexoes(); this.app.recarregar();
      };
    });
  }

  async renderCompras() {
    const box = this.corpo.querySelector('#compras-box'); if (!box) return;
    let d; try { d = await api('/compras'); } catch (e) { box.querySelector('.meta').textContent = e.message; return; }
    const c = d.config; const diretor = this.estado.usuario?.papel === 'diretor';
    const ST = { aguardando_aprovacao: 'aguardando aprovação', aprovado: 'aprovado', negociando: 'negociando com a Michele', aguardando_diretoria: 'precisa da Diretoria', confirmado: 'confirmado', entregue: 'entregue', cancelado: 'cancelado' };
    const precisa = d.plano.filter((p) => p.precisa);
    box.querySelector('.st').innerHTML = c.ativo ? '<span class="ok">ligado</span>' : '<span class="neg">desligado</span>';
    box.innerHTML = box.querySelector('header').outerHTML + `
      <p class="meta">O Otávio calcula a venda média diária de cada produto, pede aprovação no grupo antes de acabar (a Müller leva ~72h), manda o pedido em PDF para a Michele e negocia 35 dias (ou 28). Para aprovar, responda no grupo: <b>ok, pode fazer o pedido</b>. Toda resposta para a Michele passa antes pelo grupo (<b>ok, pode mandar</b> ou <b>manda assim: …</b>).</p>
      <form class="compras-cfg">
        <label class="check"><input type="checkbox" name="ativo" ${c.ativo ? 'checked' : ''} ${diretor ? '' : 'disabled'}/> Agente de compras ligado</label>
        <label>WhatsApp da Michele (Müller)<input name="michele" value="${esc(c.michele)}" placeholder="47 9xxxx-xxxx" ${diretor ? '' : 'disabled'}/></label>
        <label>Quem pode aprovar (WhatsApp de Juan e Djow, separados por vírgula)<input name="aprovadores" value="${esc(c.aprovadores)}" placeholder="47 9xxxx-xxxx, 47 9xxxx-xxxx" ${diretor ? '' : 'disabled'}/></label>
        <label>Horários de análise<input name="horarios" value="${esc(c.horarios)}" ${diretor ? '' : 'disabled'}/></label>
        ${diretor ? '<button class="btn laranja">Salvar</button> <button type="button" class="btn" data-verificar>Analisar e pedir aprovação agora</button>' : ''}
      </form>
      <p class="meta"><b>${precisa.length}</b> produto(s) precisando de reposição agora · entrega ${c.lead} dias + segurança ${c.seguranca} · compra para ${c.cobertura} dias.</p>
      <table class="tabela-compras"><tr><th>Produto</th><th>Estoque</th><th>Venda/dia</th><th>Dura</th><th>Sugestão</th></tr>
        ${d.plano.slice(0, 15).map((p) => `<tr class="${p.precisa ? 'neg' : ''}"><td>${esc(p.nome)}</td><td>${p.saldo}${p.transito ? ` (+${p.transito})` : ''}</td><td>${String(p.media_dia).replace('.', ',')}</td><td>${p.dias_estoque}d</td><td>${p.precisa ? `${p.caixas} ${p.embalagem > 1 ? `cx c/${p.embalagem}` : 'un'} · ${brl(p.valor)}` : 'ok'}</td></tr>`).join('')}</table>
      ${d.pedidos.length ? `<p class="meta"><b>Pedidos de compra</b></p><ul class="meta">${d.pedidos.map((x) => `<li>#C${x.id} · ${esc(ST[x.status] || x.status)} · ${brl(x.total)}${x.prazo_acordado ? ` · ${x.prazo_acordado} dias` : ''} · <a href="/api/compras/${x.id}/pdf" target="_blank">PDF</a></li>`).join('')}</ul>` : ''}`;
    const f = box.querySelector('.compras-cfg');
    if (f && diretor) {
      f.onsubmit = async (e) => { e.preventDefault(); await api('/compras/config', { method: 'PUT', body: { ativo: f.ativo.checked, michele: f.michele.value, aprovadores: f.aprovadores.value, horarios: f.horarios.value } }); this.app.toast('Compras salvas.'); this.renderCompras(); };
      const bv = f.querySelector('[data-verificar]');
      if (bv) bv.onclick = async () => { bv.disabled = true; try { const r = await api('/compras/verificar', { method: 'POST', body: {} }); this.app.toast(r.compra ? `Pedido #C${r.compra} enviado ao grupo para aprovação.` : (r.pulado || 'Nada para repor agora.')); } catch (e) { this.app.toast(e.message); } this.renderCompras(); };
    }
  }

  async renderWhatsApp() {
    const box = this.corpo.querySelector('#wpp-box');
    if (!box) return;
    let w;
    try { w = await api('/whatsapp'); } catch (e) { box.querySelector('.meta').textContent = e.message; return; }
    const diretor = this.estado.usuario.papel === 'diretor';
    const rot = { conectado: ['conectado', 'Conectado'], aguardando_qr: ['testando', 'Leia o QR code'], conectando: ['testando', 'Conectando…'], reconectando: ['testando', 'Reconectando…'], desconectado: ['desconectado', 'Desconectado'] }[w.status] || ['desconectado', w.status];
    const c = w.config;
    let corpo = `<header><b>💬 WhatsApp · relatório de vendas no grupo</b><span class="st st-${rot[0]}">${rot[1]}</span></header>
      <p class="meta">A Sede manda no grupo uma <b>imagem</b> com vendas, lucro líquido, margem, itens vendidos, mais vendidos e a meta do mês. De manhã vem também o dia anterior fechado. Ao conectar, o grupo "Mercado Livre" é escolhido sozinho.</p>`;
    if (w.status === 'conectado') {
      corpo += `<p>Número conectado: <b>${esc(w.nome || '')} ${w.numero ? `+${esc(w.numero)}` : ''}</b></p>
        <form class="wpp-form">
          <label>Grupo<select name="grupo" ${diretor ? '' : 'disabled'}><option value="">${c.grupo_id ? esc(c.grupo_nome || c.grupo_id) : 'Carregando grupos…'}</option></select></label>
          <label>Horários (separados por vírgula)<input name="horarios" value="${esc(c.horarios.join(', '))}" ${diretor ? '' : 'disabled'}/></label>
          <label class="check"><input type="checkbox" name="ativo" ${c.ativo ? 'checked' : ''} ${diretor ? '' : 'disabled'}/> Enviar automaticamente todos os dias</label>
          <label class="check"><input type="checkbox" name="aviso_venda" ${c.aviso_venda ? 'checked' : ''} ${diretor ? '' : 'disabled'}/> Avisar cada <b>nova venda</b> no grupo (imagem por pedido pago)</label>
          <label class="check"><input type="checkbox" name="despachos" ${c.despachos ? 'checked' : ''} ${diretor ? '' : 'disabled'}/> Enviar os <b>despachos do dia</b> às ${esc(c.despachos_horario || '07:00')} (pendentes, prazo e faltas no estoque)</label>
          ${diretor ? '<button class="btn laranja">Salvar</button>' : ''}
          <button type="button" class="btn" data-wpp="previa">Ver prévia</button>
          <button type="button" class="btn" data-wpp="previa-venda">Prévia do aviso de venda</button>
          <button type="button" class="btn" data-wpp="previa-despachos">Prévia dos despachos do dia</button>
          <button type="button" class="btn" data-wpp="enviar">Enviar agora no grupo</button>
          ${diretor ? '<button type="button" class="btn" data-wpp="sair">Desconectar número</button>' : ''}
        </form>
        <div class="wpp-previa" hidden></div>`;
    } else if (w.status === 'aguardando_qr' && w.qr) {
      corpo += `<ol class="meta"><li>No celular do número que vai mandar o relatório (ele precisa estar no grupo), abra o WhatsApp.</li>
        <li>Toque em ⋮ (ou Configurações) → <b>Aparelhos conectados</b> → <b>Conectar aparelho</b>.</li><li>Aponte a câmera para o código abaixo.</li></ol>
        ${w.releitura ? '<p><b>O WhatsApp pediu para escanear de novo:</b> leia este novo código agora.</p>' : ''}<img class="wpp-qr" src="${w.qr}" alt="QR code do WhatsApp"/><p class="meta">O código muda a cada ~20 segundos; esta tela atualiza sozinha.</p>
        ${w.codigo ? `<p>Ou, no celular, toque em <b>Conectar com número de telefone</b> e digite: <b class="wpp-codigo">${esc(w.codigo.match(/.{1,4}/g).join('-'))}</b></p>`
          : `<form class="wpp-tel"><label>Prefere conectar por código? Número do WhatsApp (com DDD)<input name="tel" placeholder="47 99999-9999" inputmode="tel"/></label><button class="btn">Gerar código</button></form>`}
        ${w.erro ? `<p class="neg">${esc(w.erro)}</p>` : ''}`;
    } else {
      corpo += `${w.erro ? `<p class="neg">${esc(w.erro)}</p>` : ''}
        <p class="meta">Conecte um número de vocês que esteja no grupo (como "aparelho conectado", igual ao WhatsApp Web). O celular continua funcionando normal.</p>
        ${diretor ? '<button class="btn laranja" data-wpp="conectar">Conectar WhatsApp (gerar QR code)</button>' : '<p class="meta">Só a Diretoria conecta o WhatsApp.</p>'}`;
    }
    if (w.envios?.length) corpo += `<p class="meta">Últimos envios: ${w.envios.map((e) => `${e.ok ? '✅' : '❌'} ${dataHora(e.criado_em)}${e.ok ? '' : ` (${esc((e.erro || '').slice(0, 60))})`}`).join(' · ')}</p>`;
    box.innerHTML = corpo;
    clearTimeout(this._wppTimer);
    if (['aguardando_qr', 'conectando', 'reconectando'].includes(w.status)) this._wppTimer = setTimeout(() => { if (document.body.contains(box)) this.renderWhatsApp(); }, 4000);
    const ft = box.querySelector('.wpp-tel');
    if (ft) {
      ft.onsubmit = async (e) => {
        e.preventDefault(); clearTimeout(this._wppTimer);
        try { await api('/whatsapp/conectar', { method: 'POST', body: { telefone: ft.tel.value } }); } catch (err) { this.app.toast(err.message, 'erro'); }
        this.renderWhatsApp();
      };
      ft.tel.onfocus = () => clearTimeout(this._wppTimer);
    }
    const f = box.querySelector('.wpp-form');
    if (f) {
      api('/whatsapp/grupos').then((gs) => {
        const sel = f.querySelector('select[name=grupo]');
        sel.innerHTML = `<option value="">— escolha o grupo —</option>${gs.map((g) => `<option value="${esc(g.id)}" ${g.id === c.grupo_id || (!c.grupo_id && g.nome.trim().toLowerCase() === 'mercado livre') ? 'selected' : ''}>${esc(g.nome)} (${g.participantes})</option>`).join('')}`;
      }).catch((e) => this.app.toast(e.message, 'erro'));
      f.onsubmit = async (e) => {
        e.preventDefault();
        const sel = f.querySelector('select[name=grupo]');
        const corpoReq = { horarios: f.horarios.value, ativo: f.ativo.checked, aviso_venda: f.aviso_venda.checked, despachos: f.despachos.checked };
        if (sel.value) Object.assign(corpoReq, { grupo_id: sel.value, grupo_nome: sel.selectedOptions[0].textContent.replace(/ \(\d+\)$/, '') });
        try {
          const r = await api('/whatsapp/config', { method: 'PUT', body: corpoReq });
          this.app.toast(r.config.ativo ? `Pronto! Relatório no grupo ${r.config.grupo_nome} às ${r.config.horarios.join(', ')}.` : 'Salvo (envio automático desligado).');
        } catch (err) { this.app.toast(err.message, 'erro'); }
        this.renderWhatsApp();
      };
    }
    box.querySelectorAll('[data-wpp]').forEach((b) => {
      b.onclick = async () => {
        const acao = b.dataset.wpp; const txt = b.textContent; b.disabled = true;
        try {
          if (acao === 'conectar') { b.textContent = 'Gerando QR…'; await api('/whatsapp/conectar', { method: 'POST' }); }
          if (acao === 'sair') { if (!confirm('Desconectar o número da Sede? O relatório automático para até conectar de novo.')) { b.disabled = false; return; } await api('/whatsapp/desconectar', { method: 'POST' }); }
          if (acao === 'previa') { const pre = box.querySelector('.wpp-previa'); pre.innerHTML = `<img src="/api/relatorio-vendas/imagem.png?t=${Date.now()}" alt="Prévia do relatório"/>`; pre.hidden = false; b.disabled = false; return; }
          if (acao === 'previa-despachos') { const pre = box.querySelector('.wpp-previa'); pre.innerHTML = `<img src="/api/despachos-dia/imagem.png?t=${Date.now()}" alt="Prévia dos despachos do dia"/>`; pre.hidden = false; b.disabled = false; return; }
          if (acao === 'previa-venda') { const pre = box.querySelector('.wpp-previa'); pre.innerHTML = `<img src="/api/aviso-venda/previa.png?t=${Date.now()}" alt="Prévia do aviso de venda"/>`; pre.hidden = false; b.disabled = false; return; }
          if (acao === 'enviar') { b.textContent = 'Enviando…'; await api('/whatsapp/enviar-agora', { method: 'POST' }); this.app.toast('Relatório enviado no grupo.'); }
        } catch (err) { this.app.toast(err.message, 'erro'); b.textContent = txt; b.disabled = false; return; }
        this.renderWhatsApp();
      };
    });
  }

  // ---------------- Regras ----------------
  async renderRegras() {
    this.titulo.innerHTML = 'Regras da operação';
    const cfg = await api('/config');
    const diretor = this.estado.usuario.papel === 'diretor';
    const campos = [
      ['margem_minima_pct', 'Margem líquida mínima (%)', 'number'], ['embalagem_por_despacho', 'Embalagem por despacho (R$)', 'number'], ['imposto_pct', 'Imposto (%)', 'number'],
      ['cobertura_max_dias', 'Cobertura máx. de estoque (dias)', 'number'], ['meta_mensal', 'Meta de faturamento mensal (R$)', 'number'],
      ['ml_conta_principal', 'Conta ML principal', 'text'], ['ml_tipo_anuncio_padrao', 'Tipo de anúncio padrão (gold_special = Clássico, gold_pro = Premium)', 'text'],
      ['ml_logistica', 'Logística (propria, flex, full)', 'text'], ['radar_markup_pct', 'Site: markup sobre custo Müller (%)', 'number'],
      ['radar_estoque_padrao', 'Site: estoque padrão', 'number'], ['radar_desconto_caixa_pct', 'Site: desconto caixa fechada (%)', 'number'],
      ['muller_forma_pagamento', 'Müller: nome da tabela de preço', 'text'], ['intervalo_agentes_horas', 'Ciclo autônomo dos agentes (horas)', 'number'],
      ['modelo_chat', 'Modelo IA do chat', 'text'], ['modelo_autonomo', 'Modelo IA dos ciclos', 'text'],
    ];
    this.corpo.innerHTML = `${diretor ? '' : '<div class="aviso">Só o Diretor altera regras.</div>'}<form class="regras">${campos.map(([k, rot, t]) => `<label>${rot}<input name="${k}" type="${t}" step="any" value="${esc(cfg[k])}" ${diretor ? '' : 'disabled'}/></label>`).join('')}
      <label>Site: marcas fora do site (separadas por vírgula)<input name="radar_marcas_excluidas" value="${esc((cfg.radar_marcas_excluidas || []).join(', '))}" ${diretor ? '' : 'disabled'}/></label>
      <label class="check"><input type="checkbox" name="agentes_autonomos" ${cfg.agentes_autonomos ? 'checked' : ''} ${diretor ? '' : 'disabled'}/> Agentes trabalham sozinhos (ciclos automáticos)</label>
      ${diretor ? '<button class="btn laranja">Salvar regras</button>' : ''}</form>`;
    const f = this.corpo.querySelector('form');
    f.onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(f); const out = {};
      for (const [k, , t] of campos) { const v = fd.get(k); out[k] = t === 'number' ? Number(v) : v; }
      out.radar_marcas_excluidas = String(fd.get('radar_marcas_excluidas') || '').split(',').map((s) => s.trim()).filter(Boolean);
      out.agentes_autonomos = !!fd.get('agentes_autonomos');
      try { await api('/config', { method: 'PUT', body: out }); this.app.toast('Regras salvas — os agentes já usam as novas.'); }
      catch (err) { this.app.toast(err.message, 'erro'); }
    };
  }

  // ---------------- Agente ----------------
  renderAgente() {
    const a = this.agente(this.opts.chave);
    if (!a) return;
    this.titulo.innerHTML = `${this.avatar(a.chave, 30)} ${esc(a.nome)} <small>${esc(a.cargo)}</small>`;
    const evs = this.estado.eventos.filter((e) => e.agente === a.chave).slice(0, 8);
    const props = this.estado.propostas.filter((p) => p.agente === a.chave).slice(0, 5);
    const stx = { trabalhando: 'Trabalhando', executando: 'Executando', reuniao: 'Em reunião', levando_proposta: 'Levando proposta', conversando: 'Conversando', alerta: 'Alerta', ocioso: 'Disponível' }[a.status] || 'Disponível';
    this.corpo.innerHTML = `<div class="agente-cab" style="--c:${a.cor}"><div class="st-ag st-${a.status || 'ocioso'}">${stx}</div><p>${esc(a.atividade || a.resumo)}</p>
        <small>Último ciclo: ${a.ultimo_ciclo ? dataHora(a.ultimo_ciclo) : 'ainda não rodou'}</small></div>
      <div class="botoes"><button class="btn laranja" data-a="chat">💬 Conversar</button><button class="btn" data-a="ciclo">▶ Trabalhar agora</button><button class="btn" data-a="ensinar">🧠 Ensinar</button></div>
      <h3 class="sec">O que ${esc(a.nome)} faz</h3><ul class="resp">${a.responsabilidades.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>
      ${props.length ? `<h3 class="sec">Propostas recentes</h3>${props.map((p) => `<div class="mini-prop status-${p.status}"><b>${esc(p.titulo)}</b><small>${STATUS[p.status] || p.status} · ${tempoRelativo(p.criado_em)}</small></div>`).join('')}` : ''}
      ${evs.length ? `<h3 class="sec">Atividade</h3><div class="eventos">${evs.map((e) => `<div class="ev"><small>${hora(e.criado_em)}</small> ${esc(e.titulo)}</div>`).join('')}</div>` : ''}`;
    this.corpo.querySelector('[data-a=chat]').onclick = () => this.abrir('chat', { canal: a.chave });
    this.corpo.querySelector('[data-a=ensinar]').onclick = () => this.abrir('ensinar', { agente: a.chave });
    this.corpo.querySelector('[data-a=ciclo]').onclick = async () => {
      try { await api(`/agentes/${a.chave}/ciclo`, { method: 'POST', body: {} }); this.app.toast(`${a.nome} começou a trabalhar.`); }
      catch (e) { this.app.toast(e.message, 'erro'); }
    };
  }

  // ---------------- Notas fiscais / contabilidade ----------------
  async renderNotas() {
    const nfes = this.estado.nfes || []; const f = this.estado.fiscal;
    if (this.opts?.id) return this.renderNota(this.opts.id);
    const ag = nfes.filter((n) => n.status === 'aguardando');
    this.titulo.innerHTML = `Notas & Contabilidade ${ag.length ? `<span class="pill">${ag.length} para autorizar</span>` : ''}`;
    const linhaNf = (n) => `<button class="nf-linha status-${n.status}" data-id="${n.id}"><span><b>NF ${esc(n.numero)} · ${esc(n.emitente_nome || '')}</b>
      <small>${dataHora(n.emissao)} · ${(n.itens || []).length} itens · ${n.analise ? '🧾 analisada' : 'aguardando análise'}${n.decidido_por ? ` · ${n.status === 'autorizada' ? 'autorizada' : 'recusada'} por ${esc(n.decidido_por)}` : ''}</small></span><b data-v>${brl(n.valor_total)}</b></button>`;
    this.corpo.innerHTML = `
      <h3 class="sec">Aguardando autorização de entrada</h3>
      ${ag.length ? ag.map(linhaNf).join('') : '<div class="vazio">Nenhuma NF esperando. As NFs chegam sozinhas pelo e-mail conectado.</div>'}
      ${nfes.filter((n) => n.status !== 'aguardando').length ? `<h3 class="sec">Decididas recentemente</h3>${nfes.filter((n) => n.status !== 'aguardando').map(linhaNf).join('')}` : ''}
      <h3 class="sec">Boletos e vencimentos</h3>
      ${(f?.duplicatas_a_vencer || []).length ? `<table class="tab" data-v><tr><th>Vence</th><th>NF / fornecedor</th><th>Valor</th></tr>${f.duplicatas_a_vencer.map((d) => `<tr><td>${new Date(d.vencimento + 'T12:00').toLocaleDateString('pt-BR')}</td><td>${esc(d.numero)} · ${esc(String(d.emitente_nome || '').slice(0, 24))}</td><td>${brl(d.valor)}</td></tr>`).join('')}</table>` : '<p class="meta">Sem boletos de NF a vencer.</p>'}
      <p class="meta">🔒 A Sede lê do e-mail só as mensagens com XML de nota fiscal de fornecedor. Nenhum outro e-mail é aberto ou guardado.</p>
      <div class="botoes"><button class="btn" data-a="chat">💬 Falar com a Contabilidade</button><button class="btn" data-a="ciclo">▶ Pedir revisão fiscal agora</button></div>`;
    this.corpo.querySelectorAll('.nf-linha').forEach((b) => { b.onclick = () => this.abrir('notas', { id: Number(b.dataset.id) }); });
    this.corpo.querySelector('[data-a=chat]').onclick = () => this.abrir('chat', { canal: 'contabilidade' });
    this.corpo.querySelector('[data-a=ciclo]').onclick = async () => { await api('/agentes/contabilidade/ciclo', { method: 'POST', body: {} }); this.app.toast('A Contabilidade começou a revisão.'); };
  }

  async renderNota(id) {
    const n = await api(`/nfes/${id}`);
    const imp = n.impostos || {};
    this.titulo.innerHTML = `<a href="#" class="voltar">←</a> NF ${esc(n.numero)} <small>${esc(n.emitente_nome || '')}</small>`;
    this.titulo.querySelector('.voltar').onclick = (e) => { e.preventDefault(); this.abrir('notas'); };
    this.corpo.innerHTML = `
      <div class="nf-cab" data-v><div class="grande">${brl(n.valor_total)}</div>
        <small>Série ${esc(n.serie || '')} · emitida ${dataHora(n.emissao)} · ${esc(n.natureza || '')}</small>
        <small>${esc(n.emitente_nome || '')} · CNPJ ${esc(n.emitente_cnpj || '')} · ${esc(n.emitente_uf || '')} → ${esc(n.destinatario_nome || '')} (${esc(n.destinatario_uf || '')})</small>
        <small>Chave ${esc(n.chave || '—')}</small></div>
      ${n.status === 'aguardando' ? `<div class="acoes"><input class="obs" placeholder="Observação (opcional — ex.: faltou 1 caixa)"/>
        <button class="btn verde" data-d="1">Autorizar entrada no estoque</button><button class="btn vermelho" data-d="0">Recusar</button></div>`
        : `<div class="status-linha">${n.status === 'autorizada' ? '✅ Entrada autorizada' : '⛔ Recusada'} ${n.decidido_em ? `em ${dataHora(n.decidido_em)}` : ''} ${n.observacao ? `— “${esc(n.observacao)}”` : ''}</div>`}
      <h3 class="sec">Análise da Contabilidade</h3>
      ${n.analise ? `<article class="relatorio" data-v>${md(n.analise)}</article>` : `<div class="aviso">Ainda sem análise. <button class="btn mini" data-a="analisar">Pedir análise agora</button></div>`}
      <h3 class="sec">Impostos destacados</h3>
      <table class="sim" data-v><tr><td>ICMS</td><td>${brl(imp.icms)}</td><td>ICMS-ST</td><td>${brl(imp.icms_st)}</td></tr>
        <tr><td>IPI</td><td>${brl(imp.ipi)}</td><td>FCP-ST</td><td>${brl(imp.fcp_st)}</td></tr>
        <tr><td>PIS</td><td>${brl(imp.pis)}</td><td>COFINS</td><td>${brl(imp.cofins)}</td></tr>
        <tr><td>Frete</td><td>${brl(imp.frete)}</td><td>Desconto</td><td>${brl(imp.desconto)}</td></tr>
        ${imp.ibs || imp.cbs ? `<tr><td>IBS (teste)</td><td>${brl(imp.ibs)}</td><td>CBS (teste)</td><td>${brl(imp.cbs)}</td></tr>` : ''}
        <tr class="tot"><td>Tributos aprox.</td><td colspan="3">${brl(imp.tributos_aprox)}</td></tr></table>
      <h3 class="sec">Boletos / duplicatas</h3>
      ${(n.duplicatas || []).length ? `<table class="tab" data-v>${n.duplicatas.map((d) => `<tr><td>${esc(d.numero || '')}</td><td>${new Date(d.vencimento + 'T12:00').toLocaleDateString('pt-BR')}</td><td>${brl(d.valor)}</td></tr>`).join('')}</table>` : '<p class="meta">Sem duplicatas (à vista ou fora da nota).</p>'}
      <h3 class="sec">Itens (${(n.itens || []).length})</h3>
      <table class="tab" data-v><tr><th>Produto</th><th>Qtd</th><th>Unit.</th><th>Total</th></tr>
        ${(n.itens || []).map((i) => `<tr><td>${esc(i.descricao)}<br/><small>NCM ${esc(i.ncm || '')} · CFOP ${esc(i.cfop || '')} · ${i.icms?.csosn ? `CSOSN ${esc(i.icms.csosn)}` : `CST ${esc(i.icms?.cst || '')}`}${i.icms?.st_valor ? ` · ST ${brl(i.icms.st_valor)}` : ''}${i.ean ? ` · EAN ${esc(i.ean)}` : ''}</small></td><td>${i.quantidade} ${esc(i.unidade || '')}</td><td>${brl(i.valor_unitario)}</td><td>${brl(i.valor_total)}</td></tr>`).join('')}</table>
      ${n.info_adicional ? `<h3 class="sec">Informações adicionais</h3><p class="meta">${esc(n.info_adicional)}</p>` : ''}
      <div class="botoes"><a class="btn" href="/api/nfes/${n.id}/xml">⬇ XML da nota</a><button class="btn" data-a="chat">💬 Perguntar à Contabilidade</button></div>`;
    this.corpo.querySelectorAll('[data-d]').forEach((b) => {
      b.onclick = async () => {
        b.disabled = true;
        try {
          const r = await api(`/nfes/${id}/decidir`, { method: 'POST', body: { aprovar: b.dataset.d === '1', observacao: this.corpo.querySelector('.obs')?.value } });
          this.app.toast(b.dataset.d === '1' ? `Entrada autorizada${r.entrada?.length ? `: ${r.entrada.join(', ')}` : ''}.` : 'NF recusada.');
          await this.app.recarregar(); this.renderNota(id);
        } catch (e) { this.app.toast(e.message, 'erro'); b.disabled = false; }
      };
    });
    this.corpo.querySelector('[data-a=analisar]')?.addEventListener('click', async () => { await api(`/nfes/${id}/analisar`, { method: 'POST' }); this.app.toast('A Contabilidade está analisando a nota.'); });
    this.corpo.querySelector('[data-a=chat]').onclick = () => this.abrir('chat', { canal: 'contabilidade' });
  }

  // ---------------- Estoque ----------------
  async renderEstoque() {
    const e = await api('/estoque');
    const totalEstoque = e.produtos.reduce((t, p) => t + (Number(p.valor) || 0), 0);
    this.titulo.innerHTML = `Estoque do depósito <span class="pill">${brl(totalEstoque)}</span>`;
    const neg = await api('/precos-negociados').catch(() => []);
    this.corpo.innerHTML = `
      <div class="estoque-cards">${e.produtos.map((p) => `<div class="est-card" style="--c:${p.cor || '#22c55e'}">
        <img src="/api/img?u=${encodeURIComponent(p.imagem || '')}" onerror="this.style.visibility='hidden'"/>
        <div data-v><b>${esc(p.nome)}</b><div class="grande">${p.saldo.toLocaleString('pt-BR')} <small>un</small></div>
          <small>${p.caixas != null ? `${p.caixas} cx${p.displays ? ` + ${p.displays} displays` : ''}${p.avulsas ? ` + ${p.avulsas} un` : ''} · ` : ''}custo ${brl(p.custo_unit)}/un · ${brl(p.valor)} parado</small>
          <small>Saiu ${p.vendidos_7d} un em 7 dias (${p.media_dia}/dia)${p.dias_cobertura != null ? ` · cobre ${p.dias_cobertura} dias` : ''}</small></div></div>`).join('') || '<div class="vazio">Sem produtos no estoque.</div>'}</div>
      <form class="ajuste"><select name="produto_id">${e.produtos.map((p) => `<option value="${p.id}">${esc(p.nome)}</option>`).join('')}</select>
        <input name="quantidade" type="number" placeholder="+/− unidades"/><input name="motivo" placeholder="motivo (ex.: contagem, avaria)"/><button class="btn">Ajustar</button></form>
      <p class="meta">A baixa é automática a cada venda do ML e do Radar (pelo título do anúncio e as unidades do anúncio) e a entrada é automática quando vocês autorizam uma NF.</p>
      <h3 class="sec">Movimentos</h3>
      <div class="movs">${e.movimentos.map((m) => `<div class="mov ${m.quantidade > 0 ? 'ent' : 'sai'}"><b data-v>${m.quantidade > 0 ? '+' : ''}${m.quantidade}</b><span>${esc(m.produto)}<small>${esc(m.descricao || '')} · ${dataHora(m.criado_em)}</small></span></div>`).join('')}</div>
      <h3 class="sec">Preços negociados (WhatsApp)</h3>
      <form class="negociado2"><input name="descricao" placeholder="produto (ex.: Kinder Bueno White 39g)"/><input name="preco_unitario" type="number" step="0.0001" placeholder="R$/un"/><input name="validade" type="date"/><button class="btn">Registrar</button></form>
      <div class="movs">${neg.map((n) => `<div class="mov"><b data-v>${brl(n.preco_unitario)}</b><span>${esc(n.descricao)}<small>${esc(n.autor || '')} · ${dataHora(n.criado_em)}${n.validade ? ` · até ${new Date(n.validade).toLocaleDateString('pt-BR')}` : ''}${n.observacao ? ` · ${esc(n.observacao)}` : ''}</small></span><button class="x" data-del="${n.id}">✕</button></div>`).join('') || '<p class="meta">Nenhum ainda. Dá pra registrar aqui, no produto da Müller ou só falando no chat: “fechei Kinder Bueno a 5,10 no whats”.</p>'}</div>`;
    const fa = this.corpo.querySelector('.ajuste');
    fa.onsubmit = async (ev) => { ev.preventDefault(); try { await api('/estoque/ajuste', { method: 'POST', body: Object.fromEntries(new FormData(fa)) }); this.app.toast('Estoque ajustado.'); await this.app.recarregar(); this.renderEstoque(); } catch (err) { this.app.toast(err.message, 'erro'); } };
    const fn = this.corpo.querySelector('.negociado2');
    fn.onsubmit = async (ev) => { ev.preventDefault(); const fd = Object.fromEntries(new FormData(fn)); try { await api('/precos-negociados', { method: 'POST', body: { ...fd, preco_unitario: Number(String(fd.preco_unitario).replace(',', '.')) } }); this.app.toast('Preço negociado registrado.'); this.renderEstoque(); } catch (err) { this.app.toast(err.message, 'erro'); } };
    this.corpo.querySelectorAll('[data-del]').forEach((b) => { b.onclick = async () => { await api(`/precos-negociados/${b.dataset.del}`, { method: 'DELETE' }); this.renderEstoque(); }; });
  }

  // ---------------- Pedidos ----------------
  renderPedidos() {
    const filtro = this.filtroVendas || 'pendente';
    const FILTROS = [['pendente', '📦 Pendentes'], ['atrasada', '⏰ Atrasadas'], ['transito', '🚚 Em trânsito'], ['finalizada', '✅ Finalizadas'], ['problema', '⚠️ Canceladas/devolução'], ['todas', 'Todas']];
    const FASE = { atrasada: ['Atrasada', '#ef4444'], pendente: ['Pendente', '#f59e0b'], despachada: ['Despachada', '#38bdf8'], em_transito: ['Em trânsito', '#60a5fa'], finalizada: ['Finalizada', '#22c55e'], nao_entregue: ['Não entregue', '#f97316'], cancelada: ['Cancelada', '#94a3b8'], aguardando_pagamento: ['Aguard. pagamento', '#a78bfa'], full: ['Full', '#facc15'] };
    const pendentes = this.estado.pedidos;
    const nAtras = pendentes.filter((p) => p.prazo_despacho && new Date(p.prazo_despacho) < new Date()).length;
    this.titulo.innerHTML = `Expedição <span class="pill">${pendentes.length} aguardando</span>${nAtras ? ` <span class="pill neg">${nAtras} atrasada${nAtras > 1 ? 's' : ''}</span>` : ''}`;
    const cardNicolle = `<div class="nicolle-card"><img class="foto" src="/api/rosto/nicolle?v=${this._fotoV || (this._fotoV = Date.now())}" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'avatar',textContent:'N',style:'--c:#ffe600;width:56px;height:56px'}))"/>
      <div><b>Auxiliar de Expedição</b><small>Nicolle · Embalagem</small><div class="botoes"><label class="btn mini">📷 Trocar foto do rosto<input type="file" accept="image/*" hidden data-foto/></label><button class="btn mini" data-remover>Remover foto</button></div></div></div>`;
    const chips = `<div class="chips-fase">${FILTROS.map(([k, t]) => `<button class="chip ${k === filtro ? 'ativo' : ''}" data-f="${k}">${t}${this._contFases && this._contFases[k] != null ? ` <b>${this._contFases[k]}</b>` : k === 'pendente' ? ` <b>${pendentes.length}</b>` : k === 'atrasada' && nAtras ? ` <b>${nAtras}</b>` : ''}</button>`).join('')}</div>
      ${filtro !== 'pendente' ? `<input class="busca-vendas" placeholder="Buscar nº do pedido, comprador ou produto" value="${esc(this._buscaVendas || '')}"/>` : ''}`;
    const SITUACAO = (s) => {
      const st = String(s || '');
      if (/buffered/.test(st)) return ['Etiqueta ainda não liberada pelo ML', '#a78bfa'];
      if (/invoice_pending/.test(st)) return ['Aguardando nota fiscal', '#fb923c'];
      if (/ready_to_print/.test(st)) return ['Pronta — imprimir etiqueta', '#22c55e'];
      if (/printed/.test(st)) return ['Etiqueta impressa — levar à agência', '#38bdf8'];
      if (/handling|ready_to_ship/.test(st)) return ['Pronta para despachar', '#22c55e'];
      return null;
    };
    const card = (p) => {
      const fase = p.fase || (p.prazo_despacho && new Date(p.prazo_despacho) < new Date() ? 'atrasada' : 'pendente');
      const [ft, fc] = FASE[fase] || [fase, '#94a3b8'];
      const pz = prazoTexto(p.prazo_despacho);
      const aberto = ['pendente', 'atrasada'].includes(fase);
      return `<div class="pedido ${aberto ? `nivel-${pz.nivel}` : ''} fase-${fase}"><header><span class="canal-tag ${p.canal}">${p.canal === 'ml' ? 'ML' : p.canal === 'shopee' ? 'Shopee' : 'Radar'}</span><b>#${esc(p.numero)}</b>
        <span class="tag" style="--c:${fc}">${ft}</span>${aberto ? `<span class="prazo">${pz.txt}</span>` : ''}</header>
        ${aberto && SITUACAO(p.status_envio) ? `<div class="situacao-ml" style="--c:${SITUACAO(p.status_envio)[1]}">ML: ${SITUACAO(p.status_envio)[0]}</div>` : ''}
        <ul>${(p.itens || []).map((i) => `<li>${i.quantidade}× ${esc(i.titulo)}</li>`).join('')}</ul>
        ${aberto && p.canal !== 'radar' ? `<button class="btn mini" data-despachei="${esc(p.id)}">✅ Já despachei</button>` : ''}
        <small data-v>${brl(p.total)} · venda ${dataHora(p.emitido_em)}${p.despachado_em ? ` · despachada ${dataHora(p.despachado_em)}` : ''}${p.entregue_em ? ` · entregue ${dataHora(p.entregue_em)}` : ''} · ${esc(p.destino || '')} · ${esc(p.comprador || '')}</small></div>`;
    };
    const sync = this.estado.sync_ml_em;
    const barraSync = `<div class="barra-sync"><span>🔄 Mercado Livre lido ${sync ? tempoRelativo(sync) : '—'}${this.estado.sync_shopee_em ? ` · Shopee ${tempoRelativo(this.estado.sync_shopee_em)}` : ''} · atualiza sozinho a cada minuto</span><button class="btn mini" data-sync>Atualizar agora</button></div>`;
    const pintar = (lista, extra = '') => {
      const rolagem = this.corpo.scrollTop;
      this.corpo.innerHTML = cardNicolle + chips + extra + (lista.length ? lista.map(card).join('') : `<div class="vazio">${filtro === 'pendente' ? 'Nenhuma venda aguardando envio. 🎉' : filtro === 'atrasada' ? 'Nenhuma venda atrasada. 👏' : 'Nenhuma venda nessa fase nos últimos 30 dias.'}</div>`);
      this.corpo.scrollTop = rolagem;
      this.corpo.querySelector('[data-foto]').onchange = (e) => { const f = e.target.files[0]; if (f) this.recortarRosto(f); };
      this.corpo.querySelector('[data-remover]').onclick = async () => { await api('/rosto/nicolle', { method: 'DELETE' }); this._fotoV = Date.now(); this.app.nicolle?.carregarRosto(); this.app.toast('Foto removida.'); this.renderPedidos(); };
      this.corpo.querySelectorAll('[data-f]').forEach((b) => { b.onclick = () => { this.filtroVendas = b.dataset.f; this.renderPedidos(); }; });
      this.corpo.querySelectorAll('[data-despachei]').forEach((b) => { b.onclick = async () => {
        b.disabled = true; b.textContent = 'Marcando…';
        try { await api(`/pedidos/${encodeURIComponent(b.dataset.despachei)}/despachado`, { method: 'POST', body: {} }); this.app.toast('Marcada como despachada.'); this._contFases = null; await this.app.recarregar(); } catch (e) { this.app.toast(e.message); b.disabled = false; }
      }; });
      const bs = this.corpo.querySelector('[data-sync]');
      if (bs) bs.onclick = async () => { bs.disabled = true; bs.textContent = 'Lendo o ML…'; try { await api('/expedicao/atualizar', { method: 'POST', body: {} }); this._contFases = null; await this.app.recarregar(); this.app.toast('Expedição atualizada com o Mercado Livre.'); } catch (e) { this.app.toast(e.message); bs.disabled = false; bs.textContent = 'Atualizar agora'; } };
      const busca = this.corpo.querySelector('.busca-vendas');
      if (busca) busca.onchange = () => { this._buscaVendas = busca.value.trim(); this.renderPedidos(); };
    };
    if (filtro === 'pendente') {
      const ord = [...pendentes].sort((a, b) => new Date(b.emitido_em) - new Date(a.emitido_em));
      pintar(ord, barraSync);
      if (!this._contFases || Date.now() - (this._contFasesEm || 0) > 45000) this.carregarFases();
      return;
    }
    pintar([], '<div class="vazio">Carregando…</div>');
    const fase = filtro === 'problema' ? 'todas' : filtro;
    api(`/pedidos?fase=${fase}&dias=30${this._buscaVendas ? `&q=${encodeURIComponent(this._buscaVendas)}` : ''}`).then((r) => {
      this.guardarContagem(r.contagem);
      if (this.aba !== 'pedidos' || (this.filtroVendas || 'pendente') !== filtro) return;
      let lista = r.vendas;
      if (filtro === 'problema') lista = lista.filter((v) => ['cancelada', 'nao_entregue'].includes(v.fase));
      const tot = lista.reduce((a, v) => a + Number(v.total || 0), 0);
      lista = [...lista].sort((a, b) => new Date(b.emitido_em) - new Date(a.emitido_em));
      pintar(lista, barraSync + `<p class="meta">${lista.length} venda${lista.length === 1 ? '' : 's'} · ${brl(tot)} · últimos 30 dias</p>`);
    }).catch((e) => pintar([], `<div class="vazio neg">${esc(e.message)}</div>`));
  }

  guardarContagem(c) {
    const n = (k) => c[k]?.n || 0;
    this._contFasesEm = Date.now();
    this._contFases = { pendente: n('pendente') + n('atrasada'), atrasada: n('atrasada'), transito: n('despachada') + n('em_transito'), finalizada: n('finalizada'), problema: n('cancelada') + n('nao_entregue') };
  }

  carregarFases() {
    api('/pedidos?fase=atrasada&dias=30').then((r) => { this.guardarContagem(r.contagem); if (this.aba === 'pedidos' && (this.filtroVendas || 'pendente') === 'pendente') this.renderPedidos(); }).catch(() => {});
  }

  recortarRosto(arquivo) {
    const url = URL.createObjectURL(arquivo);
    const modal = document.createElement('div'); modal.className = 'ajuda';
    modal.innerHTML = `<div class="recorte"><h3>Enquadre o rosto no oval</h3>
      <div class="vp"><img src="${url}" draggable="false"/><i class="oval"></i></div>
      <label>Zoom<input type="range" min="0.2" max="4" step="0.01" value="1"/></label>
      <p class="meta">Arraste a foto para centralizar: testa no topo do oval e queixo embaixo.</p>
      <div class="botoes"><button class="btn laranja" data-ok>Usar esta foto</button><button class="btn" data-x>Cancelar</button></div></div>`;
    document.body.appendChild(modal);
    const vp = modal.querySelector('.vp'); const img = modal.querySelector('img'); const zoom = modal.querySelector('input');
    const V = 300; let x = 0; let y = 0; let z = 1; let base = 1;
    const aplicar = () => { img.style.transform = `translate(${x}px, ${y}px) scale(${base * z})`; };
    img.onload = () => { base = V / Math.min(img.naturalWidth, img.naturalHeight); x = (V - img.naturalWidth) / 2; y = (V - img.naturalHeight) / 2; img.style.transformOrigin = `${img.naturalWidth / 2}px ${img.naturalHeight / 2}px`; aplicar(); };
    let arr = null;
    vp.onpointerdown = (e) => { arr = { sx: e.clientX, sy: e.clientY, x, y }; vp.setPointerCapture(e.pointerId); };
    vp.onpointermove = (e) => { if (!arr) return; x = arr.x + e.clientX - arr.sx; y = arr.y + e.clientY - arr.sy; aplicar(); };
    vp.onpointerup = () => { arr = null; };
    zoom.oninput = () => { z = Number(zoom.value); aplicar(); };
    const fechar = () => { modal.remove(); URL.revokeObjectURL(url); };
    modal.querySelector('[data-x]').onclick = fechar;
    modal.querySelector('[data-ok]').onclick = async () => {
      const S = 512; const k = S / V;
      const c = document.createElement('canvas'); c.width = S; c.height = S; const g = c.getContext('2d');
      const esc2 = base * z; const w = img.naturalWidth; const h = img.naturalHeight;
      g.translate((x + w / 2) * k, (y + h / 2) * k); g.scale(esc2 * k, esc2 * k); g.drawImage(img, -w / 2, -h / 2);
      g.setTransform(1, 0, 0, 1, 0, 0);
      const m = document.createElement('canvas'); m.width = S; m.height = S; const mg = m.getContext('2d');
      mg.filter = 'blur(16px)'; mg.fillStyle = '#fff'; mg.beginPath(); mg.ellipse(S / 2, S / 2, S * 0.38, S * 0.46, 0, 0, Math.PI * 2); mg.fill();
      g.globalCompositeOperation = 'destination-in'; g.drawImage(m, 0, 0);
      try {
        await api('/rosto/nicolle', { method: 'PUT', body: { imagem: c.toDataURL('image/png') } });
        this.app.nicolle?.carregarRosto(); this.app.toast('Rosto da Auxiliar de Expedição atualizado!'); fechar(); this.renderPedidos();
      } catch (err) { this.app.toast(err.message, 'erro'); }
    };
  }

  // ---------------- Reuniões (conversas entre agentes) ----------------
  async renderConversas() {
    this.titulo.innerHTML = 'Reuniões da equipe <span class="pill">carregando…</span>';
    let r;
    try { r = await api('/conversas?limite=25'); } catch (e) { this.corpo.innerHTML = `<div class="vazio neg">${esc(e.message)}</div>`; return; }
    if (this.aba !== 'conversas') return;
    this._conversas = r.conversas; this._ctl = r.controle || {};
    const diretor = this.estado.usuario.papel === 'diretor';
    const vivo = r.conversas.find((c) => c.status === 'ao_vivo');
    this.titulo.innerHTML = `Reuniões da equipe ${vivo ? '<span class="pill vivo">● ao vivo</span>' : `<span class="pill">${r.conversas.length}</span>`}`;
    const nome = (k) => this.agente(k)?.nome || k;
    const fala = (f) => `<div class="reun-fala">${this.avatar(f.agente, 28)}<div><b style="color:${this.agente(f.agente)?.cor || '#fff'}">${esc(nome(f.agente))}</b> <small>${hora(f.em)}</small><p>${esc(f.texto)}</p></div></div>`;
    const ideias = (c) => (c.ideias || []).length ? `<ul class="reun-ideias">${c.ideias.map((i) => `<li>${i.importante ? '💡' : '•'} <b>${esc(i.titulo)}</b> — ${esc(i.descricao || '')}${i.proposta_id ? ' <span class="tag" style="--c:#a78bfa">enviada para Aprovações</span>' : ''}</li>`).join('')}</ul>` : '';
    const card = (c) => `<div class="reun-card ${c.status}" data-id="${c.id}">
      <div class="reun-topo"><div class="rostos">${c.participantes.map((k) => this.avatar(k, 26)).join('')}</div>
        <div class="reun-tit"><b>${esc(c.titulo || c.tema)}</b><small>${c.status === 'ao_vivo' ? '● acontecendo agora' : dataHora(c.criado_em)} · ${c.participantes.map(nome).join(', ')}</small></div></div>
      ${c.resumo ? `<div class="reun-ata">${esc(c.resumo)}</div>` : '<p class="meta">Sem resumo (reunião interrompida ou ainda em andamento).</p>'}
      ${ideias(c)}
      <button class="reun-ler reun-ler-peq">Ver a conversa completa (${(c.falas || []).length} falas)</button>
      <div class="reun-corpo" hidden>${(c.falas || []).map(fala).join('') || '<p class="meta">Sem falas registradas.</p>'}</div>
    </div>`;
    const ctl = r.controle || {};
    const barra = vivo ? `<div class="reun-ao-vivo">
        <div class="reun-live-tit">● <b>${esc(vivo.titulo || vivo.tema)}</b></div>
        <div class="reun-live-falas">${(vivo.falas || []).slice(-3).map(fala).join('') || '<p class="meta">A equipe está chegando à sala…</p>'}</div>
        ${diretor ? `<div class="reun-ctl">
          <button data-ac="${ctl.pausada ? 'retomar' : 'pausar'}">${ctl.pausada ? '▶ Continuar' : '⏸ Pausar'}</button>
          <button data-ac="proxima">⏭ Próxima fala</button>
          <button data-ac="${ctl.manual ? 'auto' : 'manual'}" class="${ctl.manual ? 'on' : ''}">${ctl.manual ? '▶ Voltar ao automático' : '👆 Passo a passo'}</button>
          <button data-ac="parar" class="perigo">⏹ Encerrar</button></div>` : ''}
        ${ctl.pausada ? '<p class="meta">⏸ Reunião pausada — nada avança até você continuar.</p>' : ctl.manual ? '<p class="meta">👆 Passo a passo: a próxima fala só vem quando você tocar em “Próxima fala”.</p>' : ''}
      </div>` : '';
    this.corpo.innerHTML = `${barra}
      <div class="puxar-reuniao"><select>${Object.entries(r.temas).map(([k, t]) => `<option value="${k}">${esc(t)}</option>`).join('')}</select>
        <button class="btn laranja" ${vivo ? 'disabled' : ''}>${vivo ? 'Reunião em andamento' : '🗣️ Puxar reunião agora'}</button></div>
      <label class="check reun-auto"><input type="checkbox" ${r.automaticas ? 'checked' : ''} ${diretor ? '' : 'disabled'}/> Reuniões automáticas a cada hora (7h–23h)</label>
      <p class="meta">${r.automaticas ? 'A equipe se reúne sozinha para achar formas de vender mais, aumentar a margem e evitar riscos jurídicos. Só ideias importantes chegam em Aprovações.' : 'Reuniões automáticas desligadas. A equipe só se reúne quando você puxar.'}</p>
      ${r.conversas.length ? r.conversas.map(card).join('') : '<div class="vazio">Nenhuma reunião ainda. Puxe a primeira acima.</div>'}`;
    this.corpo.querySelectorAll('.reun-ler').forEach((b) => {
      b.onclick = () => { const c = b.nextElementSibling; c.hidden = !c.hidden; b.textContent = c.hidden ? b.textContent.replace('Esconder', 'Ver') : b.textContent.replace('Ver', 'Esconder'); };
    });
    this.corpo.querySelectorAll('.reun-ctl button').forEach((b) => {
      b.onclick = async () => {
        try { await api('/conversas/controle', { method: 'POST', body: { acao: b.dataset.ac } }); } catch (err) { this.app.toast(err.message, 'erro'); }
      };
    });
    const chk = this.corpo.querySelector('.reun-auto input');
    chk.onchange = async () => {
      try { await api('/config', { method: 'PUT', body: { conversas_ativas: chk.checked } }); this.app.toast(chk.checked ? 'Reuniões automáticas ligadas' : 'Reuniões automáticas desligadas'); this.renderConversas(); }
      catch (err) { chk.checked = !chk.checked; this.app.toast(err.message, 'erro'); }
    };
    const btn = this.corpo.querySelector('.puxar-reuniao button');
    btn.onclick = async () => {
      btn.disabled = true;
      try { await api('/conversas', { method: 'POST', body: { tema: this.corpo.querySelector('.puxar-reuniao select').value } }); this.app.toast('Chamando a equipe para a sala de reunião…'); setTimeout(() => this.aba === 'conversas' && this.renderConversas(), 1500); }
      catch (e) { btn.disabled = false; this.app.toast(e.message, 'erro'); }
    };
  }

  // fala ao vivo chegando pelo stream
  falaAoVivo(ev) {
    if (this.aba !== 'conversas') return;
    const box = this.corpo.querySelector('.reun-live-falas');
    if (!box) { this.renderConversas(); return; }
    box.querySelector('.meta')?.remove();
    box.insertAdjacentHTML('beforeend', `<div class="reun-fala nova">${this.avatar(ev.agente, 28)}<div><b style="color:${this.agente(ev.agente)?.cor || '#fff'}">${esc(this.agente(ev.agente)?.nome || ev.agente)}</b> <small>${hora(ev.criado_em)}</small><p>${esc(ev.texto)}</p></div></div>`);
    while (box.children.length > 3) box.firstElementChild.remove();
  }

  renderEventos() {
    this.titulo.innerHTML = 'Linha do tempo';
    this.corpo.innerHTML = `<div class="eventos grande">${this.estado.eventos.map((e) => `<div class="ev">${this.avatar(e.agente, 20)}<span>${esc(e.titulo)}<small>${dataHora(e.criado_em)}</small></span></div>`).join('')}</div>`;
  }
}
