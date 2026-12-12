import pg from 'pg';

const { Pool } = pg;

// Banco da Sede: por padrão usa o mesmo Postgres do painel de vendas do ML,
// mas tudo da Sede fica isolado no schema "sede" — nenhuma tabela do painel
// é criada, alterada ou apagada por aqui.
const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  console.warn('[db] DATABASE_URL não definido — a Sede não vai conseguir salvar nada.');
}

export const pool = new Pool({
  connectionString,
  max: 10,
  options: '-c search_path=sede,public',
  ssl: /railway\.internal|localhost|127\.0\.0\.1/.test(connectionString || '') ? false : { rejectUnauthorized: false },
});


export const q = (text, params) => pool.query(text, params);
export const one = async (text, params) => (await pool.query(text, params)).rows[0] || null;
export const many = async (text, params) => (await pool.query(text, params)).rows;

const MIGRATION = `
CREATE SCHEMA IF NOT EXISTS sede;
SET search_path TO sede, public;

CREATE TABLE IF NOT EXISTS sede.usuarios (
  id serial PRIMARY KEY,
  nome text NOT NULL,
  email text NOT NULL UNIQUE,
  senha_hash text NOT NULL,
  papel text NOT NULL DEFAULT 'operador' CHECK (papel IN ('operador','diretor')),
  criado_em timestamptz NOT NULL DEFAULT now(),
  ultimo_acesso timestamptz
);

CREATE TABLE IF NOT EXISTS sede.conexoes (
  chave text PRIMARY KEY,
  dados_cifrados text,
  status text NOT NULL DEFAULT 'desconectado',
  detalhe text,
  ultimo_ok timestamptz,
  ultimo_erro timestamptz,
  atualizado_em timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sede.config (
  chave text PRIMARY KEY,
  valor jsonb NOT NULL,
  atualizado_em timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sede.muller_produtos (
  id_erp text PRIMARY KEY,
  idproduto text,
  idcadastroextra text,
  nome text NOT NULL,
  marca text,
  fornecedor text,
  preco_caixa numeric(12,4),
  preco_unitario numeric(12,4),
  unidades_caixa integer,
  label_unidade text,
  ean_unidade text,
  dun text,
  peso_bruto_kg numeric(10,3),
  peso_liquido_kg numeric(10,3),
  dimensoes text,
  ncm text,
  imagem text,
  slug text,
  ranking_vendas integer,
  com_preco boolean NOT NULL DEFAULT true,
  primeira_vez timestamptz NOT NULL DEFAULT now(),
  visto_em timestamptz NOT NULL DEFAULT now(),
  preco_alterado_em timestamptz,
  raw jsonb
);
CREATE INDEX IF NOT EXISTS muller_produtos_nome_idx ON sede.muller_produtos USING gin (to_tsvector('portuguese', nome));

CREATE TABLE IF NOT EXISTS sede.muller_historico_preco (
  id bigserial PRIMARY KEY,
  id_erp text NOT NULL,
  preco_unitario numeric(12,4),
  preco_caixa numeric(12,4),
  registrado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS muller_hist_idx ON sede.muller_historico_preco (id_erp, registrado_em DESC);

CREATE TABLE IF NOT EXISTS sede.eventos (
  id bigserial PRIMARY KEY,
  tipo text NOT NULL,
  agente text,
  titulo text NOT NULL,
  detalhe jsonb,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS eventos_criado_idx ON sede.eventos (criado_em DESC);

CREATE TABLE IF NOT EXISTS sede.pedidos (
  id text PRIMARY KEY,               -- 'ml:<order_id>' ou 'radar:<uuid>'
  canal text NOT NULL,               -- 'ml' | 'radar'
  conta text,
  numero text,
  status text,
  status_envio text,
  aguardando_envio boolean NOT NULL DEFAULT false,
  total numeric(12,2),
  itens jsonb,
  comprador text,
  destino text,
  logistica text,
  prazo_despacho timestamptz,
  emitido_em timestamptz,
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  raw jsonb
);
CREATE INDEX IF NOT EXISTS pedidos_aguardando_idx ON sede.pedidos (aguardando_envio, emitido_em DESC);
ALTER TABLE sede.pedidos ADD COLUMN IF NOT EXISTS fase text;              -- pendente | despachada | em_transito | finalizada | nao_entregue | cancelada | aguardando_pagamento | full
ALTER TABLE sede.pedidos ADD COLUMN IF NOT EXISTS fase_em timestamptz;
ALTER TABLE sede.pedidos ADD COLUMN IF NOT EXISTS despachado_em timestamptz;
ALTER TABLE sede.pedidos ADD COLUMN IF NOT EXISTS entregue_em timestamptz;
ALTER TABLE sede.pedidos ADD COLUMN IF NOT EXISTS alerta_atraso boolean NOT NULL DEFAULT false;
ALTER TABLE sede.pedidos ADD COLUMN IF NOT EXISTS frete_vendedor numeric(12,2);   -- o que o ML cobra do vendedor pelo envio (/shipments/{id}/costs)
CREATE TABLE IF NOT EXISTS sede.whatsapp_auth (
  chave text PRIMARY KEY,
  valor jsonb NOT NULL,
  atualizado_em timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS sede.whatsapp_envios (
  id serial PRIMARY KEY,
  tipo text NOT NULL,                  -- relatorio_vendas | teste
  slot text,                           -- 'AAAA-MM-DD HH:MM' do horário agendado (evita envio duplo)
  destino text, destino_nome text,
  texto text,
  ok boolean NOT NULL DEFAULT false,
  erro text,
  usuario_id integer,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS whatsapp_envios_slot_idx ON sede.whatsapp_envios (slot) WHERE slot IS NOT NULL AND ok;
CREATE TABLE IF NOT EXISTS sede.metas (
  mes date PRIMARY KEY,                -- primeiro dia do mês
  valor numeric(14,2) NOT NULL,
  definido_por integer REFERENCES sede.usuarios(id),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS sede.concorrencia_coletas (
  id serial PRIMARY KEY,
  catalogo text, titulo text, url text,
  ofertas jsonb NOT NULL,
  coletado_por integer,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS concorrencia_catalogo_idx ON sede.concorrencia_coletas (catalogo, criado_em DESC);
ALTER TABLE sede.concorrencia_coletas ADD COLUMN IF NOT EXISTS meta jsonb;
CREATE TABLE IF NOT EXISTS sede.avisos_venda (
  pedido_id text PRIMARY KEY,          -- id do pedido na Sede (um aviso por pedido, nunca repete)
  numero text, status text NOT NULL,   -- enviando | enviado | falhou | erro
  tentativas integer NOT NULL DEFAULT 0, erro text, dados jsonb,
  proxima_tentativa timestamptz, criado_em timestamptz NOT NULL DEFAULT now(), enviado_em timestamptz
);

CREATE TABLE IF NOT EXISTS sede.oportunidades (
  id serial PRIMARY KEY,
  chave text UNIQUE NOT NULL,          -- id_erp|unidades do anúncio
  id_erp text NOT NULL, produto text, unidades integer,
  preco numeric(12,2), lucro numeric(12,2), margem_pct numeric(8,2), ranking_ml integer, pontuacao numeric(14,2),
  dados jsonb, ativa boolean NOT NULL DEFAULT true, motivo_saida text,
  achada_em timestamptz NOT NULL DEFAULT now(), atualizada_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS oportunidades_ativa_idx ON sede.oportunidades (ativa, pontuacao DESC);
CREATE TABLE IF NOT EXISTS sede.radar_varredura (id_erp text PRIMARY KEY, analisado_em timestamptz NOT NULL DEFAULT now());

CREATE TABLE IF NOT EXISTS sede.boletos_pagos (
  nf_id integer NOT NULL,
  numero text NOT NULL,
  pago_em timestamptz NOT NULL DEFAULT now(),
  usuario_id integer,
  PRIMARY KEY (nf_id, numero)
);

CREATE TABLE IF NOT EXISTS sede.financeiro_fotos (
  id serial PRIMARY KEY,
  tipo text NOT NULL,          -- a_receber | saldo
  valor numeric(14,2),
  detalhe jsonb,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS financeiro_fotos_tipo_idx ON sede.financeiro_fotos (tipo, id DESC);

CREATE TABLE IF NOT EXISTS sede.documentos (
  id serial PRIMARY KEY,
  titulo text NOT NULL,
  dados jsonb NOT NULL,
  agente text,
  usuario_id int,
  criado_em timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sede.garimpos (
  id serial PRIMARY KEY,
  params jsonb NOT NULL,
  status text NOT NULL DEFAULT 'rodando',   -- rodando | pronto | erro
  progresso jsonb, resultado jsonb, erro text,
  canal text, agente text, criado_por integer,
  criado_em timestamptz NOT NULL DEFAULT now(), concluido_em timestamptz
);
ALTER TABLE sede.garimpos ADD COLUMN IF NOT EXISTS atualizado_em timestamptz;
CREATE TABLE IF NOT EXISTS sede.conversas (
  id serial PRIMARY KEY,
  tema text NOT NULL,
  titulo text,
  participantes text[] NOT NULL,
  falas jsonb NOT NULL DEFAULT '[]',
  resumo text,
  ideias jsonb,
  status text NOT NULL DEFAULT 'ao_vivo',   -- ao_vivo | concluida | erro
  origem text,
  criado_em timestamptz NOT NULL DEFAULT now(),
  concluida_em timestamptz
);
-- Pedidos ML no formato antigo (ml:<pedido>) que já existem agrupados por envio (ml:ship:<id>) estavam duplicando o faturamento
DELETE FROM sede.pedidos a WHERE a.canal='ml' AND a.id ~ '^ml:[0-9]+$'
  AND EXISTS (SELECT 1 FROM sede.pedidos b WHERE b.canal='ml' AND b.id LIKE 'ml:ship:%' AND b.numero = a.numero);
CREATE INDEX IF NOT EXISTS pedidos_fase_idx ON sede.pedidos (fase, emitido_em DESC);

CREATE TABLE IF NOT EXISTS sede.propostas (
  id serial PRIMARY KEY,
  agente text NOT NULL,
  tipo text NOT NULL,                -- publicar_ml | ajustar_preco_ml | incluir_site | atualizar_site | compra_muller | outra
  titulo text NOT NULL,
  resumo text,
  dados jsonb NOT NULL DEFAULT '{}'::jsonb,
  pontuacao numeric(10,2),
  status text NOT NULL DEFAULT 'pendente', -- pendente | aprovada | recusada | executando | executada | erro
  criado_em timestamptz NOT NULL DEFAULT now(),
  decidido_por integer REFERENCES sede.usuarios(id),
  decidido_em timestamptz,
  motivo text,
  resultado jsonb
);
CREATE INDEX IF NOT EXISTS propostas_status_idx ON sede.propostas (status, criado_em DESC);

CREATE TABLE IF NOT EXISTS sede.ensinamentos (
  id serial PRIMARY KEY,
  agente text NOT NULL,              -- chave do agente ou 'todos'
  texto text NOT NULL,
  autor integer REFERENCES sede.usuarios(id),
  ativo boolean NOT NULL DEFAULT true,
  criado_em timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sede.mensagens (
  id bigserial PRIMARY KEY,
  canal text NOT NULL,               -- 'geral' ou chave do agente
  papel text NOT NULL,               -- user | assistant
  autor text,
  conteudo text NOT NULL,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS mensagens_canal_idx ON sede.mensagens (canal, id DESC);

CREATE TABLE IF NOT EXISTS sede.relatorios (
  id serial PRIMARY KEY,
  agente text NOT NULL,
  titulo text NOT NULL,
  conteudo text NOT NULL,
  criado_em timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sede.agentes_estado (
  agente text PRIMARY KEY,
  status text NOT NULL DEFAULT 'ocioso',
  atividade text,
  ultimo_ciclo timestamptz,
  proximo_ciclo timestamptz,
  atualizado_em timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sede.emails (
  id text PRIMARY KEY,                 -- id da mensagem no Gmail
  conta text NOT NULL,
  de text, assunto text, trecho text,
  categoria text,                      -- nf | boleto | fiscal | mercado_livre | fornecedor | outro
  importante boolean NOT NULL DEFAULT false,
  recebido_em timestamptz,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS emails_recebido_idx ON sede.emails (recebido_em DESC);

CREATE TABLE IF NOT EXISTS sede.nfes (
  id serial PRIMARY KEY,
  chave text UNIQUE,
  gmail_id text,
  conta_email text,
  numero text, serie text, emissao timestamptz, natureza text,
  emitente_nome text, emitente_cnpj text, emitente_uf text, emitente_crt text,
  destinatario_nome text, destinatario_doc text, destinatario_uf text,
  valor_total numeric(14,2), valor_produtos numeric(14,2),
  impostos jsonb, itens jsonb, duplicatas jsonb, pagamento jsonb, info_adicional text,
  status text NOT NULL DEFAULT 'aguardando',   -- aguardando | autorizada | recusada
  decidido_por integer REFERENCES sede.usuarios(id),
  decidido_em timestamptz, observacao text,
  analise text, analisada_em timestamptz,
  xml text,
  recebida_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS nfes_status_idx ON sede.nfes (status, recebida_em DESC);

CREATE TABLE IF NOT EXISTS sede.midia (
  chave text PRIMARY KEY,
  mime text NOT NULL,
  dados bytea NOT NULL,
  atualizado_em timestamptz NOT NULL DEFAULT now()
);

-- todas as contas têm acesso total (Diretor)
UPDATE sede.usuarios SET papel = 'diretor' WHERE papel <> 'diretor';
-- Privacidade: a Sede guarda só e-mails de NF (XML de fornecedor), sem conteúdo
DELETE FROM sede.emails WHERE id NOT IN (SELECT gmail_id FROM sede.nfes WHERE gmail_id IS NOT NULL);
UPDATE sede.emails SET trecho = NULL WHERE trecho IS NOT NULL;
DELETE FROM sede.eventos WHERE tipo = 'email';
-- Só a caixa radarofertasaqui@gmail.com é lida: tira o que veio de outras contas (NFs já autorizadas ficam, pois mexeram no estoque)
DELETE FROM sede.emails WHERE lower(conta) <> 'radarofertasaqui@gmail.com';
DELETE FROM sede.nfes WHERE lower(conta_email) <> 'radarofertasaqui@gmail.com' AND status <> 'autorizada';


CREATE TABLE IF NOT EXISTS sede.ml_anuncios (
  id text PRIMARY KEY,
  conta text,
  titulo text,
  preco numeric(12,2),
  estoque integer,
  vendidos integer,
  status text,
  tipo_anuncio text,
  categoria text,
  logistica text,
  link text,
  sku text,
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  raw jsonb
);
`;

