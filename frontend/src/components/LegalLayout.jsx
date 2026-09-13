import Header from './Header';
import CategoryNav from './CategoryNav';
import Footer from './Footer';

export default function LegalLayout({ titulo, atualizadoEm, children }) {
  return (
    <>
      <Header />
      <CategoryNav />
      <div className="wrap legal-content">
        <h1>{titulo}</h1>
        <p className="legal-updated">Última atualização: {atualizadoEm}</p>
        {children}
      </div>
      <Footer />
    </>
  );
}
