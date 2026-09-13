import { useEffect, useState } from 'react';
import { getAdminCupons, criarAdminCupom, atualizarAdminCupom } from '../../services/adminApi';

const CUPOM_VAZIO = {
  codigo: '',
  tipo: 'percentual',
  valor: '',
  valor_minimo_pedido: '',
  data_inicio: new Date().toISOString().slice(0, 10),
  data_validade: '',
  limite_uso_total: '',
  limite_uso_por_cliente: '1',
  status: 'ativo',
  mostrar_home: false,
};

function formatPreco(valor) {
  return Number(valor).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export default function AdminCupons() {
  const [cupons, setCupons] = useState([]);
  const [modalAberto, setModalAberto] = useState(false);
  const [editando, setEditando] = useState(null);
  const [form, setForm] = useState(CUPOM_VAZIO);
  const [erro, setErro] = useState('');
  const [busca, setBusca] = useState('');

  function carregar() {
    getAdminCupons().then(setCupons);
  }

  useEffect(() => {
    carregar();
  }, []);

  function abrirNovo() {
    setEditando(null);
    setForm(CUPOM_VAZIO);
    setErro('');
    setModalAberto(true);
  }

  function abrirEdicao(cupom) {
    setEditando(cupom);
    setForm({
      codigo: cupom.codigo,
      tipo: cupom.tipo,
      valor: cupom.valor,
      valor_minimo_pedido: cupom.valor_minimo_pedido || '',
      data_inicio: cupom.data_inicio.slice(0, 10),
      data_validade: cupom.data_validade.slice(0, 10),
      limite_uso_total: cupom.limite_uso_total || '',
      limite_uso_por_cliente: cupom.limite_uso_por_cliente || '',
      status: cupom.status,
      mostrar_home: cupom.mostrar_home,
    });
    setErro('');
    setModalAberto(true);
  }

  async function salvar() {
    setErro('');
    try {
      const dados = {
        ...form,
        valor: form.valor ? String(form.valor).replace(',', '.') : '0',
        valor_minimo_pedido: form.valor_minimo_pedido
          ? String(form.valor_minimo_pedido).replace(',', '.')
          : null,
      };

      if (editando) {
        await atualizarAdminCupom(editando.id, dados);
      } else {
        await criarAdminCupom(dados);
      }
      setModalAberto(false);
      carregar();
    } catch (err) {
      setErro(err.message);
    }
  }

  const cuponsFiltrados = cupons.filter((c) => c.codigo.toLowerCase().includes(busca.toLowerCase()));

  return (
    <>
      <div className="admin-toolbar">
        <div className="admin-toolbar-left">
          <input
            type="text"
            className="admin-search-input"
            placeholder="Buscar cupom..."
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
          />
        </div>
        <button className="btn btn-yellow" onClick={abrirNovo}>+ Novo cupom</button>
      </div>

      <div className="admin-panel" style={{ padding: 0 }}>
        {cuponsFiltrados.length === 0 ? (
          <p className="empty-state" style={{ padding: '20px' }}>Nenhum cupom cadastrado.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Código</th>
                <th>Desconto</th>
                <th>Validade</th>
                <th>Usos</th>
                <th>Status</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {cuponsFiltrados.map((cupom) => (
                <tr key={cupom.id}>
                  <td className="mono">{cupom.codigo}</td>
                  <td>
                    {cupom.tipo === 'percentual' && `${cupom.valor}% off`}
                    {cupom.tipo === 'valor_fixo' && `R$ ${formatPreco(cupom.valor)} off`}
                    {cupom.tipo === 'frete_gratis' && 'Frete grátis'}
                  </td>
                  <td>{new Date(cupom.data_validade).toLocaleDateString('pt-BR')}</td>
                  <td>{cupom.usos_atuais}</td>
                  <td>
                    <span
                      className={`badge ${
                        cupom.status === 'ativo' ? 'ok' : cupom.status === 'expirado' ? 'danger' : 'warn'
                      }`}
                    >
                      {cupom.status === 'ativo' ? 'Ativo' : cupom.status === 'expirado' ? 'Expirado' : 'Pausado'}
                    </span>
                  </td>
                  <td>
                    <button className="admin-icon-btn" onClick={() => abrirEdicao(cupom)} aria-label="Editar">
                      ✏️
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {modalAberto && (
        <div className="admin-modal-overlay" onClick={() => setModalAberto(false)}>
          <div className="admin-modal-card" onClick={(e) => e.stopPropagation()}>
            <h3>{editando ? 'Editar cupom' : 'Novo cupom'}</h3>

            {erro && <div className="form-erro">{erro}</div>}

            <div className="field">
              <label>Código</label>
              <input
                type="text"
                placeholder="Ex: RADAR15"
                value={form.codigo}
                onChange={(e) => setForm({ ...form, codigo: e.target.value.toUpperCase() })}
              />
            </div>
            <div className="field">
              <label>Tipo</label>
              <select value={form.tipo} onChange={(e) => setForm({ ...form, tipo: e.target.value })}>
                <option value="percentual">Percentual</option>
                <option value="valor_fixo">Valor fixo</option>
                <option value="frete_gratis">Frete grátis</option>
              </select>
            </div>
            {form.tipo !== 'frete_gratis' && (
              <div className="field">
                <label>Valor {form.tipo === 'percentual' ? '(%)' : '(R$)'}</label>
                <input
                  type="text"
                  value={form.valor}
                  onChange={(e) => setForm({ ...form, valor: e.target.value })}
                />
              </div>
            )}
            <div className="field">
              <label>Valor mínimo do pedido (R$)</label>
              <input
                type="text"
                placeholder="Opcional"
                value={form.valor_minimo_pedido}
                onChange={(e) => setForm({ ...form, valor_minimo_pedido: e.target.value })}
              />
            </div>
            <div className="field">
              <label>Data de início</label>
              <input
                type="date"
                value={form.data_inicio}
                onChange={(e) => setForm({ ...form, data_inicio: e.target.value })}
              />
            </div>
            <div className="field">
              <label>Data de validade</label>
              <input
                type="date"
                value={form.data_validade}
                onChange={(e) => setForm({ ...form, data_validade: e.target.value })}
              />
            </div>
            <div className="field">
              <label>Limite de uso total</label>
              <input
                type="number"
                placeholder="Ilimitado"
                value={form.limite_uso_total}
                onChange={(e) => setForm({ ...form, limite_uso_total: e.target.value })}
              />
            </div>
            <div className="field">
              <label>Limite de uso por cliente</label>
              <input
                type="number"
                value={form.limite_uso_por_cliente}
                onChange={(e) => setForm({ ...form, limite_uso_por_cliente: e.target.value })}
              />
            </div>
            <div className="field">
              <label>Status</label>
              <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                <option value="ativo">Ativo</option>
                <option value="pausado">Pausado</option>
                <option value="expirado">Expirado</option>
              </select>
            </div>
            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', marginBottom: '16px' }}>
              <input
                type="checkbox"
                checked={form.mostrar_home}
                onChange={(e) => setForm({ ...form, mostrar_home: e.target.checked })}
              />
              Mostrar este cupom em destaque na homepage
            </label>
            <div className="admin-form-actions">
              <button className="btn btn-outline" onClick={() => setModalAberto(false)}>
                Cancelar
              </button>
              <button className="btn btn-yellow" onClick={salvar}>
                Salvar cupom
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
