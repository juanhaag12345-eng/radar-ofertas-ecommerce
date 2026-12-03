# Sede dos Agentes

Depósito + escritório 3D da operação Mercado Livre (JD STORE) · Radar Ofertas · Distribuidora Müller,
com 7 agentes de IA (Claude) que monitoram, simulam margem, propõem e executam após aprovação do Diretor.

- `server/` — API Express, Postgres (schema `sede`), conectores (Müller/LifeApps, Mercado Livre, Radar Ofertas), agentes.
- `web/` — escritório 3D (Three.js) + painéis.

## Variáveis (Railway)
| Variável | Para quê |
|---|---|
| `DATABASE_URL` | Postgres do Painel de Vendas (`${{postgres.DATABASE_URL}}`) — a Sede usa só o schema `sede` e lê `public.mercadolivre_credentials` / `public.sales` |
| `MERCADOLIVRE_CLIENT_ID` / `MERCADOLIVRE_CLIENT_SECRET` | mesmo app ML do Painel (`${{web2.…}}`) para renovar o token |
| `SEDE_SECRET` | cifra senhas salvas e sessões |
| `SEDE_CODIGO_CONVITE` | código para criar contas além da primeira |
| `ANTHROPIC_API_KEY` | opcional — também pode ser salva pela tela Conexões |
| `SEDE_MCP_CHAVE` / `SEDE_MCP_EMAIL` | opcionais — ligam o conector do Claude em `/mcp/<chave>` (chave com 32+ caracteres, e-mail de um Diretor). O endereço completo é um segredo: quem o tiver pode aprovar propostas. Para revogar, troque a chave |

## Rodar local
```
npm install && npm run build && DATABASE_URL=postgres://… npm start
```
