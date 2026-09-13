# Radar Ofertas — Arquitetura técnica

Documento de referência para o desenvolvimento. Define a stack, como as peças se conectam e o que precisa ser preparado antes de começar a programar.

---

## 1. Stack recomendada

| Camada | Tecnologia | Por quê |
|---|---|---|
| Frontend | React | já definido no projeto; boa integração com as bibliotecas de checkout do Mercado Pago |
| Backend | Node.js + Express (ou NestJS) | mesma linguagem do frontend (JavaScript/TypeScript), facilita achar desenvolvedores e reaproveitar código |
| Banco de dados | PostgreSQL | robusto para relações (pedidos, itens, estoque) e transações — importante para não vender o mesmo estoque duas vezes |
| Autenticação | JWT (JSON Web Token) | um token para cliente, outro para administrador — nunca a mesma sessão |
| Hospedagem frontend | Vercel ou Netlify | deploy automático a cada atualização, certificado SSL grátis |
| Hospedagem backend + banco | Railway, Render ou um VPS (ex: DigitalOcean) | dependendo do orçamento; Railway/Render são mais simples para começar |
| Armazenamento de imagens | Cloudinary ou S3 (AWS) | fotos de produtos não devem ficar salvas direto no servidor da aplicação |

---

## 2. Autenticação: cliente vs. administrador

São **dois sistemas de login separados**, como já está no modelo de dados (`usuarios` vs `administradores`):

- **Cliente**: login opcional para navegar, obrigatório para comprar, favoritar e ver histórico.
- **Administrador**: login sempre obrigatório para acessar `/admin`, com um "papel" (admin ou gerente) que poderia futuramente limitar o que cada pessoa pode fazer no painel.

Nunca usar o mesmo token/sessão para os dois — um cliente autenticado não deve, por exemplo, conseguir acessar rotas do painel administrativo trocando uma URL.

---

## 3. Estrutura de pastas sugerida

```
radar-ofertas/
├── frontend/                 → aplicação React (site + área do cliente)
│   ├── src/
│   │   ├── pages/            → Home, Produto, Carrinho, Pagamento, Login...
│   │   ├── components/       → Header, ProductCard, CartDrawer...
│   │   ├── services/         → chamadas para a API (axios/fetch)
│   │   └── context/          → carrinho, usuário logado
│
├── admin/                     → painel administrativo (pode ser um app React separado ou uma rota protegida do mesmo frontend)
│
├── backend/                   → API
│   ├── src/
│   │   ├── routes/            → /produtos, /pedidos, /cupons, /categorias...
│   │   ├── controllers/
│   │   ├── models/            → mapeamento das tabelas do modelo de dados
│   │   ├── services/
│   │   │   ├── mercadopago.js → integração de pagamento
│   │   │   └── frete.js       → integração com a API do Melhor Envio
│   │   └── middlewares/       → autenticação, validação
│
└── database/
    └── migrations/            → scripts de criação das tabelas (baseado no modelo de dados)
```

---

## 4. Principais rotas da API (exemplos)

| Rota | Método | O que faz |
|---|---|---|
| `/api/produtos` | GET | lista produtos (com filtro de categoria) |
| `/api/produtos/:id` | GET | detalhes de um produto |
| `/api/categorias` | GET / POST | listar / criar categoria |
| `/api/carrinho` | GET / POST | ver / atualizar carrinho do usuário |
| `/api/pedidos` | POST | criar pedido |
| `/api/pedidos/:id/pagamento` | POST | envia o pagamento para o Mercado Pago |
| `/api/cupons/validar` | POST | verifica se um cupom é válido para o carrinho atual |
| `/api/admin/produtos` | POST / PUT | criar/editar produto (rota protegida, só admin) |

---

## 5. Variáveis de ambiente necessárias

Nada disso deve ir para o código-fonte — sempre em variáveis de ambiente (`.env`), fora do controle de versão (Git):

```
DATABASE_URL=              (conexão com o PostgreSQL)
JWT_SECRET=                (chave para gerar tokens de login)
MERCADOPAGO_ACCESS_TOKEN=  (pega no painel de desenvolvedor do Mercado Pago)
MERCADOPAGO_PUBLIC_KEY=
MELHOR_ENVIO_API_TOKEN=    (token de acesso da API do Melhor Envio — cálculo de frete e geração de etiquetas)
CLOUDINARY_URL=            (ou credenciais do S3)
```

---

## 6. O que fazer agora — checklist prático

Ordem sugerida para sair do protótipo e começar a construir de verdade:

- [ ] **1. Criar conta no Mercado Pago Developers** (https://www.mercadopago.com.br/developers) e gerar as credenciais de teste (sandbox) — permite simular pagamentos sem dinheiro real
  - ✅ Public key de teste já obtida e usada no protótipo (`radar-ofertas-pagamento.html`)
  - ⚠️ **Access token de teste já foi gerado, mas AINDA NÃO foi usado em lugar nenhum.** Guarde-o em local seguro (gerenciador de senhas). Ele só entra no projeto no passo 6, dentro de `backend/src/services/mercadopago.js` e do arquivo `.env` do servidor — nunca antes disso, e nunca em nenhum arquivo de frontend.
- [ ] **2. Decidir a hospedagem** (Vercel + Railway é a combinação mais simples para começar sem gerenciar servidor)
- [ ] **3. Criar o banco de dados PostgreSQL** e rodar as migrations baseadas no documento do modelo de dados
- [ ] **4. Criar conta no Melhor Envio** (https://melhorenvio.com.br) e gerar o token de acesso da API — decisão já tomada: o cálculo de frete (Correios, Jadlog, etc.) e a geração de etiquetas de envio serão feitos por essa plataforma, em vez de integrar cada transportadora separadamente
- [ ] **5. Registrar o domínio do site** (ex: radarofertas.com.br), se ainda não tiver
- [ ] **6. Iniciar o desenvolvimento** — esse é o momento de sair do protótipo (HTML estático) e construir a aplicação real, com backend e banco de dados persistente. **É aqui, e só aqui, que o access token do Mercado Pago entra em cena** (no `.env` do backend). Essa parte é feita com mais robustez em um ambiente de desenvolvimento completo, como o Claude Code.

Os itens 1, 2, 4 e 5 dependem de decisões e cadastros que só você pode fazer (contas, domínio, contratos). Assim que tiver isso em mãos, o item 6 pode começar.
