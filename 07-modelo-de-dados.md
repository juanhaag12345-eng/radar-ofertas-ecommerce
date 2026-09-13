# Radar Ofertas — Modelo de dados

Documento de referência técnica para o desenvolvimento do banco de dados. Cobre todas as entidades discutidas no projeto: catálogo, clientes, pedidos, cupons e avaliações.

---

## 1. usuarios (clientes)

Conta do cliente final da loja (não confundir com `administradores`, que acessa o painel).

| Campo | Tipo | Observações |
|---|---|---|
| id | uuid (PK) | |
| nome | string | |
| email | string, único | usado no login |
| senha_hash | string | nunca armazenar senha em texto puro |
| telefone | string | usado também na tela de pedidos do admin |
| data_nascimento | date | opcional |
| criado_em | timestamp | |
| atualizado_em | timestamp | |

## 2. enderecos

Um cliente pode ter mais de um endereço salvo (casa, trabalho, etc).

| Campo | Tipo | Observações |
|---|---|---|
| id | uuid (PK) | |
| usuario_id | uuid (FK → usuarios) | |
| apelido | string | ex: "Casa", "Trabalho" |
| cep | string | |
| rua, numero, complemento, bairro, cidade, estado | string | |
| padrao | boolean | endereço usado por padrão no checkout |

## 3. categorias

| Campo | Tipo | Observações |
|---|---|---|
| id | uuid (PK) | |
| nome | string | ex: "Café e derivados" |
| icone | string | emoji ou url do ícone |
| status | enum: ativa, pausada | |
| ordem_exibicao | int | ordem na vitrine/menu |

## 4. produtos

Contém também as três configurações que variam por produto (frete, devolução, garantia), conforme definido no painel administrativo.

| Campo | Tipo | Observações |
|---|---|---|
| id | uuid (PK) | |
| categoria_id | uuid (FK → categorias) | |
| nome | string | |
| descricao | text | |
| preco_original | decimal | |
| preco_promocional | decimal | nullable — se vazio, não há desconto |
| estoque_atual | int | |
| estoque_minimo_alerta | int | dispara o aviso de "estoque baixo" no admin |
| status | enum: ativo, pausado | |
| frete_gratis_ativo | boolean | |
| frete_gratis_valor_minimo | decimal | nullable, só relevante se ativo |
| devolucao_gratis_ativo | boolean | |
| devolucao_gratis_dias | int | nullable, só relevante se ativo |
| garantia_ativo | boolean | |
| garantia_dias | int | nullable |
| garantia_descricao | string | nullable |
| criado_em / atualizado_em | timestamp | |

> **Nota:** "Compra 100% segura" não é um campo desta tabela — é um selo institucional fixo, renderizado direto no front-end para todos os produtos.

## 5. produto_imagens

| Campo | Tipo | Observações |
|---|---|---|
| id | uuid (PK) | |
| produto_id | uuid (FK → produtos) | |
| url | string | |
| ordem | int | ordem de exibição na galeria |
| principal | boolean | imagem de capa (usada nos cards) |

## 6. pedidos

| Campo | Tipo | Observações |
|---|---|---|
| id | uuid (PK) | |
| numero | string | ex: "RO-1042", exibido ao cliente e no admin |
| usuario_id | uuid (FK → usuarios) | |
| endereco_entrega_id | uuid (FK → enderecos) | |
| cupom_id | uuid (FK → cupons) | nullable |
| subtotal | decimal | soma dos itens, sem frete/desconto |
| valor_frete | decimal | |
| valor_desconto | decimal | |
| valor_total | decimal | |
| status | enum: pagamento_pendente, pago, em_preparacao, enviado, entregue, cancelado | |
| forma_pagamento | enum: pix, cartao, boleto | |
| gateway_transacao_id | string | ID do pagamento retornado pelo Mercado Pago — essencial para consultar status e estornar |
| gateway_status | string | status bruto retornado pelo Mercado Pago (pode ser mais detalhado que o enum interno `status`) |
| criado_em / atualizado_em | timestamp | |

## 7. itens_pedido

