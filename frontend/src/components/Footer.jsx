import { EMPRESA } from '../constants/empresa';

export default function Footer() {
  return (
    <footer>
      <div className="wrap">
        <div className="foot-brand">
          <b style={{ fontFamily: "'Montserrat'", fontWeight: 800, color: 'var(--ro-yellow)', fontSize: '15px' }}>
            RADAR DE OFERTAS
          </b>
          <p style={{ fontSize: '12.5px', marginTop: '14px', maxWidth: '260px', lineHeight: 1.6 }}>
            O radar que encontra as melhores ofertas da internet pra você economizar de verdade.
          </p>
          <div className="foot-badges">
            <span>🔒 Compra segura <img src="/mercadopago-logo.png" alt="Mercado Pago" className="mp-logo-inline" /></span>
            <span>💳 Pix e cartão</span>
            <span>🧾 Boleto</span>
            <a href={`https://wa.me/${EMPRESA.whatsapp}`} target="_blank" rel="noreferrer" style={{color:"inherit"}}><span>💬 WhatsApp: {EMPRESA.whatsappExibicao}</span></a>
          </div>
        </div>
        <div>
          <h4>Ajuda</h4>
          <ul>
            <li><a href="/pedidos">Meus pedidos</a></li>
            <li><a href="/trocas-devolucoes">Trocas e devoluções</a></li>
            <li><a href={`https://wa.me/${EMPRESA.whatsapp}`} target="_blank" rel="noreferrer">Fale conosco no WhatsApp</a></li>
            <li><a href="/termos-de-uso">Termos de uso</a></li>
            <li><a href="/politica-de-privacidade">Política de privacidade</a></li>
          </ul>
        </div>
        <div>
          <h4>Formas de pagamento</h4>
          <ul>
            <li>Pix</li>
            <li>Cartão de crédito e débito</li>
            <li>Boleto</li>
          </ul>
        </div>
      </div>
      <div className="footer-bottom">
        © 2026 Radar de Ofertas{EMPRESA.cnpj ? ` · CNPJ ${EMPRESA.cnpj}` : ''} · Todos os direitos reservados
      </div>
    </footer>
  );
}
