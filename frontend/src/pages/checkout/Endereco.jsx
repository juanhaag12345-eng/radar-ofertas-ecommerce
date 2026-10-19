import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useCart, precoComDescontoQtd } from '../../context/CartContext';
import { getEnderecos, criarEndereco, calcularFrete, buscarCep, getUltimoCep, salvarUltimoCep } from '../../services/api';
import CheckoutHeader from '../../components/CheckoutHeader';
import CheckoutSteps from '../../components/CheckoutSteps';
import { EMPRESA } from '../../constants/empresa';

function formatPreco(valor) {
  return Number(valor).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

const ENDERECO_VAZIO = { apelido: '', cep: '', rua: '', numero: '', complemento: '', bairro: '', cidade: '', estado: '' };

const CAMPOS_ENDERECO = [
  { chave: 'rua', rotulo: 'Rua' },
  { chave: 'numero', rotulo: 'Número' },
  { chave: 'bairro', rotulo: 'Bairro' },
  { chave: 'cidade', rotulo: 'Cidade' },
  { chave: 'estado', rotulo: 'Estado' },
];

// Grandes e-commerces costumam oferecer retirada/entrega combinada apenas para a região
// onde a loja está, ao lado das opções de transportadora. Aqui usamos a cidade da loja
// (ver EMPRESA.endereco) como referência: Blumenau/SC.
const CIDADE_RETIRADA = 'blumenau';
const UF_RETIRADA = 'SC';

function normalizarTexto(texto) {
  return (texto || '').trim().toLowerCase();
}

const OPCAO_COMBINAR = {
  id: 'combinar',
  transportadora: 'Retirar ou combinar comigo',
  prazo: 'chega em até 2 dias úteis, horário combinado por WhatsApp',
  valor: 0,
};

export default function CheckoutEndereco() {
  const navigate = useNavigate();
  const { items, subtotal, desconto, cupom } = useCart();

  const [enderecos, setEnderecos] = useState([]);
  const [enderecoSelecionado, setEnderecoSelecionado] = useState(null);
  const [mostrarForm, setMostrarForm] = useState(false);
  const [novoEndereco, setNovoEndereco] = useState(ENDERECO_VAZIO);
  const [buscandoCep, setBuscandoCep] = useState(false);
  const [erroCep, setErroCep] = useState('');
  const [erroEndereco, setErroEndereco] = useState('');
  const [salvandoEndereco, setSalvandoEndereco] = useState(false);

  const [calculando, setCalculando] = useState(false);
  const [opcoesFrete, setOpcoesFrete] = useState(null);
  const [freteSelecionado, setFreteSelecionado] = useState(null);
  const [erroFrete, setErroFrete] = useState('');
  const [erroAvancar, setErroAvancar] = useState('');

  useEffect(() => {
    if (!localStorage.getItem('token')) {
      navigate('/login?redirect=/checkout/endereco');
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
        const cepSalvo = getUltimoCep();
        if (cepSalvo) {
          setNovoEndereco((atual) => ({ ...atual, cep: cepSalvo }));
          handleBuscarCep(cepSalvo);
        }
      }
    });
  }, []);

  useEffect(() => {
    if (enderecoSelecionado && !opcoesFrete && !calculando) {
      handleCalcularFrete();
    }
  }, [enderecoSelecionado]);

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

  function handleCepChange(valor) {
    setNovoEndereco({ ...novoEndereco, cep: valor });
    if (valor.replace(/\D/g, '').length === 8) {
      handleBuscarCep(valor);
    }
  }

  function camposEnderecoFaltando() {
    return CAMPOS_ENDERECO.filter(({ chave }) => !novoEndereco[chave] || !novoEndereco[chave].trim()).map(
      ({ rotulo }) => rotulo
    );
  }

  async function salvarNovoEndereco() {
    setErroEndereco('');
    const faltando = camposEnderecoFaltando();
    if (faltando.length > 0) {
      setErroEndereco(`Preencha para continuar: ${faltando.join(', ')}.`);
      return;
    }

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
        items.map((i) => ({ produtoId: i.produtoId, quantidade: i.quantidade, tipoVenda: i.tipoVenda })),
        enderecoSelecionado.cep
      );
      resultado.opcoes = [...resultado.opcoes].sort((a, b) => a.valor - b.valor);
      setOpcoesFrete(resultado);
      setFreteSelecionado(resultado.opcoes[0]);
      salvarUltimoCep(enderecoSelecionado.cep);
    } catch (err) {
      setErroFrete(err.message);
    } finally {
      setCalculando(false);
    }
  }

  function irParaPagamento() {
    setErroAvancar('');
    if (!enderecoSelecionado) {
      setErroAvancar('Selecione ou cadastre um endereço de entrega para continuar.');
      return;
    }
    if (!freteSelecionado) {
      setErroAvancar('Selecione uma forma de envio para continuar.');
      return;
    }
    navigate('/checkout/pagamento', {
      state: { endereco: enderecoSelecionado, frete: freteSelecionado },
    });
  }

  const valorFrete = freteSelecionado?.valor ?? 0;
  const total = subtotal - desconto + valorFrete;

  const elegivelCombinar =
    !!enderecoSelecionado &&
    normalizarTexto(enderecoSelecionado.cidade) === CIDADE_RETIRADA &&
    (enderecoSelecionado.estado || '').trim().toUpperCase() === UF_RETIRADA;

  const linkWhatsappCombinar = `https://wa.me/${EMPRESA.whatsapp}?text=${encodeURIComponent(
    'Olá! Fiz uma compra no site Radar de Ofertas e escolhi combinar a retirada/entrega direto com você. Podemos combinar o melhor dia e horário?'
  )}`;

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
                        onChange={(e) => handleCepChange(e.target.value)}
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
                  <div className="field-row-city">
                    <div className="field">
                      <label>Cidade</label>
                      <input
                        type="text"
                        placeholder="Preenchido automaticamente pelo CEP"
                        value={novoEndereco.cidade}
                        onChange={(e) => setNovoEndereco({ ...novoEndereco, cidade: e.target.value })}
                      />
                    </div>
                    <div className="field">
                      <label>Estado</label>
                      <input
                        type="text"
                        placeholder="UF"
                        maxLength={2}
                        value={novoEndereco.estado}
                        onChange={(e) => setNovoEndereco({ ...novoEndereco, estado: e.target.value.toUpperCase() })}
                      />
                    </div>
                  </div>
                  {erroEndereco && (
                    <div className="form-erro" style={{ marginTop: '8px' }}>
                      {erroEndereco}
                    </div>
                  )}
                  <button
                    className="btn btn-yellow"
                    style={{ width: '100%', marginTop: '10px' }}
                    disabled={salvandoEndereco}
                    onClick={salvarNovoEndereco}
                  >
                    {salvandoEndereco ? 'Salvando...' : 'Usar este endereço'}
                  </button>
                </div>
              )}

              {enderecoSelecionado && !mostrarForm && (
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

              {(opcoesFrete || elegivelCombinar) && (
                <div className="shipping-options show">
                  <h3 style={{ marginTop: '18px' }}>Escolha a forma de envio</h3>

                  {opcoesFrete?.freteGratisElegivel && (
                    <div className="free-shipping-hint">
                      🎉 Este pedido tem direito a frete grátis!
                    </div>
                  )}

                  {(opcoesFrete?.opcoes || []).map((opcao) => (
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

                  {elegivelCombinar && (
                    <div
                      className={`ship-card local-pickup${freteSelecionado?.id === 'combinar' ? ' selected' : ''}`}
                      onClick={() => setFreteSelecionado(OPCAO_COMBINAR)}
                    >
                      <div className="ic">📍</div>
                      <div className="txt">
                        <b>Retirar ou combinar comigo</b>
                        <span>Você é de Blumenau? Chega em até 2 dias úteis, combinando o horário por WhatsApp</span>
                      </div>
                      <div className="price free">Grátis</div>
                      <div className="radio"></div>
                    </div>
                  )}

                  {freteSelecionado?.id === 'combinar' && (
                    <div className="whatsapp-combine-cta">
                      <p>Perfeito! Chega em até 2 dias úteis — agora é só combinar com a gente pelo WhatsApp o melhor dia e horário.</p>
                      <a className="btn-whatsapp" href={linkWhatsappCombinar} target="_blank" rel="noreferrer">
                        💬 Falar no WhatsApp
                      </a>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          <div>
            <div className="panel">
              <h3>Resumo do pedido</h3>
              <div className="summary-items">
                {items.map((item) => (
                  <div className="summary-item" key={`${item.produtoId}-${item.tipoVenda || 'u'}`}>
                    <div className="thumb">🛒</div>
                    <div>
                      <div className="name">{item.nome}</div>
                      <div className="qty">Qtd: {item.quantidade}{item.tipoVenda === 'caixa_fechada' ? ' caixa(s)' : ''}</div>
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
              {erroAvancar && (
                <div className="form-erro" style={{ marginBottom: '10px' }}>
                  {erroAvancar}
                </div>
              )}
              <button className="btn-primary" onClick={irParaPagamento}>
                Ir para o pagamento
              </button>
              <div className="trust-mini">🚚 Despacho do pedido em até 1-2 dias úteis</div>
              <div className="trust-mini">🔒 Seus dados estão protegidos</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
