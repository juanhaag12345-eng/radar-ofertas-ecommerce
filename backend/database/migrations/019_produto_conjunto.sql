-- Generaliza o modo de venda do produto: antes só dava pra vender por unidade, só caixa fechada,
-- ou "ambos". Agora são 3 flags independentes -- o lojista liga qualquer combinação das 3
-- (inclusive só uma delas) e cada uma tem seu próprio preço calculado a partir do preço normal
-- da unidade (preco_original/preco_promocional) com um desconto percentual próprio.
ALTER TABLE produtos ADD COLUMN vende_unidade boolean NOT NULL DEFAULT true;
ALTER TABLE produtos ADD COLUMN vende_conjunto boolean NOT NULL DEFAULT false;
ALTER TABLE produtos ADD COLUMN vende_caixa boolean NOT NULL DEFAULT false;

-- Migra os produtos já cadastrados (modo_venda 'unidade' | 'caixa_fechada' | 'ambos') pros novos
-- flags, mantendo exatamente o que já está publicado no site.
UPDATE produtos SET
  vende_unidade = (modo_venda IN ('unidade', 'ambos')),
  vende_caixa = (modo_venda IN ('caixa_fechada', 'ambos'));

-- Conjunto: um pacote com uma quantidade de unidades definida pelo lojista (ex: "kit com 5"),
-- com desconto percentual próprio sobre o preço normal da unidade -- igual ao mecanismo da
-- caixa fechada abaixo, só que num tamanho intermediário.
ALTER TABLE produtos ADD COLUMN quantidade_conjunto int;
ALTER TABLE produtos ADD COLUMN desconto_conjunto_percentual decimal(5,2) NOT NULL DEFAULT 0;
ALTER TABLE produtos ADD COLUMN nome_conjunto varchar(255);

-- Desconto percentual explícito da caixa fechada sobre o preço normal da unidade. Antes esse
-- desconto só existia implicitamente (preco_promocional já vinha reduzido); agora fica
-- evidente e configurável separadamente, igual ao do conjunto. Começa em 0 pra não mudar o
-- preço de nenhum produto já cadastrado.
ALTER TABLE produtos ADD COLUMN desconto_caixa_percentual decimal(5,2) NOT NULL DEFAULT 0;
