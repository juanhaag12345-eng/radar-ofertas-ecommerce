import { useEffect, useState } from 'react';
import { getAdminPedidos, getAdminPedido, atualizarStatusPedido, excluirAdminPedido } from '../../services/adminApi';

function formatPreco(valor) {
  return Number(valor).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

const FORMA_PAGAMENTO_LABEL = { pix: 'Pix', cartao: 'Cartão', boleto: 'Boleto' };

const STATUS_LABEL = {
  pagamento_pendente: 'Pagamento pendente',
  pago: 'Pago',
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

export default function AdminPedidos() {
  const [pedidos, setPedidos] = useState([]);
  const [busca, setBusca] = useState('');
  const [filtroStatus, setFiltroStatus] = useState('');
  const [detalhe, setDetalhe] = useState(null);
  const [carregandoDetalhe, setCarregandoDetalhe] = useState(false);

  function carregar() {
    getAdminPedidos().then(setPedidos);
  }

  useEffect(() => {
    carregar();
  }, []);

  async function mudarStatus(pedido, novoStatus) {
    await atualizarStatusPedido(pedido.id, novoStatus);
    carregar();
  }

  async function abrirDetalhe(pedido) {
    setCarregandoDetalhe(true);
    setDetalhe({ id: pedido.id });
    const dados = await getAdminPedido(pedido.id);
    setDetalhe(dados);
    setCarregandoDetalhe(false);
  }

  async function excluir(pedido) {
    const confirmado = window.confirm(`Excluir o pedido #${pedido.numero}? Essa ação não pode ser desfeita.`);
    if (!confirmado) return;

    try {
      await excluirAdminPedido(pedido.id);
      if (detalhe?.id === pedido.id) setDetalhe(null);
      carregar();
    } catch (err) {
      window.alert(err.message);
    }
  }

  const pedidosFiltrados = pedidos.filter((p) => {
    const bateBusca =
      p.numero.toLowerCase().includes(busca.toLowerCase()) ||
      p.cliente_nome.toLowerCase().includes(busca.toLowerCase());
    const bateStatus = !filtroStatus || p.status === filtroStatus;
    return bateBusca && bateStatus;
  });

  return (
    <>
      <div className="admin-toolbar">
        <div className="admin-toolbar-left">
          <input
            type="text"
            className="admin-search-input"
            placeholder="Buscar por cliente ou nº do pedido..."
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
          />
          <select value={filtroStatus} onChange={(e) => setFiltroStatus(e.target.value)}>
            <option value="">Todos os status</option>
            {Object.entries(STATUS_LABEL).map(([valor, label]) => (
              <option key={valor} value={valor}>{label}</option>
            ))}
          </select>
        </div>
      </div>

      <div className="admin-panel" style={{ padding: 0 }}>
        {pedidosFiltrados.length === 0 ? (
          <p className="empty-state" style={{ padding: '20px' }}>Nenhum pedido encontrado.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Pedido</th>
                <th>Cliente</th>
                <th>Telefone</th>
                <th>Data</th>
                <th>Itens</th>
                <th>Frete</th>
                <th>Valor</th>
                <th>Status</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {pedidosFiltrados.map((pedido) => (
                <tr key={pedido.id}>
                  <td className="mono">#{pedido.numero}</td>
                  <td>{pedido.cliente_nome}</td>
                  <td className="mono">{pedido.cliente_telefone || '-'}</td>
                  <td>{new Date(pedido.criado_em).toLocaleString('pt-BR')}</td>
                  <td>{pedido.total_itens}</td>
                  <td>{pedido.frete_transportadora || '-'}</td>
                  <td className="mono">R$ {formatPreco(pedido.valor_total)}</td>
                  <td>
                    <select
                      value={pedido.status}
                      onChange={(e) => mudarStatus(pedido, e.target.value)}
                      style={{ height: '30px', fontSize: '11.5px' }}
                    >
                      {Object.entries(STATUS_LABEL).map(([valor, label]) => (
                        <option key={valor} value={valor}>{label}</option>
                      ))}
                    </select>
                    <span className={`badge ${STATUS_BADGE[pedido.status]}`} style={{ marginLeft: '8px' }}>
                      {STATUS_LABEL[pedido.status]}
                    </span>
                  </td>
                  <td>
                    <button className="admin-icon-btn" onClick={() => abrirDetalhe(pedido)} aria-label="Ver detalhes">
                      📦
                    </button>
                    <button className="admin-icon-btn" onClick={() => excluir(pedido)} aria-label="Excluir pedido">
                      🗑️
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {detalhe && (
        <div className="admin-modal-overlay" onClick={() => setDetalhe(null)}>
          <div className="admin-modal-card" onClick={(e) => e.stopPropagation()}>
            {carregandoDetalhe ? (
              <p className="hint">Carregando pedido...</p>
            ) : (
              <>
                <h3>Pedido #{detalhe.numero}</h3>
                <span className={`badge ${STATUS_BADGE[detalhe.status]}`} style={{ marginBottom: '16px', display: 'inline-block' }}>
                  {STATUS_LABEL[detalhe.status]}
                </span>

                <p style={{ fontSize: '13px', fontWeight: 700, marginBottom: '6px' }}>Cliente</p>
                <p style={{ fontSize: '13px', marginBottom: '2px' }}>{detalhe.cliente_nome}</p>
                <p style={{ fontSize: '13px', color: '#6B7690', marginBottom: '16px' }}>
                  {detalhe.cliente_email} {detalhe.cliente_telefone ? `· ${detalhe.cliente_telefone}` : ''}
                </p>

                <p style={{ fontSize: '13px', fontWeight: 700, marginBottom: '6px' }}>Endereço de entrega</p>
                {detalhe.endereco ? (
                  <p style={{ fontSize: '13px', marginBottom: '16px', lineHeight: 1.6 }}>
                    {detalhe.endereco.rua}, {detalhe.endereco.numero}
                    {detalhe.endereco.complemento ? ` — ${detalhe.endereco.complemento}` : ''}
                    <br />
                    {detalhe.endereco.bairro} · {detalhe.endereco.cidade}/{detalhe.endereco.estado}
                    <br />
                    CEP {detalhe.endereco.cep}
                  </p>
                ) : (
                  <p className="hint" style={{ marginBottom: '16px' }}>Endereço não encontrado.</p>
                )}

                <p style={{ fontSize: '13px', fontWeight: 700, marginBottom: '6px' }}>Itens</p>
                <div style={{ marginBottom: '16px' }}>
                  {detalhe.itens?.map((item) => (
                    <div key={item.id} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', marginBottom: '4px' }}>
                      <span>{item.quantidade}x {item.produto_nome}</span>
                      <span className="mono">R$ {formatPreco(item.subtotal_item)}</span>
                    </div>
                  ))}
                </div>

                <p style={{ fontSize: '13px', fontWeight: 700, marginBottom: '6px' }}>Envio</p>
                <p style={{ fontSize: '13px', marginBottom: '16px' }}>
                  {detalhe.frete_transportadora || 'Transportadora não registrada'}
                  {detalhe.frete_prazo ? ` · ${detalhe.frete_prazo}` : ''}
                  <br />
                  <span className="mono">R$ {formatPreco(detalhe.valor_frete)}</span>
                </p>

                <p style={{ fontSize: '13px', fontWeight: 700, marginBottom: '6px' }}>Pagamento</p>
                <p style={{ fontSize: '13px', marginBottom: '16px' }}>
                  {FORMA_PAGAMENTO_LABEL[detalhe.forma_pagamento] || detalhe.forma_pagamento}
                  <br />
                  Subtotal R$ {formatPreco(detalhe.subtotal)}
                  {Number(detalhe.valor_desconto) > 0 && ` · Desconto R$ ${formatPreco(detalhe.valor_desconto)}`}
                  <br />
                  <b>Total R$ {formatPreco(detalhe.valor_total)}</b>
                </p>

                <div className="admin-form-actions">
                  <button className="btn btn-outline" onClick={() => excluir(detalhe)}>Excluir pedido</button>
                  <button className="btn btn-outline" onClick={() => setDetalhe(null)}>Fechar</button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}
