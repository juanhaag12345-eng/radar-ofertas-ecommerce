const pool = require('../db');
const { estimarCaixaParcial } = require('./embalagem');
 
const BASE_URL = 'https://melhorenvio.com.br';
const SERVICOS = '1,2,3,4,15,16,17,22,31,32';
 
// Cache em memÃ³ria do access/refresh token do Melhor Envio. Carregado do banco (se jÃ¡ foi
// renovado antes) ou das variÃ¡veis de ambiente na primeira chamada do processo.
let accessTokenCache = null;
let refreshTokenCache = null;
let tokensCarregados = false;
 
async function carregarTokens() {
if (tokensCarregados) return;
 
const { rows } = await pool.query(
"SELECT chave, valor FROM configuracoes_sistema WHERE chave IN ('melhor_envio_access_token','melhor_envio_refresh_token')"
);
const doBanco = Object.fromEntries(rows.map((r) => [r.chave, r.valor]));
 
accessTokenCache = doBanco.melhor_envio_access_token || process.env.MELHOR_ENVIO_ACCESS_TOKEN;
refreshTokenCache = doBanco.melhor_envio_refresh_token || process.env.MELHOR_ENVIO_REFRESH_TOKEN;
tokensCarregados = true;
}
 
async function salvarToken(chave, valor) {
if (!valor) return;
await pool.query(
`INSERT INTO configuracoes_sistema (chave, valor, atualizado_em) VALUES ($1, $2, now())
ON CONFLICT (chave) DO UPDATE SET valor = $2, atualizado_em = now()`,
[chave, valor]
);
}
 
// O access token do Melhor Envio expira periodicamente. Quando isso acontece, a API responde
// com 401 "Unauthenticated.". Usamos o refresh token guardado para pedir um novo access token
// sem precisar de intervenÃ§Ã£o manual, e persistimos o resultado para sobreviver a reinÃ­cios.
async function renovarAccessToken() {
await carregarTokens();
 
if (!refreshTokenCache) {
throw new Error('IntegraÃ§Ã£o com o Melhor Envio nÃ£o estÃ¡ configurada (sem refresh token).');
}
 
const response = await fetch(`${BASE_URL}/oauth/token`, {
method: 'POST',
headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
body: JSON.stringify({
grant_type: 'refresh_token',
client_id: process.env.MELHOR_ENVIO_CLIENT_ID,
client_secret: process.env.MELHOR_ENVIO_CLIENT_SECRET,
refresh_token: refreshTokenCache,
}),
});
 
const data = await response.json().catch(() => null);
 
if (!response.ok || !data?.access_token) {
throw new Error(data?.message || 'NÃ£o foi possÃ­vel renovar o token do Melhor Envio.');
}
 
accessTokenCache = data.access_token;
if (data.refresh_token) refreshTokenCache = data.refresh_token;
 
await salvarToken('melhor_envio_access_token', accessTokenCache);
await salvarToken('melhor_envio_refresh_token', refreshTokenCache);
}
 
// Peso de uma caixa fechada cheia = peso da embalagem vazia + peso dos produtos que ela leva.
// caixa_peso_kg cadastrado no produto Ã© sÃ³ o peso da embalagem em si (vazia).
function pesoCaixaCheia(produto, unidadesPorCaixa) {
return Number(produto.caixa_peso_kg || 0) + unidadesPorCaixa * Number(produto.peso_kg || 0);
}
 
