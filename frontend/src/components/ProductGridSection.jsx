import Header from './Header';
import CategoryNav from './CategoryNav';
import Footer from './Footer';
import ProductCard from './ProductCard';

/**
 * Página genérica de listagem de produtos (categoria, busca, ofertas do dia,
 * mais buscados...). Mantém o mesmo layout e estados vazios/carregando em
 * todas as listagens do site.
 */
export default function ProductGridSection({
  titulo,
  subtitulo,
  breadcrumbLabel,
  carregando,
  produtos,
  textoVazio = 'Nenhum produto encontrado.',
}) {
  return (
    <>
      <Header />
      <CategoryNav />

      {breadcrumbLabel && (
        <div className="wrap breadcrumb">
          <a href="/">Início</a>
          <span className="sep">/</span>
          <span className="current">{breadcrumbLabel}</span>
        </div>
      )}

      <section className="section">
        <div className="wrap">
          <h1 className="page-title">{titulo}</h1>
          {subtitulo && <p className="page-subtitle">{subtitulo}</p>}

          {carregando ? (
            <div className="grid">
              {Array.from({ length: 5 }).map((_, i) => (
                <div className="card card-skeleton" key={i}>
                  <div className="thumb skeleton-block" />
                  <div className="body">
                    <div className="skeleton-line" style={{ width: '90%' }} />
                    <div className="skeleton-line" style={{ width: '50%' }} />
                  </div>
                </div>
              ))}
            </div>
          ) : produtos.length === 0 ? (
            <div className="empty-state-box">
              <span className="empty-state-icon">🔍</span>
              <h3>Nada por aqui ainda</h3>
              <p>{textoVazio}</p>
              <a className="btn btn-yellow" href="/">Voltar para a home</a>
            </div>
          ) : (
            <div className="grid">
              {produtos.map((produto) => (
                <ProductCard key={produto.id} produto={produto} />
              ))}
            </div>
          )}
        </div>
      </section>

      <Footer />
    </>
  );
}
