// Contagem física da Diretoria em 29/12/2026 (15h57): o saldo de cada produto passa a ser EXATAMENTE este número
// (já sem as vendas pendentes de despacho). Produto do estoque que não está na lista fica com 0.
// O Panettone Visconti Trufa ficou de fora (veio "450g" no lugar da quantidade) — não mexe nele.
import { q, one, many } from './db.js';
import { evento } from './core.js';

const CONTAGEM = [
  { nome: 'Kinder Bueno ao Leite 43g', qtd: 730, todas: ['bueno'], nenhuma: ['white', 'branco'] },
  { nome: 'Pão Visconti Tradicional 400 Gr', qtd: 10, todas: ['visconti', 'tradicional'], nenhuma: ['integral'] },
  { nome: 'Amaciante Concentrado Ypê Encanto 1 L', qtd: 5, todas: ['amaciante', 'encanto'], nenhuma: ['500'], uma: ['1 l', '1l', '1 litro'] },
  { nome: 'Amaciante Concentrado Ypê Loccitane Ninfa 1 L', qtd: 12, todas: ['ninfa'] },
  { nome: 'Limpador Perfumado Ypê 2 L Chá Branco', qtd: 6, todas: ['limpador'], uma: ['cha branco', 'chá branco'] },
  { nome: 'Amaciante Concentrado Ypê Encanto 500 ml', qtd: 9, todas: ['amaciante', 'encanto', '500'] },
  { nome: 'Desodorizador Pato Gel Refil + Aparelho c/6 Aplicações', qtd: 2, todas: ['pato', 'gel'] },
  { nome: 'Desodorizador Pato Germinex Caixa Acoplada Marine c/3', qtd: 1, todas: ['pato', 'acoplada'] },
  { nome: 'Esponja Antibac Não Risca Ypê', qtd: 3, todas: ['esponja'] },
  { nome: 'Macarrão Renata Com Ovos Espaguete (8) 500 Gr', qtd: 15, todas: ['renata', 'espaguete'] },
  { nome: 'Bolinho Bauducco Chocolate com Baunilha 40 Gr', qtd: 48, todas: ['bolinho', 'baunilha'] },
  { nome: 'Bolinho Bauducco Duplo Chocolate 40 Gr', qtd: 16, todas: ['bolinho', 'duplo'] },
  { nome: 'Panettone Bauducco Frutas 400 Gr', qtd: 1, todas: ['bauducco', 'frutas'], uma: ['panet', 'panett'] },
  { nome: 'Maionese Receita Caseira Hemmer 500 Gr', qtd: 14, todas: ['maionese'] },
  { nome: 'Nutella 350 Gr', qtd: 2, todas: ['nutella', '350'] },
  { nome: 'Nutella 650 Gr', qtd: 1, todas: ['nutella', '650'] },
];
const NAO_MEXER = [['visconti', 'trufa']];

const norm = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const casa = (nome, c) => { const n = norm(nome); return c.todas.every((w) => n.includes(norm(w))) && !(c.nenhuma || []).some((w) => n.includes(norm(w))) && (!c.uma || c.uma.some((w) => n.includes(norm(w)))); };

export async function aplicarContagem2912() {
  if (await one(`SELECT 1 FROM sede.config WHERE chave='contagem_2912'`)) return null;
  const prods = await many(`SELECT p.id, p.nome, p.palavras, p.ativo, coalesce(sum(m.quantidade),0)::int saldo FROM sede.estoque_produtos p
    LEFT JOIN sede.estoque_movimentos m ON m.produto_id=p.id GROUP BY p.id ORDER BY count(m.id) DESC, p.id`);
  const alvo = new Map(); const log = []; const criados = [];
  for (const c of CONTAGEM) {
    const iguais = prods.filter((p) => casa(p.nome, c));
    let prod = iguais[0];
    if (!prod) {
      const palavras = c.todas.map(norm);
      prod = await one(`INSERT INTO sede.estoque_produtos (sku, nome, palavras) VALUES ($1,$2,$3) ON CONFLICT (sku) DO UPDATE SET nome=EXCLUDED.nome RETURNING id, nome`,
        [`CONT-${palavras.join('-')}`, c.nome, palavras]);
      prod.saldo = 0; criados.push(c.nome);
    }
    alvo.set(prod.id, c.qtd);
    for (const outro of iguais.slice(1)) if (!alvo.has(outro.id)) alvo.set(outro.id, 0); // cadastro repetido do mesmo produto: o número vai todo no principal
  }
  for (const p of prods) {
    if (alvo.has(p.id)) continue;
    if (NAO_MEXER.some((ws) => ws.every((w) => norm(p.nome).includes(w)))) continue;
    if (p.saldo !== 0) alvo.set(p.id, 0); // não está na contagem = não tem
  }
  const saldoDe = new Map(prods.map((p) => [p.id, p.saldo]));
  for (const [id, qtd] of alvo) {
    const atual = saldoDe.get(id) || 0;
    const dif = qtd - atual;
    const nome = prods.find((p) => p.id === id)?.nome || CONTAGEM.find((c) => c.qtd === qtd)?.nome;
    log.push(`${nome}: ${atual} → ${qtd}`);
    if (!dif) continue;
    await q(`INSERT INTO sede.estoque_movimentos (produto_id, tipo, quantidade, origem, descricao) VALUES ($1,'ajuste',$2,'contagem:2912',$3)
      ON CONFLICT (origem, produto_id, tipo) DO NOTHING`, [id, dif, `Contagem física da Diretoria em 29/12: ${qtd} un (antes ${atual})`]);
  }
  await q(`INSERT INTO sede.config (chave, valor) VALUES ('contagem_2912', $1) ON CONFLICT DO NOTHING`, [JSON.stringify({ em: new Date().toISOString(), log, criados })]);
  await evento('estoque_ajuste', `Contagem física de 29/12 aplicada: ${alvo.size} produtos acertados`, { agente: 'deposito' });
  console.log('[contagem 29/12]', JSON.stringify({ log, criados }));
  return { log, criados };
}

// 29/12 18h46: Panettone Visconti Trufa = 1 unidade
export async function aplicarPanettone2912() {
  if (await one(`SELECT 1 FROM sede.config WHERE chave='contagem_2912_panettone'`)) return;
  const p = await one(`SELECT p.id, p.nome, coalesce(sum(m.quantidade),0)::int saldo FROM sede.estoque_produtos p LEFT JOIN sede.estoque_movimentos m ON m.produto_id=p.id
    WHERE p.nome ILIKE '%visconti%' AND p.nome ILIKE '%trufa%' GROUP BY p.id ORDER BY count(m.id) DESC LIMIT 1`);
  if (p && p.saldo !== 1) await q(`INSERT INTO sede.estoque_movimentos (produto_id, tipo, quantidade, origem, descricao) VALUES ($1,'ajuste',$2,'contagem:2912b',$3) ON CONFLICT DO NOTHING`,
    [p.id, 1 - p.saldo, `Contagem física da Diretoria em 29/12: 1 un (antes ${p.saldo})`]);
  await q(`INSERT INTO sede.config (chave, valor) VALUES ('contagem_2912_panettone','true') ON CONFLICT DO NOTHING`);
  console.log('[contagem 29/12] panettone trufa', p?.nome, p?.saldo, '→ 1');
}
