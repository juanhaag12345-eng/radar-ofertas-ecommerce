-- Adiciona preco de custo, snapshot de custo por item vendido e historico de entrada/saida de oferta,
-- usados pelo dashboard admin para calcular margem de lucro e impacto de ofertas nas vendas.

ALTER TABLE produtos ADD COLUMN preco_custo decimal(10,2);

ALTER TABLE itens_pedido ADD COLUMN preco_custo_unitario decimal(10,2);

CREATE TABLE produto_oferta_historico (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  produto_id uuid NOT NULL REFERENCES produtos(id) ON DELETE CASCADE,
  em_oferta boolean NOT NULL,
  alterado_em timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_produto_oferta_historico_produto ON produto_oferta_historico(produto_id, alterado_em);

-- Registra o estado atual dos produtos ja em oferta, como marco inicial para o calculo de impacto.
INSERT INTO produto_oferta_historico (produto_id, em_oferta, alterado_em)
SELECT id, true, now() FROM produtos WHERE em_oferta = true;
