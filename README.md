# Radar Ofertas — Ecommerce

Pacote com tudo que foi definido e prototipado até agora. Use este README como ponto de partida.

## O que tem nesta pasta

| Arquivo | O que é |
|---|---|
| 01-homepage.html | Página inicial do site |
| 02-login-cadastro.html | Tela de login e criação de conta do cliente |
| 03-produto-carrinho.html | Página de produto + carrinho lateral |
| 04-endereco-frete.html | Etapa de endereço e escolha de frete (checkout) |
| 05-pagamento.html | Etapa de pagamento (Pix, cartão, boleto) + confirmação |
| 06-painel-administrativo.html | Painel admin: produtos, categorias, pedidos, cupons, relatórios |
| 07-modelo-de-dados.md | Estrutura completa do banco de dados |
| 08-arquitetura-tecnica.md | Stack técnica, estrutura de pastas, variáveis de ambiente, checklist prático |

Abra qualquer `.html` direto no navegador para visualizar.

## Resumo do projeto (cole isto nas "Instruções do projeto" do Claude Projects)

```
Radar Ofertas é um ecommerce próprio (não é agregador de afiliados nem marketplace)
focado inicialmente na categoria de Alimentos. O lojista cadastra os produtos
manualmente, um a um, pelo painel administrativo.

Identidade visual: baseada na logo (radar, binóculo, tag de desconto), paleta
preto/amarelo/dourado/vermelho, tipografia Bungee (títulos) + Manrope (texto) +
Space Mono (preços e códigos).

Stack técnica definida: Frontend em React, Backend em Node.js, banco de dados
PostgreSQL, hospedagem sugerida Vercel (frontend) + Railway/Render (backend/banco).

Integrações contratadas:
- Pagamento: Mercado Pago (Checkout Transparente / Payment Bricks) — Pix, cartão e boleto
- Frete: Melhor Envio (calcula Correios, Jadlog e outras transportadoras numa API só)

Funcionalidades do cliente: login/cadastro, favoritos, histórico de pedidos,
frete calculado automaticamente, cupons de desconto.

Painel administrativo: cadastro de produtos (com upload gradual de fotos),
cadastro de categorias, controle de estoque, gestão de pedidos, cupons,
relatórios de vendas.

Regras de negócio importantes:
- Frete grátis, devolução grátis e garantia são configuráveis POR PRODUTO
  no admin (frete_gratis_ativo + valor mínimo; devolucao_gratis_ativo + dias;
  garantia_ativo + dias + descrição) — nunca uma regra global do site.
- "Compra 100% segura" é um selo institucional fixo, sempre exibido, sem opção
  de desligar.
- "Mais buscados da semana" usa critério automático: buscas + visualizações +
  carrinho + vendas em janela de 7 dias, com possibilidade de fixar produtos
  manualmente enquanto não há volume de dados suficiente.
- Categorias podem ser criadas tanto na aba "Categorias" quanto direto do
  formulário de cadastro de produto.

Consulte os arquivos 07-modelo-de-dados.md e 08-arquitetura-tecnica.md para
os detalhes técnicos completos antes de tomar decisões de implementação.
```

## Como usar isso no Claude Projects

1. Acesse claude.ai/projects e clique em "+ New Project"
2. Nomeie como "Radar Ofertas - Ecommerce"
3. Em "Project Knowledge", envie os 8 arquivos desta pasta
4. Em "Instruções do projeto", cole o bloco de texto acima
5. A partir daí, qualquer conversa nova dentro desse projeto já nasce com todo esse contexto — sem precisar reexplicar nada
