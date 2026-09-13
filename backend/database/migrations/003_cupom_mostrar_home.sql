-- Permite marcar um cupom para aparecer em destaque na homepage.
ALTER TABLE cupons
  ADD COLUMN mostrar_home boolean NOT NULL DEFAULT false;
