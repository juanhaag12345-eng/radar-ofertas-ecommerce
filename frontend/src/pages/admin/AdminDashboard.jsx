import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getAdminDashboard } from '../../services/adminApi';

function formatPreco(valor) {
  return Number(valor).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

const DIAS_SEMANA = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

export default function AdminDashboard() {
  const [dados, setDados] = useState(null);

  useEffect(() => {
    getAdminDashboard().then(setDados);
  }, []);

  if (!dados) return <p className="empty-state">Carregando...</p>;

  const maiorVenda = Math.max(...dados.vendasSemana.map((d) => d.total), 1);

  return (
    <>
      <div className="admin-kpi-grid">
        <div className="admin-kpi-card">
          <div className="label">Vendas hoje</div>
          <div className="value">R$ {formatPreco(dados.vendasHoje)}</div>
          <div className="delta">{dados.pedidosHoje} pedido(s)</div>
        </div>
        <div className="admin-kpi-card">
          <div className="label">Pedidos pendentes</div>
          <div className="value">{dados.pedidosPendentes}</div>
          <div className="delta" style={{ color: '#B35900' }}>
            {dados.pedidosPendentes > 0 ? 'Precisam de atenção' : 'Tudo em dia'}
          </div>
        </div>
        <div className="admin-kpi-card">
          <div className="label">Ticket médio</div>
          <div className="value">R$ {formatPreco(dados.ticketMedio)}</div>
        </div>
        <div className="admin-kpi-card">
          <div className="label">Produtos ativos</div>
          <div className="value">{dados.produtosAtivos}</div>
          <div className="delta" style={{ color: 'var(--ro-red)' }}>
            {dados.estoqueBaixo.length} com estoque baixo
          </div>
        </div>
      </div>

      <div className="admin-two-col">
        <div className="admin-panel">
          <div className="admin-panel-head">
            <h3>Vendas dos últimos 7 dias</h3>
          </div>
          <div className="admin-bars">
            {dados.vendasSemana.map((d) => (
              <div className="bar-wrap" key={d.dia}>
                <div className="bar" style={{ height: `${Math.max((d.total / maiorVenda) * 100, 2)}%` }}></div>
                <div className="bar-label">{DIAS_SEMANA[new Date(d.dia).getUTCDay()]}</div>
              </div>
            ))}
          </div>
        </div>

        <div className="admin-panel">
          <div className="admin-panel-head">
            <h3>Estoque baixo</h3>
            <Link to="/admin/produtos">Ver produtos</Link>
          </div>
          {dados.estoqueBaixo.length === 0 ? (
            <p className="empty-state">Nenhum produto com estoque baixo.</p>
          ) : (
            dados.estoqueBaixo.map((p) => (
              <div className="admin-low-stock-item" key={p.id}>
                <span>{p.nome}</span>
                <span className="admin-stock-pill">{p.estoque_atual} un.</span>
              </div>
            ))
          )}
        </div>
      </div>

      <div className="admin-panel">
        <div className="admin-panel-head">
          <h3>Pedidos recentes</h3>
          <Link to="/admin/pedidos">Ver todos</Link>
        </div>
        {dados.pedidosRecentes.length === 0 ? (
          <p className="empty-state">Nenhum pedido ainda.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Pedido</th>
                <th>Cliente</th>
                <th>Telefone</th>
                <th>Valor</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {dados.pedidosRecentes.map((p) => (
                <tr key={p.id}>
                  <td className="mono">#{p.numero}</td>
                  <td>{p.cliente_nome}</td>
                  <td className="mono">{p.cliente_telefone || '-'}</td>
                  <td className="mono">R$ {formatPreco(p.valor_total)}</td>
                  <td>
                    <span className="badge info">{p.status}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
