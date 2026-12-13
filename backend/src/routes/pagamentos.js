const { Router } = require('express');
const crypto = require('crypto');
const pool = require('../db');
const autenticar = require('../middlewares/auth');
const { payment } = require('../services/mercadopago');
const { criarPedido, atualizarPedidoComPagamento } = require('../services/pedidos');

const router = Router();
router.use(autenticar);

function nomeSobrenome(nome) {
  const partes = (nome || '').trim().split(' ');
  return { first_name: partes[0] || nome, last_name: partes.slice(1).join(' ') || '-' };
}

// Repassa o Device ID gerado pelo SDK do Mercado Pago no navegador do cliente (window.MP_DEVICE_SESSION_ID)
// na criacao do pagamento, usando a opcao "meliSessionId" que o SDK ja reconhece nativamente (ela vira o
// header X-Meli-Session-Id por baixo dos panos). O Mercado Pago usa esse identificador no seu motor de
// prevencao a fraude -- sem ele, a integracao perde pontos na "Qualidade da integracao" (item obrigatorio
// "Identificador do dispositivo") e tende a ter o parcelamento e a aprovacao de pagamentos mais restritos,
// independente do cartao do cliente.
//
// IMPORTANTE: nao passar isso como `{ headers: { 'X-meli-session-id': ... } }` -- o SDK (v3.2.0) monta o
// header Authorization assim: Object.assign({ headers: { Authorization: ... } }, config.options). Como
// Object.assign faz merge raso, um `headers` propria dentro de requestOptions SUBSTITUI inteiramente esse
// objeto (apagando o Authorization) em vez de somar os dois. Foi exatamente isso que quebrou todo
// pagamento com cartao/Pix/boleto a partir de 03/12 sempre que o Device ID estava presente (basicamente
// sempre): o Mercado Pago passou a recusar com "authorization value not present" porque a propria chamada
// deixava de se autenticar. Usando `meliSessionId` (um campo que o SDK reconhece e mescla direitinho nos
// headers por baixo, sem tocar no Authorization) o problema some.
function headersDispositivo(deviceId) {
  return deviceId ? { meliSessionId: String(deviceId) } : {};
}

function mensagemErroPedido(err) {
  if (err.code === '23505') {
    return 'Não foi possível gerar seu pedido agora. Tente novamente em instantes.';
  }
  if (err.message && /não encontrado/i.test(err.message)) {
    return err.message;
  }
  return 'Não foi possível processar seu pedido. Tente novamente em instantes.';
}

router.post('/pix', async (req, res) => {
  const { itens, enderecoId, frete, cupomCodigo, nome, email, cpf, deviceId } = req.body;

  let pedido;
  try {
    pedido = await criarPedido({ usuarioId: req.usuarioId, itens, enderecoId, frete, cupomCodigo, formaPagamento: 'pix' });
  } catch (err) {
    return res.status(400).json({ erro: mensagemErroPedido(err) });
  }

  try {
    const resultado = await payment.create({
      body: {
        transaction_amount: Number(pedido.valor_total),
        description: `Pedido ${pedido.numero} — Radar Ofertas`,
        payment_method_id: 'pix',
        external_reference: pedido.id,
        payer: {
          email,
          ...nomeSobrenome(nome),
          identification: { type: 'CPF', number: cpf.replace(/\D/g, '') },
        },
      },
      requestOptions: { idempotencyKey: crypto.randomUUID(), ...headersDispositivo(deviceId) },
    });

    await atualizarPedidoComPagamento(pedido.id, resultado);

    res.json({
      pedidoId: pedido.id,
      pedidoNumero: pedido.numero,
      status: resultado.status,
      qrCode: resultado.point_of_interaction?.transaction_data?.qr_code,
      qrCodeBase64: resultado.point_of_interaction?.transaction_data?.qr_code_base64,
    });
  } catch (err) {
    await pool.query("UPDATE pedidos SET status = 'cancelado' WHERE id = $1", [pedido.id]);
    res.status(400).json({ erro: 'Não foi possível gerar o pagamento Pix.', detalhe: err.message });
  }
});

// Pedido com "pagar na entrega": usado quando o cliente escolhe a opção de
// combinar a retirada/entrega direto com a loja (ver frete 'combinar' no
// checkout). O pedido é criado normalmente, mas sem cobrança pelo Mercado
// Pago — o pagamento (Pix) é combinado e feito pessoalmente na entrega.
router.post('/combinar', async (req, res) => {
  const { itens, enderecoId, frete, cupomCodigo } = req.body;

  try {
    const pedido = await criarPedido({ usuarioId: req.usuarioId, itens, enderecoId, frete, cupomCodigo, formaPagamento: 'pix' });
    res.json({ pedidoId: pedido.id, pedidoNumero: pedido.numero, status: pedido.status });
  } catch (err) {
    res.status(400).json({ erro: mensagemErroPedido(err) });
  }
});

