import { useEffect, useState } from 'react';
import { NavLink, Navigate, Outlet, useNavigate } from 'react-router-dom';
import { getAdminMe } from '../../services/adminApi';

const ITENS_NAV = [
  {
    grupo: 'Visão geral',
    itens: [
{ to: '/admin', label: 'Dashboard', fim: true },
{ to: '/admin/analytics', label: 'Analytics' },
],
  },
  {
    grupo: 'Catálogo',
    itens: [
      { to: '/admin/produtos', label: 'Produtos' },
      { to: '/admin/categorias', label: 'Categorias' },
    ],
  },
  {
    grupo: 'Vendas',
    itens: [
      { to: '/admin/pedidos', label: 'Pedidos' },
      { to: '/admin/cupons', label: 'Cupons' },
      { to: '/admin/destaque', label: 'Destaque' },
    ],
  },
];

export default function AdminLayout() {
  const navigate = useNavigate();
  const [admin, setAdmin] = useState(null);
  const [carregando, setCarregando] = useState(true);

  useEffect(() => {
    if (!localStorage.getItem('admin_token')) {
      setCarregando(false);
      return;
    }
    getAdminMe()
      .then(setAdmin)
      .catch(() => localStorage.removeItem('admin_token'))
      .finally(() => setCarregando(false));
  }, []);

  function sair() {
    localStorage.removeItem('admin_token');
    navigate('/admin/login');
  }

  if (carregando) return null;
  if (!localStorage.getItem('admin_token') || !admin) return <Navigate to="/admin/login" replace />;

  return (
    <div className="admin-app">
      <aside className="admin-sidebar">
        <div className="brand">
          <img src="/logo.svg" alt="Radar de Ofertas" />
          <div>
            <small>PAINEL ADMIN</small>
          </div>
        </div>

        {ITENS_NAV.map((grupo) => (
          <div className="admin-nav-group" key={grupo.grupo}>
            <small>{grupo.grupo}</small>
            {grupo.itens.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.fim}
                className={({ isActive }) => `admin-nav-item${isActive ? ' active' : ''}`}
              >
                {item.label}
              </NavLink>
            ))}
          </div>
        ))}
      </aside>

      <div>
        <div className="admin-topbar">
          <h1>Painel Administrativo</h1>
          <div className="user">
            <div className="avatar">{admin.nome?.slice(0, 2).toUpperCase() || 'RO'}</div>
            <div>
              <div className="user-name">{admin.nome}</div>
              <button className="user-role" onClick={sair}>
                Sair
              </button>
            </div>
          </div>
        </div>

        <div className="admin-main">
          <Outlet />
        </div>
      </div>
    </div>
  );
}
