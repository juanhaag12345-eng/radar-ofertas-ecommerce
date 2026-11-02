-- Dá pra caixa fechada ter seu proprio nome de anuncio, igual unidade avulsa (nome_unidade_avulsa)
-- e conjunto (nome_conjunto) ja tinham. Fica em branco (usa produtos.nome) se o lojista nao preencher.
ALTER TABLE produtos ADD COLUMN nome_caixa varchar(255);
