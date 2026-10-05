-- Checkout de convidado: permite finalizar pedido sem cadastro previo
-- e capturar o opt-in de e-mails promocionais.

ALTER TABLE usuarios
  ADD COLUMN IF NOT EXISTS conta_convidado boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS aceita_promocoes boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS razao_social varchar(255),
  ADD COLUMN IF NOT EXISTS cnpj varchar(20);
