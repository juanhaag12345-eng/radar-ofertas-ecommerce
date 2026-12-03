// Despachos do dia (7h no grupo): o que precisa sair hoje, até que horas, e o que falta no estoque.
import { many } from './db.js';
import { getConfig } from './core.js';
import { produtoDoTitulo, unidadesDoTitulo } from './estoque.js';

const TZ = 'America/Sao_Paulo';
const diaSP = (d) => new Date(d).toLocaleDateString('en-CA', { timeZone: TZ });
const horaSP = (d) => new Date(d).toLocaleTimeString('pt-BR', { timeZone: TZ, hour: '2-digit', minute: '2-digit' });
const dataBR = (d) => new Date(d).toLocaleDateString('pt-BR', { timeZone: TZ, day: '2-digit', month: '2-digit' });

export async function dadosDespachos(agora = new Date()) {
  const cfg = await getConfig();
  const nomes = cfg.aviso_venda_nomes_contas || {};
  const hoje = diaSP(agora);
  const peds = await many(`SELECT id, canal, conta, numero, itens, prazo_despacho, emitido_em, logistica FROM sede.pedidos
    WHERE aguardando_envio AND status='paid' ORDER BY prazo_despacho NULLS LAST, emitido_em`);
  const conta = (p) => (p.canal === 'shopee' ? 'Shopee' : p.canal === 'radar' ? 'Site' : nomes[p.conta] || p.conta);
  const lin = (p) => ({ numero: p.numero, conta: conta(p), prazo: p.prazo_despacho, prazo_txt: p.prazo_despacho ? (diaSP(p.prazo_despacho) === hoje ? `até ${horaSP(p.prazo_despacho)}` : `${dataBR(p.prazo_despacho)} ${horaSP(p.prazo_despacho)}`) : 'sem prazo',
    itens: (p.itens || []).map((i) => `${i.quantidade}× ${i.titulo}`) });
  const atrasadas = peds.filter((p) => p.prazo_despacho && new Date(p.prazo_despacho) < agora).map(lin);
  const hojeL = peds.filter((p) => p.prazo_despacho && new Date(p.prazo_despacho) >= agora && diaSP(p.prazo_despacho) === hoje).map(lin);
  const depois = peds.filter((p) => !p.prazo_despacho || diaSP(p.prazo_despacho) > hoje).map(lin);
  const limiteHoje = hojeL.length ? hojeL.map((p) => new Date(p.prazo)).sort((a, b) => a - b)[0] : null;

  // Estoque: o saldo já desconta as vendas pagas; saldo negativo = vendemos mais do que temos
  const produtos = await many(`SELECT p.*, coalesce(sum(m.quantidade),0)::int saldo FROM sede.estoque_produtos p
    LEFT JOIN sede.estoque_movimentos m ON m.produto_id=p.id WHERE p.ativo GROUP BY p.id`);
  const vinculos = new Map((await many('SELECT * FROM sede.estoque_vinculos')).map((v) => [v.chave, v]));
  const precisa = new Map(); const semControle = new Map();
  for (const p of peds) {
    for (const it of p.itens || []) {
      const chave = it.item_id || String(it.titulo || '').toLowerCase().trim();
      const v = vinculos.get(chave);
      if (v?.ignorar) continue;
      const prod = v?.produto_id ? produtos.find((x) => x.id === v.produto_id) : produtoDoTitulo(it.titulo, produtos);
      if (!prod) { const k = String(it.titulo || '').trim(); semControle.set(k, (semControle.get(k) || 0) + Number(it.quantidade || 1)); continue; }
      const un = (v?.unidades || unidadesDoTitulo(it.titulo, prod, it.tipo_venda)) * Number(it.quantidade || 1);
      precisa.set(prod.id, (precisa.get(prod.id) || 0) + un);
    }
  }
  const estoque = [...precisa.entries()].map(([id, un]) => {
    const p = produtos.find((x) => x.id === id);
    return { nome: p.nome, precisa: un, tem: p.saldo + un, falta: p.saldo < 0 ? -p.saldo : 0 };
  }).sort((a, b) => b.falta - a.falta);
  return {
    data_txt: new Date(agora).toLocaleDateString('pt-BR', { timeZone: TZ, weekday: 'long', day: '2-digit', month: '2-digit' }),
    atrasadas, hoje: hojeL, depois, total: peds.length, limite_hoje: limiteHoje ? horaSP(limiteHoje) : null,
    estoque, faltas: estoque.filter((e) => e.falta > 0), sem_controle: [...semControle.entries()].map(([titulo, qtd]) => ({ titulo, qtd })),
  };
}
