const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3333/api';

function authHeaders() {
  const token = localStorage.getItem('token');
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
    throw new Error(data?.erro || data?.error || `Erro ao chamar ${path}: ${response.status}`);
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

function del(path) {
  return request(path, { method: 'DELETE' });
}

export function getProdutos(params = {}) {
  const query = new URLSearchParams(params).toString();
  return request(`/produtos${query ? `?${query}` : ''}`);
}

export function getProduto(id) {
  return request(`/produtos/${id}`);
}

export function getAvaliacoes(id) {
  return request(`/produtos/${id}/avaliacoes`);
}

export function getCategorias() {
  return request('/categorias');
}

export function validarCupom(codigo, subtotal) {
  return post('/cupons/validar', { codigo, subtotal });
}

export function getCupomDestaque() {
  return request('/cupons/destaque');
}

export function registrar(dados) {
  return post('/auth/registro', dados);
}

export function login(dados) {
  return post('/auth/login', dados);
}

export function criarContaConvidado(dados) {
  return post('/auth/convidado', dados);
}

export function confirmarEmail(token) {
  return post('/auth/confirmar-email', { token });
}

export function getMe() {
  return request('/auth/me');
}

export function getEnderecos() {
  return request('/enderecos');
}

export function criarEndereco(dados) {
  return post('/enderecos', dados);
}

export function calcularFrete(itens, cep) {
  return post('/frete/calcular', { itens, cep });
}

export function pagarPix(dados) {
  return post('/pagamentos/pix', dados);
}

export function pagarCartao(dados) {
  return post('/pagamentos/cartao', dados);
}

export function pagarBoleto(dados) {
  return post('/pagamentos/boleto', dados);
}

export function confirmarPedidoCombinar(dados) {
  return post('/pagamentos/combinar', dados);
}

export function statusPagamento(pedidoId) {
  return request(`/pagamentos/status/${pedidoId}`);
}

export function getMeusPedidos() {
  return request('/pedidos');
}

export function getMeuPedido(id) {
  return request(`/pedidos/${id}`);
}

export function getFavoritos() {
  return request('/favoritos');
}

export function verificarFavorito(produtoId) {
  return request(`/favoritos/${produtoId}`);
}

export function adicionarFavorito(produtoId) {
  return post('/favoritos', { produtoId });
}

export function removerFavorito(produtoId) {
  return del(`/favoritos/${produtoId}`);
}

function getSessaoId() {
  try {
    let id = localStorage.getItem('sessaoId');
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem('sessaoId', id);
    }
    return id;
  } catch {
    return null;
  }
}

function getDispositivo() {
  return /Mobi|Android/i.test(navigator.userAgent) ? 'mobile' : 'desktop';
}

export function registrarEvento(tipo, extras = {}) {
  const sessaoId = getSessaoId();
  if (!sessaoId) return;
  post('/analytics/evento', {
    tipo,
    sessaoId,
    pagina: window.location.pathname,
    dispositivo: getDispositivo(),
    ...extras,
  }).catch(() => {});
}

export async function buscarCep(cep) {
  const response = await fetch(`https://viacep.com.br/ws/${cep.replace(/\D/g, '')}/json/`);
  const data = await response.json();
  if (data.erro) {
    throw new Error('CEP não encontrado.');
  }
  return data;
}


export function getUltimoCep() {
  try {
    return localStorage.getItem('ultimoCepFrete') || '';
  } catch {
    return '';
  }
}

export function salvarUltimoCep(cep) {
  try {
    if (cep) localStorage.setItem('ultimoCepFrete', cep);
  } catch {
    // ignora
  }
}

export function getDestaqueAtivo() {
  return request('/destaque');
}
