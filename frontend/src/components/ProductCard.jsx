import { precoComTaxaCartao, PARCELAS_PADRAO_CARTAO } from '../utils/precoProduto';

function formatPreco(valor) {
  return Number(valor).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatPercentual(valor) {
  const arredondado = Math.round(valor * 100) / 100;
  return String(arredondado).replace('.', ',');
}

export default function ProductCard({ produto }) {
  const multiplicadorCaixa = (produto.modo_venda === 'caixa_fechada' || produto.modo_venda === 'ambos') ? Number(produto.unidades_por_caixa) || 1 : 1;
  const precoFinal = (produto.preco_promocional ?? produto.preco_original) * multiplicadorCaixa;
  const precoOriginalFinal = produto.preco_original * multiplicadorCaixa;
const precoUnitario = precoFinal / multiplicadorCaixa;
  const temDesconto = produto.preco_promocional != null;
  const precoFinalCents = Math.round(precoFinal * 100) / 100;
  const precoOriginalCents = Math.round(precoOriginalFinal * 100) / 100;
  const percentualDesconto = temDesconto
    ? (1 - precoFinalCents / precoOriginalCents) * 100
    : 0;

  return (
    <a className="card" href={`/produto/${produto.id}`}>
      <div className="thumb">
        {produto.imagem_capa ? <img src={produto.imagem_capa} alt={produto.nome} /> : '🛒'}
        {temDesconto && <span className="discount">-{formatPercentual(percentualDesconto)}%</span>}
        <div className="fav">♡</div>
      </div>
      <div className="body">
        <div className="name">{produto.nome}</div>
        {temDesconto && <div className="price-old">R$ {formatPreco(precoOriginalFinal)}</div>}
        <div className="price-new">R$ {formatPreco(precoFinal)} <small>no PIX</small></div>
<div className="price-cartao">R$ {formatPreco(precoComTaxaCartao(precoFinal))} em {PARCELAS_PADRAO_CARTAO}x sem juros</div>
{multiplicadorCaixa > 1 && (
<div className="price-unit">R$ {formatPreco(precoUnitario)} a unidade</div>
)}
      </div>
    </a>
  );
}
