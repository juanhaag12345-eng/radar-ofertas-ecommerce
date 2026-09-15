import { useEffect, useState } from 'react';
import { getMeusPedidos, getMeuPedido } from '../services/api';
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

const FORMA_PAGAMENTO_LABEL = {
  pix: 'Pix',
  cartao: 'Cartão de crédito',
  boleto: 'Boleto',
};

function PedidoItens({ pedidoId }) {
  const [detalhe, setDetalhe] = useState(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState('');

  useEffect(() => {
    let ativo = true;
    setCarregando(true);
    setErro('');
    getMeuPedido(pedidoId)
      .then((dados) => {
        if (ativo) setDetalhe(dados);
      })
      .catch(() => {
        if (ativo) setErro('Não foi possível carregar os itens deste pedido.');
      })
      .finally(() => {
        if (ativo) setCarregando(false);
      });
    return () => {
      ativo = false;
    };
  }, [pedidoId]);

  if (carregando) return <p className="hint">Carregando itens...</p>;
  if (erro) return <p className="hint">{erro}</p>;
  if (!detalhe) return null;

  return (
    <>
      <div className="pedido-itens-lista">
        {detalhe.itens.map((item, idx) => (
          <div key={item.produto_id || idx} className="pedido-item">
            <div className="thumb">
              {item.produto_imagem ? (
                <img src={item.produto_imagem} alt={item.produto_nome} />
              ) : (
                '📦'
              )}
            </div>
            <div className="info">
              <span className="name">{item.produto_nome}</span>
              <span className="qty">
                Qtd: {item.quantidade} · R$ {formatPreco(item.preco_unitario)} un.
              </span>
            </div>
            <span className="item-price">R$ {formatPreco(item.subtotal_item)}</span>
          </div>
        ))}
      </div>

      <div className="pedido-resumo">
        <div className="summary-row">
          <span>Subtotal</span>
          <span>R$ {formatPreco(detalhe.subtotal)}</span>
        </div>
        {Number(detalhe.valor_desconto) > 0 && (
          <div className="summary-row">
            <span>Desconto</span>
            <span>- R$ {formatPreco(detalhe.valor_desconto)}</span>
          </div>
        )}
        <div className="summary-row">
          <span>Frete{detalhe.frete_transportadora ? ` (${detalhe.frete_transportadora})` : ''}</span>
          <span>R$ {formatPreco(detalhe.valor_frete)}</span>
        </div>
        <div className="summary-row total">
          <span>Total</span>
          <span>R$ {formatPreco(detalhe.valor_total)}</span>
        </div>
      </div>

      <div className="pedido-info-extra">
        <div>
          <b>Forma de pagamento</b>
          <span>{FORMA_PAGAMENTO_LABEL[detalhe.forma_pagamento] || detalhe.forma_pagamento}</span>
        </div>
        {detalhe.endereco && (
          <div>
            <b>Endereço de entrega</b>
            <span>
              {detalhe.endereco.rua}, {detalhe.endereco.numero}
              {detalhe.endereco.complemento ? ` - ${detalhe.endereco.complemento}` : ''}
              <br />
              {detalhe.endereco.bairro} - {detalhe.endereco.cidade}/{detalhe.endereco.estado}
              <br />
              CEP {detalhe.endereco.cep}
            </span>
          </div>
        )}
      </div>
    </>
  );
}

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
          <PedidoItens pedidoId={pedido.id} />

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
