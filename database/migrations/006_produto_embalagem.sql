ALTER TABLE produtos ADD COLUMN modo_venda varchar(20) NOT NULL DEFAULT 'unidade' CHECK (modo_venda IN ('unidade', 'caixa_fechada'));
ALTER TABLE produtos ADD COLUMN unidades_por_caixa int;
ALTER TABLE produtos ADD COLUMN caixa_peso_kg decimal(10, 3);
ALTER TABLE produtos ADD COLUMN caixa_altura_cm int;
ALTER TABLE produtos ADD COLUMN caixa_largura_cm int;
ALTER TABLE produtos ADD COLUMN caixa_comprimento_cm int;
