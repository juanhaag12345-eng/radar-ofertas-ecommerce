import { useMemo } from 'react';

const DURACAO_VARREDURA = 4.5; // segundos — precisa bater com a animation-duration do .radar-sweep no CSS
const MAX_BLIPS = 5;

function calcularDesconto(produto) {
  const original = Number(produto.preco_original);
  const promo = Number(produto.preco_promocional);
  if (!original || !promo || promo >= original) return null;
  return Math.round(((original - promo) / original) * 100);
}

// Espalha os produtos em ângulos e raios distintos ao redor do centro do radar,
// e calcula o delay de cada blip pra "acender" exatamente quando o feixe do
// radar passa por cima dele — como num radar/sonar de verdade.
function gerarBlips(produtos) {
  const lista = (produtos || []).filter((p) => p && p.id).slice(0, MAX_BLIPS);
  const total = lista.length;
  if (total === 0) return [];

  return lista.map((produto, i) => {
    const anguloBase = (360 / total) * i;
    const jitter = ((i * 53) % 40) - 20;
    const angulo = (anguloBase + jitter + 360) % 360;
    const raio = 24 + ((i * 19) % 22); // 24% a 46% do raio do radar
    const desconto = calcularDesconto(produto);
    const rad = (angulo * Math.PI) / 180;

    return {
      id: produto.id,
      top: 50 - raio * Math.cos(rad),
      left: 50 + raio * Math.sin(rad),
      delay: (angulo / 360) * DURACAO_VARREDURA,
      texto: desconto ? `-${desconto}% ${produto.nome}` : produto.nome,
    };
  });
}

export default function RadarBox({ produtos }) {
  const blips = useMemo(() => gerarBlips(produtos), [produtos]);

  return (
    <div className="radar-box" style={{ '--sweep-duration': `${DURACAO_VARREDURA}s` }}>
      <div className="radar-ring" style={{ width: '100%', height: '100%' }}></div>
      <div className="radar-ring" style={{ width: '75%', height: '75%' }}></div>
      <div className="radar-ring" style={{ width: '48%', height: '48%' }}></div>
      <div className="radar-ring" style={{ width: '22%', height: '22%' }}></div>
      <div className="radar-crosshair"></div>
      <div className="radar-sweep"></div>
      <div className="radar-center"></div>
      {blips.map((blip) => (
        <div
          key={blip.id}
          className="blip"
          style={{ top: `${blip.top}%`, left: `${blip.left}%`, '--blip-delay': `${blip.delay}s` }}
        >
          <span className="tag tag-auto">{blip.texto}</span>
        </div>
      ))}
    </div>
  );
}
