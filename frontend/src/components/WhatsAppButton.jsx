import { EMPRESA } from '../constants/empresa';

export default function WhatsAppButton() {
  const mensagem = encodeURIComponent('Olá! Vim do site Radar de Ofertas e preciso de ajuda.');
  const link = `https://wa.me/${EMPRESA.whatsapp}?text=${mensagem}`;

  return (
    <a
      className="whatsapp-float"
      href={link}
      target="_blank"
      rel="noreferrer"
      aria-label="Falar no WhatsApp"
    >
      <svg viewBox="0 0 24 24" width="28" height="28" fill="currentColor">
        <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.84.5 3.55 1.36 5.03L2 22l5.24-1.37a9.9 9.9 0 0 0 4.8 1.22h.01c5.46 0 9.9-4.45 9.9-9.91C21.96 6.45 17.5 2 12.04 2zm5.78 14.16c-.25.7-1.24 1.28-2.03 1.45-.54.11-1.25.2-3.63-.78-3.05-1.26-5.01-4.33-5.16-4.54-.15-.2-1.23-1.64-1.23-3.13 0-1.49.77-2.22 1.05-2.53.27-.3.6-.38.8-.38.2 0 .4 0 .58.01.18.01.43-.07.68.51.25.6.85 2.08.92 2.23.07.15.12.33.02.53-.1.2-.15.33-.3.5-.15.18-.31.4-.44.53-.15.15-.3.31-.13.6.17.3.76 1.25 1.63 2.02 1.12 1 2.06 1.31 2.36 1.46.3.15.47.13.65-.08.18-.2.75-.87.95-1.17.2-.3.4-.25.68-.15.28.1 1.76.83 2.06.98.3.15.5.23.58.35.07.13.07.7-.18 1.4z" />
      </svg>
    </a>
  );
}
