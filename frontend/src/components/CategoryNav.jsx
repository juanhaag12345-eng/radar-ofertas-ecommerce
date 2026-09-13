import { useEffect, useState } from 'react';
import { getCategorias } from '../services/api';

export default function CategoryNav() {
  const [categorias, setCategorias] = useState([]);

  useEffect(() => {
    getCategorias().then(setCategorias).catch(() => setCategorias([]));
  }, []);

  return (
    <nav className="cats">
      <div className="wrap">
        <a href="/ofertas-do-dia">Ofertas do dia</a>
        {categorias.map((categoria) => (
          <a key={categoria.id} href={`/categoria/${categoria.id}`}>
            {categoria.nome}
          </a>
        ))}
        <a href="/cupons">Cupons</a>
      </div>
    </nav>
  );
}
