const { Resend } = require('resend');

const resend = process.env.RESEND_API_KEY ? new Resend(process.env.RESEND_API_KEY) : null;

const CORES = {
  preto: '#0B2D58',
  amarelo: '#FF7A00',
  dourado: '#CC5F00',
  vermelho: '#E4402F',
  verde: '#16A34A',
  creme: '#F2F4F7',
};

const WHATSAPP = '5547991286191';
const REMETENTE = 'Radar de Ofertas <pedidos@radarofertasaqui.com>';

function formatPreco(valor) {
  return Number(valor || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function extrairDiasPrazo(prazoTexto) {
  if (!prazoTexto) return null;
  const match = String(prazoTexto).match(/(\d+)/);
  return match ? Number(match[1]) : null;
}

function montarLinhaItem(item) {
  return (
    '<tr>' +
    '<td style="padding:12px 0;border-bottom:1px solid #E7ECF3;color:#16233B;font-size:14px;">' +
    item.produto_nome +
    '<br/><span style="color:#8A93A6;font-size:12.5px;">Qtd: ' + item.quantidade + '</span>' +
    '</td>' +
    '<td style="padding:12px 0;border-bottom:1px solid #E7ECF3;color:#16233B;font-size:14px;text-align:right;white-space:nowrap;">' +
    'R$ ' + formatPreco(item.subtotal_item) +
    '</td>' +
    '</tr>'
  );
}

function montarHtmlConfirmacao(dados) {
  const pedido = dados.pedido;
  const usuario = dados.usuario;
  const endereco = dados.endereco;
  const itens = dados.itens;

  const diasPrazo = extrairDiasPrazo(pedido.frete_prazo);
  const previsaoDias = diasPrazo != null ? diasPrazo + 2 : null;
  const linkWhatsapp = 'https://wa.me/' + WHATSAPP;
  const itensHtml = itens.map(montarLinhaItem).join('');
  const primeiroNome = (usuario.nome || '').split(' ')[0];

  let enderecoTexto = '';
  if (endereco) {
    enderecoTexto =
      endereco.rua + ', ' + endereco.numero +
      (endereco.complemento ? ' - ' + endereco.complemento : '') + '<br/>' +
      endereco.bairro + ' - ' + endereco.cidade + '/' + endereco.estado + '<br/>' +
      'CEP ' + endereco.cep;
  }

  const blocoPrevisao = previsaoDias != null
    ? '<div style="background:rgba(255,122,0,0.1);border:1px solid ' + CORES.amarelo + ';border-radius:8px;padding:12px 16px;margin-bottom:24px;font-size:13.5px;color:#B35900;">' +
      '📦 <strong>Previsão de chegada:</strong> até ' + previsaoDias + ' dias úteis' +
      '</div>'
    : '';

  const linhaDesconto = Number(pedido.valor_desconto) > 0
    ? '<tr><td style="padding:4px 0;font-size:13px;color:' + CORES.verde + ';">Desconto</td>' +
      '<td style="padding:4px 0;font-size:13px;color:' + CORES.verde + ';text-align:right;">- R$ ' + formatPreco(pedido.valor_desconto) + '</td></tr>'
    : '';

  const blocoEndereco = enderecoTexto
    ? '<h3 style="font-size:14px;color:#0B2D58;margin:0 0 8px;">Endereço de entrega</h3>' +
      '<p style="font-size:13.5px;color:#46536B;line-height:1.6;margin:0 0 24px;">' + enderecoTexto + '</p>'
    : '';

  return (
    '<!doctype html>' +
    '<html lang="pt-BR">' +
    '<body style="margin:0;padding:0;background:' + CORES.creme + ';font-family:Arial, Helvetica, sans-serif;">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:' + CORES.creme + ';padding:24px 0;">' +
    '<tr><td align="center">' +
    '<table role="presentation" width="100%" style="max-width:560px;background:#ffffff;border-radius:14px;overflow:hidden;">' +
    '<tr><td style="background:' + CORES.preto + ';padding:24px 32px;border-bottom:3px solid ' + CORES.amarelo + ';">' +
    '<span style="font-family:Arial,sans-serif;font-weight:800;color:' + CORES.amarelo + ';font-size:18px;letter-spacing:0.5px;">RADAR DE OFERTAS</span>' +
    '</td></tr>' +
    '<tr><td style="padding:32px;">' +
    '<div style="width:56px;height:56px;border-radius:50%;background:#E7F4EA;color:' + CORES.verde + ';font-size:28px;line-height:56px;text-align:center;margin-bottom:20px;">&#10003;</div>' +
    '<h1 style="margin:0 0 8px;font-size:20px;color:#0B2D58;">Pedido confirmado!</h1>' +
    '<p style="margin:0 0 20px;font-size:14px;color:#46536B;line-height:1.6;">Oi, ' + primeiroNome + '! Recebemos seu pagamento e já estamos preparando tudo para o envio.</p>' +
    '<div style="display:inline-block;background:' + CORES.creme + ';padding:8px 16px;border-radius:8px;font-weight:700;font-size:15px;color:#0B2D58;margin-bottom:20px;">Pedido #' + pedido.numero + '</div>' +
    blocoPrevisao +
    '<h3 style="font-size:14px;color:#0B2D58;margin:0 0 10px;">Itens do pedido</h3>' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:16px;">' + itensHtml + '</table>' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:24px;">' +
    '<tr><td style="padding:4px 0;font-size:13px;color:#46536B;">Subtotal</td>' +
    '<td style="padding:4px 0;font-size:13px;color:#46536B;text-align:right;">R$ ' + formatPreco(pedido.subtotal) + '</td></tr>' +
    '<tr><td style="padding:4px 0;font-size:13px;color:#46536B;">Frete</td>' +
    '<td style="padding:4px 0;font-size:13px;color:#46536B;text-align:right;">' + (Number(pedido.valor_frete) === 0 ? 'Grátis' : 'R$ ' + formatPreco(pedido.valor_frete)) + '</td></tr>' +
    linhaDesconto +
    '<tr><td style="padding:10px 0 0;font-size:16px;font-weight:700;color:#0B2D58;border-top:1px solid #E7ECF3;">Total</td>' +
    '<td style="padding:10px 0 0;font-size:16px;font-weight:700;color:#0B2D58;text-align:right;border-top:1px solid #E7ECF3;">R$ ' + formatPreco(pedido.valor_total) + '</td></tr>' +
    '</table>' +
    blocoEndereco +
    '<a href="' + linkWhatsapp + '" style="display:inline-block;background:#25D366;color:#ffffff;text-decoration:none;font-weight:700;font-size:14px;padding:12px 20px;border-radius:8px;">💬 Falar no WhatsApp</a>' +
    '</td></tr>' +
    '<tr><td style="background:' + CORES.creme + ';padding:20px 32px;text-align:center;font-size:11.5px;color:#8A93A6;">' +
    'Radar de Ofertas &middot; contato@radarofertasaqui.com &middot; WhatsApp (47) 99128-6191<br/>' +
    'Você recebeu este e-mail porque fez um pedido em radarofertasaqui.com' +
    '</td></tr>' +
    '</table>' +
    '</td></tr>' +
    '</table>' +
    '</body>' +
    '</html>'
  );
}

async function enviarEmailConfirmacaoPedido(dados) {
  const pedido = dados.pedido;
  const usuario = dados.usuario;
  const endereco = dados.endereco;
  const itens = dados.itens;

  if (!resend) {
    console.warn('[email] RESEND_API_KEY nao configurada - e-mail de confirmacao nao enviado para o pedido ' + pedido.numero);
    return;
  }
  if (!usuario || !usuario.email) {
    console.warn('[email] Pedido ' + pedido.numero + ' sem e-mail de usuario - envio ignorado.');
    return;
  }
  try {
    await resend.emails.send({
      from: REMETENTE,
      to: usuario.email,
      subject: 'Pedido ' + pedido.numero + ' confirmado - Radar de Ofertas',
      html: montarHtmlConfirmacao({ pedido: pedido, usuario: usuario, endereco: endereco, itens: itens }),
    });
  } catch (err) {
    console.error('[email] Falha ao enviar e-mail de confirmacao do pedido ' + pedido.numero + ':', err.message);
  }
}

module.exports = { enviarEmailConfirmacaoPedido };
