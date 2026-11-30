-- Promoção em destaque: popup chamativo que aparece ao abrir o site, com um produto
-- escolhido pelo admin e uma contagem regressiva. Só existe uma ativa por vez -- ativar
-- uma nova desativa a anterior (ver backend/src/routes/admin/destaque.js).
CREATE TABLE destaque_promocao (
  id serial PRIMARY KEY,
  produto_id integer NOT NULL REFERENCES produtos(id) ON DELETE CASCADE,
  ativo boolean NOT NULL DEFAULT true,
  termina_em timestamp NOT NULL,
  criado_em timestamp NOT NULL DEFAULT now()
);

CREATE INDEX idx_destaque_promocao_ativo ON destaque_promocao (ativo, termina_em);
