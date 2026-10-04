ALTER TABLE produto_imagens ADD COLUMN tipo varchar(20) NOT NULL DEFAULT 'caixa';
ALTER TABLE produtos ADD COLUMN nome_unidade_avulsa varchar(255);
