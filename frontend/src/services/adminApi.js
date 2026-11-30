const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3333/api';
 
function authHeaders() {
  const token = localStorage.getItem('admin_token');
  return token ? { Authorization: `Bearer ${token}` } : {};
}
 
async function request(path, options = {}) {
  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    headers: { ...authHeaders(), ...options.headers },
  });
 
  if (response.status === 204) return null;
 
  const data = await response.json().catch(() => null);
 
  if (!response.ok) {
    throw new Error(data?.erro || `Erro ao chamar ${path}: ${response.status}`);
  }
 
  return data;
}
 
function post(path, body) {
  return request(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}
 
function put(path, body) {
  return request(path, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}
 
function del(path) {
  return request(path, { method: 'DELETE' });
}
 
export function adminLogin(dados) {
  return post('/admin/auth/login', dados);
}
 
export function getAdminMe() {
  return request('/admin/auth/me');
}
 
export function getAdminDashboard(periodo) {
  return request(periodo ? `/admin/dashboard?periodo=${periodo}` : '/admin/dashboard');
}
 
export function getAdminAnalytics(periodo) {
return request(periodo ? `/admin/analytics?periodo=${periodo}` : '/admin/analytics');
}

export function getAdminContas({ busca, pagina } = {}) {
const params = new URLSearchParams();
if (busca) params.set('busca', busca);
if (pagina) params.set('pagina', pagina);
const query = params.toString();
return request(`/admin/analytics/contas${query ? `?${query}` : ''}`);
}

export function getAdminCategorias() {
  return request('/admin/categorias');
}
 
export function criarAdminCategoria(dados) {
  return post('/admin/categorias', dados);
}
 
export function atualizarAdminCategoria(id, dados) {
  return put(`/admin/categorias/${id}`, dados);
}
 
export function excluirAdminCategoria(id) {
return del(`/admin/categorias/${id}`);
}

export function getAdminProdutos() {
  return request('/admin/produtos');
}
 
export function getAdminProduto(id) {
  return request(`/admin/produtos/${id}`);
}
 
export function criarAdminProduto(dados) {
  return post('/admin/produtos', dados);
}
 
export function atualizarAdminProduto(id, dados) {
  return put(`/admin/produtos/${id}`, dados);
}
 
export function excluirAdminProduto(id) {
  return del(`/admin/produtos/${id}`);
}
 
export function adicionarImagemProduto(id, url, tipo = 'caixa') {
  return post(`/admin/produtos/${id}/imagens`, { url, tipo });
}
 
export function removerImagemProduto(id, imagemId) {
  return del(`/admin/produtos/${id}/imagens/${imagemId}`);
}
 
export function adicionarDescontoProduto(id, dados) {
  return post(`/admin/produtos/${id}/descontos`, dados);
}
 
export function removerDescontoProduto(id, descontoId) {
  return del(`/admin/produtos/${id}/descontos/${descontoId}`);
}
 
export function simularFreteRegioes(dados) {
  return post('/admin/produtos/simular-frete-regioes', dados);
}
 
export function getConfigLoja() {
  return request('/admin/config');
}
 
export function atualizarConfigLoja(dados) {
  return put('/admin/config', dados);
}
 
export function getAdminCupons() {
  return request('/admin/cupons');
}
 
export function criarAdminCupom(dados) {
  return post('/admin/cupons', dados);
}
 
export function atualizarAdminCupom(id, dados) {
  return put(`/admin/cupons/${id}`, dados);
}
 
export function getAdminPedidos() {
  return request('/admin/pedidos');
}
 
export function getAdminPedido(id) {
  return request(`/admin/pedidos/${id}`);
}
 
export function atualizarStatusPedido(id, status) {
  return put(`/admin/pedidos/${id}/status`, { status });
}
 
export function excluirAdminPedido(id) {
  return del(`/admin/pedidos/${id}`);
}
 

export function getAdminDestaque() {
  return request('/admin/destaque');
}

export function ativarAdminDestaque(dados) {
  return post('/admin/destaque', dados);
}

export function desativarAdminDestaque() {
  return put('/admin/destaque/desativar', {});
}
