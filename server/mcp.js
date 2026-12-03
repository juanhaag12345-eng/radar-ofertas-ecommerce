// Ligação segura Sede ⇄ Claude (conector MCP): listar propostas pendentes e registrar a decisão da Diretoria.
// Fica DESLIGADA enquanto as duas variáveis não existirem no Railway:
//   SEDE_MCP_CHAVE  segredo longo (mínimo 32 caracteres) que faz parte do endereço do conector
//   SEDE_MCP_EMAIL  e-mail da conta de Diretor em nome de quem as decisões são registradas
import crypto from 'node:crypto';

const hash = (s) => crypto.createHash('sha256').update(String(s)).digest();
const id = { type: 'integer', description: 'Número da proposta' };

const FERRAMENTAS = [
  { name: 'listar_pendentes', description: 'Lista as propostas aguardando decisão da Diretoria na Sede dos Agentes.',
    inputSchema: { type: 'object', properties: {} }, annotations: { readOnlyHint: true } },
  { name: 'ver_proposta', description: 'Detalhes de uma proposta, incluindo a simulação de margem.',
    inputSchema: { type: 'object', properties: { id }, required: ['id'] }, annotations: { readOnlyHint: true } },
  { name: 'decidir_proposta',
    description: 'Aprova ou recusa UMA proposta. Aprovar executa na hora (pode publicar anúncio ou mudar preço). Use só depois que o Diretor confirmar essa proposta específica.',
    inputSchema: { type: 'object', properties: { id, aprovar: { type: 'boolean' }, motivo: { type: 'string' } }, required: ['id', 'aprovar'] },
    annotations: { readOnlyHint: false, destructiveHint: true } },
];

export function rotasMcp(app, { one, many, decidir, env = process.env }) {
  const chave = env.SEDE_MCP_CHAVE || '';
  const email = env.SEDE_MCP_EMAIL || '';
  if (chave.length < 32 || !email) return false;

  async function chamar(nome, args = {}) {
    if (nome === 'listar_pendentes') {
      return many(`SELECT id, agente, tipo, titulo, resumo, pontuacao, status, criado_em
                   FROM sede.propostas WHERE status='pendente' ORDER BY pontuacao DESC NULLS LAST, criado_em DESC`);
    }
    if (!Number.isInteger(args.id)) throw new Error('Informe o número da proposta.');
    if (nome === 'ver_proposta') {
      const p = await one(`SELECT id, agente, tipo, titulo, resumo, dados - 'produto_radar' AS dados, pontuacao, status, criado_em, motivo, resultado
                           FROM sede.propostas WHERE id=$1`, [args.id]);
      if (!p) throw new Error('Proposta não encontrada');
      return p;
    }
    // decidir_proposta: exige booleano de verdade para um "false" em texto nunca virar aprovação
    if (typeof args.aprovar !== 'boolean') throw new Error('Informe aprovar como verdadeiro ou falso.');
    const usuario = await one(`SELECT id, nome, email, papel FROM sede.usuarios WHERE lower(email)=lower($1)`, [email]);
    if (!usuario) throw new Error('A conta de SEDE_MCP_EMAIL não existe na Sede.');
    await decidir(args.id, { aprovar: args.aprovar, motivo: args.motivo, usuario });
    return { ok: true, id: args.id, decisao: args.aprovar ? 'aprovada' : 'recusada' };
  }

  // Sem OAuth: responde 404 para o Claude não confundir com a página do escritório
  app.use('/.well-known', (req, res) => res.sendStatus(404));

  app.all('/mcp/:chave', async (req, res) => {
    if (!crypto.timingSafeEqual(hash(req.params.chave), hash(chave))) return res.sendStatus(404);
    if (req.method !== 'POST') return res.set('Allow', 'POST').sendStatus(405);
    const { id: pedido, method, params } = req.body || {};
    if (pedido === undefined) return res.sendStatus(202); // notificações
    const ok = (result) => res.json({ jsonrpc: '2.0', id: pedido, result });
    if (method === 'initialize') {
      return ok({ protocolVersion: params?.protocolVersion || '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'sede-dos-agentes', version: '1.0.0' } });
    }
    if (method === 'ping') return ok({});
    if (method === 'tools/list') return ok({ tools: FERRAMENTAS });
    if (method === 'tools/call') {
      if (!FERRAMENTAS.some((f) => f.name === params?.name)) return ok({ isError: true, content: [{ type: 'text', text: 'Ferramenta desconhecida.' }] });
      try {
        return ok({ content: [{ type: 'text', text: JSON.stringify(await chamar(params.name, params.arguments)) }] });
      } catch (e) {
        return ok({ isError: true, content: [{ type: 'text', text: e.message }] });
      }
    }
    res.json({ jsonrpc: '2.0', id: pedido, error: { code: -32601, message: 'Método não suportado' } });
  });
  return true;
}
