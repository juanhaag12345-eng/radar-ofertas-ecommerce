import { useEffect, useState } from 'react';
import { getCupomDestaque } from '../services/api';
import Header from '../components/Header';
import CategoryNav from '../components/CategoryNav';
import Footer from '../components/Footer';
import { useToast } from '../context/ToastContext';

function formatPreco(valor) {
  return Number(valor).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function descricaoCupom(cupom) {
  const minimo = cupom.valor_minimo_pedido
    ? ` em compras acima de R$ ${formatPreco(cupom.valor_minimo_pedido)}`
    : '';
  if (cupom.tipo === 'percentual') return `${cupom.valor}% de desconto${minimo}`;
  if (cupom.tipo === 'valor_fixo') return `R$ ${formatPreco(cupom.valor)} de desconto${minimo}`;
  return `Frete grátis${minimo}`;
}

export default function Cupons() {
  const [cupom, setCupom] = useState(null);
  const [carregando, setCarregando] = useState(true);
  const { showToast } = useToast();

  useEffect(() => {
    getCupomDestaque()
      .then(setCupom)
      .catch(() => setCupom(null))
      .finally(() => setCarregando(false));
  }, []);

  function copiar() {
    navigator.clipboard?.writeText(cupom.codigo).then(() => showToast('Código copiado!'));
  }

  return (
    <>
      <Header />
      <CategoryNav />

      <div className="wrap breadcrumb">
        <a href="/">Início</a>
        <span className="sep">/</span>
        <span className="current">Cupons</span>
      </div>

      <section className="section">
        <div className="wrap">
          <h1 className="page-title">Cupons de desconto</h1>

          {carregando ? (
            <p className="hint">Carregando cupons...</p>
          ) : cupom ? (
            <div className="coupon-banner coupon-banner-page">
              <div className="txt">
                <b>Cupom {cupom.codigo} ativo</b>
                <span>{descricaoCupom(cupom)} · válido até {new Date(cupom.data_validade).toLocaleDateString('pt-BR')}</span>
              </div>
              <button className="coupon-code coupon-code-btn" onClick={copiar}>
                {cupom.codigo} <span className="coupon-copy-hint">copiar</span>
              </button>
            </div>
          ) : (
            <div className="empty-state-box">
              <span className="empty-state-icon">🏷️</span>
              <h3>Nenhum cupom ativo no momento</h3>
              <p>O radar avisa assim que um novo cupom for detectado. Fique de olho!</p>
              <a className="btn btn-yellow" href="/">Voltar para a home</a>
            </div>
          )}
        </div>
      </section>

      <Footer />
    </>
  );
}
