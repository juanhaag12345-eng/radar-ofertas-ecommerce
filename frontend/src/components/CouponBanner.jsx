import { useEffect, useState } from 'react';
import { getCupomDestaque } from '../services/api';

function formatPreco(valor) {
  return Number(valor).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function descricaoCupom(cupom) {
  const minimo = cupom.valor_minimo_pedido
    ? ` em compras acima de R$ ${formatPreco(cupom.valor_minimo_pedido)}`
    : '';
  const validade = ` · válido até ${new Date(cupom.data_validade).toLocaleDateString('pt-BR')}`;

  if (cupom.tipo === 'percentual') return `${cupom.valor}% off${minimo}${validade}`;
  if (cupom.tipo === 'valor_fixo') return `R$ ${formatPreco(cupom.valor)} de desconto${minimo}${validade}`;
  return `Frete grátis${minimo}${validade}`;
}

export default function CouponBanner() {
  const [cupom, setCupom] = useState(null);

  useEffect(() => {
    getCupomDestaque().then(setCupom).catch(() => setCupom(null));
  }, []);

  if (!cupom) return null;

  return (
    <section className="section">
      <div className="wrap">
        <div className="coupon-banner">
          <div className="txt">
            <b>Cupom {cupom.codigo} ativo</b>
            <span>{descricaoCupom(cupom)}</span>
          </div>
          <div className="coupon-code">{cupom.codigo}</div>
        </div>
      </div>
    </section>
  );
}
