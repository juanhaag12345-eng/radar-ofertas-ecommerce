-- Dois novos tipos de evento de analytics, pra dar visibilidade do funil de compra:
-- 'calculou_frete' (o cliente calculou o frete, na página do produto ou no checkout) e
-- 'pedido_criado' (o cliente chegou a finalizar o pedido, em qualquer forma de pagamento --
-- pix, cartão, boleto ou combinar na entrega). Junto com os eventos já existentes
-- ('pageview' e 'view_produto'), isso dá pra montar o funil completo: visitante -> viu
-- produto -> calculou frete -> chegou no pagamento (via pageview de /checkout/pagamento) ->
-- finalizou o pedido.
DO $$
DECLARE
  nome_constraint text;
BEGIN
  SELECT con.conname INTO nome_constraint
  FROM pg_constraint con
  JOIN pg_class rel ON rel.oid = con.conrelid
  WHERE rel.relname = 'eventos_analytics' AND con.contype = 'c'
    AND pg_get_constraintdef(con.oid) ILIKE '%tipo%';

  IF nome_constraint IS NOT NULL THEN
    EXECUTE format('ALTER TABLE eventos_analytics DROP CONSTRAINT %I', nome_constraint);
  END IF;
END $$;

ALTER TABLE eventos_analytics ADD CONSTRAINT eventos_analytics_tipo_check
  CHECK (tipo IN ('pageview', 'view_produto', 'calculou_frete', 'pedido_criado'));
