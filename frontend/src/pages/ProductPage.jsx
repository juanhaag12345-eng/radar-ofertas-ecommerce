import { useEffect, useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import {
getProduto,
getProdutos,
getAvaliacoes,
verificarFavorito,
adicionarFavorito,
removerFavorito,
registrarEvento,
calcularFrete,
getUltimoCep,
salvarUltimoCep,
} from '../services/api';
import { useCart } from '../context/CartContext';
import {
modoVendaEfetivo,
modoVendaPadrao,
precoUnitarioBase,
multiplicadorCaixa,
descontoPercentualModo,
nomeExibidoProduto,
fotosParaTipo,
tipoImagemParaModo,
quantidadeParaDesconto,
precoComTaxaCartao,
PARCELAS_PADRAO_CARTAO,
} from '../utils/precoProduto';
import { useUser } from '../context/UserContext';
import { useToast } from '../context/ToastContext';
import Header from '../components/Header';
import CategoryNav from '../components/CategoryNav';
import ProductSection from '../components/ProductSection';
import Footer from '../components/Footer';
import { EMPRESA } from '../constants/empresa';
 
function formatPreco(valor) {
return Number(valor).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatPercentual(valor) {
const arredondado = Math.round(valor * 100) / 100;
return String(arredondado).replace('.', ',');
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

const ROTULO_TIER = {
unidade: 'unidade',
conjunto: 'conjunto',
caixa_fechada: 'caixa',
};
 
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
const [tipoVenda, setTipoVenda] = useState('unidade');
const [tab, setTab] = useState('desc');
const [imagemAtiva, setImagemAtiva] = useState(0);
const [favoritado, setFavoritado] = useState(false);
const [cepFrete, setCepFrete] = useState(() => getUltimoCep());
const [calculandoFrete, setCalculandoFrete] = useState(false);
const [resultadoFrete, setResultadoFrete] = useState(null);
const [erroFrete, setErroFrete] = useState('');
 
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
setTipoVenda(modoVendaPadrao(data));
getProdutos({ categoria_id: data.categoria_id, excluir_id: data.id }).then(setRelacionados);
registrarEvento('view_produto', { produtoId: data.id });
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
    addItem(produto, quantidade, tipoVenda);
    navigate(usuario ? '/checkout/endereco' : '/checkout/dados');
  }

  function adicionarAoCarrinho() {
addItem(produto, quantidade, tipoVenda);
showToast(`${produto.nome} adicionado ao carrinho`);
}

async function compartilharProduto() {
const url = `${window.location.origin}/produto/${produto.id}`;
const texto = `Olha essa oferta no Radar de Ofertas: ${nomeExibido} 🔥`;
if (navigator.share) {
try {
await navigator.share({ title: nomeExibido, text: texto, url });
} catch (err) {
// usuário cancelou o compartilhamento -- não faz nada
}
return;
}
// sem suporte a navigator.share (ex.: desktop): abre direto o compartilhamento do WhatsApp
window.open(`https://wa.me/?text=${encodeURIComponent(`${texto} ${url}`)}`, '_blank', 'noopener');
}

function selecionarTier(tier) {
setTipoVenda(tier);
setQuantidade(1);
setImagemAtiva(0);
}

async function calcularFreteProduto() {
const cepLimpo = cepFrete.replace(/\D/g, '');
if (cepLimpo.length !== 8) {
setErroFrete('Digite um CEP válido (8 dígitos).');
setResultadoFrete(null);
return;
}
setCalculandoFrete(true);
setErroFrete('');
try {
const resp = await calcularFrete([{ produtoId: produto.id, quantidade, tipoVenda }], cepLimpo);
setResultadoFrete(resp);
salvarUltimoCep(cepLimpo);
registrarEvento('calculou_frete', { produtoId: produto.id });
} catch (err) {
setErroFrete(err.message || 'Não foi possível calcular o frete agora.');
setResultadoFrete(null);
} finally {
setCalculandoFrete(false);
}
}

useEffect(() => {
if (resultadoFrete) {
calcularFreteProduto();
}
}, [quantidade, tipoVenda]);
 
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
 
const modoEfetivo = modoVendaEfetivo(produto, tipoVenda);
const multiplicador = multiplicadorCaixa(produto, modoEfetivo);
const precoUnitFinal = precoUnitarioBase(produto, modoEfetivo);
const precoFinal = precoUnitFinal * multiplicador;
const precoOriginalFinal = Number(produto.preco_original) * multiplicador;
const precoFinalCents = Math.round(precoFinal * 100) / 100;
const precoOriginalCents = Math.round(precoOriginalFinal * 100) / 100;
const temDesconto = precoFinalCents < precoOriginalCents;
const percentual = temDesconto
? (1 - precoFinalCents / precoOriginalCents) * 100
: 0;
const descontoTierPercentual = descontoPercentualModo(produto, modoEfetivo);
const mediaNota = avaliacoes.length
? avaliacoes.reduce((soma, av) => soma + av.nota, 0) / avaliacoes.length
: 0;
const unidadeVenda = ROTULO_TIER[modoEfetivo] || 'unidade';
const quantidadeEquivalenteDesconto = quantidadeParaDesconto(produto, quantidade);
// Desconto por quantidade só vale pra compra em caixa fechada -- unidade avulsa e conjunto
// não entram nessas faixas.
const descontosAplicaveis = modoEfetivo === 'caixa_fechada' ? produto.descontos : null;
const descontoQtd = melhorDesconto(descontosAplicaveis, quantidadeEquivalenteDesconto);
const precoComDesconto = precoFinal * (1 - descontoQtd / 100);
const precoUnitario = precoComDesconto / multiplicador;
const precoComDescontoCents = Math.round(precoComDesconto * 100) / 100;
const temDescontoTotal = temDesconto || descontoQtd > 0;
const percentualTotal = temDescontoTotal && precoOriginalCents > 0
? (1 - precoComDescontoCents / precoOriginalCents) * 100
: 0;
const proxima = proximaFaixa(descontosAplicaveis, quantidadeEquivalenteDesconto);
const fotosAtivas = fotosParaTipo(produto.imagens, tipoImagemParaModo(modoEfetivo));
const nomeExibido = nomeExibidoProduto(produto, modoEfetivo);

const tiersDisponiveis = [
produto.vende_unidade && { key: 'unidade', label: 'Unidade avulsa', desconto: 0 },
produto.vende_conjunto && {
key: 'conjunto',
label: `Conjunto (${produto.quantidade_conjunto || 0} un.)`,
desconto: Number(produto.desconto_conjunto_percentual) || 0,
},
produto.vende_caixa && {
key: 'caixa_fechada',
label: `Caixa fechada (${produto.unidades_por_caixa || 0} un.)`,
desconto: Number(produto.desconto_caixa_percentual) || 0,
},
].filter(Boolean);
 
return (
<>
<Header />
<CategoryNav />
 
<div className="wrap">
<button type="button" className="mobile-back-btn" onClick={() => navigate(-1)} aria-label="Voltar">
<svg viewBox="0 0 24 24" fill="none" width="18" height="18">
<path d="M15 6l-6 6 6 6" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
</svg>
Voltar
</button>
</div>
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
{temDesconto && <span className="discount-flag">-{formatPercentual(percentual)}% OFF</span>}
{fotosAtivas.length > 0 ? (
<img src={fotosAtivas[imagemAtiva]?.url} alt={nomeExibido} />
) : (
'🛒'
)}
</div>
{fotosAtivas.length > 1 && (
<div className="gallery-thumbs">
{fotosAtivas.map((imagem, i) => (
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
<h1>{nomeExibido}</h1>
 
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
 
{tiersDisponiveis.length > 1 && (
<div className="venda-modo-toggle">
{tiersDisponiveis.map((t) => (
<button
key={t.key}
type="button"
className={`venda-modo-btn${tipoVenda === t.key ? ' active' : ''}`}
onClick={() => selecionarTier(t.key)}
>
{t.label}
{t.desconto > 0 && <span style={{ marginLeft: '6px', color: tipoVenda === t.key ? 'inherit' : 'var(--ro-green)' }}>-{formatPercentual(t.desconto)}%</span>}
</button>
))}
</div>
)}<div className="price-block">
{descontoTierPercentual > 0 && (modoEfetivo === 'conjunto' || modoEfetivo === 'caixa_fechada') && (
<div
style={{
display: 'inline-flex', alignItems: 'center', gap: '8px',
background: 'rgba(22,163,74,0.12)', border: '1px solid var(--ro-green)',
color: '#0F7A38', fontSize: '12.5px', padding: '8px 14px', borderRadius: '20px',
fontWeight: 700, marginBottom: '12px',
}}
>
🔥 {formatPercentual(descontoTierPercentual)}% OFF comprando em {unidadeVenda === 'caixa' ? 'caixa fechada' : unidadeVenda}
</div>
)}
{(temDesconto || descontoQtd > 0) && (
<div className="price-old">R$ {formatPreco(precoOriginalFinal * quantidade)}</div>
)}
<div className="price-new">
R$ {formatPreco(precoComDesconto * quantidade)}
<span className="pix-label">no PIX</span>
{temDescontoTotal && <span className="off">-{formatPercentual(percentualTotal)}%</span>}
</div>
<div className="price-cartao">
R$ {formatPreco(precoComTaxaCartao(precoComDesconto * quantidade))} em {PARCELAS_PADRAO_CARTAO}x no cartão
</div>
{multiplicador > 1 && (
<div className="pix-note">📦 {modoEfetivo === 'conjunto' ? 'Conjunto' : 'Caixa'} com {multiplicador} unidades — R$ {formatPreco(precoUnitario)} a unidade</div>
)}
{quantidade > 1 && (
<div className="installments">R$ {formatPreco(precoComDesconto)} cada {unidadeVenda}</div>
)}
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
 
{descontosAplicaveis && descontosAplicaveis.length > 0 && (
<div className="trust-badges" style={{ marginBottom: '16px' }}>
<div style={{ fontWeight: 700, marginBottom: '4px' }}>💰 Compre mais e economize</div>
{descontosAplicaveis.map((d) => (
<div
key={d.id}
style={descontoQtd === Number(d.desconto_percentual) ? { color: 'var(--ro-green)', fontWeight: 700 } : undefined}
>
A partir de {d.quantidade_minima} {unidadeVenda}s: <b>{Number(d.desconto_percentual)}% off</b>
</div>
))}
</div>
)}
 


<div className="pix-note" style={{ marginBottom: '10px' }}>
🚚 Despachado em até 1-2 dias úteis após a confirmação do pedido
</div>

<div style={{ marginBottom: '16px' }}>
<div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
<input
type="text"
placeholder="Seu CEP"
value={cepFrete}
onChange={(e) => setCepFrete(e.target.value)}
maxLength={9}
style={{
flex: '1 1 140px', padding: '10px 12px', borderRadius: '8px',
border: '1px solid #D8DEE9', fontSize: '13px',
}}
/>
<button
type="button"
className="btn-secondary"
onClick={calcularFreteProduto}
disabled={calculandoFrete}
style={{ padding: '10px 16px' }}
>
{calculandoFrete ? 'Calculando...' : 'Calcular frete'}
</button>
</div>
{erroFrete && (
<p style={{ color: '#C0392B', fontSize: '12.5px', marginTop: '6px' }}>{erroFrete}</p>
)}
{resultadoFrete && (
<div style={{ marginTop: '8px' }}>
{resultadoFrete.opcoes.map((op) => (
<div key={op.id} className="pix-note" style={{ fontSize: '12.5px' }}>
📦 {op.transportadora}: R$ {formatPreco(op.valor)} — até {op.prazo} dia(s) útil(eis)
</div>
))}
</div>
)}
</div>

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
<button className="btn-share" aria-label="Compartilhar" onClick={compartilharProduto}>
<svg viewBox="0 0 24 24" fill="none" width="20" height="20">
<circle cx="18" cy="5" r="2.6" stroke="currentColor" strokeWidth="1.8" />
<circle cx="6" cy="12" r="2.6" stroke="currentColor" strokeWidth="1.8" />
<circle cx="18" cy="19" r="2.6" stroke="currentColor" strokeWidth="1.8" />
<path d="M8.3 10.7 15.7 6.3M8.3 13.3l7.4 4.4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
</svg>
</button>
</div>
 
<div className="trust-badges">
{produto.frete_gratis_ativo && (
<div>🚚 Frete grátis acima de R$ {formatPreco(produto.frete_gratis_valor_minimo)}</div>
)}
<div>🔒 Compra 100% segura <img src="/mercadopago-logo.png" alt="Mercado Pago" className="mp-logo-inline" /></div>
<div>📅 Arrependimento em até 7 dias (Art. 49, CDC)</div>
{produto.devolucao_gratis_ativo && (
<div>↩️ Devolução grátis em {produto.devolucao_gratis_dias} dias</div>
)}
{produto.garantia_ativo && (
<div>✅ Garantia: {produto.garantia_descricao || `${produto.garantia_dias} dias`}</div>
)}
<div>
<a href={`https://wa.me/${EMPRESA.whatsapp}`} target="_blank" rel="noreferrer" style={{ color: 'inherit' }}>
💬 Dúvidas? Fale conosco no WhatsApp
</a>
</div>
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
