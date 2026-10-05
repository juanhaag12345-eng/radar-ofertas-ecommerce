import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getAdminDashboard } from '../../services/adminApi';
 
function formatPreco(valor) {
  return Number(valor).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
 
const DIAS_SEMANA = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const PERIODOS = [
  { valor: '7d', label: '7 dias' },
  { valor: '30d', label: '30 dias' },
  { valor: '90d', label: '90 dias' },
];
 
export default function AdminDashboard() {
  const [dados, setDados] = useState(null);
  const [periodo, setPeriodo] = useState('30d');
  const [emailsCopiados, setEmailsCopiados] = useState(false);
 
  useEffect(() => {
    setDados(null);
    getAdminDashboard(periodo).then(setDados);
  }, [periodo]);
 
  if (!dados) return <p className="empty-state">Carregando...</p>;
 
  const maiorVenda = Math.max(...dados.vendasSemana.map((d) => d.total), 1);
  const financeiro = dados.financeiro || {};
  const margemPositiva = (financeiro.margemPercentual || 0) >= 0;
  const corMargem = margemPositiva ? '#1f8a4c' : 'var(--ro-red)';
 
  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginBottom: 16 }}>
        {PERIODOS.map((p) => (
          <button
            key={p.valor}
            type="button"
            onClick={() => setPeriodo(p.valor)}
            style={{
              padding: '6px 14px',
              borderRadius: 999,
              border: '1px solid ' + (periodo === p.valor ? 'var(--ro-red)' : '#ddd'),
              background: periodo === p.valor ? 'var(--ro-red)' : '#fff',
              color: periodo === p.valor ? '#fff' : '#333',
              cursor: 'pointer',
              fontSize: 13,
              fontWeight: 600,
            }}
          >
            {p.label}
          </button>
        ))}
      </div>
 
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
        <div className="admin-kpi-card">
          <div className="label">E-mails para promoções</div>
          <div className="value">{dados.emailsPromocionais?.total || 0}</div>
          <div className="delta">cadastros e convidados que aceitaram receber ofertas</div>
        </div>
      </div>
 
      <div className="admin-panel">
        <div className="admin-panel-head">
          <h3>Resumo financeiro ({PERIODOS.find((p) => p.valor === periodo)?.label})</h3>
        </div>
        <div className="admin-kpi-grid">
          <div className="admin-kpi-card">
            <div className="label">Receita de produtos</div>
            <div className="value">R$ {formatPreco(financeiro.receitaProdutos || 0)}</div>
          </div>
          <div className="admin-kpi-card">
            <div className="label">Custo dos produtos</div>
            <div className="value">R$ {formatPreco(financeiro.custoProdutos || 0)}</div>
            {financeiro.unidadesSemCusto > 0 && (
              <div className="delta" style={{ color: '#B35900' }}>
                {financeiro.unidadesSemCusto} un. sem custo cadastrado
              </div>
            )}
          </div>
          <div className="admin-kpi-card">
            <div className="label">Total em taxas de envio</div>
            <div className="value">R$ {formatPreco(financeiro.totalTaxasEnvio || 0)}</div>
          </div>
          <div className="admin-kpi-card">
            <div className="label">Lucro bruto</div>
            <div className="value" style={{ color: corMargem }}>
              R$ {formatPreco(financeiro.lucroBruto || 0)}
            </div>
            <div className="delta" style={{ color: corMargem }}>
              margem de {(financeiro.margemPercentual || 0).toFixed(1)}%
            </div>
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
 
      <div className="admin-two-col">
        <div className="admin-panel">
          <div className="admin-panel-head">
            <h3>Mais vendidos</h3>
          </div>
          {(!dados.maisVendidos || dados.maisVendidos.length === 0) ? (
            <p className="empty-state">Sem vendas no período.</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Produto</th>
                  <th>Unidades</th>
                  <th>Receita</th>
                </tr>
              </thead>
              <tbody>
                {dados.maisVendidos.map((p) => (
                  <tr key={p.produtoId}>
                    <td>{p.nome}</td>
                    <td className="mono">{p.unidadesVendidas}</td>
                    <td className="mono">R$ {formatPreco(p.receitaGerada)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
 
        <div className="admin-panel">
          <div className="admin-panel-head">
            <h3>Impacto das ofertas</h3>
            <Link to="/admin/produtos">Ver produtos</Link>
          </div>
          {(!dados.impactoOfertas || dados.impactoOfertas.length === 0) ? (
            <p className="empty-state">Nenhum produto em oferta com histórico suficiente ainda.</p>
          ) : (
            dados.impactoOfertas.map((o) => (
              <div className="admin-low-stock-item" key={o.produtoId}>
                <span>{o.nome}</span>
                <span
                  className={`badge ${o.variacaoPercentual == null ? 'info' : o.variacaoPercentual >= 0 ? 'ok' : 'danger'}`}
                >
                  {o.variacaoPercentual == null
                    ? `${o.unidadesDepois} un. após oferta`
                    : `${o.variacaoPercentual >= 0 ? '+' : ''}${o.variacaoPercentual.toFixed(0)}%`}
                </span>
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

      <div className="admin-panel">
        <div className="admin-panel-head">
          <h3>E-mails para promoções</h3>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => {
              const emails = (dados.emailsPromocionais?.lista || []).map((e) => e.email).join(', ');
              navigator.clipboard.writeText(emails);
              setEmailsCopiados(true);
              setTimeout(() => setEmailsCopiados(false), 2000);
            }}
          >
            {emailsCopiados ? 'Copiado!' : 'Copiar e-mails'}
          </button>
        </div>
        {(!dados.emailsPromocionais || dados.emailsPromocionais.lista.length === 0) ? (
          <p className="empty-state">Ninguém optou por receber promoções ainda.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Nome</th>
                <th>E-mail</th>
                <th>Telefone</th>
                <th>Origem</th>
                <th>Data</th>
              </tr>
            </thead>
            <tbody>
              {dados.emailsPromocionais.lista.map((e, i) => (
                <tr key={i}>
                  <td>{e.nome}</td>
                  <td className="mono">{e.email}</td>
                  <td className="mono">{e.telefone || '-'}</td>
                  <td>
                    <span className={`badge ${e.origem === 'checkout_convidado' ? 'info' : 'ok'}`}>
                      {e.origem === 'checkout_convidado' ? 'Convidado' : 'Cadastro'}
                    </span>
                  </td>
                  <td className="mono">{new Date(e.criadoEm).toLocaleDateString('pt-BR')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
 
