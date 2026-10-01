-- Permite vender o mesmo produto por unidade avulsa E por caixa fechada ao mesmo tempo,
-- e um preço de venda específico para quem compra abaixo de 1 caixa fechada.
ALTER TABLE produtos DROP CONSTRAINT IF EXISTS produtos_modo_venda_check;
ALTER TABLE produtos ADD CONSTRAINT produtos_modo_venda_check CHECK (modo_venda IN ('unidade', 'caixa_fechada', 'ambos'));

ALTER TABLE produtos ADD COLUMN IF NOT EXISTS preco_unidade_avulsa decimal(10, 2);

-- Guarda se cada item do pedido foi comprado por unidade avulsa ou caixa fechada,
-- pra manter o histórico correto quando o produto vende dos dois jeitos.
ALTER TABLE itens_pedido ADD COLUMN IF NOT EXISTS tipo_venda varchar(20);
