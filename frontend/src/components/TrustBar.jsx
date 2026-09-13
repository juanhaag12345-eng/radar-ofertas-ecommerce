const ITENS = [
  {
    titulo: 'Frete grátis',
    texto: 'Em compras acima de R$ 99',
    icon: (
      <>
        <rect x="1.5" y="7" width="13" height="9" rx="1.5" />
        <path d="M14.5 10h4l3.5 3.5V16h-7.5" />
        <circle cx="6.5" cy="18.5" r="2" />
        <circle cx="17.5" cy="18.5" r="2" />
      </>
    ),
  },
  {
    titulo: 'Compra 100% segura',
    texto: 'Seus dados sempre protegidos',
    icon: (
      <>
        <path d="M12 3l7 3v5c0 4.6-3 8.4-7 9.8C8 19.4 5 15.6 5 11V6l7-3z" />
        <path d="M9 12l2 2 4-4" />
      </>
    ),
  },
  {
    titulo: 'Troca facilitada',
    texto: 'Arrependimento em até 7 dias',
    icon: (
      <>
        <path d="M4 12a8 8 0 0 1 14-5.2M20 12a8 8 0 0 1-14 5.2" />
        <path d="M18 3v4h-4M6 21v-4h4" />
      </>
    ),
  },
  {
    titulo: 'Pagamento facilitado',
    texto: 'Pix, cartão ou boleto',
    icon: (
      <>
        <rect x="2" y="5" width="20" height="14" rx="2.5" />
        <path d="M2 10h20" />
        <path d="M6 14.5h4" />
      </>
    ),
  },
];

export default function TrustBar() {
  return (
    <section className="trustbar">
      <div className="wrap trustbar-grid">
        {ITENS.map((item) => (
          <div className="trustbar-item" key={item.titulo}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
              {item.icon}
            </svg>
            <div>
              <b>{item.titulo}</b>
              <span>{item.texto}</span>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