router.post('/cartao', async (req, res) => {
  const { itens, enderecoId, frete, cupomCodigo, nome, email, cpf, token, installments, paymentMethodId, issuerId, deviceId } = req.body;

  let pedido;
  try {
    pedido = await criarPedido({ usuarioId: req.usuarioId, itens, enderecoId, frete, cupomCodigo, formaPagamento: 'cartao', parcelas: Number(installments) || 1 });
  } catch (err) {
    return res.status(400).json({ erro: mensagemErroPedido(err) });
  }

  try {
    const resultado = await payment.create({
      body: {
        transaction_amount: Number(pedido.valor_total),
        token,
        payment_method_id: paymentMethodId,
        ...(issuerId ? { issuer_id: Number(issuerId) } : {}),
        description: `Pedido ${pedido.numero} — Radar Ofertas`,
        installments: Number(installments) || 1,
        external_reference: pedido.id,
        payer: {
          email,
          ...nomeSobrenome(nome),
          identification: { type: 'CPF', number: cpf.replace(/\D/g, '') },
        },
      },
      requestOptions: { idempotencyKey: crypto.randomUUID(), ...headersDispositivo(deviceId) },
    });

    await atualizarPedidoComPagamento(pedido.id, resultado);

    res.json({
      pedidoId: pedido.id,
      pedidoNumero: pedido.numero,
      status: resultado.status,
      statusDetail: resultado.status_detail,
    });
  } catch (err) {
    console.error('[MP] Erro ao processar pagamento com cartao:', err?.cause ?? err);
    await pool.query("UPDATE pedidos SET status = 'cancelado' WHERE id = $1", [pedido.id]);
    res.status(400).json({ erro: 'Pagamento recusado.', detalhe: err.message });
  }
});

router.post('/boleto', async (req, res) => {
  const { itens, enderecoId, frete, cupomCodigo, nome, email, cpf, endereco, deviceId } = req.body;

  let pedido;
  try {
    pedido = await criarPedido({ usuarioId: req.usuarioId, itens, enderecoId, frete, cupomCodigo, formaPagamento: 'boleto' });
  } catch (err) {
    return res.status(400).json({ erro: mensagemErroPedido(err) });
  }

  try {
    const resultado = await payment.create({
      body: {
        transaction_amount: Number(pedido.valor_total),
        description: `Pedido ${pedido.numero} — Radar Ofertas`,
        payment_method_id: 'bolbradesco',
        external_reference: pedido.id,
        payer: {
          email,
          ...nomeSobrenome(nome),
          identification: { type: 'CPF', number: cpf.replace(/\D/g, '') },
          address: {
            zip_code: endereco.cep.replace(/\D/g, ''),
            street_name: endereco.rua,
            street_number: endereco.numero,
            neighborhood: endereco.bairro,
            city: endereco.cidade,
            federal_unit: endereco.estado,
          },
        },
      },
      requestOptions: { idempotencyKey: crypto.randomUUID(), ...headersDispositivo(deviceId) },
    });

    await atualizarPedidoComPagamento(pedido.id, resultado);

    res.json({
      pedidoId: pedido.id,
      pedidoNumero: pedido.numero,
      status: resultado.status,
      boletoUrl: resultado.transaction_details?.external_resource_url,
      linhaDigitavel: resultado.barcode?.content,
    });
  } catch (err) {
    await pool.query("UPDATE pedidos SET status = 'cancelado' WHERE id = $1", [pedido.id]);
    res.status(400).json({ erro: 'Não foi possível gerar o boleto.', detalhe: err.message });
  }
});

router.get('/status/:pedidoId', async (req, res) => {
  const { rows } = await pool.query(
    'SELECT * FROM pedidos WHERE id = $1 AND usuario_id = $2',
    [req.params.pedidoId, req.usuarioId]
  );
  const pedido = rows[0];

  if (!pedido) {
    return res.status(404).json({ erro: 'Pedido não encontrado.' });
  }

  if (pedido.status === 'pagamento_pendente' && pedido.gateway_transacao_id) {
    const resultado = await payment.get({ id: pedido.gateway_transacao_id });
    const atualizado = await atualizarPedidoComPagamento(pedido.id, resultado);
    return res.json({ numero: atualizado.numero, status: atualizado.status });
  }

  res.json({ numero: pedido.numero, status: pedido.status });
});

module.exports = router;
