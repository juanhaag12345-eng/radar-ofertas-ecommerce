import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useCart, precoComDescontoQtd } from '../../context/CartContext';
import { precoComTaxaCartao, PARCELAS_PADRAO_CARTAO } from '../../utils/precoProduto';
import { getMe, pagarPix, pagarCartao, pagarBoleto, confirmarPedidoCombinar, statusPagamento, registrarEvento } from '../../services/api';
import CheckoutHeader from '../../components/CheckoutHeader';
import CheckoutSteps from '../../components/CheckoutSteps';
import { EMPRESA } from '../../constants/empresa';
import { formatarCPF, formatarNumeroCartao, formatarValidade, formatarCVV } from '../../utils/mascaras';

function formatPreco(valor) {
  return Number(valor).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function apenasNumeros(valor) {
  return (valor || '').replace(/\D/g, '');
}

function extrairDiasPrazo(prazoTexto) {
  if (!prazoTexto) return null;
  const match = String(prazoTexto).match(/(\d+)/);
  return match ? Number(match[1]) : null;
}

export default function CheckoutPagamento() {
  const navigate = useNavigate();
  const location = useLocation();
  const { items, subtotal, desconto, cupom } = useCart();

  const endereco = location.state?.endereco;
  const frete = location.state?.frete;

  const [usuario, setUsuario] = useState(null);
  const [metodo, setMetodo] = useState('pix');
  const [cpf, setCpf] = useState('');
  const [cartao, setCartao] = useState({ numero: '', nome: '', validade: '', cvv: '' });
  const [parcelas, setParcelas] = useState(1);
  const [installmentOptions, setInstallmentOptions] = useState([]);
  const [paymentMethodId, setPaymentMethodId] = useState(null);
  const [issuerId, setIssuerId] = useState(null);
  const [carregandoParcelas, setCarregandoParcelas] = useState(false);
  const mpRef = useRef(null);

  const [etapa, setEtapa] = useState('form'); // form | processando | pix-aguardando | cartao-pendente | boleto-gerado | success | failure
  const [erro, setErro] = useState('');
  const [resultado, setResultado] = useState(null);
  const pollRef = useRef(null);
  const conversionFiredRef = useRef(false);

  useEffect(() => {
  return () => clearInterval(pollRef.current);
}, []);

  useEffect(() => {
  if (etapa === 'success' && !conversionFiredRef.current) {
    conversionFiredRef.current = true;
    if (typeof window !== 'undefined' && typeof window.gtag === 'function') {
      window.gtag('event', 'purchase', {
        transaction_id: String(resultado?.numero || resultado?.pedidoNumero || ''),
        value: Number(total) || 0,
        currency: 'BRL',
        items: items.map((i) => ({
          item_id: i.produtoId,
          item_name: i.nome,
          quantity: i.quantidade,
          price: precoComDescontoQtd(i),
        })),
      });
      // Conversão "Compra" do Google Ads (necessária para o Google Ads reconhecer
      // a conversão; o evento "purchase" acima alimenta o GA4, não o Google Ads)
      window.gtag('event', 'conversion', {
        send_to: 'AW-18483620778/jpf8CIy7zpIdEKrX1u1E',
        value: Number(total) || 0,
        currency: 'BRL',
        transaction_id: String(resultado?.numero || resultado?.pedidoNumero || ''),
      });
    }
  }
}, [etapa]);

  const valorFrete = Number(frete?.valor || 0);
  const total = subtotal - desconto + valorFrete;
const totalExibido = metodo === 'cartao' ? precoComTaxaCartao(total, parcelas) : total;
  const ehEntregaCombinada = frete?.id === 'combinar';

  const numeroCartaoDigitos = apenasNumeros(cartao.numero);
  const cartaoBin = numeroCartaoDigitos.slice(0, 6);

  function getMp() {
    if (!mpRef.current) {
      mpRef.current = new window.MercadoPago(import.meta.env.VITE_MERCADOPAGO_PUBLIC_KEY, { locale: 'pt-BR' });
    }
    return mpRef.current;
  }

  // Inicializa o SDK do Mercado Pago assim que a pagina de pagamento abre, independente da forma de
  // pagamento escolhida -- isso faz o SDK comecar a coletar o Device ID (window.MP_DEVICE_SESSION_ID),
  // usado no antifraude do Mercado Pago. Sem enviar esse identificador, o Mercado Pago tende a liberar
  // menos opcoes de parcelamento e aprovar menos pagamentos (item "Identificador do dispositivo" na
  // Qualidade da integracao do app no painel do Mercado Pago).
  useEffect(() => {
    getMp();
  }, []);

  useEffect(() => {
    if (cartaoBin.length < 6) {
      setInstallmentOptions([]);
      setPaymentMethodId(null);
      setIssuerId(null);
      return;
    }
    let cancelado = false;
    setCarregandoParcelas(true);
    const mp = getMp();
    Promise.all([
      mp.getPaymentMethods({ bin: cartaoBin }),
      mp.getInstallments({ bin: cartaoBin, amount: String(total) }),
    ])
      .then(([metodosResp, parcelasResp]) => {
        if (cancelado) return;
        setPaymentMethodId(metodosResp.results?.[0]?.id || null);
        const opcoes = parcelasResp?.[0]?.payer_costs || [];
        setInstallmentOptions(opcoes);
        setIssuerId(parcelasResp?.[0]?.issuer?.id || null);
        setParcelas((atual) => (opcoes.some((o) => o.installments === atual) ? atual : opcoes[0]?.installments || 1));
      })
      .catch(() => {
        if (!cancelado) {
          setInstallmentOptions([]);
          setPaymentMethodId(null);
          setIssuerId(null);
        }
      })
      .finally(() => {
        if (!cancelado) setCarregandoParcelas(false);
      });
    return () => {
      cancelado = true;
    };
  }, [cartaoBin, total]);

  useEffect(() => {
    if (!localStorage.getItem('token')) {
      navigate('/login');
      return;
    }
    if (!endereco || !frete) {
      navigate('/checkout/endereco');
      return;
    }
    getMe().then((u) => {
      setUsuario(u);
      if (u?.cpf) setCpf((atual) => (atual ? atual : formatarCPF(u.cpf)));
    });
  }, []);

  useEffect(() => {
    return () => clearInterval(pollRef.current);
  }, []);

  function dadosBase() {
    return {
      itens: items.map((i) => ({ produtoId: i.produtoId, quantidade: i.quantidade, tipoVenda: i.tipoVenda })),
      enderecoId: endereco.id,
      frete: { valor: valorFrete, transportadora: frete.transportadora, prazo: frete.prazo },
      cupomCodigo: cupom?.codigo,
      nome: usuario.nome,
      email: usuario.email,
      cpf: apenasNumeros(cpf),
      deviceId: typeof window !== 'undefined' ? window.MP_DEVICE_SESSION_ID : undefined,
    };
  }

  function iniciarPolling(pedidoId) {
    pollRef.current = setInterval(async () => {
      const res = await statusPagamento(pedidoId);
      if (res.status === 'pago') {
        clearInterval(pollRef.current);
        setResultado({ numero: res.numero });
        setEtapa('success');
      }
    }, 5000);
  }

  async function pagarComPix() {
    setErro('');
    if (apenasNumeros(cpf).length !== 11) {
      setErro('Informe um CPF válido para continuar.');
      return;
    }
    setEtapa('processando');
    try {
      const res = await pagarPix(dadosBase());
      setResultado(res);
      registrarEvento('pedido_criado');
      setEtapa('pix-aguardando');
      iniciarPolling(res.pedidoId);
    } catch (err) {
      setErro(err.message);
      setEtapa('form');
    }
  }

  async function confirmarPagamentoNaEntrega() {
    setErro('');
    setEtapa('processando');
    try {
      const res = await confirmarPedidoCombinar(dadosBase());
      setResultado(res);
      registrarEvento('pedido_criado');
      setEtapa('combinar-entrega');
    } catch (err) {
      setErro(err.message);
      setEtapa('form');
    }
  }

  async function pagarComCartao(e) {
    e.preventDefault();
    setErro('');
    if (apenasNumeros(cpf).length !== 11) {
      setErro('Informe um CPF válido para continuar.');
      return;
    }
    if (!paymentMethodId) {
      setErro('Não foi possível identificar a bandeira do cartão.');
      return;
    }
    setEtapa('processando');
    try {
      const [mes, ano] = cartao.validade.split('/').map((s) => s.trim());
      const numeroCartao = apenasNumeros(cartao.numero);
      const mp = getMp();

      const tokenResp = await mp.createCardToken({
        cardNumber: numeroCartao,
        cardholderName: cartao.nome,
        cardExpirationMonth: mes,
        cardExpirationYear: ano?.length === 2 ? `20${ano}` : ano,
        securityCode: cartao.cvv,
        identificationType: 'CPF',
        identificationNumber: apenasNumeros(cpf),
      });

      const res = await pagarCartao({
        ...dadosBase(),
        token: tokenResp.id,
        installments: parcelas,
        paymentMethodId,
        issuerId,
      });
      setResultado(res);
      registrarEvento('pedido_criado');

      if (res.status === 'approved') {
        setEtapa('success');
      } else if (res.status === 'rejected') {
        setEtapa('failure');
      } else {
        setEtapa('cartao-pendente');
        iniciarPolling(res.pedidoId);
      }
    } catch (err) {
      setErro(err.message);
      setEtapa('form');
    }
  }

  async function pagarComBoleto() {
    setErro('');
    if (apenasNumeros(cpf).length !== 11) {
      setErro('Informe um CPF válido para continuar.');
      return;
    }
    setEtapa('processando');
    try {
      const res = await pagarBoleto({ ...dadosBase(), endereco });
      setResultado(res);
      registrarEvento('pedido_criado');
      setEtapa('boleto-gerado');
      iniciarPolling(res.pedidoId);
    } catch (err) {
      setErro(err.message);
      setEtapa('form');
    }
  }

  if (!usuario || !endereco || !frete) {
    return (
      <div className="checkout-page">
        <CheckoutHeader />
        <p className="empty-state">Carregando...</p>
      </div>
    );
  }

  const diasPrazoFrete = extrairDiasPrazo(frete.prazo);
  const previsaoEntregaDias = diasPrazoFrete != null ? diasPrazoFrete + 2 : null;

  return (
    <div className="checkout-page">
      <CheckoutHeader />
      <CheckoutSteps atual={3} />

      {etapa === 'processando' && (
        <div className="processing">
          <div className="spinner"></div>
          <h2>Processando pagamento...</h2>
          <p>Isso leva só alguns segundos, não feche esta página.</p>
        </div>
      )}

      {etapa === 'pix-aguardando' && (
        <div className="wrap">
          <div className="result">
            <div className="pix-box">
              <div className="qr">
                {resultado.qrCodeBase64 ? (
                  <img src={`data:image/png;base64,${resultado.qrCodeBase64}`} alt="QR Code Pix" />
                ) : (
                  '▦'
                )}
              </div>
              <p style={{ fontSize: '13px', marginBottom: '10px' }}>
                Escaneie o QR Code com o app do seu banco
              </p>
              <div className="copia">
                <input type="text" readOnly value={resultado.qrCode || ''} />
                <button onClick={() => navigator.clipboard.writeText(resultado.qrCode || '')}>
                  Copiar
                </button>
              </div>
              <p className="pix-note">O pedido é confirmado automaticamente após o pagamento</p>
            </div>
          </div>
        </div>
      )}

      {etapa === 'cartao-pendente' && (
        <div className="wrap">
          <div className="result">
            <div className="boleto-box">
              <div className="icon">⏳</div>
              <p>
                Seu pagamento está em análise pela operadora do cartão. Assim que for aprovado, seu
                pedido será confirmado automaticamente aqui.
              </p>
            </div>
          </div>
        </div>
      )}

      {etapa === 'boleto-gerado' && (
        <div className="wrap">
          <div className="result">
            <div className="boleto-box">
              <div className="icon">🧾</div>
              <p>O boleto foi gerado. O pedido é liberado assim que o pagamento for compensado.</p>
              <a className="btn-outline-dark" href={resultado.boletoUrl} target="_blank" rel="noreferrer">
                Ver boleto
              </a>
            </div>
          </div>
        </div>
      )}

      {etapa === 'combinar-entrega' && (
        <div className="wrap">
          <div className="result">
            <div className="result-icon ok">✓</div>
            <h2>Pedido confirmado!</h2>
            <p>Chega em até 2 dias úteis. Fale com a gente agora no WhatsApp para combinar o dia, horário e o pagamento.</p>
            <div className="order-number">#{resultado.pedidoNumero}</div>
            <div className="result-actions">
              <a
                className="btn-whatsapp"
                href={`https://wa.me/${EMPRESA.whatsapp}?text=${encodeURIComponent(
                  `Olá! Fiz o pedido #${resultado.pedidoNumero} no Radar de Ofertas e escolhi combinar a retirada/entrega. Podemos combinar o dia, horário e o pagamento?`
                )}`}
                target="_blank"
                rel="noreferrer"
              >
                💬 Falar no WhatsApp
              </a>
              <button className="btn-outline-dark" style={{ marginTop: '10px' }} onClick={() => navigate('/')}>
                Continuar comprando
              </button>
            </div>
          </div>
        </div>
      )}

      {etapa === 'success' && (
        <div className="wrap">
          <div className="result">
            <div className="result-icon ok">✓</div>
            <h2>Pedido confirmado!</h2>
            <p>Recebemos seu pagamento e já estamos preparando tudo.</p>
{previsaoEntregaDias != null && (
<p style={{ fontSize: '13px', color: '#46536B', marginTop: '-6px', marginBottom: '10px' }}>
📦 Previsão de chegada: até {previsaoEntregaDias} dias úteis
</p>
)}
            <div className="order-number">#{resultado.numero || resultado.pedidoNumero}</div>
            <div className="result-actions">
              <button className="btn-primary" style={{ marginTop: 0 }} onClick={() => navigate('/')}>
                Continuar comprando
              </button>
            </div>
          </div>
        </div>
      )}

      {etapa === 'failure' && (
        <div className="wrap">
          <div className="result">
            <div className="result-icon fail">✕</div>
            <h2>Não foi possível confirmar o pagamento</h2>
            <p>Seu pedido foi salvo, mas o pagamento não passou.</p>
            <div className="fail-reason">{resultado.statusDetail || 'Cartão recusado pela operadora.'}</div>
            <div className="result-actions">
              <button className="btn-primary" style={{ marginTop: 0 }} onClick={() => setEtapa('form')}>
                Tentar novamente
              </button>
            </div>
          </div>
        </div>
      )}

      {etapa === 'form' && (
        <div className="page active">
          <div className="wrap checkout-grid">
            <div>
              <div className="panel">
                <h3>Forma de pagamento</h3>

                {erro && <div className="form-erro">{erro}</div>}

                <div className="field">
                  <label>CPF do titular</label>
                  <input
                    type="text"
                    placeholder="000.000.000-00"
                    value={cpf}
                    onChange={(e) => setCpf(formatarCPF(e.target.value))}
                    inputMode="numeric"
                    maxLength={14}
                    required
                  />
                </div>

                <div className="method-options">
                  <div className={`method-card${metodo === 'pix' ? ' selected' : ''}`} onClick={() => setMetodo('pix')}>
                    <div className="ic">💰</div>
                    <div className="txt"><b>Pix</b><span>Aprovação imediata</span></div>
                    <div className="radio"></div>
                  </div>
                  <div className={`method-card${metodo === 'cartao' ? ' selected' : ''}`} onClick={() => setMetodo('cartao')}>
                    <div className="ic">💳</div>
                    <div className="txt"><b>Cartão de crédito</b><span>Em até 12x</span></div>
                    <div className="radio"></div>
                  </div>
                  <div className={`method-card${metodo === 'boleto' ? ' selected' : ''}`} onClick={() => setMetodo('boleto')}>
                    <div className="ic">🧾</div>
                    <div className="txt"><b>Boleto bancário</b><span>Compensação em até 2 dias úteis</span></div>
                    <div className="radio"></div>
                  </div>
                </div>

                {metodo === 'pix' && (
                  <div className="method-detail show">
                    <p style={{ fontSize: '13px', color: '#46536B', marginBottom: '14px' }}>
                      Ao confirmar, vamos gerar um QR Code Pix para você pagar.
                    </p>
                    <button className="btn-primary" onClick={pagarComPix}>
                      Gerar Pix
                    </button>

                    {ehEntregaCombinada && (
                      <>
                        <div className="pix-ou-divisor">ou</div>
                        <p style={{ fontSize: '13px', color: '#46536B', marginBottom: '14px' }}>
                          Pague na hora da entrega/retirada: o Pix é combinado direto com a gente pelo WhatsApp.
                        </p>
                        <button className="btn-outline-dark" onClick={confirmarPagamentoNaEntrega}>
                          Pagar na entrega
                        </button>
                      </>
                    )}
                  </div>
                )}

                {metodo === 'cartao' && (
                  <form className="method-detail show" onSubmit={pagarComCartao}>
                    <div className="field">
                      <label>Número do cartão</label>
                      <input
                        type="text"
                        placeholder="0000 0000 0000 0000"
                        value={cartao.numero}
                        onChange={(e) => setCartao({ ...cartao, numero: formatarNumeroCartao(e.target.value) })}
                        inputMode="numeric"
                        maxLength={23}
                        autoComplete="cc-number"
                        required
                      />
                    </div>
                    <div className="field">
                      <label>Nome impresso no cartão</label>
                      <input
                        type="text"
                        placeholder="Como está no cartão"
                        value={cartao.nome}
                        onChange={(e) => setCartao({ ...cartao, nome: e.target.value })}
                        autoComplete="cc-name"
                        required
                      />
                    </div>
                    <div className="field-row">
                      <div className="field">
                        <label>Validade</label>
                        <input
                          type="text"
                          placeholder="MM/AA"
                          value={cartao.validade}
                          onChange={(e) => setCartao({ ...cartao, validade: formatarValidade(e.target.value) })}
                          inputMode="numeric"
                          maxLength={5}
                          autoComplete="cc-exp"
                          required
                        />
                      </div>
                      <div className="field">
                        <label>CVV</label>
                        <input
                          type="text"
                          placeholder="000"
                          value={cartao.cvv}
                          onChange={(e) => setCartao({ ...cartao, cvv: formatarCVV(e.target.value) })}
                          inputMode="numeric"
                          maxLength={4}
                          autoComplete="cc-csc"
                          required
                        />
                      </div>
                    </div>
                    <div className="field">
                      <label>Parcelas</label>
                      <select
                        value={parcelas}
                        onChange={(e) => setParcelas(Number(e.target.value))}
                        disabled={carregandoParcelas || installmentOptions.length === 0}
                      >
                        {installmentOptions.length === 0 ? (
                          <option value={1}>
                            {carregandoParcelas ? 'Calculando parcelas...' : 'Digite o número do cartão'}
                          </option>
                        ) : (
                          installmentOptions.map((opt) => {
                            const totalParcela = precoComTaxaCartao(total, opt.installments);
                            const valorParcela = totalParcela / opt.installments;
                            return (
                              <option key={opt.installments} value={opt.installments}>
                                {opt.installments}x de R$ {formatPreco(valorParcela)} — total R$ {formatPreco(totalParcela)}
                              </option>
                            );
                          })
                        )}
                      </select>
                    </div>
                    <button className="btn-primary" type="submit">
                      Pagar com cartão
                    </button>
                  </form>
                )}

                {metodo === 'boleto' && (
                  <div className="method-detail show">
                    <div className="boleto-box">
                      <div className="icon">🧾</div>
                      <p>
                        O boleto será gerado após a confirmação e enviado para seu e-mail. O pedido é
                        liberado assim que o pagamento for compensado.
                      </p>
                      <button className="btn-outline-dark" onClick={pagarComBoleto}>
                        Gerar boleto
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div>
              <div className="panel">
                <h3>Resumo do pedido</h3>
                <div className="summary-items">
                  {items.map((item) => {
                    // Quantidade de unidades individuais dentro de cada caixa/conjunto -- usado só
                    // pra mostrar o valor final por unidade abaixo (ex.: preço de 1 pote de Nutella
                    // dentro da caixa C/6), nunca pra alterar o total cobrado, que continua sendo
                    // por caixa/conjunto comprado.
                    const unidadesPorItem = item.tipoVenda === 'caixa_fechada' && item.unidadesPorCaixa > 1 ? item.unidadesPorCaixa : 1;
                    const precoItemComTaxa = metodo === 'cartao' ? precoComTaxaCartao(precoComDescontoQtd(item), parcelas) : precoComDescontoQtd(item);
                    const precoUnidadeFinal = precoItemComTaxa / unidadesPorItem;
                    return (
                      <div className="summary-item" key={`${item.produtoId}-${item.tipoVenda || 'u'}`}>
                        <div className="thumb">🛒</div>
                        <div>
                          <div className="name">{item.nome}</div>
                          <div className="qty">Qtd: {item.quantidade}{item.tipoVenda === 'caixa_fechada' ? ' caixa(s)' : item.tipoVenda === 'conjunto' ? ' conjunto(s)' : ''}</div>
                          {unidadesPorItem > 1 && (
                            <div className="qty" style={{ fontSize: '11px', color: '#6B7690' }}>
                              R$ {formatPreco(precoUnidadeFinal)} / unidade{metodo === 'cartao' ? ` (no cartão, ${parcelas}x)` : ''} — frete à parte
                            </div>
                          )}
                        </div>
                        <div className="price">R$ {formatPreco(precoComDescontoQtd(item) * item.quantidade)}</div>
                      </div>
                    );
                  })}
                </div>
                <div className="summary-row">
                  <span>Subtotal</span>
                  <span>R$ {formatPreco(subtotal)}</span>
                </div>
                <div className="summary-row">
                  <span>Frete</span>
                  <span className={valorFrete === 0 ? 'green' : ''}>
                    {valorFrete === 0 ? 'Grátis' : `R$ ${formatPreco(valorFrete)}`}
                  </span>
                </div>
                {cupom && (
                  <div className="summary-row">
                    <span>Cupom {cupom.codigo}</span>
                    <span className="green">- R$ {formatPreco(desconto)}</span>
                  </div>
                )}
                <div className="summary-row total">
                  <span>Total{metodo === 'cartao' ? ` (no cartão, ${parcelas}x)` : metodo === 'pix' ? ' no Pix' : ' no boleto'}</span>
                  <span>R$ {formatPreco(totalExibido)}</span>
                </div>
                {metodo === 'cartao' && (
                  <div className="summary-row" style={{ fontSize: '12px', color: '#6B7690' }}>
                    <span>Taxa do cartão ({parcelas}x)</span>
                    <span>+ R$ {formatPreco(totalExibido - total)}</span>
                  </div>
                )}
                <div className="trust-mini">🔒 Seus dados estão protegidos <img src="/mercadopago-logo.png" alt="Mercado Pago" className="mp-logo-inline" /></div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
