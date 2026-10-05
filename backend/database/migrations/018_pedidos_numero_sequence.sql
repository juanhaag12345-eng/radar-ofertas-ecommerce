-- Corrige a geracao do numero do pedido (RO-xxxx).
-- Antes usava COUNT(*) FROM pedidos, que nao e seguro: duas requisicoes
-- concorrentes podem ler a mesma contagem e gerar o mesmo numero, e se
-- qualquer pedido for removido a contagem fica incompativel com os
-- numeros ja usados. Isso causava "duplicate key value violates unique
-- constraint pedidos_numero_key" ao finalizar um pedido.
-- Uma sequence do Postgres resolve isso: cada chamada a nextval() e
-- atomica e nunca repete um valor, mesmo com requisicoes simultaneas.
DO $$
DECLARE
  max_num INT;
BEGIN
  SELECT COALESCE(MAX(CAST(SUBSTRING(numero FROM 'RO-(\d+)') AS INT)), 1000)
    INTO max_num
    FROM pedidos;

  EXECUTE format('CREATE SEQUENCE IF NOT EXISTS pedidos_numero_seq START WITH %s', max_num + 1);
END $$;
