import { useEffect, useState } from 'react';
import { getProdutos } from '../services/api';
import ProductGridSection from '../components/ProductGridSection';

export default function OfertasDoDia() {
  const [produtos, setProdutos] = useState([]);
  const [carregando, setCarregando] = useState(true);

  useEffect(() => {
    getProdutos()
      .then((todos) => setProdutos(todos.filter((p) => p.preco_promocional != null)))
      .catch(() => setProdutos([]))
      .finally(() => setCarregando(false));
  }, []);

  return (
    <ProductGridSection
      titulo="⚡ Ofertas do dia"
      subtitulo="Os melhores descontos que o radar encontrou hoje."
      breadcrumbLabel="Ofertas do dia"
      carregando={carregando}
      produtos={produtos}
      textoVazio="Nenhuma oferta ativa no momento. O radar está vasculhando o mercado — volte mais tarde."
    />
  );
}
