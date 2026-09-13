import { useEffect, useState } from 'react';
import { getProdutos } from '../services/api';
import ProductGridSection from '../components/ProductGridSection';

export default function MaisBuscados() {
  const [produtos, setProdutos] = useState([]);
  const [carregando, setCarregando] = useState(true);

  useEffect(() => {
    getProdutos()
      .then(setProdutos)
      .catch(() => setProdutos([]))
      .finally(() => setCarregando(false));
  }, []);

  return (
    <ProductGridSection
      titulo="Mais buscados da semana"
      breadcrumbLabel="Mais buscados"
      carregando={carregando}
      produtos={produtos}
      textoVazio="Ainda não há produtos suficientes para montar esse ranking."
    />
  );
}
