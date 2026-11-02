import { useEffect, useState } from 'react';
import { getAdminAnalytics, getAdminContas } from '../../services/adminApi';

const DIAS_SEMANA = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const PERIODOS = [
  { valor: 'hoje', label: 'Hoje' },
  { valor: '7d', label: '7 dias' },
  { valor: '30d', label: '30 dias' },
  { valor: '90d', label: '90 dias' },
];

function formatNumero(valor) {
  return Number(valor).toLocaleString('pt-BR');
}

function formatPreco(valor) {
  return Number(valor).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatData(data) {
  return new Date(data).toLocaleDateString('pt-BR');
}

export default function AdminAnalytics() {
  const [dados, setDados] = useState(null);
  const [periodo, setPeriodo] = useState('30d');
  const [contas, setContas] = useState(null);
  const [busca, setBusca] = useState('');
  const [pagina, setPagina] = useState(1);

  useEffect(() => {
    setDados(null);
    getAdminAnalytics(periodo).then(setDados);
  }, [periodo]);

  useEffect(() => {
    setPagina(1);
  }, [busca]);

  useEffect(() => {
    setContas(null);
    getAdminContas({ busca, pagina }).then(setContas);
  }, [busca, pagina]);

  if (!dados) return <p className="empty-state">Carregando...</p>;

  const maiorVisita = Math.max(...dados.visitas.porDia.map((d) => d.visitas), 1);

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
          <div className="label">Contas criadas</div>
          <div className="value">{formatNumero(dados.contas.total)}</div>
          <div className="delta">+{formatNumero(dados.contas.novasNoPeriodo)} no período</div>
        </div>
        <div className="admin-kpi-card">
          <div className="label">Visitas no período</div>
          <div className="value">{formatNumero(dados.visitas.totalNoPeriodo)}</div>
          <div className="delta">sessões únicas</div>
        </div>
        <div className="admin-kpi-card">
          <div className="label">Pedidos no período</div>
          <div className="value">{formatNumero(dados.conversaoGeral.pedidosNoPeriodo)}</div>
        </div>
        <div className="admin-kpi-card">
          <div className="label">Taxa de conversão geral</div>
          <div className="value">{dados.conversaoGeral.taxaConversaoPercentual.toFixed(2)}%</div>
          <div className="delta">pedidos / visitas únicas</div>
        </div>
      </div>

      <div className="admin-panel">
        <div className="admin-panel-head">
          <h3>Funil de navegação</h3>
        </div>
        {(() => {
          const f = dados.funil;
          const etapas = [
            { label: 'Visitantes', valor: f.visitantes },
            { label: 'Viram um produto', valor: f.viramProduto },
            { label: 'Calcularam o frete', valor: f.calcularamFrete },
            { label: 'Chegaram no pagamento', valor: f.chegaramPagamento },
            { label: 'Finalizaram a compra', valor: f.finalizaramCompra },
          ];
          const base = etapas[0].valor || 1;
          if (etapas[0].valor === 0) {
            return <p className="empty-state">Sem dados de navegação no período.</p>;
          }
          return (
            <div className="admin-funil">
              {etapas.map((etapa, i) => {
                const pctDoTotal = (etapa.valor / base) * 100;
                const anterior = i > 0 ? etapas[i - 1].valor : null;
                const pctRetencao = anterior != null ? (anterior > 0 ? (etapa.valor / anterior) * 100 : 0) : null;
                return (
                  <div className="admin-funil-step" key={etapa.label}>
                    <div className="rotulo">
                      {etapa.label}
                      <span>{pctDoTotal.toFixed(1)}% do total</span>
                    </div>
                    <div className="barra-wrap">
                      <div className="barra" style={{ width: `${Math.max(pctDoTotal, 4)}%` }}>
                        {formatNumero(etapa.valor)}
                      </div>
                    </div>
                    <div className="queda">
                      {pctRetencao !== null && (
                        pctRetencao >= 99.95
                          ? 'sem queda'
                          : <><b>-{(100 - pctRetencao).toFixed(0)}%</b> vs. etapa anterior</>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          );
        })()}
        <p style={{ fontSize: 12, color: '#8A93A6', marginTop: 12 }}>
          Quantas sessões (visitantes únicos) chegaram em cada etapa, do primeiro acesso até a compra
          finalizada -- use pra ver em qual etapa as pessoas estão desistindo.
        </p>
      </div>

      <div className="admin-two-col">
        <div className="admin-panel">
          <div className="admin-panel-head">
            <h3>Visitas por dia ({PERIODOS.find((p) => p.valor === periodo)?.label})</h3>
          </div>
          {dados.visitas.porDia.every((d) => d.visitas === 0) ? (
            <p className="empty-state">Sem visitas registradas no período.</p>
          ) : (
            <div className="admin-bars">
              {dados.visitas.porDia.map((d) => (
                <div className="bar-wrap" key={d.dia}>
                  <div className="bar" style={{ height: `${Math.max((d.visitas / maiorVisita) * 100, 2)}%` }}></div>
                  <div className="bar-label">{DIAS_SEMANA[new Date(d.dia).getUTCDay()]}</div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="admin-panel">
          <div className="admin-panel-head">
            <h3>Visitas por dispositivo</h3>
          </div>
          {dados.visitas.porDispositivo.length === 0 ? (
            <p className="empty-state">Sem dados de visitas ainda.</p>
          ) : (
            dados.visitas.porDispositivo.map((d) => (
              <div className="admin-low-stock-item" key={d.dispositivo}>
                <span style={{ textTransform: 'capitalize' }}>{d.dispositivo}</span>
                <span className="admin-stock-pill">{formatNumero(d.visitantes)}</span>
              </div>
            ))
          )}
        </div>
      </div>

      <div className="admin-two-col">
        <div className="admin-panel">
          <div className="admin-panel-head">
            <h3>Produtos mais visualizados</h3>
          </div>
          {dados.produtosMaisVisualizados.length === 0 ? (
            <p className="empty-state">Sem visualizações registradas no período.</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Produto</th>
                  <th>Visualizações</th>
                  <th>Visitantes únicos</th>
                </tr>
              </thead>
              <tbody>
                {dados.produtosMaisVisualizados.map((p) => (
                  <tr key={p.produtoId}>
                    <td>{p.nome}</td>
                    <td className="mono">{formatNumero(p.visualizacoes)}</td>
                    <td className="mono">{formatNumero(p.visitantesUnicos)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div className="admin-panel">
          <div className="admin-panel-head">
            <h3>Produtos com melhor conversão</h3>
          </div>
          {dados.produtosMelhorConversao.length === 0 ? (
            <p className="empty-state">Ainda não há visualizações suficientes (mín. 5) para calcular conversão.</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Produto</th>
                  <th>Visualizações</th>
                  <th>Pedidos</th>
                  <th>Conversão</th>
                </tr>
              </thead>
              <tbody>
                {dados.produtosMelhorConversao.map((p) => (
                  <tr key={p.produtoId}>
                    <td>{p.nome}</td>
                    <td className="mono">{formatNumero(p.visualizacoes)}</td>
                    <td className="mono">{formatNumero(p.pedidos)}</td>
                    <td>
                      <span className={`badge ${p.taxaConversaoPercentual >= 5 ? 'ok' : 'info'}`}>
                        {p.taxaConversaoPercentual.toFixed(1)}%
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      <div className="admin-panel">
        <div className="admin-panel-head">
          <h3>Páginas mais visitadas</h3>
        </div>
        {dados.visitas.paginasMaisVisitadas.length === 0 ? (
          <p className="empty-state">Sem dados de páginas ainda.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Página</th>
                <th>Visualizações</th>
                <th>Visitantes únicos</th>
              </tr>
            </thead>
            <tbody>
              {dados.visitas.paginasMaisVisitadas.map((p) => (
                <tr key={p.pagina}>
                  <td className="mono">{p.pagina}</td>
                  <td className="mono">{formatNumero(p.visualizacoes)}</td>
                  <td className="mono">{formatNumero(p.visitantes_unicos)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="admin-panel">
        <div className="admin-panel-head">
          <h3>Contas criadas no site</h3>
          <input
            type="text"
            placeholder="Buscar por nome ou e-mail..."
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            style={{ padding: '6px 12px', borderRadius: 8, border: '1px solid #ddd', fontSize: 13 }}
          />
        </div>
        {!contas ? (
          <p className="empty-state">Carregando...</p>
        ) : contas.contas.length === 0 ? (
          <p className="empty-state">Nenhuma conta encontrada.</p>
        ) : (
          <>
            <table>
              <thead>
                <tr>
                  <th>Nome</th>
                  <th>E-mail</th>
                  <th>Telefone</th>
                  <th>Criada em</th>
                  <th>Pedidos</th>
                  <th>Total gasto</th>
                </tr>
              </thead>
              <tbody>
                {contas.contas.map((c) => (
                  <tr key={c.id}>
                    <td>{c.nome}</td>
                    <td className="mono">{c.email}</td>
                    <td className="mono">{c.telefone || '-'}</td>
                    <td className="mono">{formatData(c.criadoEm)}</td>
                    <td className="mono">{c.totalPedidos}</td>
                    <td className="mono">R$ {formatPreco(c.totalGasto)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {contas.totalPaginas > 1 && (
              <div style={{ display: 'flex', justifyContent: 'center', gap: 8, marginTop: 16 }}>
                <button
                  type="button"
                  disabled={pagina <= 1}
                  onClick={() => setPagina((p) => Math.max(1, p - 1))}
                  style={{ padding: '6px 14px', borderRadius: 8, border: '1px solid #ddd', background: '#fff', cursor: pagina <= 1 ? 'default' : 'pointer' }}
                >
                  Anterior
                </button>
                <span style={{ alignSelf: 'center', fontSize: 13, color: '#666' }}>
                  Página {contas.paginaAtual} de {contas.totalPaginas}
                </span>
                <button
                  type="button"
                  disabled={pagina >= contas.totalPaginas}
                  onClick={() => setPagina((p) => Math.min(contas.totalPaginas, p + 1))}
                  style={{ padding: '6px 14px', borderRadius: 8, border: '1px solid #ddd', background: '#fff', cursor: pagina >= contas.totalPaginas ? 'default' : 'pointer' }}
                >
                  Próxima
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </>
  );
}
