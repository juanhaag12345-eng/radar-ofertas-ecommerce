-- Estrutura inicial do banco, baseada em 07-modelo-de-dados.md

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE usuarios (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome varchar(255) NOT NULL,
  email varchar(255) UNIQUE NOT NULL,
  senha_hash varchar(255) NOT NULL,
  telefone varchar(20),
  data_nascimento date,
  criado_em timestamp NOT NULL DEFAULT now(),
  atualizado_em timestamp NOT NULL DEFAULT now()
);

CREATE TABLE enderecos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id uuid NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  apelido varchar(100),
  cep varchar(9) NOT NULL,
  rua varchar(255) NOT NULL,
  numero varchar(20) NOT NULL,
  complemento varchar(255),
  bairro varchar(255) NOT NULL,
  cidade varchar(255) NOT NULL,
  estado char(2) NOT NULL,
  padrao boolean NOT NULL DEFAULT false
);

CREATE TABLE categorias (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome varchar(255) NOT NULL,
  icone varchar(255),
  status varchar(20) NOT NULL DEFAULT 'ativa' CHECK (status IN ('ativa', 'pausada')),
  ordem_exibicao int NOT NULL DEFAULT 0
);

CREATE TABLE produtos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  categoria_id uuid NOT NULL REFERENCES categorias(id),
  nome varchar(255) NOT NULL,
  descricao text,
  preco_original decimal(10, 2) NOT NULL,
  preco_promocional decimal(10, 2),
  estoque_atual int NOT NULL DEFAULT 0,
  estoque_minimo_alerta int NOT NULL DEFAULT 0,
  status varchar(20) NOT NULL DEFAULT 'ativo' CHECK (status IN ('ativo', 'pausado')),
  frete_gratis_ativo boolean NOT NULL DEFAULT false,
  frete_gratis_valor_minimo decimal(10, 2),
  devolucao_gratis_ativo boolean NOT NULL DEFAULT false,
  devolucao_gratis_dias int,
  garantia_ativo boolean NOT NULL DEFAULT false,
  garantia_dias int,
  garantia_descricao varchar(255),
  criado_em timestamp NOT NULL DEFAULT now(),
  atualizado_em timestamp NOT NULL DEFAULT now()
);

CREATE TABLE produto_imagens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  produto_id uuid NOT NULL REFERENCES produtos(id) ON DELETE CASCADE,
  url varchar(500) NOT NULL,
  ordem int NOT NULL DEFAULT 0,
  principal boolean NOT NULL DEFAULT false
);

CREATE TABLE cupons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo varchar(50) UNIQUE NOT NULL,
  tipo varchar(20) NOT NULL CHECK (tipo IN ('percentual', 'valor_fixo', 'frete_gratis')),
  valor decimal(10, 2) NOT NULL,
  valor_minimo_pedido decimal(10, 2),
  data_inicio date NOT NULL,
  data_validade date NOT NULL,
  limite_uso_total int,
  limite_uso_por_cliente int,
  usos_atuais int NOT NULL DEFAULT 0,
  status varchar(20) NOT NULL DEFAULT 'ativo' CHECK (status IN ('ativo', 'pausado', 'expirado'))
);

CREATE TABLE pedidos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  numero varchar(20) UNIQUE NOT NULL,
  usuario_id uuid NOT NULL REFERENCES usuarios(id),
  endereco_entrega_id uuid NOT NULL REFERENCES enderecos(id),
  cupom_id uuid REFERENCES cupons(id),
  subtotal decimal(10, 2) NOT NULL,
  valor_frete decimal(10, 2) NOT NULL DEFAULT 0,
  valor_desconto decimal(10, 2) NOT NULL DEFAULT 0,
  valor_total decimal(10, 2) NOT NULL,
  status varchar(30) NOT NULL DEFAULT 'pagamento_pendente'
    CHECK (status IN ('pagamento_pendente', 'pago', 'em_preparacao', 'enviado', 'entregue', 'cancelado')),
  forma_pagamento varchar(20) NOT NULL CHECK (forma_pagamento IN ('pix', 'cartao', 'boleto')),
  gateway_transacao_id varchar(255),
  gateway_status varchar(100),
  criado_em timestamp NOT NULL DEFAULT now(),
  atualizado_em timestamp NOT NULL DEFAULT now()
);

CREATE TABLE itens_pedido (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pedido_id uuid NOT NULL REFERENCES pedidos(id) ON DELETE CASCADE,
  produto_id uuid NOT NULL REFERENCES produtos(id),
  quantidade int NOT NULL,
  preco_unitario decimal(10, 2) NOT NULL,
  subtotal_item decimal(10, 2) NOT NULL
);

CREATE TABLE avaliacoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  produto_id uuid NOT NULL REFERENCES produtos(id) ON DELETE CASCADE,
  usuario_id uuid NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  pedido_id uuid NOT NULL REFERENCES pedidos(id),
  nota int NOT NULL CHECK (nota BETWEEN 1 AND 5),
  comentario text,
  criado_em timestamp NOT NULL DEFAULT now()
);

CREATE TABLE favoritos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id uuid NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  produto_id uuid NOT NULL REFERENCES produtos(id) ON DELETE CASCADE,
  criado_em timestamp NOT NULL DEFAULT now(),
  UNIQUE (usuario_id, produto_id)
);

CREATE TABLE administradores (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome varchar(255) NOT NULL,
  email varchar(255) UNIQUE NOT NULL,
  senha_hash varchar(255) NOT NULL,
  papel varchar(20) NOT NULL DEFAULT 'gerente' CHECK (papel IN ('admin', 'gerente')),
  criado_em timestamp NOT NULL DEFAULT now()
);

CREATE TABLE produto_metricas_semanais (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  produto_id uuid NOT NULL REFERENCES produtos(id) ON DELETE CASCADE,
  semana_referencia date NOT NULL,
  buscas int NOT NULL DEFAULT 0,
  visualizacoes int NOT NULL DEFAULT 0,
  adicoes_carrinho int NOT NULL DEFAULT 0,
  vendas int NOT NULL DEFAULT 0,
  pontuacao_final decimal(10, 4) NOT NULL DEFAULT 0,
  UNIQUE (produto_id, semana_referencia)
);
