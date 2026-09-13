-- Dimensões e peso do produto, exigidos pela API de cálculo de frete do Melhor Envio.

ALTER TABLE produtos
  ADD COLUMN peso_kg decimal(6, 3) NOT NULL DEFAULT 0.3,
  ADD COLUMN altura_cm int NOT NULL DEFAULT 10,
  ADD COLUMN largura_cm int NOT NULL DEFAULT 15,
  ADD COLUMN comprimento_cm int NOT NULL DEFAULT 20;
