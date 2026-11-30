-- Permite cadastrar um preço fixo (R$) pro conjunto e pra caixa fechada, como alternativa ao
-- desconto percentual. Quando preenchido, o preço fixo manda -- o percentual continua existindo
-- e funcionando normalmente pros produtos que não usarem o preço fixo (NULL = sem preço fixo,
-- comportamento igual ao de hoje).
ALTER TABLE produtos ADD COLUMN preco_fixo_conjunto decimal(10,2);
ALTER TABLE produtos ADD COLUMN preco_fixo_caixa decimal(10,2);
