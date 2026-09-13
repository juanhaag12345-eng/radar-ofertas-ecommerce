import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useCart, precoComDescontoQtd } from '../../context/CartContext';
import { getEnderecos, criarEndereco, calcularFrete, buscarCep } from '../../services/api';
import CheckoutHeader from '../../components/CheckoutHeader';
import CheckoutSteps from '../../components/CheckoutSteps';

function formatPreco(valor) {
  return Number(valor).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

const ENDERECO_VAZIO = { apelido: '', cep: '', rua: '', numero: '', complemento: '', bairro: '', cidade: '', estado: '' };

export default function CheckoutEndereco() {
  const navigate = useNavigate();
  const { items, subtotal, desconto, cupom } = useCart();

  const [enderecos, setEnderecos] = useState([]);
  const [enderecoSelecionado, setEnderecoSelecionado] = useState(null);
  const [mostrarForm, setMostrarForm] = useState(false);
  const [novoEndereco, setNovoEndereco] = useState(ENDERECO_VAZIO);
  const [buscandoCep, setBuscandoCep] = useState(false);
  const [erroCep, setErroCep] = useState('');
  const [salvandoEndereco, setSalvandoEndereco] = useState(false);

  const [calculando, setCalculando] = useState(false);
  const [opcoesFrete, setOpcoesFrete] = useState(null);
  const [freteSelecionado, setFreteSelecionado] = useState(null);
  const [erroFrete, setErroFrete] = useState('');

  useEffect(() => {
    if (!localStorage.getItem('token')) {
      navigate('/login');
      return;
    }
    if (items.length === 0) {
      navigate('/');
      return;
    }

    getEnderecos().then((lista) => {
      setEnderecos(lista);
      if (lista.length > 0) {
        setEnderecoSelecionado(lista.find((e) => e.padrao) || lista[0]);
      } else {
        setMostrarForm(true);
      }
    });
  }, []);

  async function handleBuscarCep(cep) {
    setErroCep('');
    if (cep.replace(/\D/g, '').length !== 8) return;

    setBuscandoCep(true);
    try {
      const dados = await buscarCep(cep);
      setNovoEndereco((atual) => ({
        ...atual,
        cep,
        rua: dados.logradouro,
        bairro: dados.bairro,
        cidade: dados.localidade,
        estado: dados.uf,
      }));
    } catch (err) {
      setErroCep(err.message);
    } finally {
      setBuscandoCep(false);
    }
  }

  async function salvarNovoEndereco() {
    setSalvandoEndereco(true);
    try {
      const criado = await criarEndereco({ ...novoEndereco, padrao: enderecos.length === 0 });
      setEnderecos((atual) => [...atual, criado]);
      setEnderecoSelecionado(criado);
      setMostrarForm(false);
      setNovoEndereco(ENDERECO_VAZIO);
    } catch (err) {
      setErroCep(err.message);
    } finally {
      setSalvandoEndereco(false);
    }
  }

  async function handleCalcularFrete() {
    setErroFrete('');
    setCalculando(true);
    setOpcoesFrete(null);
    setFreteSelecionado(null);
    try {
      const resultado = await calcularFrete(
        items.map((i) => ({ produtoId: i.produtoId, quantidade: i.quantidade })),
        enderecoSelecionado.cep
      );
      setOpcoesFrete(resultado);
      setFreteSelecionado(resultado.opcoes[0]);
    } catch (err) {
      setErroFrete(err.message);
    } finally {
      setCalculando(false);
    }
  }

  function irParaPagamento() {
    navigate('/checkout/pagamento', {
      state: { endereco: enderecoSelecionado, frete: freteSelecionado },
    });
  }

  const valorFrete = freteSelecionado?.valor ?? 0;
  const total = subtotal - desconto + valorFrete;
  const enderecoValido = novoEndereco.rua && novoEndereco.numero && novoEndereco.bairro && novoEndereco.cidade && novoEndereco.estado;

  return (
    <div className="checkout-page">
      <CheckoutHeader />
      <CheckoutSteps atual={2} />

      <div className="page">
        <div className="wrap checkout-grid">
          <div>
            <div className="panel">
              <h3>Endereço de entrega</h3>

              {enderecoSelecionado && !mostrarForm && (
                <div className="saved-addr">
                  <div>
                    <b>{enderecoSelecionado.apelido || 'Endereço'}</b>
                    <span>
                      {enderecoSelecionado.rua}, {enderecoSelecionado.numero} — {enderecoSelecionado.bairro}
                      <br />
                      {enderecoSelecionado.cidade}/{enderecoSelecionado.estado} · CEP {enderecoSelecionado.cep}
                    </span>
                  </div>
                  <button onClick={() => setMostrarForm(true)}>Usar outro endereço</button>
                </div>
              )}

              {mostrarForm && (
                <div>
                  <div className="field-row">
                    <div className="field">
                      <label>CEP</label>
                      <input
                        type="text"
                        placeholder="00000-000"
                        value={novoEndereco.cep}
                        onChange={(e) => setNovoEndereco({ ...novoEndereco, cep: e.target.value })}
                        onBlur={(e) => handleBuscarCep(e.target.value)}
                      />
                    </div>
                    <div className="field">
                      <label>Rua</label>
                      <input
                        type="text"
                        placeholder="Preenchido automaticamente"
                        value={novoEndereco.rua}
                        onChange={(e) => setNovoEndereco({ ...novoEndereco, rua: e.target.value })}
                      />
                    </div>
                  </div>
                  {buscandoCep && <p className="empty-state">Buscando CEP...</p>}
                  {erroCep && <div className="form-erro">{erroCep}</div>}
                  <div className="field-row-3">
                    <div className="field">
                      <label>Bairro</label>
                      <input
                        type="text"
                        placeholder="Bairro"
                        value={novoEndereco.bairro}
                        onChange={(e) => setNovoEndereco({ ...novoEndereco, bairro: e.target.value })}
                      />
                    </div>
                    <div className="field">
                      <label>Número</label>
                      <input
                        type="text"
                        placeholder="Nº"
                        value={novoEndereco.numero}
                        onChange={(e) => setNovoEndereco({ ...novoEndereco, numero: e.target.value })}
                      />
                    </div>
                    <div className="field">
                      <label>Complemento</label>
                      <input
                        type="text"
                        placeholder="Opcional"
                        value={novoEndereco.complemento}
                        onChange={(e) => setNovoEndereco({ ...novoEndereco, complemento: e.target.value })}
                      />
                    </div>
                  </div>
                  <button
                    className="btn btn-yellow"
                    style={{ width: '100%' }}
                    disabled={!enderecoValido || salvandoEndereco}
                    onClick={salvarNovoEndereco}
                  >
                    {salvandoEndereco ? 'Salvando...' : 'Usar este endereço'}
                  </button>
                </div>
              )}

              {enderecoSelecionado && (
                <button className="btn btn-dark" onClick={handleCalcularFrete} disabled={calculando}>
                  {calculando ? 'Calculando...' : 'Calcular frete para este endereço'}
                </button>
              )}

              {calculando && (
                <div className="calc-loading show">
                  <div className="spinner-sm"></div>
                  Consultando transportadoras parceiras...
                </div>
              )}

              {erroFrete && <div className="form-erro">{erroFrete}</div>}

              {opcoesFrete && (
                <div className="shipping-options show">
                  <h3 style={{ marginTop: '18px' }}>Escolha a forma de envio</h3>

                  {opcoesFrete.freteGratisElegivel && (
                    <div className="free-shipping-hint">
                      🎉 Este pedido tem direito a frete grátis!
                    </div>
                  )}

                  {opcoesFrete.opcoes.map((opcao) => (
                    <div
                      key={opcao.id}
                      className={`ship-card${freteSelecionado?.id === opcao.id ? ' selected' : ''}`}
                      onClick={() => setFreteSelecionado(opcao)}
                    >
                      <div className="ic">🚚</div>
                      <div className="txt">
                        <b>{opcao.transportadora}</b>
                        <span>{opcao.prazo}</span>
                      </div>
                      <div className={`price${opcao.valor === 0 ? ' free' : ''}`}>
                        {opcao.valor === 0 ? 'Grátis' : `R$ ${formatPreco(opcao.valor)}`}
                      </div>
                      <div className="radio"></div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div>
            <div className="panel">
              <h3>Resumo do pedido</h3>
              <div className="summary-items">
                {items.map((item) => (
                  <div className="summary-item" key={item.produtoId}>
                    <div className="thumb">🛒</div>
                    <div>
                      <div className="name">{item.nome}</div>
                      <div className="qty">Qtd: {item.quantidade}</div>
                    </div>
                    <div className="price">R$ {formatPreco(precoComDescontoQtd(item) * item.quantidade)}</div>
                  </div>
                ))}
              </div>
              <div className="summary-row">
                <span>Subtotal</span>
                <span>R$ {formatPreco(subtotal)}</span>
              </div>
              {cupom && (
                <div className="summary-row">
                  <span>Cupom {cupom.codigo}</span>
                  <span className="green">- R$ {formatPreco(desconto)}</span>
                </div>
              )}
              <div className="summary-row">
                <span>Frete</span>
                {freteSelecionado ? (
                  <span className={valorFrete === 0 ? 'green' : ''}>
                    {valorFrete === 0 ? 'Grátis' : `R$ ${formatPreco(valorFrete)}`}
                  </span>
                ) : (
                  <span className="pending">a calcular</span>
                )}
              </div>
              <div className="summary-row total">
                <span>Total</span>
                <span>R$ {formatPreco(total)}</span>
              </div>
              <button
                className="btn-primary"
                disabled={!enderecoSelecionado || !freteSelecionado}
                onClick={irParaPagamento}
              >
                Ir para o pagamento
              </button>
              <div className="trust-mini">🔒 Seus dados estão protegidos</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
