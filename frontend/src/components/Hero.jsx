import { Link } from 'react-router-dom';
import RadarBox from './RadarBox';

export default function Hero({ produtos }) {
  return (
    <section className="hero">
      <div className="wrap">
        <div>
          <div className="hero-eyebrow">
            <span className="dot"></span> RADAR LIGADO · OFERTAS DETECTADAS HOJE
          </div>
          <h1>
            A gente acha a <span>oferta</span>.<br />Você só economiza.
          </h1>
          <p className="sub">
            Vasculhamos o mercado pra encontrar os melhores preços, cupons e promoções relâmpago —
            tudo em um só radar.
          </p>
          <p className="hero-slogan">
            De quem compra pra casa a quem compra pra revender: <strong>todo mundo economiza.</strong>
          </p>
          <div className="hero-ctas">
            <Link className="btn-primary" to="/ofertas-do-dia">Ver ofertas do dia</Link>
          </div>
        </div>

        <RadarBox produtos={produtos} />
      </div>
    </section>
  );
}
