import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { getDestaqueAtivo } from '../services/api';
import {
  modoVendaPadrao,
  precoUnitarioBase,
  multiplicadorCaixa,
  nomeExibidoProduto,
} from '../utils/precoProduto';

function formatPreco(valor) {
  return Number(valor).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatPercentual(valor) {
  const arredondado = Math.round(valor * 100) / 100;
  return String(arredondado).replace('.', ',');
}

function chaveVisto(destaqueId) {
  const hoje = new Date().toISOString().slice(0, 10);
  return `destaque_visto_${destaqueId}_${hoje}`;
}

function pad(n) {
  return String(n).padStart(2, '0');
}

function tempoRestante(ms) {
  const totalSegundos = Math.max(0, Math.floor(ms / 1000));
  return {
    dias: Math.floor(totalSegundos / 86400),
    horas: Math.floor((totalSegundos % 86400) / 3600),
    minutos: Math.floor((totalSegundos % 3600) / 60),
    segundos: totalSegundos % 60,
  };
}

export default function PopupDestaque() {
  const navigate = useNavigate();
  const [destaque, setDestaque] = useState(null);
  const [visivel, setVisivel] = useState(false);
  const [restante, setRestante] = useState(null);
  const intervalRef = useRef(null);

  useEffect(() => {
    getDestaqueAtivo()
      .then((dados) => {
        if (!dados) return;
        const chave = chaveVisto(dados.destaque_id);
        if (localStorage.getItem(chave)) return;
        setDestaque(dados);
        setVisivel(true);
        localStorage.setItem(chave, '1');
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!destaque) return undefined;
    const terminaEm = new Date(destaque.termina_em).getTime();

    function tick() {
      const ms = terminaEm - Date.now();
      if (ms <= 0) {
        setVisivel(false);
        clearInterval(intervalRef.current);
        return;
      }
      setRestante(tempoRestante(ms));
    }

    tick();
    intervalRef.current = setInterval(tick, 1000);
    return () => clearInterval(intervalRef.current);
  }, [destaque]);

  if (!visivel || !destaque || !restante) return null;

  const modoEfetivo = modoVendaPadrao(destaque);
  const multiplicador = multiplicadorCaixa(destaque, modoEfetivo);
  const precoUnitFinal = precoUnitarioBase(destaque, modoEfetivo);
  const precoFinal = precoUnitFinal * multiplicador;
  const precoOriginalFinal = Number(destaque.preco_original) * multiplicador;
  const precoUnitario = precoFinal / multiplicador;
  const precoOriginalUnitario = Number(destaque.preco_original);
  const temDesconto = destaque.preco_promocional != null || precoFinal < precoOriginalFinal - 0.001;
  const precoFinalCents = Math.round(precoFinal * 100) / 100;
  const precoOriginalCents = Math.round(precoOriginalFinal * 100) / 100;
  const percentual = temDesconto && precoOriginalCents > 0
    ? (1 - precoFinalCents / precoOriginalCents) * 100
    : 0;
  const nome = nomeExibidoProduto(destaque, modoEfetivo);
  const textoEmbalagem = modoEfetivo === 'caixa_fechada' ? 'na caixa fechada' : 'no conjunto';

  function verOferta() {
    setVisivel(false);
    navigate(`/produto/${destaque.id}`);
  }

  return (
    <div className="destaque-popup-overlay" onClick={() => setVisivel(false)}>
      <div className="destaque-popup-card" onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          className="destaque-popup-close"
          onClick={() => setVisivel(false)}
          aria-label="Fechar"
        >
          ×
        </button>

        <div className="destaque-popup-tag">
          <span className="destaque-popup-dot" />
          RADAR DETECTOU UMA PROMOÇÃO
        </div>

        <div className="destaque-popup-thumb">
          {destaque.imagem_capa ? <img src={destaque.imagem_capa} alt={nome} /> : '🛒'}
          {temDesconto && <span className="destaque-popup-badge">-{formatPercentual(percentual)}%</span>}
        </div>

        <div className="destaque-popup-name">{nome}</div>

        {multiplicador > 1 ? (
          <>
            <div className="destaque-popup-price">
              {temDesconto && <span className="old">R$ {formatPreco(precoOriginalUnitario)}</span>}
              <span className="new">R$ {formatPreco(precoUnitario)}</span>
              <span className="unit-label">a unidade</span>
            </div>
            <div className="destaque-popup-total">
              R$ {formatPreco(precoFinal)} {textoEmbalagem} ({multiplicador} un.)
            </div>
          </>
        ) : (
          <div className="destaque-popup-price">
            {temDesconto && <span className="old">R$ {formatPreco(precoOriginalFinal)}</span>}
            <span className="new">R$ {formatPreco(precoFinal)}</span>
          </div>
        )}

        <div className="destaque-popup-countdown">
          {restante.dias > 0 && (
            <div className="box">
              <strong>{pad(restante.dias)}</strong>
              <small>dias</small>
            </div>
          )}
          <div className="box">
            <strong>{pad(restante.horas)}</strong>
            <small>horas</small>
          </div>
          <div className="box">
            <strong>{pad(restante.minutos)}</strong>
            <small>min</small>
          </div>
          <div className="box">
            <strong>{pad(restante.segundos)}</strong>
            <small>seg</small>
          </div>
        </div>

        <button type="button" className="destaque-popup-cta" onClick={verOferta}>
          Ver oferta agora →
        </button>
      </div>
    </div>
  );
}
