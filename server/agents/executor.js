// Executa o que o Diretor aprovou. Só roda depois de aprovação explícita.
import { q, one } from '../db.js';
import { evento, estadoAgente } from '../core.js';
import { publicarAnuncioML, alterarPrecoML } from '../connectors/ml.js';
import { incluirProdutoRadar, atualizarPrecoRadar } from '../connectors/radar.js';
import { produtoMuller } from '../connectors/muller.js';

const EXECUTOR = { publicar_ml: 'publicador', ajustar_preco_ml: 'publicador', incluir_site: 'agente_site', atualizar_site: 'agente_site', compra_muller: 'gestor', ideia: 'gestor', outra: 'gestor' };

export async function decidir(id, { aprovar, motivo, usuario }) {
  if (usuario.papel !== 'diretor') throw new Error('Só a Diretoria pode aprovar ou recusar propostas.');
  const p = await one('SELECT * FROM sede.propostas WHERE id=$1', [id]);
  if (!p) throw new Error('Proposta não encontrada');
  if (p.status !== 'pendente' && p.status !== 'erro') throw new Error(`Proposta já está ${p.status}`);
  await q('UPDATE sede.propostas SET status=$2, decidido_por=$3, decidido_em=now(), motivo=$4 WHERE id=$1', [id, aprovar ? 'aprovada' : 'recusada', usuario.id, motivo || null]);
  await evento(aprovar ? 'aprovada' : 'recusada', `${usuario.nome} ${aprovar ? 'aprovou' : 'recusou'}: ${p.titulo}`, { agente: p.agente, detalhe: { id, motivo } });
  if (aprovar && motivo) {
    await q('INSERT INTO sede.ensinamentos (agente, texto, autor) VALUES ($1,$2,$3)', [p.agente, `Na aprovação de "${p.titulo}" a Diretoria comentou: ${motivo}`, usuario.id]);
  }
  if (!aprovar && motivo) {
    await q('INSERT INTO sede.ensinamentos (agente, texto, autor) VALUES ($1,$2,$3)', [p.agente, `Proposta recusada "${p.titulo}" — motivo da Diretoria: ${motivo}`, usuario.id]);
  }
  if (aprovar) executar(id).catch(() => {});
  return { ok: true };
}

export async function executar(id) {
  const p = await one('SELECT * FROM sede.propostas WHERE id=$1', [id]);
  const quem = EXECUTOR[p.tipo] || 'gestor';
  await q(`UPDATE sede.propostas SET status='executando' WHERE id=$1`, [id]);
  await estadoAgente(quem, 'executando', `Executando: ${p.titulo}`);
  const d = p.dados || {};
  try {
    let resultado;
    if (p.tipo === 'publicar_ml') {
      const prod = await produtoMuller(d.id_erp);
      const pac = d.simulacao?.anuncio?.pacote || {};
      const unidades = d.unidades || 1;
      resultado = await publicarAnuncioML({
        titulo: d.titulo_anuncio || (unidades > 1 ? `${prod.nome} - ${unidades} Unidades` : prod.nome),
        categoria: d.categoria, preco: d.preco, estoque: d.estoque || Math.max(1, Math.min(50, Math.floor(((prod.unidades_caixa || 1) * 2) / unidades))),
        tipo: d.tipo_anuncio, imagem: prod.imagem, marca: prod.marca || prod.fornecedor, ean: unidades === 1 ? prod.ean_unidade : (unidades === prod.unidades_caixa ? prod.dun : null),
        sku: `MUL-${prod.id_erp}${unidades > 1 ? `-X${unidades}` : ''}`, peso_g: pac.peso_g, dims: { a: pac.altura_cm, l: pac.largura_cm, c: pac.comprimento_cm },
        unidades_por_anuncio: unidades,
        descricao: `${prod.nome}${unidades > 1 ? ` — ${unidades} unidades` : ''}.\n\nProduto novo, original e lacrado. Enviamos com cuidado e rapidez.`,
      });
    } else if (p.tipo === 'ajustar_preco_ml') {
      resultado = await alterarPrecoML(d.item_id, d.preco);
    } else if (p.tipo === 'incluir_site') {
      resultado = await incluirProdutoRadar(d.produto_radar);
    } else if (p.tipo === 'atualizar_site') {
      resultado = await atualizarPrecoRadar(d.produto_radar_id, d.preco);
    } else if (p.tipo === 'ideia') {
      // Ideia aprovada vira diretriz para toda a equipe seguir e desdobrar em ações/propostas
      await q('INSERT INTO sede.ensinamentos (agente, texto) VALUES ($1,$2)', ['todos', `DIRETRIZ APROVADA pela Diretoria (ideia de reunião): ${p.titulo.replace(/^💡\s*/, '')} — ${(p.resumo || '').split('\n')[0].slice(0, 400)}. Coloquem em prática e tragam as propostas concretas (preços, anúncios, compras) para aprovação.`]);
      resultado = { registrado: true, observacao: 'Ideia aprovada: virou diretriz para todos os agentes, que vão trazer as ações concretas para aprovação.' };
    } else {
      resultado = { registrado: true, observacao: 'Aprovação registrada. Compras e ações manuais seguem fora do sistema por enquanto.' };
    }
    await q(`UPDATE sede.propostas SET status='executada', resultado=$2 WHERE id=$1`, [id, resultado]);
    await evento('executada', `Feito: ${p.titulo}${resultado?.link ? ` → ${resultado.link}` : ''}`, { agente: quem, detalhe: { id, resultado } });
    return resultado;
  } catch (e) {
    await q(`UPDATE sede.propostas SET status='erro', resultado=$2 WHERE id=$1`, [id, { erro: e.message, corpo: e.body || null }]);
    await evento('erro', `Falhou: ${p.titulo} — ${e.message.slice(0, 160)}`, { agente: quem, detalhe: { id } });
    throw e;
  } finally {
    await estadoAgente(quem, 'ocioso', null);
  }
}
