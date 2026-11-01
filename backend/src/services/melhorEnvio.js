const pool = require('../db');
const { estimarCaixaParcial } = require('./embalagem');
const { modoVendaEfetivo, precoUnitarioBase, multiplicadorCaixa } = require('./precificacao');

const BASE_URL = 'https://melhorenvio.com.br';
const SERVICOS = '1,2,3,4,12,15,16,17,22,27,31,32,33,34,35';

// Cache em memória do access/refresh token do Melhor Envio. Carregado do banco (se já foi
// renovado antes) ou das variáveis de ambiente na primeira chamada do processo.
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
// sem precisar de intervenção manual, e persistimos o resultado para sobreviver a reinícios.
async function renovarAccessToken() {
  await carregarTokens();

  if (!refreshTokenCache) {
    throw new Error('Integração com o Melhor Envio não está configurada (sem refresh token).');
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
    throw new Error(data?.message || 'Não foi possível renovar o token do Melhor Envio.');
  }

  accessTokenCache = data.access_token;
  if (data.refresh_token) refreshTokenCache = data.refresh_token;

  await salvarToken('melhor_envio_access_token', accessTokenCache);
  await salvarToken('melhor_envio_refresh_token', refreshTokenCache);
}

// Peso da caixa fechada cheia. Se o lojista informou o peso real da caixa já pronta
// (caixa_peso_cheio_kg, pesada com o produto dentro), usamos esse valor direto — é o mais
// confiável, porque veio de uma balança real. Sem esse valor, caímos no cálculo estimado:
// peso da embalagem vazia + peso de 1 unidade × quantidade de unidades por caixa.
function pesoCaixaCheia(produto, unidadesPorCaixa) {
  const pesoCheioInformado = Number(produto.caixa_peso_cheio_kg || 0);
  if (pesoCheioInformado > 0) return pesoCheioInformado;
  return Number(produto.caixa_peso_kg || 0) + unidadesPorCaixa * Number(produto.peso_kg || 0);
}

// Peso "só da embalagem vazia" a usar nos cálculos de caixa parcial. Quando o lojista informou
// o peso real da caixa cheia, derivamos a embalagem vazia subtraindo o peso das unidades —
// assim o peso real pesado na balança também melhora a estimativa da caixa parcial.
function pesoEmbalagemVaziaEfetiva(produto, unidadesPorCaixa) {
  const pesoCheioInformado = Number(produto.caixa_peso_cheio_kg || 0);
  if (pesoCheioInformado > 0) {
    return Math.max(0, pesoCheioInformado - unidadesPorCaixa * Number(produto.peso_kg || 0));
  }
  return Number(produto.caixa_peso_kg || 0);
}

// Monta os volumes (pacotes) que serão cotados no Melhor Envio a partir dos produtos do carrinho.
// Produtos sem embalagem fechada cadastrada mantêm o comportamento antigo: dimensão da unidade x quantidade.
//
// Só a caixa fechada tem embalagem própria cadastrada (caixa_altura_cm etc.). Unidade avulsa e
// conjunto não têm embalagem dedicada -- pra efeito de frete, os dois são tratados como "N
// unidades soltas": se o produto tem embalagem de caixa fechada cadastrada, estimamos quantas
// caixas cheias + quanto sobra (igual já fazíamos pra unidade avulsa); senão, usa a dimensão da
// unidade x a quantidade real de unidades. `produto.quantidade` no carrinho é sempre a
// quantidade de "pacotes" do modo escolhido (caixas, conjuntos ou unidades soltas) -- aqui
// convertemos isso pra unidades físicas reais antes de calcular o volume.
function construirVolumes(produtos) {
  const volumes = [];

  produtos.forEach((produto) => {
    const modoEfetivo = modoVendaEfetivo(produto, produto.tipo_venda);
    const precoUnitario = precoUnitarioBase(produto, modoEfetivo);
    const unidadesPorCaixa = Number(produto.unidades_por_caixa) || 0;
    const temEmbalagemFechada = unidadesPorCaixa > 0 && produto.caixa_altura_cm;

    // Quantidade de unidades físicas reais que esse item representa (conjunto e unidade avulsa
    // vêm em "pacotes" do tamanho de multiplicadorCaixa; caixa fechada é tratada à parte abaixo).
    const unidadesPorPacote = multiplicadorCaixa(produto, modoEfetivo);
    const unidadesReais = Number(produto.quantidade) * unidadesPorPacote;

    if (modoEfetivo === 'caixa_fechada' || !temEmbalagemFechada) {
      const dims = modoEfetivo === 'caixa_fechada'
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
        quantity: modoEfetivo === 'caixa_fechada' ? produto.quantidade : unidadesReais,
      });
      return;
    }

    // Venda em unidade avulsa ou conjunto, mas o produto tem embalagem de caixa fechada
    // cadastrada: separa em caixas fechadas inteiras + uma caixa estimada para o restante de
    // unidades, usando a quantidade real de unidades (não a quantidade de pacotes do carrinho).
    const caixasFechadas = Math.floor(unidadesReais / unidadesPorCaixa);
    const resto = unidadesReais % unidadesPorCaixa;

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
      // Soma uma fração proporcional do peso da embalagem fechada, já que essa caixa
      // parcial leva menos unidades que a caixa cheia.
      const pesoEmbalagemProporcional = (resto / unidadesPorCaixa) * pesoEmbalagemVaziaEfetiva(produto, unidadesPorCaixa);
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

  // Token expirado: renova automaticamente com o refresh token e tenta de novo, uma única vez.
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
      prazo: `chega em até ${opcao.delivery_time} dias úteis`,
      valor: Number(opcao.price),
    }));
}

module.exports = { calcularFrete };
