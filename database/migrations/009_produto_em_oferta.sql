-- Permite marcar manualmente quais produtos aparecem nas Ofertas do dia e no radar da home.
ALTER TABLE produtos
  ADD COLUMN em_oferta boolean NOT NULL DEFAULT false;
  
