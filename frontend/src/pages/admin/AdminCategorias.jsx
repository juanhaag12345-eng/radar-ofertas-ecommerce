import { useEffect, useState } from 'react';
import { getAdminCategorias, criarAdminCategoria, atualizarAdminCategoria, excluirAdminCategoria } from '../../services/adminApi';
import CategoryIcon, { CATEGORY_ICONS } from '../../components/CategoryIcon';

const CATEGORIA_VAZIA = { nome: '', icone: CATEGORY_ICONS[0].key, status: 'ativa', ordem_exibicao: 0 };

export default function AdminCategorias() {
  const [categorias, setCategorias] = useState([]);
  const [modalAberto, setModalAberto] = useState(false);
  const [editando, setEditando] = useState(null);
  const [form, setForm] = useState(CATEGORIA_VAZIA);
  const [erro, setErro] = useState('');
  const [busca, setBusca] = useState('');

  function carregar() {
    getAdminCategorias().then(setCategorias);
  }

  useEffect(() => {
    carregar();
  }, []);

  function abrirNova() {
    setEditando(null);
    setForm(CATEGORIA_VAZIA);
    setErro('');
    setModalAberto(true);
  }

  function abrirEdicao(categoria) {
    setEditando(categoria);
    setForm({
      nome: categoria.nome,
      icone: categoria.icone,
      status: categoria.status,
      ordem_exibicao: categoria.ordem_exibicao,
    });
    setErro('');
    setModalAberto(true);
  }

  async function salvar() {
    setErro('');
    try {
      if (editando) {
        await atualizarAdminCategoria(editando.id, form);
      } else {
        await criarAdminCategoria(form);
      }
      setModalAberto(false);
      carregar();
    } catch (err) {
      setErro(err.message);
    }
  }

  async function excluir(categoria) {
const confirmado = window.confirm(`Excluir a categoria "${categoria.nome}"? Essa ação não pode ser desfeita.`);
if (!confirmado) return;

const resultado = await excluirAdminCategoria(categoria.id);
if (resultado?.pausada) {
window.alert(resultado.aviso);
}
carregar();
}

const categoriasFiltradas = categorias.filter((c) =>
    c.nome.toLowerCase().includes(busca.toLowerCase())
  );

  return (
    <>
      <div className="admin-toolbar">
        <div className="admin-toolbar-left">
          <input
            type="text"
            className="admin-search-input"
            placeholder="Buscar categoria..."
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
          />
        </div>
        <button className="btn btn-yellow" onClick={abrirNova}>
          + Nova categoria
        </button>
      </div>

      <div className="admin-panel" style={{ padding: 0 }}>
        {categoriasFiltradas.length === 0 ? (
          <p className="empty-state" style={{ padding: '20px' }}>Nenhuma categoria cadastrada.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Categoria</th>
                <th>Produtos</th>
                <th>Status</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {categoriasFiltradas.map((categoria) => (
                <tr key={categoria.id}>
                  <td>
                    <div className="admin-cell-prod">
                      <div className="thumb"><CategoryIcon icone={categoria.icone} size={20} /></div>
                      <div className="name">{categoria.nome}</div>
                    </div>
                  </td>
                  <td>{categoria.total_produtos}</td>
                  <td>
                    <span className={`badge ${categoria.status === 'ativa' ? 'ok' : 'warn'}`}>
                      {categoria.status === 'ativa' ? 'Ativa' : 'Pausada'}
                    </span>
                  </td>
                  <td>
                    <button className="admin-icon-btn" onClick={() => abrirEdicao(categoria)} aria-label="Editar">
                      ✏️
                    </button>
          <button className="admin-icon-btn" onClick={() => excluir(categoria)} aria-label="Excluir">
                      🗑️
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
            <h3>{editando ? 'Editar categoria' : 'Nova categoria'}</h3>

            {erro && <div className="form-erro">{erro}</div>}

            <div className="field">
              <label>Nome da categoria</label>
              <input
                type="text"
                placeholder="Ex: Grãos e cereais"
                value={form.nome}
                onChange={(e) => setForm({ ...form, nome: e.target.value })}
              />
            </div>
            <div className="field">
              <label>Ícone</label>
              <div className="admin-icon-picker">
                {CATEGORY_ICONS.map(({ key, label }) => (
                  <div
                    key={key}
                    className={`opt${form.icone === key ? ' selected' : ''}`}
                    onClick={() => setForm({ ...form, icone: key })}
                    title={label}
                  >
                    <CategoryIcon icone={key} size={22} />
                  </div>
                ))}
              </div>
            </div>
            <div className="field">
              <label>Status</label>
              <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                <option value="ativa">Ativa</option>
                <option value="pausada">Pausada</option>
              </select>
            </div>
            <div className="admin-form-actions">
              <button className="btn btn-outline" onClick={() => setModalAberto(false)}>
                Cancelar
              </button>
              <button className="btn btn-yellow" onClick={salvar}>
                Salvar categoria
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
