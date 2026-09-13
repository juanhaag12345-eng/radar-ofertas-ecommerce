import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useCart, precoComDescontoQtd } from '../context/CartContext';
import { validarCupom } from '../services/api';
import { EMPRESA } from '../constants/empresa';

function formatPreco(valor) {
  return Number(valor).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export default function CartDrawer() {
  const { items, changeQty, removeItem, subtotal, isOpen, closeCart, cupom, aplicarCupom, desconto } =
    useCart();
  const navigate = useNavigate();
  const [codigoCupom, setCodigoCupom] = useState('');
  const [erroCupom, setErroCupom] = useState('');

  async function handleAplicarCupom() {
    setErroCupom('');
    try {
      const resultado = await validarCupom(codigoCupom, subtotal);
      aplicarCupom(resultado);
    } catch (err) {
      aplicarCupom(null);
      setErroCupom(err.message);
    }
  }

  function finalizarCompra() {
    closeCart();
    if (!localStorage.getItem('token')) {
      navigate('/login');
      return;
    }
    navigate('/checkout/endereco');
  }

  const total = subtotal - desconto;

  return (
    <>
      <div className={`overlay${isOpen ? ' open' : ''}`} onClick={closeCart}></div>
      <div className={`cart-drawer${isOpen ? ' open' : ''}`}>
        <div className="cart-head">
          <h3>SEU CARRINHO</h3>
          <button onClick={closeCart} aria-label="Fechar">×</button>
        </div>

        <div className="cart-items">
          {items.length === 0 && <p className="empty-state">Seu carrinho está vazio.</p>}

          {items.map((item) => (
            <div className="cart-item" key={item.produtoId}>
              <div className="thumb">
                {item.imagem ? <img src={item.imagem} alt="" /> : '🛒'}
              </div>
              <div className="info">
                <div className="name">{item.nome}</div>
                <div className="qty-stepper" style={{ display: 'inline-flex' }}>
                  <button onClick={() => changeQty(item.produtoId, -1)}>–</button>
                  <span>{item.quantidade}</span>
                  <button onClick={() => changeQty(item.produtoId, 1)}>+</button>
                </div>
                <button className="remove" onClick={() => removeItem(item.produtoId)}>
                  Remover
                </button>
              </div>
              <div className="price">R$ {formatPreco(precoComDescontoQtd(item) * item.quantidade)}</div>
            </div>
          ))}

          {items.length > 0 && (
            <div className="cart-coupon">
              <input
                type="text"
                placeholder="Cupom de desconto"
                value={codigoCupom}
                onChange={(e) => setCodigoCupom(e.target.value)}
              />
              <button onClick={handleAplicarCupom}>Aplicar</button>
            </div>
          )}
          {erroCupom && <div className="form-erro">{erroCupom}</div>}
          {cupom && (
            <div className="form-erro" style={{ background: 'rgba(46,139,79,0.1)', color: 'var(--ro-green)' }}>
              Cupom {cupom.codigo} aplicado!
            </div>
          )}
        </div>

        {items.length > 0 && (
          <div className="cart-summary">
            <div className="summary-row">
              <span>Subtotal</span>
              <span>R$ {formatPreco(subtotal)}</span>
            </div>
            {desconto > 0 && (
              <div className="summary-row">
                <span>Desconto</span>
                <span>- R$ {formatPreco(desconto)}</span>
              </div>
            )}
            <div className="summary-row">
              <span>Frete</span>
              <span>A calcular</span>
            </div>
            <div className="summary-row total">
              <span>Total</span>
              <span>R$ {formatPreco(total)}</span>
            </div>

            <div className="checkout-legal">
              <span className="seller-info">
                Vendido e entregue por {EMPRESA.razaoSocial}
                {EMPRESA.cnpj ? ` · CNPJ ${EMPRESA.cnpj}` : ''}
              </span>
              Pagamento via Pix, cartão ou boleto. Você tem o direito de desistir da compra em até
              7 dias corridos após o recebimento, sem necessidade de justificativa (Art. 49, CDC).
              Ao finalizar, você concorda com os{' '}
              <Link to="/termos-de-uso" target="_blank">Termos de Uso</Link> e a{' '}
              <Link to="/politica-de-privacidade" target="_blank">Política de Privacidade</Link>.
            </div>

            <button className="btn-primary" onClick={finalizarCompra}>Finalizar compra</button>
          </div>
        )}
      </div>
    </>
  );
}
