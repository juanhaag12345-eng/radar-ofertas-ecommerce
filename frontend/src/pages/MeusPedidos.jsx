import { useEffect, useState } from 'react';
import { getMeusPedidos } from '../services/api';
import Header from '../components/Header';
import Footer from '../components/Footer';

function formatPreco(valor) {
  return Number(valor).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

const STATUS_LABEL = {
  pagamento_pendente: 'Pagamento pendente',
  pago: 'Pagamento aprovado',
  em_preparacao: 'Em preparação',
  enviado: 'Enviado',
  entregue: 'Entregue',
  cancelado: 'Cancelado',
};

const STATUS_BADGE = {
  pagamento_pendente: 'warn',
  pago: 'info',
  em_preparacao: 'info',
  enviado: 'info',
  entregue: 'ok',
  cancelado: 'danger',
};

function PedidoCard({ pedido }) {
  const [aberto, setAberto] = useState(false);

  return (
    <div className="pedido-card">
      <button className="pedido-card-head" onClick={() => setAberto((v) => !v)}>
        <div className="pedido-card-info">
          <span className="pedido-numero">Pedido #{pedido.numero}</span>
          <span className="pedido-data">
            Feito em {new Date(pedido.criado_em).toLocaleDateString('pt-BR')}
          </span>
        </div>
        <div className="pedido-card-info">
          <span className={`badge ${STATUS_BADGE[pedido.status] || 'info'}`}>
            {STATUS_LABEL[pedido.status] || pedido.status}
          </span>
          <span className="pedido-total">R$ {formatPreco(pedido.valor_total)}</span>
        </div>
        <span className="pedido-chevron">{aberto ? '▲' : '▼'}</span>
      </button>

      {aberto && (
        <div className="pedido-card-body">
          <p className="hint">{pedido.total_itens} item(ns) neste pedido.</p>
          <div className="pedido-timeline">
            {Object.entries(STATUS_LABEL).map(([status, label]) => {
              const ordem = Object.keys(STATUS_LABEL);
              const passou = ordem.indexOf(pedido.status) >= ordem.indexOf(status);
              if (status === 'cancelado' && pedido.status !== 'cancelado') return null;
              return (
                <div key={status} className={`pedido-timeline-step ${passou ? 'done' : ''}`}>
                  <span className="dot" />
                  {label}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

export default function MeusPedidos() {
  const [pedidos, setPedidos] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState('');

  useEffect(() => {
    getMeusPedidos()
      .then(setPedidos)
      .catch(() => setErro('Não foi possível carregar seus pedidos. Faça login novamente.'))
      .finally(() => setCarregando(false));
  }, []);

  return (
    <>
      <Header />
      <section className="section">
        <div className="wrap" style={{ maxWidth: '820px' }}>
          <h1 className="page-title">Meus pedidos</h1>

          {carregando && <p className="hint">Carregando seus pedidos...</p>}

          {!carregando && erro && (
            <div className="empty-state-box">
              <p>{erro}</p>
              <a className="btn btn-yellow" href="/login">Entrar</a>
            </div>
          )}

          {!carregando && !erro && pedidos.length === 0 && (
            <div className="empty-state-box">
              <span className="empty-state-icon">📦</span>
              <h3>Você ainda não tem pedidos</h3>
              <p>Quando você fizer uma compra, o histórico aparece aqui.</p>
              <a className="btn btn-yellow" href="/">Ver ofertas</a>
            </div>
          )}

          {!carregando && !erro && pedidos.length > 0 && (
            <div className="pedidos-lista">
              {pedidos.map((pedido) => (
                <PedidoCard key={pedido.id} pedido={pedido} />
              ))}
            </div>
          )}
        </div>
      </section>
      <Footer />
    </>
  );
}
