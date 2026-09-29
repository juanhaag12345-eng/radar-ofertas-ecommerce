CREATE TABLE eventos_analytics (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tipo varchar(30) NOT NULL CHECK (tipo IN ('pageview', 'view_produto')),
  produto_id uuid REFERENCES produtos(id) ON DELETE SET NULL,
  usuario_id uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  sessao_id varchar(64) NOT NULL,
  pagina varchar(255),
  dispositivo varchar(20) CHECK (dispositivo IN ('mobile', 'desktop')),
  criado_em timestamp NOT NULL DEFAULT now()
);

CREATE INDEX idx_eventos_analytics_tipo_criado_em ON eventos_analytics (tipo, criado_em);
CREATE INDEX idx_eventos_analytics_produto_id ON eventos_analytics (produto_id) WHERE produto_id IS NOT NULL;
CREATE INDEX idx_eventos_analytics_sessao_id ON eventos_analytics (sessao_id);
