import CategoryIcon from './CategoryIcon';

export default function CategoryStrip({ categorias }) {
  return (
    <section className="catstrip">
      <div className="wrap">
        {categorias.length === 0 && (
          <p className="empty-state">Nenhuma categoria cadastrada ainda.</p>
        )}
        {categorias.map((categoria) => (
          <a key={categoria.id} href={`/categoria/${categoria.id}`}>
            <div className="ic">
              <CategoryIcon icone={categoria.icone} />
            </div>
            <span>{categoria.nome}</span>
          </a>
        ))}
      </div>
    </section>
  );
}
