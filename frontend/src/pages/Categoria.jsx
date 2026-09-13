import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { getCategorias, getProdutos } from '../services/api';
import ProductGridSection from '../components/ProductGridSection';

export default function Categoria() {
  const { id } = useParams();
  const [categoria, setCategoria] = useState(null);
  const [produtos, setProdutos] = useState([]);
  const [carregando, setCarregando] = useState(true);

  useEffect(() => {
    setCarregando(true);
    getCategorias()
      .then((categorias) => setCategoria(categorias.find((c) => c.id === id) || null))
      .catch(() => setCategoria(null));

    getProdutos({ categoria_id: id })
      .then(setProdutos)
      .catch(() => setProdutos([]))
      .finally(() => setCarregando(false));
  }, [id]);

  return (
    <ProductGridSection
      titulo={categoria ? categoria.nome : 'Categoria'}
      breadcrumbLabel={categoria ? categoria.nome : 'Categoria'}
      carregando={carregando}
      produtos={produtos}
      textoVazio="Ainda não temos produtos cadastrados nessa categoria. Volte em breve — o radar está sempre procurando novas ofertas."
    />
  );
}
