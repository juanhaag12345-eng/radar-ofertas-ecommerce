import ProductCard from './ProductCard';

export default function ProductSection({ title, produtos, flash = false, seeAllHref }) {
  return (
    <section className={`section${flash ? ' flash' : ''}`}>
      <div className="wrap">
        <div className="section-head">
          <h2>
            {flash && <span className="ico-flame">⚡</span>}
            {title}
          </h2>
          {seeAllHref && (
            <a className="see-all" href={seeAllHref}>
              Ver tudo
            </a>
          )}
        </div>

        {produtos.length === 0 ? (
          <p className="empty-state">Nenhum produto cadastrado ainda.</p>
        ) : (
          <div className="grid">
            {produtos.map((produto) => (
              <ProductCard key={produto.id} produto={produto} />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
