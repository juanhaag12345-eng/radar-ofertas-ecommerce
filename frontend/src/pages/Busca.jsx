import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { getProdutos } from '../services/api';
import ProductGridSection from '../components/ProductGridSection';

export default function Busca() {
  const [searchParams] = useSearchParams();
  const termo = searchParams.get('q') || '';
  const [produtos, setProdutos] = useState([]);
  const [carregando, setCarregando] = useState(true);

  useEffect(() => {
    setCarregando(true);
    getProdutos({ busca: termo })
      .then(setProdutos)
      .catch(() => setProdutos([]))
      .finally(() => setCarregando(false));
  }, [termo]);

  return (
    <ProductGridSection
      titulo={`Resultados para "${termo}"`}
      breadcrumbLabel="Busca"
      carregando={carregando}
      produtos={produtos}
      textoVazio="Nenhum produto encontrado para essa busca. Tente outro termo ou explore as categorias."
    />
  );
}
