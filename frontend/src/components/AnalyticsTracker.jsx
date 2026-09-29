import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { registrarEvento } from '../services/api';

// Dispara um evento de pageview sempre que a rota muda, para alimentar
// as metricas de visitas do painel administrativo. Nao bloqueia a
// navegacao: falhas de rede no tracking sao silenciosas (ver api.js).
export default function AnalyticsTracker() {
  const location = useLocation();
  const ultimaPagina = useRef(null);

  useEffect(() => {
    if (ultimaPagina.current === location.pathname) return;
    ultimaPagina.current = location.pathname;
    registrarEvento('pageview');
  }, [location.pathname]);

  return null;
}
