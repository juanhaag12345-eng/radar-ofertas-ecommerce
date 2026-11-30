import { useEffect, useRef, useState } from 'react';
import {
  getAdminProdutos,
  getAdminDestaque,
  ativarAdminDestaque,
  desativarAdminDestaque,
} from '../../services/adminApi';

const PRESETS_HORAS = [
  { label: '6 horas', valor: 6 },
  { label: '12 horas', valor: 12 },
  { label: '24 horas', valor: 24 },
  { label: '48 horas', valor: 48 },
  { label: '3 dias', valor: 72 },
];

function formatarContagem(ms) {
  if (ms <= 0) return 'Encerrada';
  const totalSegundos = Math.floor(ms / 1000);
  const dias = Math.floor(totalSegundos / 86400);
  const horas = Math.floor((totalSegundos % 86400) / 3600);
  const minutos = Math.floor((totalSegundos % 3600) / 60);
  const partes = [];
  if (dias > 0) partes.push(`${dias}d`);
  partes.push(`${horas}h`);
  partes.push(`${minutos}min`);
  return partes.join(' ');
}

export default function AdminDestaque() {
  const [produtos, setProdutos] = useState([]);
  const [busca, setBusca] = useState('');
  const [produtoSelecionado, setProdutoSelecionado] = useState(null);
  const [horas, setHoras] = useState(24);
  const [atual, setAtual] = useState(null);
  const [agora, setAgora] = useState(Date.now());
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const intervalRef = useRef(null);

  function carregarAtual() {
    getAdminDestaque().then(setAtual);
  }

  useEffect(() => {
    getAdminProdutos().then(setProdutos);
    carregarAtual();
    intervalRef.current = setInterval(() => setAgora(Date.now()), 1000);
    return () => clearInterval(intervalRef.current);
  }, []);

  const produtosFiltrados = busca
    ? produtos.filter((p) => p.nome.toLowerCase().includes(busca.toLowerCase()))
    : [];

  const estaAtivo = atual && atual.ativo && new Date(atual.termina_em).getTime() > agora;
  const msRestante = atual ? new Date(atual.termina_em).getTime() - agora : 0;

  async function ativar() {
    setErro('');
    if (!produtoSelecionado) {
      setErro('Selecione um produto.');
      return;
    }
    setSalvando(true);
    try {
      await ativarAdminDestaque({ produto_id: produtoSelecionado.id, duracao_horas: horas });
      setProdutoSelecionado(null);
      setBusca('');
      carregarAtual();
    } catch (err) {
      setErro(err.message);
    } finally {
      setSalvando(false);
    }
  }

  async function desativar() {
    setSalvando(true);
    try {
      await desativarAdminDestaque();
      carregarAtual();
    } catch (err) {
      setErro(err.message);
    } finally {
      setSalvando(false);
    }
  }

  return (
    <>
      <div className="admin-panel">
        <div className="admin-panel-head">
          <h3>Promoção em destaque (popup do site)</h3>
        </div>
        <p className="hint" style={{ marginBottom: 18 }}>
          Escolha um produto e por quanto tempo ele fica em destaque. Enquanto estiver ativo, um
          popup chamativo com contagem regressiva aparece pra quem abrir o site (uma vez por dia
          por visitante).
        </p>

        {estaAtivo ? (
          <div className="destaque-admin-status ativo">
            <div>
              <strong>{atual.produto_nome}</strong>
              <div className="hint" style={{ margin: '4px 0 0' }}>
                Termina em {formatarContagem(msRestante)}
              </div>
            </div>
            <button
              type="button"
              className="btn"
              style={{ background: '#FDE7E4', color: '#B3261E' }}
              onClick={desativar}
              disabled={salvando}
            >
              Desativar agora
            </button>
          </div>
        ) : atual ? (
          <div className="destaque-admin-status inativo">
            <div>
              <strong>Nenhuma promoção ativa</strong>
              <div className="hint" style={{ margin: '4px 0 0' }}>
                Última: {atual.produto_nome} (encerrada)
              </div>
            </div>
          </div>
        ) : (
          <div className="destaque-admin-status inativo">
            <strong>Nenhuma promoção ativa ainda</strong>
          </div>
        )}
      </div>

      <div className="admin-panel">
        <div className="admin-panel-head">
          <h3>Ativar nova promoção em destaque</h3>
        </div>

        {erro && <p style={{ color: '#B3261E', fontSize: 13, marginBottom: 12 }}>{erro}</p>}

        <div className="field">
          <label>Produto</label>
          <input
            type="text"
            style={{ width: '100%' }}
            placeholder="Buscar produto..."
            value={produtoSelecionado ? produtoSelecionado.nome : busca}
            onChange={(e) => {
              setBusca(e.target.value);
              setProdutoSelecionado(null);
            }}
          />
          {busca && !produtoSelecionado && (
            <div className="destaque-admin-lista-produtos">
              {produtosFiltrados.slice(0, 8).map((p) => (
                <button
                  type="button"
                  key={p.id}
                  className="destaque-admin-item-produto"
                  onClick={() => {
                    setProdutoSelecionado(p);
                    setBusca('');
                  }}
                >
                  {p.nome}
                </button>
              ))}
              {produtosFiltrados.length === 0 && (
                <div className="hint" style={{ padding: '10px 4px' }}>
                  Nenhum produto encontrado.
                </div>
              )}
            </div>
          )}
        </div>

        <div className="field">
          <label>Duração</label>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
            {PRESETS_HORAS.map((p) => (
              <button
                type="button"
                key={p.valor}
                className="btn"
                style={{
                  padding: '8px 14px',
                  fontSize: 12.5,
                  background: horas === p.valor ? 'var(--ro-yellow)' : '#F2F4F7',
                  color: horas === p.valor ? 'var(--ro-black)' : 'var(--ro-ink)',
                }}
                onClick={() => setHoras(p.valor)}
              >
                {p.label}
              </button>
            ))}
          </div>
          <input type="number" min="1" value={horas} onChange={(e) => setHoras(Number(e.target.value))} />
          <div className="hint">
            Quantidade de horas a partir de agora (ex: 24 = termina amanhã nesse horário).
          </div>
        </div>

        <button type="button" className="btn btn-yellow" onClick={ativar} disabled={salvando}>
          {salvando ? 'Ativando...' : 'Ativar destaque'}
        </button>
      </div>
    </>
  );
}
