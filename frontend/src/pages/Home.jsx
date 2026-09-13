import { useEffect, useState } from 'react';
import { getCategorias, getProdutos } from '../services/api';
import Header from '../components/Header';
import CategoryNav from '../components/CategoryNav';
import Hero from '../components/Hero';
import TrustBar from '../components/TrustBar';
import CategoryStrip from '../components/CategoryStrip';
import ProductSection from '../components/ProductSection';
import CouponBanner from '../components/CouponBanner';
import Footer from '../components/Footer';

export default function Home() {
  const [categorias, setCategorias] = useState([]);
  const [produtos, setProdutos] = useState([]);

  useEffect(() => {
    getCategorias().then(setCategorias).catch(() => setCategorias([]));
    getProdutos().then(setProdutos).catch(() => setProdutos([]));
  }, []);

  const ofertas = produtos.filter((p) => p.em_oferta);
  const idsOfertas = new Set(ofertas.map((p) => p.id));
  const maisBuscados = produtos.filter((p) => !idsOfertas.has(p.id));

  return (
    <>
      <Header />
      <CategoryNav />
      <Hero produtos={ofertas} />
      <TrustBar />
      <CategoryStrip categorias={categorias} />
      <ProductSection title="Ofertas relâmpago" produtos={ofertas} flash seeAllHref="/ofertas-do-dia" />
      <CouponBanner />
      {maisBuscados.length > 0 && (
        <ProductSection title="Mais buscados da semana" produtos={maisBuscados} seeAllHref="/mais-buscados" />
      )}
      <Footer />
    </>
  );
}
