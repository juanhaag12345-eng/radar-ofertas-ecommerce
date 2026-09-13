const OFERTAS = [
  { top: '22%', left: '65%', delay: '0s', texto: '-40% Café gourmet' },
  { top: '60%', left: '26%', delay: '1.1s', texto: '-25% Azeite extra virgem' },
  { top: '74%', left: '68%', delay: '2.1s', texto: '-55% Barra de cereal' },
];

export default function RadarBox() {
  return (
    <div className="radar-box">
      <div className="radar-ring" style={{ width: '100%', height: '100%' }}></div>
      <div className="radar-ring" style={{ width: '66%', height: '66%' }}></div>
      <div className="radar-ring" style={{ width: '33%', height: '33%' }}></div>
      <div className="radar-sweep"></div>
      {OFERTAS.map((oferta, i) => (
        <div
          key={i}
          className="blip"
          style={{ top: oferta.top, left: oferta.left, animationDelay: oferta.delay }}
        >
          <span className="tag tag-auto" style={{ animationDelay: oferta.delay }}>
            {oferta.texto}
          </span>
        </div>
      ))}
    </div>
  );
}
