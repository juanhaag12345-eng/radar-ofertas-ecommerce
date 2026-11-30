// Edge Middleware do Vercel: serve meta tags de Open Graph (title/description/image)
// pré-renderizadas para bots de preview de link (WhatsApp, Facebook, Twitter/X,
// Telegram, Discord, Slack, LinkedIn...) quando eles acessam /produto/:id.
//
// Por quê: o site é uma SPA em React — o <head> é estático (sempre o mesmo título
// genérico) porque esses bots não executam JavaScript, só leem o HTML bruto da
// primeira resposta. Sem isso, o preview do link no WhatsApp nunca mostra a foto
// nem o nome do produto, só o card genérico do site.
//
// Para visitantes normais (sem user-agent de bot), a função não intercepta nada:
// o Vercel continua servindo a SPA normalmente.

export const config = {
  matcher: '/produto/:id*',
};

const BOT_UA_REGEX =
  /facebookexternalhit|Facebot|WhatsApp|Twitterbot|TelegramBot|Slackbot|LinkedInBot|Discordbot|Pinterest|SkypeUriPreview|vkShare|redditbot|Googlebot|bingbot|Applebot|WhatsApp Business/i;

const API_BASE = 'https://api.radarofertasaqui.com/api';
const SITE_BASE = 'https://radarofertasaqui.com';

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatarPreco(valor) {
  return Number(valor).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export default async function middleware(request) {
  const userAgent = request.headers.get('user-agent') || '';
  if (!BOT_UA_REGEX.test(userAgent)) {
    return; // não é bot de preview — deixa a SPA normal ser servida
  }

  const url = new URL(request.url);
  const match = url.pathname.match(/^\/produto\/([^/]+)\/?$/);
  const id = match && match[1];
  if (!id) {
    return;
  }

  try {
    const resposta = await fetch(`${API_BASE}/produtos/${id}`, {
      headers: { accept: 'application/json' },
    });
    if (!resposta.ok) {
      return;
    }
    const produto = await resposta.json();

    const nome = produto.nome || 'Oferta';
    const precoOriginal = Number(produto.preco_original);
    const precoPromo = produto.preco_promocional ? Number(produto.preco_promocional) : precoOriginal;
    const temDesconto = precoPromo < precoOriginal - 0.001;

    const descricao = temDesconto
      ? `De R$ ${formatarPreco(precoOriginal)} por R$ ${formatarPreco(precoPromo)} — Radar de Ofertas`
      : `Por R$ ${formatarPreco(precoPromo)} — Radar de Ofertas`;

    const imagens = Array.isArray(produto.imagens) ? produto.imagens : [];
    const imagemPrincipal = imagens.find((img) => img.principal) || imagens[0];
    const imagemUrl = imagemPrincipal?.url || `${SITE_BASE}/logo.svg`;
    const pageUrl = `${SITE_BASE}/produto/${id}`;

    const titulo = `${nome} — Radar de Ofertas`;

    const html = `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="UTF-8" />
<title>${escapeHtml(titulo)}</title>
<meta name="description" content="${escapeHtml(descricao)}" />
<meta property="og:type" content="product" />
<meta property="og:site_name" content="Radar de Ofertas" />
<meta property="og:title" content="${escapeHtml(nome)}" />
<meta property="og:description" content="${escapeHtml(descricao)}" />
<meta property="og:image" content="${escapeHtml(imagemUrl)}" />
<meta property="og:url" content="${escapeHtml(pageUrl)}" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:title" content="${escapeHtml(nome)}" />
<meta name="twitter:description" content="${escapeHtml(descricao)}" />
<meta name="twitter:image" content="${escapeHtml(imagemUrl)}" />
</head>
<body></body>
</html>`;

    return new Response(html, {
      status: 200,
      headers: { 'content-type': 'text/html; charset=utf-8' },
    });
  } catch (err) {
    return; // qualquer erro: deixa seguir pro comportamento normal da SPA
  }
}
