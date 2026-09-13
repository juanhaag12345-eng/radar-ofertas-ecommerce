import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useCart } from '../context/CartContext';
import { useUser } from '../context/UserContext';
import SearchBar from './SearchBar';

function ContaMenu() {
  const navigate = useNavigate();
  const { usuario, sair } = useUser();
  const [aberto, setAberto] = useState(false);

  if (!usuario) {
    return (
      <a href="/login">
        <svg viewBox="0 0 24 24" fill="none">
          <path d="M20 21c0-3.3-3.6-6-8-6s-8 2.7-8 6" stroke="currentColor" strokeWidth="1.8" />
          <circle cx="12" cy="8" r="4" stroke="currentColor" strokeWidth="1.8" />
        </svg>
        <span className="label">Entrar</span>
      </a>
    );
  }

  function handleSair() {
    sair();
    setAberto(false);
    navigate('/');
  }

  return (
    <div style={{ position: 'relative' }}>
      <button onClick={() => setAberto((v) => !v)} style={{ background: 'none', border: 0, cursor: 'pointer' }}>
        <svg viewBox="0 0 24 24" fill="none">
          <path d="M20 21c0-3.3-3.6-6-8-6s-8 2.7-8 6" stroke="currentColor" strokeWidth="1.8" />
          <circle cx="12" cy="8" r="4" stroke="currentColor" strokeWidth="1.8" />
        </svg>
        <span className="label">{usuario.nome.split(' ')[0]}</span>
      </button>
      {aberto && (
        <div className="conta-menu">
          <a href="/pedidos">Meus pedidos</a>
          <button onClick={handleSair}>Sair</button>
        </div>
      )}
    </div>
  );
}

export default function Header() {
  const { totalItens, openCart } = useCart();

  return (
    <>
      <div className="topbar">
        <div className="wrap">
          <span>Radar de Ofertas — economia todo dia.</span>
        </div>
      </div>

      <header className="main">
        <div className="wrap">
          <a className="logo-mark" href="/">
            <img src="/logo.svg" alt="Radar de Ofertas" />
            <div className="logo-text">
              <b>RADAR DE OFERTAS</b>
              <small>ECONOMIA TODO DIA</small>
            </div>
          </a>

          <SearchBar />

          <div className="header-actions">
            <ContaMenu />
            <a href="/favoritos" style={{ position: 'relative' }}>
              <svg viewBox="0 0 24 24" fill="none">
                <path
                  d="M12 21s-7-4.4-9.5-9C.8 8.4 2.4 4.8 6 4.2c2-.3 3.7.7 6 3 2.3-2.3 4-3.3 6-3 3.6.6 5.2 4.2 3.5 7.8C19 16.6 12 21 12 21z"
                  stroke="currentColor"
                  strokeWidth="1.7"
                />
              </svg>
              <span className="label">Favoritos</span>
            </a>
            <button onClick={openCart} aria-label="Abrir carrinho" style={{ position: 'relative' }}>
              <svg viewBox="0 0 24 24" fill="none">
                <circle cx="9" cy="21" r="1.4" fill="currentColor" />
                <circle cx="18" cy="21" r="1.4" fill="currentColor" />
                <path
                  d="M2 3h2l2.6 12.6a2 2 0 0 0 2 1.6h8.8a2 2 0 0 0 2-1.6L21 7H6"
                  stroke="currentColor"
                  strokeWidth="1.7"
                />
              </svg>
              <span className="label">Carrinho</span>
              {totalItens > 0 && <span className="badge">{totalItens}</span>}
            </button>
          </div>
        </div>
      </header>

      <div className="search-bar-mobile">
        <div className="wrap">
          <SearchBar />
        </div>
      </div>
    </>
  );
}
