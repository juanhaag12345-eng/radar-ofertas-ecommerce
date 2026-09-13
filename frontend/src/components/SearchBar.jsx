import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { getProdutos } from '../services/api';

function formatPreco(valor) {
  return Number(valor).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export default function SearchBar() {
  const navigate = useNavigate();
  const [termo, setTermo] = useState('');
  const [sugestoes, setSugestoes] = useState([]);
  const [aberto, setAberto] = useState(false);
  const containerRef = useRef(null);

  useEffect(() => {
    const termoLimpo = termo.trim();
    if (termoLimpo.length < 2) {
      setSugestoes([]);
      return;
    }

    const timer = setTimeout(() => {
      getProdutos({ busca: termoLimpo, limite: 6 })
        .then((produtos) => {
          setSugestoes(produtos);
          setAberto(true);
        })
        .catch(() => setSugestoes([]));
    }, 300);

    return () => clearTimeout(timer);
  }, [termo]);

  useEffect(() => {
    function handleClickFora(e) {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setAberto(false);
      }
    }
    document.addEventListener('mousedown', handleClickFora);
    return () => document.removeEventListener('mousedown', handleClickFora);
  }, []);

  function irParaBusca() {
    const termoLimpo = termo.trim();
    if (!termoLimpo) return;
    setAberto(false);
    navigate(`/busca?q=${encodeURIComponent(termoLimpo)}`);
  }

  function handleSubmit(e) {
    e.preventDefault();
    irParaBusca();
  }

  function irParaProduto(produto) {
    setAberto(false);
    setTermo('');
    navigate(`/produto/${produto.id}`);
  }

  return (
    <div className="search-bar" ref={containerRef} style={{ position: 'relative' }}>
      <form onSubmit={handleSubmit}>
        <input
          type="text"
          placeholder="Buscar produtos, marcas e ofertas..."
          value={termo}
          onChange={(e) => setTermo(e.target.value)}
          onFocus={() => sugestoes.length > 0 && setAberto(true)}
        />
        <button type="submit" aria-label="Buscar">
          <svg viewBox="0 0 24 24" fill="none">
            <circle cx="11" cy="11" r="7" stroke="currentColor" strokeWidth="2" />
            <path d="M21 21l-4.3-4.3" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          </svg>
        </button>
      </form>

      {aberto && sugestoes.length > 0 && (
        <div className="search-suggestions">
          {sugestoes.map((produto) => (
            <button
              type="button"
              key={produto.id}
              className="search-suggestion-item"
              onClick={() => irParaProduto(produto)}
            >
              <span className="thumb">
                {produto.imagem_capa ? <img src={produto.imagem_capa} alt="" /> : '🛒'}
              </span>
              <div className="txt">
                <span className="nome">{produto.nome}</span>
                <span className="preco">
                  R$ {formatPreco(produto.preco_promocional ?? produto.preco_original)}
                </span>
              </div>
            </button>
          ))}
          <button type="button" className="search-suggestion-vertudo" onClick={irParaBusca}>
            Ver todos os resultados para "{termo}"
          </button>
        </div>
      )}
    </div>
  );
}