// Monta os volumes (pacotes) que serÃ£o cotados no Melhor Envio a partir dos produtos do carrinho.
// Produtos sem embalagem fechada cadastrada mantÃªm o comportamento antigo: dimensÃ£o da unidade x quantidade.
function construirVolumes(produtos) {
const volumes = [];
 
produtos.forEach((produto) => {
const precoUnitario = Number(produto.preco_promocional ?? produto.preco_original);
const unidadesPorCaixa = Number(produto.unidades_por_caixa) || 0;
const temEmbalagemFechada = unidadesPorCaixa > 0 && produto.caixa_altura_cm;
 
if (produto.modo_venda === 'caixa_fechada' || !temEmbalagemFechada) {
const dims = produto.modo_venda === 'caixa_fechada'
? {
largura: produto.caixa_largura_cm,
altura: produto.caixa_altura_cm,
comprimento: produto.caixa_comprimento_cm,
peso: pesoCaixaCheia(produto, unidadesPorCaixa),
valor: precoUnitario * unidadesPorCaixa,
}
: {
largura: produto.largura_cm,
altura: produto.altura_cm,
comprimento: produto.comprimento_cm,
peso: produto.peso_kg,
valor: precoUnitario,
};
 
volumes.push({
id: produto.id,
width: dims.largura,
height: dims.altura,
length: dims.comprimento,
weight: Number(dims.peso),
insurance_value: dims.valor,
quantity: produto.quantidade,
});
return;
}
 
// Venda em unidade avulsa, mas o produto tem embalagem fechada cadastrada: separa em
// caixas fechadas inteiras + uma caixa estimada para o restante de unidades avulsas.
const caixasFechadas = Math.floor(produto.quantidade / unidadesPorCaixa);
const resto = produto.quantidade % unidadesPorCaixa;
 
if (caixasFechadas > 0) {
volumes.push({
id: `${produto.id}-caixa`,
width: produto.caixa_largura_cm,
height: produto.caixa_altura_cm,
length: produto.caixa_comprimento_cm,
weight: pesoCaixaCheia(produto, unidadesPorCaixa),
insurance_value: precoUnitario * unidadesPorCaixa,
quantity: caixasFechadas,
});
}
 
if (resto > 0) {
const caixaEstimada = estimarCaixaParcial(produto, resto, {
altura: produto.caixa_altura_cm,
largura: produto.caixa_largura_cm,
comprimento: produto.caixa_comprimento_cm,
});
// Soma uma fraÃ§Ã£o proporcional do peso da embalagem fechada, jÃ¡ que essa caixa
// parcial leva menos unidades que a caixa cheia.
const pesoEmbalagemProporcional = (resto / unidadesPorCaixa) * Number(produto.caixa_peso_kg || 0);
volumes.push({
id: `${produto.id}-parcial`,
width: caixaEstimada.largura,
height: caixaEstimada.altura,
length: caixaEstimada.comprimento,
weight: caixaEstimada.peso + pesoEmbalagemProporcional,
insurance_value: precoUnitario * resto,
quantity: 1,
});
}
});
 
return volumes;
}
 
async function chamarCalculo({ cepDestino, produtos }) {
return fetch(`${BASE_URL}/api/v2/me/shipment/calculate`, {
method: 'POST',
headers: {
'Content-Type': 'application/json',
Accept: 'application/json',
Authorization: `Bearer ${accessTokenCache}`,
'User-Agent': process.env.MELHOR_ENVIO_USER_AGENT,
},
body: JSON.stringify({
from: { postal_code: process.env.MELHOR_ENVIO_CEP_ORIGEM.replace(/\D/g, '') },
to: { postal_code: cepDestino.replace(/\D/g, '') },
services: SERVICOS,
products: construirVolumes(produtos),
}),
});
}
 
async function calcularFrete({ cepDestino, produtos }) {
await carregarTokens();
 
let response = await chamarCalculo({ cepDestino, produtos });
 
// Token expirado: renova automaticamente com o refresh token e tenta de novo, uma Ãºnica vez.
if (response.status === 401) {
await renovarAccessToken();
response = await chamarCalculo({ cepDestino, produtos });
}
 
const data = await response.json().catch(() => null);
 
if (!response.ok) {
throw new Error(data?.message || 'Erro ao calcular frete no Melhor Envio.');
}
 
if (!Array.isArray(data)) {
throw new Error('Resposta inesperada do Melhor Envio ao calcular o frete.');
}
 
return data
.filter((opcao) => !opcao.error)
.map((opcao) => ({
id: String(opcao.id),
transportadora: `${opcao.company.name} - ${opcao.name}`,
prazo: `chega em atÃ© ${opcao.delivery_time} dias Ãºteis`,
valor: Number(opcao.price),
}));
}
 
module.exports = { calcularFrete };
 