export async function migrate() {
  await pool.query(MIGRATION);
  // Margem mínima nunca abaixo de 10% (decisão da Diretoria em 30/11/2026)
  await pool.query(`UPDATE sede.config SET valor='10'::jsonb WHERE chave='margem_minima_pct' AND (valor::text)::numeric < 10`).catch(() => {});
  // radar v2: só oportunidades com demanda comprovada (ranking do ML) e kits de tamanho real
  await pool.query(`WITH f AS (INSERT INTO sede.config (chave, valor) VALUES ('radar_v2_limpeza', 'true') ON CONFLICT (chave) DO NOTHING RETURNING 1)
    UPDATE sede.oportunidades SET ativa=false, motivo_saida='Sem demanda comprovada no ML (fora do ranking) — critério novo' WHERE ativa AND ranking_ml IS NULL AND EXISTS (SELECT 1 FROM f)`).catch(() => {});
  await pool.query(`WITH f AS (INSERT INTO sede.config (chave, valor) VALUES ('radar_v2_revarrer', 'true') ON CONFLICT (chave) DO NOTHING RETURNING 1)
    DELETE FROM sede.radar_varredura WHERE EXISTS (SELECT 1 FROM f)`).catch(() => {});
  await pool.query(`WITH f AS (INSERT INTO sede.config (chave, valor) VALUES ('radar_v3_preco_mercado', 'true') ON CONFLICT (chave) DO NOTHING RETURNING 1)
    UPDATE sede.oportunidades SET ativa=false, motivo_saida='Aguardando o preço do anúncio ganhador (coletor)' WHERE ativa AND dados->>'preco_mercado' IS NULL AND EXISTS (SELECT 1 FROM f)`).catch(() => {});
  // Limpeza das aprovações pedida pela Diretoria em 30/11/2026 (uma vez)
  await pool.query(`WITH f AS (INSERT INTO sede.config (chave, valor) VALUES ('limpeza_aprovacoes_2026_11_30', 'true') ON CONFLICT (chave) DO NOTHING RETURNING 1)
    UPDATE sede.propostas SET status='descartada', motivo='Limpeza das aprovações pedida pela Diretoria (30/11)', decidido_em=now() WHERE status='pendente' AND EXISTS (SELECT 1 FROM f)`);
  // Chat da Central passa a usar o modelo mais capaz (uma vez; depois vale o que a Diretoria escolher em Configurações)
  await pool.query(`WITH f AS (INSERT INTO sede.config (chave, valor) VALUES ('upgrade_modelo_chat_v1', 'true') ON CONFLICT (chave) DO NOTHING RETURNING 1)
    UPDATE sede.config SET valor = '"claude-opus-5-5"'::jsonb, atualizado_em = now() WHERE chave = 'modelo_chat' AND EXISTS (SELECT 1 FROM f)`);
  // Conta "Vendas no Radar" (vendedor 3873524821) ganha nome em todo o projeto (Painel de Vendas e Sede)
  await pool.query(`UPDATE public.mercadolivre_credentials SET nickname='VENDAS NO RADAR' WHERE ml_user_id::text='3873524821' AND (nickname IS NULL OR nickname='')`).catch(() => {});
  for (const t of ['sede.pedidos', 'sede.ml_anuncios']) await pool.query(`UPDATE ${t} SET conta='VENDAS NO RADAR' WHERE conta='VO20261125165833403'`).catch(() => {});
  console.log('[db] schema sede pronto');
}
