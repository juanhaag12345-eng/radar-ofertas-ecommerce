import { useEffect, useState } from 'react';
import { getFavoritos } from '../services/api';
import { useUser } from '../context/UserContext';
import Header from '../components/Header';
import Footer from '../components/Footer';
import ProductCard from '../components/ProductCard';

export default function Favoritos() {
  const { usuario, carregando: carregandoUsuario } = useUser();
  const [produtos, setProdutos] = useState([]);
  const [carregando, setCarregando] = useState(true);

  useEffect(() => {
    if (carregandoUsuario) return;
    if (!usuario) {
      setCarregando(false);
      return;
    }
    getFavoritos()
      .then(setProdutos)
      .catch(() => setProdutos([]))
      .finally(() => setCarregando(false));
  }, [usuario, carregandoUsuario]);

  return (
    <>
      <Header />
      <section className="section">
        <div className="wrap">
          <h1 className="page-title">Meus favoritos</h1>

          {(carregando || carregandoUsuario) && <p className="hint">Carregando...</p>}

          {!carregando && !carregandoUsuario && !usuario && (
            <div className="empty-state-box">
              <span className="empty-state-icon">♡</span>
              <h3>Entre para ver seus favoritos</h3>
              <p>Faça login para salvar e acompanhar os produtos que você curtiu.</p>
              <a className="btn btn-yellow" href="/login?redirect=/favoritos">Entrar</a>
            </div>
          )}

          {!carregando && usuario && produtos.length === 0 && (
            <div className="empty-state-box">
              <span className="empty-state-icon">♡</span>
              <h3>Você ainda não tem favoritos</h3>
              <p>Clique no coração de um produto para salvá-lo aqui.</p>
              <a className="btn btn-yellow" href="/">Ver ofertas</a>
            </div>
          )}

          {!carregando && usuario && produtos.length > 0 && (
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
