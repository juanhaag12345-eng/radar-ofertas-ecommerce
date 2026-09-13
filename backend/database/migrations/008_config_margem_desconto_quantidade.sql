CREATE TABLE config_loja (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  margem_minima decimal(6,2) NOT NULL DEFAULT 15,
  margem_padrao decimal(6,2) NOT NULL DEFAULT 30,
  margem_ideal decimal(6,2) NOT NULL DEFAULT 50
);

INSERT INTO config_loja (margem_minima, margem_padrao, margem_ideal) VALUES (15, 30, 50);

CREATE TABLE produto_descontos_quantidade (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  produto_id uuid NOT NULL REFERENCES produtos(id) ON DELETE CASCADE,
  quantidade_minima int NOT NULL,
  desconto_percentual decimal(5,2) NOT NULL
);
