import { useEffect, useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import {
getProduto,
getProdutos,
getAvaliacoes,
verificarFavorito,
adicionarFavorito,
removerFavorito,
} from '../services/api';
import { useCart } from '../context/CartContext';
import { useUser } from '../context/UserContext';
import { useToast } from '../context/ToastContext';
import Header from '../components/Header';
import CategoryNav from '../components/CategoryNav';
import ProductSection from '../components/ProductSection';
import Footer from '../components/Footer';
 
function formatPreco(valor) {
return Number(valor).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
 
function melhorDesconto(descontos, quantidade) {
if (!descontos || descontos.length === 0) return 0;
const aplicaveis = descontos.filter((d) => quantidade >= Number(d.quantidade_minima));
if (aplicaveis.length === 0) return 0;
return Math.max(...aplicaveis.map((d) => Number(d.desconto_percentual)));
}
 
function proximaFaixa(descontos, quantidade) {
if (!descontos || descontos.length === 0) return null;
const futuras = descontos
.filter((d) => Number(d.quantidade_minima) > quantidade)
.sort((a, b) => a.quantidade_minima - b.quantidade_minima);
return futuras[0] || null;
}
 
export default function ProductPage() {
const { id } = useParams();
const navigate = useNavigate();
const { addItem } = useCart();
const { usuario } = useUser();
const { showToast } = useToast();
const [produto, setProduto] = useState(null);
const [naoEncontrado, setNaoEncontrado] = useState(false);
const [relacionados, setRelacionados] = useState([]);
const [avaliacoes, setAvaliacoes] = useState([]);
const [quantidade, setQuantidade] = useState(1);
const [tab, setTab] = useState('desc');
const [imagemAtiva, setImagemAtiva] = useState(0);
const [favoritado, setFavoritado] = useState(false);
 
useEffect(() => {
setProduto(null);
setNaoEncontrado(false);
setQuantidade(1);
setImagemAtiva(0);
setTab('desc');
setFavoritado(false);
 
getProduto(id)
.then((data) => {
setProduto(data);
getProdutos({ categoria_id: data.categoria_id, excluir_id: data.id }).then(setRelacionados);
})
.catch(() => setNaoEncontrado(true));
 
getAvaliacoes(id).then(setAvaliacoes).catch(() => setAvaliacoes([]));
 
if (usuario) {
verificarFavorito(id)
.then((res) => setFavoritado(res.favoritado))
.catch(() => setFavoritado(false));
}
}, [id, usuario]);
 
async function alternarFavorito() {
if (!usuario) {
navigate(`/login?redirect=/produto/${id}`);
return;
}
if (favoritado) {
setFavoritado(false);
await removerFavorito(id);
showToast('Removido dos favoritos');
} else {
setFavoritado(true);
await adicionarFavorito(id);
showToast('Adicionado aos favoritos ♥');
}
}
 
function comprarAgora() {
if (!usuario) {
navigate(`/login?redirect=/produto/${id}`);
return;
}
addItem(produto, quantidade);
navigate('/checkout/endereco');
}
 
function adicionarAoCarrinho() {
addItem(produto, quantidade);
showToast(`${produto.nome} adicionado ao carrinho`);
}
 
if (naoEncontrado) {
return (
<>
<Header />
<CategoryNav />
<section className="section">
<div className="wrap">
<div className="empty-state-box">
<span className="empty-state-icon">🛒</span>
<h3>Produto não encontrado</h3>
<p>Esse produto pode ter sido removido ou o link está incorreto.</p>
<Link className="btn btn-yellow" to="/">Voltar para a home</Link>
</div>
</div>
</section>
<Footer />
</>
);
}
 
if (!produto) {
return (
<>
<Header />
<CategoryNav />
<section className="product-section">
<div className="wrap product-grid">
<div className="skeleton-block" style={{ aspectRatio: '1/1', borderRadius: 14 }} />
<div>
<div className="skeleton-line" style={{ width: '40%', height: 12 }} />
<div className="skeleton-line" style={{ width: '80%', height: 24, marginTop: 12 }} />
<div className="skeleton-line" style={{ width: '55%', height: 36, marginTop: 20 }} />
<div className="skeleton-line" style={{ width: '100%', height: 50, marginTop: 24 }} />
</div>
</div>
</section>
</>
);
}
 
const multiplicadorCaixa = produto.modo_venda === 'caixa_fechada' ? Number(produto.unidades_por_caixa) || 1 : 1;
const precoFinal = Number(produto.preco_promocional ?? produto.preco_original) * multiplicadorCaixa;
const precoOriginalFinal = Number(produto.preco_original) * multiplicadorCaixa;
const temDesconto = produto.preco_promocional != null;
const percentual = temDesconto
? Math.round((1 - produto.preco_promocional / produto.preco_original) * 100)
: 0;
const mediaNota = avaliacoes.length
? avaliacoes.reduce((soma, av) => soma + av.nota, 0) / avaliacoes.length
: 0;
const unidadeVenda = produto.modo_venda === 'caixa_fechada' ? 'caixa' : 'unidade';
const descontoQtd = melhorDesconto(produto.descontos, quantidade);
const precoComDesconto = precoFinal * (1 - descontoQtd / 100);
const proxima = proximaFaixa(produto.descontos, quantidade);
 
return (
<>
<Header />
<CategoryNav />
 
<div className="wrap breadcrumb">
<Link to="/">Início</Link>
<span className="sep">/</span>
<span>{produto.categoria_nome}</span>
<span className="sep">/</span>
<span className="current">{produto.nome}</span>
</div>
 
<section className="product-section">
<div className="wrap product-grid">
<div>
<div className="gallery-main">
{temDesconto && <span className="discount-flag">-{percentual}% OFF</span>}
{produto.imagens.length > 0 ? (
<img src={produto.imagens[imagemAtiva].url} alt={produto.nome} />
) : (
'🛒'
)}
</div>
{produto.imagens.length > 1 && (
<div className="gallery-thumbs">
{produto.imagens.map((imagem, i) => (
<div
key={imagem.id}
className={`thumb${i === imagemAtiva ? ' active' : ''}`}
onClick={() => setImagemAtiva(i)}
>
<img src={imagem.url} alt="" />
</div>
))}
</div>
)}
</div>
 
<div className="product-info">
<div className="eyebrow">{produto.categoria_nome}</div>
<h1>{produto.nome}</h1>
 
{avaliacoes.length > 0 && (
<div className="rating-row">
<span className="stars">
{'★'.repeat(Math.round(mediaNota))}
{'☆'.repeat(5 - Math.round(mediaNota))}
</span>
<span>{mediaNota.toFixed(1)}</span>
<a href="#avaliacoes" onClick={() => setTab('aval')}>
{avaliacoes.length} avaliações
</a>
</div>
)}
 
<div className="price-block">
{(temDesconto || descontoQtd > 0) && (
<div className="price-old">R$ {formatPreco(precoOriginalFinal * quantidade)}</div>
)}
<div className="price-new">
R$ {formatPreco(precoComDesconto * quantidade)}
{descontoQtd > 0 && <span className="off">-{descontoQtd}%</span>}
{descontoQtd === 0 && temDesconto && <span className="off">-{percentual}%</span>}
</div>
{quantidade > 1 && (
<div className="installments">R$ {formatPreco(precoComDesconto)} cada {unidadeVenda}</div>
)}
<div className="installments">
ou 2x de R$ {formatPreco((precoComDesconto * quantidade) / 2)} sem juros
</div>
<div className="pix-note">💰 R$ {formatPreco(precoComDesconto * quantidade * 0.95)} no Pix (5% off)</div>
{descontoQtd > 0 && (
<div className="pix-note" style={{ color: 'var(--ro-green)' }}>
🎉 Você está economizando {descontoQtd}% comprando {quantidade} {unidadeVenda}s
</div>
)}
</div>
 
<div className="qty-row">
<div className="qty-stepper">
<button onClick={() => setQuantidade((q) => Math.max(1, q - 1))}>–</button>
<span>{quantidade}</span>
<button onClick={() => setQuantidade((q) => Math.min(produto.estoque_atual, q + 1))}>
+
</button>
</div>
{produto.estoque_atual <= 20 && (
<span className="stock-note">Últimas {produto.estoque_atual} {unidadeVenda}s</span>
)}
</div>
 
{proxima && (
<div
style={{
display: 'inline-flex', alignItems: 'center', gap: '8px',
background: 'rgba(255,122,0,0.12)', border: '1px solid var(--ro-yellow)',
color: '#B35900', fontSize: '12.5px', padding: '8px 14px', borderRadius: '20px',
fontWeight: 700, marginBottom: '16px',
}}
>
🎯 Compre mais {Number(proxima.quantidade_minima) - quantidade} {unidadeVenda}(s) e ganhe {Number(proxima.desconto_percentual)}% de desconto!
</div>
)}
 
{produto.descontos && produto.descontos.length > 0 && (
<div className="trust-badges" style={{ marginBottom: '16px' }}>
<div style={{ fontWeight: 700, marginBottom: '4px' }}>💰 Compre mais e economize</div>
{produto.descontos.map((d) => (
<div
key={d.id}
style={descontoQtd === Number(d.desconto_percentual) ? { color: 'var(--ro-green)', fontWeight: 700 } : undefined}
>
A partir de {d.quantidade_minima} {unidadeVenda}s: <b>{Number(d.desconto_percentual)}% off</b>
</div>
))}
</div>
)}
 
<div className="action-row">
<button className="btn-secondary" onClick={adicionarAoCarrinho}>
Adicionar ao carrinho
</button>
<button className="btn-primary" onClick={comprarAgora}>Comprar agora</button>
<button
className={`btn-fav${favoritado ? ' active' : ''}`}
aria-label="Favoritar"
onClick={alternarFavorito}
>
{favoritado ? '♥' : '♡'}
</button>
</div>
 
<div className="trust-badges">
{produto.frete_gratis_ativo && (
<div>🚚 Frete grátis acima de R$ {formatPreco(produto.frete_gratis_valor_minimo)}</div>
)}
<div>🔒 Compra 100% segura</div>
<div>📅 Arrependimento em até 7 dias (Art. 49, CDC)</div>
{produto.devolucao_gratis_ativo && (
<div>↩️ Devolução grátis em {produto.devolucao_gratis_dias} dias</div>
)}
{produto.garantia_ativo && (
<div>✅ Garantia: {produto.garantia_descricao || `${produto.garantia_dias} dias`}</div>
)}
</div>
<p style={{ fontSize: '11.5px', color: '#8A93A6', marginTop: '10px' }}>
Você pode desistir da compra em até 7 dias após o recebimento, sem justificativa.{' '}
<Link to="/termos-de-uso" target="_blank">Saiba mais</Link>.
</p>
</div>
</div>
 
<div className="wrap tabs-section" id="avaliacoes">
<div className="tabs-nav">
<button className={tab === 'desc' ? 'active' : ''} onClick={() => setTab('desc')}>
Descrição
</button>
<button className={tab === 'aval' ? 'active' : ''} onClick={() => setTab('aval')}>
Avaliações ({avaliacoes.length})
</button>
</div>
 
<div className={`tab-panel${tab === 'desc' ? ' active' : ''}`}>
<p>{produto.descricao || 'Sem descrição cadastrada ainda.'}</p>
</div>
 
<div className={`tab-panel${tab === 'aval' ? ' active' : ''}`}>
{avaliacoes.length === 0 ? (
<p>Nenhuma avaliação ainda.</p>
) : (
avaliacoes.map((av) => (
<div className="review" key={av.id}>
<div className="who">
{av.usuario_nome} <span className="stars">{'★'.repeat(av.nota)}{'☆'.repeat(5 - av.nota)}</span>
</div>
<p>{av.comentario}</p>
</div>
))
)}
</div>
</div>
</section>
 
{relacionados.length > 0 && (
<ProductSection title="Quem viu este também comprou" produtos={relacionados} />
)}
 
<Footer />
</>
);
}
 import { useEffect, useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import {
  getProduto,
  getProdutos,
  getAvaliacoes,
  verificarFavorito,
  adicionarFavorito,
  removerFavorito,
} from '../services/api';
import { useCart } from '../context/CartContext';
import { useUser } from '../context/UserContext';
import { useToast } from '../context/ToastContext';
import Header from '../components/Header';
import CategoryNav from '../components/CategoryNav';
import ProductSection from '../components/ProductSection';
import Footer from '../components/Footer';

function formatPreco(valor) {
  return Number(valor).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function melhorDesconto(descontos, quantidade) {
  if (!descontos || descontos.length === 0) return 0;
  const aplicaveis = descontos.filter((d) => quantidade >= Number(d.quantidade_minima));
  if (aplicaveis.length === 0) return 0;
  return Math.max(...aplicaveis.map((d) => Number(d.desconto_percentual)));
}

function proximaFaixa(descontos, quantidade) {
  if (!descontos || descontos.length === 0) return null;
  const futuras = descontos
    .filter((d) => Number(d.quantidade_minima) > quantidade)
    .sort((a, b) => a.quantidade_minima - b.quantidade_minima);
  return futuras[0] || null;
}

export default function ProductPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { addItem } = useCart();
  const { usuario } = useUser();
  const { showToast } = useToast();
  const [produto, setProduto] = useState(null);
  const [naoEncontrado, setNaoEncontrado] = useState(false);
  const [relacionados, setRelacionados] = useState([]);
  const [avaliacoes, setAvaliacoes] = useState([]);
  const [quantidade, setQuantidade] = useState(1);
  const [tab, setTab] = useState('desc');
  const [imagemAtiva, setImagemAtiva] = useState(0);
  const [favoritado, setFavoritado] = useState(false);

  useEffect(() => {
    setProduto(null);
    setNaoEncontrado(false);
    setQuantidade(1);
    setImagemAtiva(0);
    setTab('desc');
    setFavoritado(false);

    getProduto(id)
      .then((data) => {
        setProduto(data);
        getProdutos({ categoria_id: data.categoria_id, excluir_id: data.id }).then(setRelacionados);
      })
      .catch(() => setNaoEncontrado(true));

    getAvaliacoes(id).then(setAvaliacoes).catch(() => setAvaliacoes([]));

    if (usuario) {
      verificarFavorito(id)
        .then((res) => setFavoritado(res.favoritado))
        .catch(() => setFavoritado(false));
    }
  }, [id, usuario]);

  async function alternarFavorito() {
    if (!usuario) {
      navigate(`/login?redirect=/produto/${id}`);
      return;
    }
    if (favoritado) {
      setFavoritado(false);
      await removerFavorito(id);
      showToast('Removido dos favoritos');
    } else {
      setFavoritado(true);
      await adicionarFavorito(id);
      showToast('Adicionado aos favoritos ♥');
    }
  }

  function comprarAgora() {
    addItem(produto, quantidade);
    navigate('/checkout/endereco');
  }

  function adicionarAoCarrinho() {
    addItem(produto, quantidade);
    showToast(`${produto.nome} adicionado ao carrinho`);
  }

  if (naoEncontrado) {
    return (
      <>
        <Header />
        <CategoryNav />
        <section className="section">
          <div className="wrap">
            <div className="empty-state-box">
              <span className="empty-state-icon">🛒</span>
              <h3>Produto não encontrado</h3>
              <p>Esse produto pode ter sido removido ou o link está incorreto.</p>
              <Link className="btn btn-yellow" to="/">Voltar para a home</Link>
            </div>
          </div>
        </section>
        <Footer />
      </>
    );
  }

  if (!produto) {
    return (
      <>
        <Header />
        <CategoryNav />
        <section className="product-section">
          <div className="wrap product-grid">
            <div className="skeleton-block" style={{ aspectRatio: '1/1', borderRadius: 14 }} />
            <div>
              <div className="skeleton-line" style={{ width: '40%', height: 12 }} />
              <div className="skeleton-line" style={{ width: '80%', height: 24, marginTop: 12 }} />
              <div className="skeleton-line" style={{ width: '55%', height: 36, marginTop: 20 }} />
              <div className="skeleton-line" style={{ width: '100%', height: 50, marginTop: 24 }} />
            </div>
          </div>
        </section>
      </>
    );
  }

  const multiplicadorCaixa = produto.modo_venda === 'caixa_fechada' ? Number(produto.unidades_por_caixa) || 1 : 1;
  const precoFinal = Number(produto.preco_promocional ?? produto.preco_original) * multiplicadorCaixa;
  const precoOriginalFinal = Number(produto.preco_original) * multiplicadorCaixa;
  const temDesconto = produto.preco_promocional != null;
  const percentual = temDesconto
    ? Math.round((1 - produto.preco_promocional / produto.preco_original) * 100)
    : 0;
  const mediaNota = avaliacoes.length
    ? avaliacoes.reduce((soma, av) => soma + av.nota, 0) / avaliacoes.length
    : 0;
  const unidadeVenda = produto.modo_venda === 'caixa_fechada' ? 'caixa' : 'unidade';
  const descontoQtd = melhorDesconto(produto.descontos, quantidade);
  const precoComDesconto = precoFinal * (1 - descontoQtd / 100);
  const proxima = proximaFaixa(produto.descontos, quantidade);

  return (
    <>
      <Header />
      <CategoryNav />

      <div className="wrap breadcrumb">
        <Link to="/">Início</Link>
        <span className="sep">/</span>
        <span>{produto.categoria_nome}</span>
        <span className="sep">/</span>
        <span className="current">{produto.nome}</span>
      </div>

      <section className="product-section">
        <div className="wrap product-grid">
          <div>
            <div className="gallery-main">
              {temDesconto && <span className="discount-flag">-{percentual}% OFF</span>}
              {produto.imagens.length > 0 ? (
                <img src={produto.imagens[imagemAtiva].url} alt={produto.nome} />
              ) : (
                '🛒'
              )}
            </div>
            {produto.imagens.length > 1 && (
              <div className="gallery-thumbs">
                {produto.imagens.map((imagem, i) => (
                  <div
                    key={imagem.id}
                    className={`thumb${i === imagemAtiva ? ' active' : ''}`}
                    onClick={() => setImagemAtiva(i)}
                  >
                    <img src={imagem.url} alt="" />
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="product-info">
            <div className="eyebrow">{produto.categoria_nome}</div>
            <h1>{produto.nome}</h1>

            {avaliacoes.length > 0 && (
              <div className="rating-row">
                <span className="stars">
                  {'★'.repeat(Math.round(mediaNota))}
                  {'☆'.repeat(5 - Math.round(mediaNota))}
                </span>
                <span>{mediaNota.toFixed(1)}</span>
                <a href="#avaliacoes" onClick={() => setTab('aval')}>
                  {avaliacoes.length} avaliações
                </a>
              </div>
            )}

            <div className="price-block">
              {(temDesconto || descontoQtd > 0) && (
                <div className="price-old">R$ {formatPreco(precoOriginalFinal * quantidade)}</div>
              )}
              <div className="price-new">
                R$ {formatPreco(precoComDesconto * quantidade)}
                {descontoQtd > 0 && <span className="off">-{descontoQtd}%</span>}
                {descontoQtd === 0 && temDesconto && <span className="off">-{percentual}%</span>}
              </div>
              {quantidade > 1 && (
                <div className="installments">R$ {formatPreco(precoComDesconto)} cada {unidadeVenda}</div>
              )}
              <div className="installments">
                ou 2x de R$ {formatPreco((precoComDesconto * quantidade) / 2)} sem juros
              </div>
              <div className="pix-note">💰 R$ {formatPreco(precoComDesconto * quantidade * 0.95)} no Pix (5% off)</div>
              {descontoQtd > 0 && (
                <div className="pix-note" style={{ color: 'var(--ro-green)' }}>
                  🎉 Você está economizando {descontoQtd}% comprando {quantidade} {unidadeVenda}s
                </div>
              )}
            </div>

            <div className="qty-row">
              <div className="qty-stepper">
                <button onClick={() => setQuantidade((q) => Math.max(1, q - 1))}>–</button>
                <span>{quantidade}</span>
                <button onClick={() => setQuantidade((q) => Math.min(produto.estoque_atual, q + 1))}>
                  +
                </button>
              </div>
              {produto.estoque_atual <= 20 && (
                <span className="stock-note">Últimas {produto.estoque_atual} {unidadeVenda}s</span>
              )}
            </div>

            {proxima && (
              <div
                style={{
                  display: 'inline-flex', alignItems: 'center', gap: '8px',
                  background: 'rgba(255,122,0,0.12)', border: '1px solid var(--ro-yellow)',
                  color: '#B35900', fontSize: '12.5px', padding: '8px 14px', borderRadius: '20px',
                  fontWeight: 700, marginBottom: '16px',
                }}
              >
                🎯 Compre mais {Number(proxima.quantidade_minima) - quantidade} {unidadeVenda}(s) e ganhe {Number(proxima.desconto_percentual)}% de desconto!
              </div>
            )}

            {produto.descontos && produto.descontos.length > 0 && (
              <div className="trust-badges" style={{ marginBottom: '16px' }}>
                <div style={{ fontWeight: 700, marginBottom: '4px' }}>💰 Compre mais e economize</div>
                {produto.descontos.map((d) => (
                  <div
                    key={d.id}
                    style={descontoQtd === Number(d.desconto_percentual) ? { color: 'var(--ro-green)', fontWeight: 700 } : undefined}
                  >
                    A partir de {d.quantidade_minima} {unidadeVenda}s: <b>{Number(d.desconto_percentual)}% off</b>
                  </div>
                ))}
              </div>
            )}

            <div className="action-row">
              <button className="btn-secondary" onClick={adicionarAoCarrinho}>
                Adicionar ao carrinho
              </button>
              <button className="btn-primary" onClick={comprarAgora}>Comprar agora</button>
              <button
                className={`btn-fav${favoritado ? ' active' : ''}`}
                aria-label="Favoritar"
                onClick={alternarFavorito}
              >
                {favoritado ? '♥' : '♡'}
              </button>
            </div>

            <div className="trust-badges">
              {produto.frete_gratis_ativo && (
                <div>🚚 Frete grátis acima de R$ {formatPreco(produto.frete_gratis_valor_minimo)}</div>
              )}
              <div>🔒 Compra 100% segura</div>
              <div>📅 Arrependimento em até 7 dias (Art. 49, CDC)</div>
              {produto.devolucao_gratis_ativo && (
                <div>↩️ Devolução grátis em {produto.devolucao_gratis_dias} dias</div>
              )}
              {produto.garantia_ativo && (
                <div>✅ Garantia: {produto.garantia_descricao || `${produto.garantia_dias} dias`}</div>
              )}
            </div>
            <p style={{ fontSize: '11.5px', color: '#8A93A6', marginTop: '10px' }}>
              Você pode desistir da compra em até 7 dias após o recebimento, sem justificativa.{' '}
              <Link to="/termos-de-uso" target="_blank">Saiba mais</Link>.
            </p>
          </div>
        </div>

        <div className="wrap tabs-section" id="avaliacoes">
          <div className="tabs-nav">
            <button className={tab === 'desc' ? 'active' : ''} onClick={() => setTab('desc')}>
              Descrição
            </button>
            <button className={tab === 'aval' ? 'active' : ''} onClick={() => setTab('aval')}>
              Avaliações ({avaliacoes.length})
            </button>
          </div>

          <div className={`tab-panel${tab === 'desc' ? ' active' : ''}`}>
            <p>{produto.descricao || 'Sem descrição cadastrada ainda.'}</p>
          </div>

          <div className={`tab-panel${tab === 'aval' ? ' active' : ''}`}>
            {avaliacoes.length === 0 ? (
              <p>Nenhuma avaliação ainda.</p>
            ) : (
              avaliacoes.map((av) => (
                <div className="review" key={av.id}>
                  <div className="who">
                    {av.usuario_nome} <span className="stars">{'★'.repeat(av.nota)}{'☆'.repeat(5 - av.nota)}</span>
                  </div>
                  <p>{av.comentario}</p>
                </div>
              ))
            )}
          </div>
        </div>
      </section>

      {relacionados.length > 0 && (
        <ProductSection title="Quem viu este também comprou" produtos={relacionados} />
      )}

      <Footer />
    </>
  );
}
