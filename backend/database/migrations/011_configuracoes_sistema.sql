-- Tabela genérica de configurações do sistema (chave/valor), usada para persistir tokens
-- de integrações externas (ex: access/refresh token do Melhor Envio) que precisam ser
-- renovados automaticamente sem depender de reconfigurar variáveis de ambiente.
 
CREATE TABLE configuracoes_sistema (
chave text PRIMARY KEY,
valor text,
atualizado_em timestamptz NOT NULL DEFAULT now()
);
