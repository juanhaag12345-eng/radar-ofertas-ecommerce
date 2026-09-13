import Header from '../components/Header';
import Footer from '../components/Footer';
import RadarBox from '../components/RadarBox';

export default function NotFound() {
  return (
    <>
      <Header />
      <section className="section notfound">
        <div className="wrap notfound-wrap">
          <div className="notfound-radar">
            <RadarBox />
          </div>
          <div>
            <span className="eyebrow">ERRO 404</span>
            <h1 className="display">O radar não encontrou essa página.</h1>
            <p className="sub">
              O link pode estar errado ou a página pode ter sido movida. Que tal voltar
              para a home e continuar economizando?
            </p>
            <a className="btn-primary" href="/" style={{ display: 'inline-block' }}>
              Voltar para a home
            </a>
          </div>
        </div>
      </section>
      <Footer />
    </>
  );
}