| Campo | Tipo | Observações |
|---|---|---|
| id | uuid (PK) | |
| pedido_id | uuid (FK → pedidos) | |
| produto_id | uuid (FK → produtos) | |
| quantidade | int | |
| preco_unitario | decimal | **snapshot** do preço no momento da compra (não deve mudar se o preço do produto mudar depois) |
| subtotal_item | decimal | quantidade × preco_unitario |

## 8. cupons

| Campo | Tipo | Observações |
|---|---|---|
| id | uuid (PK) | |
| codigo | string, único | ex: "RADAR15" |
| tipo | enum: percentual, valor_fixo, frete_gratis | |
| valor | decimal | percentual ou valor fixo, conforme o tipo |
| valor_minimo_pedido | decimal | nullable |
| data_inicio / data_validade | date | |
| limite_uso_total | int | nullable = ilimitado |
| limite_uso_por_cliente | int | evita reuso indevido |
| usos_atuais | int | contador |
| status | enum: ativo, pausado, expirado | |

## 9. avaliacoes

| Campo | Tipo | Observações |
|---|---|---|
| id | uuid (PK) | |
| produto_id | uuid (FK → produtos) | |
| usuario_id | uuid (FK → usuarios) | |
| pedido_id | uuid (FK → pedidos) | garante que só quem comprou avalia |
| nota | int (1 a 5) | |
| comentario | text | |
| criado_em | timestamp | |

## 10. favoritos

| Campo | Tipo | Observações |
|---|---|---|
| id | uuid (PK) | |
| usuario_id | uuid (FK → usuarios) | |
| produto_id | uuid (FK → produtos) | |
| criado_em | timestamp | |

Restrição: par (usuario_id, produto_id) deve ser único.

## 11. administradores

Login separado do cliente final — é quem acessa o painel administrativo.

| Campo | Tipo | Observações |
|---|---|---|
| id | uuid (PK) | |
| nome | string | |
| email | string, único | |
| senha_hash | string | |
| papel | enum: admin, gerente | controla permissões dentro do painel |
| criado_em | timestamp | |

## 12. produto_metricas_semanais

Alimenta o critério automático da seção "Mais buscados da semana", definido anteriormente: ranking por buscas + visualizações + carrinho + vendas em janela de 7 dias.

| Campo | Tipo | Observações |
|---|---|---|
| id | uuid (PK) | |
| produto_id | uuid (FK → produtos) | |
| semana_referencia | date | início da semana calculada |
| buscas | int | |
| visualizacoes | int | |
| adicoes_carrinho | int | |
| vendas | int | |
| pontuacao_final | decimal | calculada por um peso definido para cada métrica |

---

## Relacionamentos (resumo)

- Um **usuário** pode ter vários **endereços**, **pedidos**, **avaliações** e **favoritos**.
- Uma **categoria** contém vários **produtos**.
- Um **produto** pertence a uma categoria, tem várias **imagens**, pode aparecer em vários **itens de pedido**, receber várias **avaliações** e ser salvo como **favorito** por vários usuários.
- Um **pedido** pertence a um usuário, tem um endereço de entrega, pode usar um **cupom**, e contém vários **itens de pedido**.
- Um **cupom** pode ser usado em vários pedidos (respeitando os limites de uso).

## Regras de negócio já definidas no projeto

1. **Frete grátis, devolução grátis e garantia são configuráveis por produto**, não globais — cada produto no admin define suas próprias regras.
2. **"Compra 100% segura" é fixa e institucional** — aparece em todos os produtos, sem opção de desligar.
3. **"Mais buscados da semana" usa critério automático** (buscas + visualizações + carrinho + vendas, janela de 7 dias), com possibilidade de fixar produtos manualmente enquanto a loja não tem volume de dados suficiente.
4. **`preco_unitario` em itens_pedido é um snapshot** — o preço não muda retroativamente em pedidos já feitos, mesmo que o produto mude de preço depois.
5. **Categorias podem ser criadas tanto na aba "Categorias" quanto direto do formulário de cadastro de produto**, no painel administrativo.
6. **Todos os pagamentos (Pix, cartão e boleto) são processados pelo Mercado Pago**, via Checkout Transparente (Payment Bricks) — o formulário fica com a identidade do Radar Ofertas, mas quem processa a transação por trás é a API do Mercado Pago. O número de cartão nunca passa pelo nosso servidor (tokenização feita pelo SDK deles).
