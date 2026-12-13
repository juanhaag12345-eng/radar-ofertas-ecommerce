// src/App.jsx
import { Routes, Route, useLocation as useLocation3 } from "react-router-dom";

// src/context/CartContext.jsx
import { createContext, useContext, useEffect, useState } from "react";

// src/utils/precoProduto.js
function modoVendaEfetivo(produto, tipoVenda) {
  if (tipoVenda === "conjunto" && produto.vende_conjunto) return "conjunto";
  if (tipoVenda === "caixa_fechada" && produto.vende_caixa) return "caixa_fechada";
  return "unidade";
}
function modoVendaPadrao(produto) {
  if (produto.vende_caixa) return "caixa_fechada";
  if (produto.vende_conjunto) return "conjunto";
  return "unidade";
}
function precoBaseUnidade(produto) {
  return Number(produto.preco_promocional ?? produto.preco_original);
}
function precoTotalFixo(produto, modoEfetivo) {
  const campo = modoEfetivo === "conjunto" ? produto.preco_fixo_conjunto : modoEfetivo === "caixa_fechada" ? produto.preco_fixo_caixa : null;
  const valor = Number(campo);
  return campo !== null && campo !== void 0 && campo !== "" && valor > 0 ? valor : null;
}
function precoUnitarioBase(produto, modoEfetivo) {
  if (modoEfetivo === "conjunto") {
    const fixo = precoTotalFixo(produto, modoEfetivo);
    if (fixo !== null) return fixo / multiplicadorCaixa(produto, modoEfetivo);
    const desconto = Number(produto.desconto_conjunto_percentual) || 0;
    return precoBaseUnidade(produto) * (1 - desconto / 100);
  }
  if (modoEfetivo === "caixa_fechada") {
    const fixo = precoTotalFixo(produto, modoEfetivo);
    if (fixo !== null) return fixo / multiplicadorCaixa(produto, modoEfetivo);
    const desconto = Number(produto.desconto_caixa_percentual) || 0;
    return precoBaseUnidade(produto) * (1 - desconto / 100);
  }
  const temPrecoAvulsa = produto.preco_unidade_avulsa !== null && produto.preco_unidade_avulsa !== void 0 && produto.preco_unidade_avulsa !== "";
  if (temPrecoAvulsa) return Number(produto.preco_unidade_avulsa);
  return precoBaseUnidade(produto);
}
function multiplicadorCaixa(produto, modoEfetivo) {
  if (modoEfetivo === "conjunto") return Number(produto.quantidade_conjunto) || 1;
  if (modoEfetivo === "caixa_fechada") return Number(produto.unidades_por_caixa) || 1;
  return 1;
}
function descontoPercentualModo(produto, modoEfetivo) {
  const fixo = precoTotalFixo(produto, modoEfetivo);
  if (fixo !== null) {
    const base = precoBaseUnidade(produto) * multiplicadorCaixa(produto, modoEfetivo);
    if (base > 0 && fixo < base) return Math.round((1 - fixo / base) * 100);
    return 0;
  }
  if (modoEfetivo === "conjunto") return Number(produto.desconto_conjunto_percentual) || 0;
  if (modoEfetivo === "caixa_fechada") return Number(produto.desconto_caixa_percentual) || 0;
  return 0;
}
function nomeExibidoProduto(produto, modoEfetivo) {
  if (modoEfetivo === "unidade" && produto.nome_unidade_avulsa) return produto.nome_unidade_avulsa;
  if (modoEfetivo === "conjunto" && produto.nome_conjunto) return produto.nome_conjunto;
  if (modoEfetivo === "caixa_fechada" && produto.nome_caixa) return produto.nome_caixa;
  return produto.nome;
}
function fotosParaTipo(imagens, tipo) {
  const porTipo = (t) => (imagens || []).filter((img) => t === "caixa" ? img.tipo !== "unidade" && img.tipo !== "conjunto" : img.tipo === t);
  const doTipo = porTipo(tipo);
  if (doTipo.length > 0) return doTipo;
  for (const t of ["unidade", "caixa", "conjunto"]) {
    if (t === tipo) continue;
    const fotos = porTipo(t);
    if (fotos.length > 0) return fotos;
  }
  return [];
}
function tipoImagemParaModo(modoEfetivo) {
  if (modoEfetivo === "caixa_fechada") return "caixa";
  return modoEfetivo;
}
function quantidadeParaDesconto(produto, quantidade) {
  return quantidade;
}
var TAXA_CARTAO_1X = 0.0499;
var TAXA_CARTAO_POR_PARCELA = 0.0169;
var PARCELAS_PADRAO_CARTAO = 6;
function taxaCartao(parcelas) {
  const n = Math.max(1, Number(parcelas) || 1);
  return n <= 1 ? TAXA_CARTAO_1X : n * TAXA_CARTAO_POR_PARCELA;
}
function precoComTaxaCartao(valor, parcelas = PARCELAS_PADRAO_CARTAO) {
  return Number(valor) * (1 + taxaCartao(parcelas));
}

// src/context/CartContext.jsx
var CartContext = createContext(null);
var STORAGE_KEY = "radar-ofertas-carrinho";
function precoFinal(produto, tipoVenda, quantidade) {
  const modoEfetivo = modoVendaEfetivo(produto, tipoVenda);
  return precoUnitarioBase(produto, modoEfetivo, quantidade) * multiplicadorCaixa(produto, modoEfetivo);
}
function melhorDesconto(descontos, quantidade) {
  if (!descontos || descontos.length === 0) return 0;
  const aplicaveis = descontos.filter((d) => quantidade >= Number(d.quantidade_minima));
  if (aplicaveis.length === 0) return 0;
  return Math.max(...aplicaveis.map((d) => Number(d.desconto_percentual)));
}
function precoComDescontoQtd(item) {
  const desconto = melhorDesconto(item.descontos, item.quantidade);
  return item.preco * (1 - desconto / 100);
}
function CartProvider({ children }) {
  const [items, setItems] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY)) || [];
    } catch {
      return [];
    }
  });
  const [isOpen, setIsOpen] = useState(false);
  const [cupom, setCupom] = useState(null);
  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  }, [items]);
  function removerCupom() {
    setCupom(null);
  }
  function addItem(produto, quantidade = 1, tipoVenda) {
    const modoEfetivo = modoVendaEfetivo(produto, tipoVenda);
    setItems((prev) => {
      const existente = prev.find((item) => item.produtoId === produto.id && item.tipoVenda === modoEfetivo);
      if (existente) {
        return prev.map(
          (item) => item.produtoId === produto.id && item.tipoVenda === modoEfetivo ? { ...item, quantidade: item.quantidade + quantidade } : item
        );
      }
      return [
        ...prev,
        {
          produtoId: produto.id,
          // Quando o produto vende nos dois formatos (unidade avulsa e caixa fechada),
          // cada um pode ter um nome próprio cadastrado (ex.: "Ferrero Rocher 100g" vs
          // "Ferrero Rocher (8 bombons) CX C/20"). Guarda o nome certo pro modo escolhido
          // aqui, pra não aparecer a descrição da caixa quando o cliente levou só 1 unidade.
          nome: nomeExibidoProduto(produto, modoEfetivo),
          preco: precoFinal(produto, tipoVenda, quantidade),
          // Desconto por quantidade só vale pra caixa fechada -- unidade avulsa e conjunto
          // nunca recebem essas faixas, mesmo que o produto tenha faixas cadastradas.
          descontos: modoEfetivo === "caixa_fechada" ? produto.descontos || [] : [],
          imagem: produto.imagem_capa || produto.imagens?.[0]?.url || null,
          quantidade,
          tipoVenda: modoEfetivo,
          unidadesPorCaixa: Number(produto.unidades_por_caixa) || 0,
          produtoModoVenda: produto.modo_venda
        }
      ];
    });
    setIsOpen(true);
  }
  function removeItem(produtoId, tipoVenda) {
    setItems((prev) => prev.filter((item) => !(item.produtoId === produtoId && item.tipoVenda === tipoVenda)));
  }
  function changeQty(produtoId, delta, tipoVenda) {
    setItems(
      (prev) => prev.map(
        (item) => item.produtoId === produtoId && item.tipoVenda === tipoVenda ? { ...item, quantidade: item.quantidade + delta } : item
      ).filter((item) => item.quantidade > 0)
    );
  }
  const subtotal = items.reduce((soma, item) => soma + precoComDescontoQtd(item) * item.quantidade, 0);
  const totalItens = items.reduce((soma, item) => soma + item.quantidade, 0);
  const desconto = cupom?.desconto || 0;
  return /* @__PURE__ */ React.createElement(
    CartContext.Provider,
    {
      value: {
        items,
        addItem,
        removeItem,
        changeQty,
        subtotal,
        totalItens,
        isOpen,
        openCart: () => setIsOpen(true),
        closeCart: () => setIsOpen(false),
        cupom,
        aplicarCupom: setCupom,
        removerCupom,
        desconto
      }
    },
    children
  );
}
function useCart() {
  return useContext(CartContext);
}

// src/context/UserContext.jsx
import { createContext as createContext2, useContext as useContext2, useEffect as useEffect2, useState as useState2 } from "react";

// src/services/api.js
var API_URL = import.meta.env.VITE_API_URL || "http://localhost:3333/api";
function authHeaders() {
  const token = localStorage.getItem("token");
  return token ? { Authorization: `Bearer ${token}` } : {};
}
async function request(path, options = {}) {
  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    headers: { ...authHeaders(), ...options.headers }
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
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
}
function del(path) {
  return request(path, { method: "DELETE" });
}
function getProdutos(params = {}) {
  const query = new URLSearchParams(params).toString();
  return request(`/produtos${query ? `?${query}` : ""}`);
}
function getProduto(id) {
  return request(`/produtos/${id}`);
}
function getAvaliacoes(id) {
  return request(`/produtos/${id}/avaliacoes`);
}
function getCategorias() {
  return request("/categorias");
}
function validarCupom(codigo, subtotal) {
  return post("/cupons/validar", { codigo, subtotal });
}
function getCupomDestaque() {
  return request("/cupons/destaque");
}
function registrar(dados) {
  return post("/auth/registro", dados);
}
function login(dados) {
  return post("/auth/login", dados);
}
function criarContaConvidado(dados) {
  return post("/auth/convidado", dados);
}
function confirmarEmail(token) {
  return post("/auth/confirmar-email", { token });
}
function getMe() {
  return request("/auth/me");
}
function getEnderecos() {
  return request("/enderecos");
}
function criarEndereco(dados) {
  return post("/enderecos", dados);
}
function calcularFrete(itens, cep) {
  return post("/frete/calcular", { itens, cep });
}
function pagarPix(dados) {
  return post("/pagamentos/pix", dados);
}
function pagarCartao(dados) {
  return post("/pagamentos/cartao", dados);
}
function pagarBoleto(dados) {
  return post("/pagamentos/boleto", dados);
}
function confirmarPedidoCombinar(dados) {
  return post("/pagamentos/combinar", dados);
}
function statusPagamento(pedidoId) {
  return request(`/pagamentos/status/${pedidoId}`);
}
function getMeusPedidos() {
  return request("/pedidos");
}
function getMeuPedido(id) {
  return request(`/pedidos/${id}`);
}
function getFavoritos() {
  return request("/favoritos");
}
function verificarFavorito(produtoId) {
  return request(`/favoritos/${produtoId}`);
}
function adicionarFavorito(produtoId) {
  return post("/favoritos", { produtoId });
}
function removerFavorito(produtoId) {
  return del(`/favoritos/${produtoId}`);
}
function getSessaoId() {
  try {
    let id = localStorage.getItem("sessaoId");
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem("sessaoId", id);
    }
    return id;
  } catch {
    return null;
  }
}
function getDispositivo() {
  return /Mobi|Android/i.test(navigator.userAgent) ? "mobile" : "desktop";
}
function registrarEvento(tipo, extras = {}) {
  const sessaoId = getSessaoId();
  if (!sessaoId) return;
  post("/analytics/evento", {
    tipo,
    sessaoId,
    pagina: window.location.pathname,
    dispositivo: getDispositivo(),
    ...extras
  }).catch(() => {
  });
}
async function buscarCep(cep) {
  const response = await fetch(`https://viacep.com.br/ws/${cep.replace(/\D/g, "")}/json/`);
  const data = await response.json();
  if (data.erro) {
    throw new Error("CEP n\xE3o encontrado.");
  }
  return data;
}
function getUltimoCep() {
  try {
    return localStorage.getItem("ultimoCepFrete") || "";
  } catch {
    return "";
  }
}
function salvarUltimoCep(cep) {
  try {
    if (cep) localStorage.setItem("ultimoCepFrete", cep);
  } catch {
  }
}
function getDestaqueAtivo() {
  return request("/destaque");
}

// src/context/UserContext.jsx
var UserContext = createContext2(null);
function UserProvider({ children }) {
  const [usuario, setUsuario] = useState2(null);
  const [carregando, setCarregando] = useState2(true);
  function carregar() {
    if (!localStorage.getItem("token")) {
      setUsuario(null);
      setCarregando(false);
      return;
    }
    getMe().then(setUsuario).catch(() => {
      localStorage.removeItem("token");
      setUsuario(null);
    }).finally(() => setCarregando(false));
  }
  useEffect2(() => {
    carregar();
  }, []);
  function sair() {
    localStorage.removeItem("token");
    setUsuario(null);
  }
  return /* @__PURE__ */ React.createElement(UserContext.Provider, { value: { usuario, carregando, sair, recarregar: carregar } }, children);
}
function useUser() {
  return useContext2(UserContext);
}

// src/context/ToastContext.jsx
import { createContext as createContext3, useCallback, useContext as useContext3, useRef, useState as useState3 } from "react";
var ToastContext = createContext3(null);
var uid = 0;
function ToastProvider({ children }) {
  const [toasts, setToasts] = useState3([]);
  const timers = useRef({});
  const dismiss = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
    clearTimeout(timers.current[id]);
    delete timers.current[id];
  }, []);
  const showToast = useCallback((mensagem, tipo = "ok") => {
    const id = ++uid;
    setToasts((prev) => [...prev, { id, mensagem, tipo }]);
    timers.current[id] = setTimeout(() => dismiss(id), 3200);
    return id;
  }, [dismiss]);
  return /* @__PURE__ */ React.createElement(ToastContext.Provider, { value: { showToast } }, children, /* @__PURE__ */ React.createElement("div", { className: "toast-stack", "aria-live": "polite" }, toasts.map((t) => /* @__PURE__ */ React.createElement("div", { className: `toast toast-${t.tipo}`, key: t.id, onClick: () => dismiss(t.id) }, t.tipo === "ok" && /* @__PURE__ */ React.createElement("span", { className: "toast-ic" }, "\u2713"), t.tipo === "erro" && /* @__PURE__ */ React.createElement("span", { className: "toast-ic" }, "!"), /* @__PURE__ */ React.createElement("span", null, t.mensagem)))));
}
function useToast() {
  const ctx = useContext3(ToastContext);
  if (!ctx) return { showToast: () => {
  } };
  return ctx;
}

// src/components/CartDrawer.jsx
import { useState as useState4 } from "react";
import { Link, useNavigate } from "react-router-dom";

// src/constants/empresa.js
var EMPRESA = {
  razaoSocial: "Radar de Ofertas",
  // Titular do MEI validado pelo usuário para a atividade do site (comércio de alimentos) em 28/09/2026.
  // Reconfirmar com contador se o mix de produtos vendidos mudar de categoria.
  nomeEmpresarial: "69.094.972 PATRICIA SCHULER MOSER",
  cnpj: "69.094.972/0001-99",
  endereco: {
    logradouro: "R. Ant\xF4nio In\xE1cio Cardoso, 254",
    bairro: "Itoupava Central",
    cidade: "Blumenau",
    uf: "SC",
    cep: "89.069-055"
  },
  enderecoCompleto: "R. Ant\xF4nio In\xE1cio Cardoso, 254, Itoupava Central, Blumenau/SC, CEP 89.069-055",
  emailContato: "contato@radarofertasaqui.com",
  emailPrivacidade: "privacidade@radarofertasaqui.com",
  whatsapp: "5547991286191",
  whatsappExibicao: "(47) 99128-6191"
};

// src/components/CartDrawer.jsx
function formatPreco(valor) {
  return Number(valor).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function CartDrawer() {
  const { items, changeQty, removeItem, subtotal, isOpen, closeCart, cupom, aplicarCupom, desconto } = useCart();
  const navigate = useNavigate();
  const [codigoCupom, setCodigoCupom] = useState4("");
  const [erroCupom, setErroCupom] = useState4("");
  async function handleAplicarCupom() {
    setErroCupom("");
    try {
      const resultado = await validarCupom(codigoCupom, subtotal);
      aplicarCupom(resultado);
    } catch (err) {
      aplicarCupom(null);
      setErroCupom(err.message);
    }
  }
  function finalizarCompra() {
    closeCart();
    navigate(localStorage.getItem("token") ? "/checkout/endereco" : "/checkout/dados");
  }
  const total = subtotal - desconto;
  return /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("div", { className: `overlay${isOpen ? " open" : ""}`, onClick: closeCart }), /* @__PURE__ */ React.createElement("div", { className: `cart-drawer${isOpen ? " open" : ""}` }, /* @__PURE__ */ React.createElement("div", { className: "cart-head" }, /* @__PURE__ */ React.createElement("h3", null, "SEU CARRINHO"), /* @__PURE__ */ React.createElement("button", { onClick: closeCart, "aria-label": "Fechar" }, "\xD7")), /* @__PURE__ */ React.createElement("div", { className: "cart-items" }, items.length === 0 && /* @__PURE__ */ React.createElement("p", { className: "empty-state" }, "Seu carrinho est\xE1 vazio."), items.map((item) => /* @__PURE__ */ React.createElement("div", { className: "cart-item", key: `${item.produtoId}-${item.tipoVenda || "u"}` }, /* @__PURE__ */ React.createElement("div", { className: "thumb" }, item.imagem ? /* @__PURE__ */ React.createElement("img", { src: item.imagem, alt: "" }) : "\u{1F6D2}"), /* @__PURE__ */ React.createElement("div", { className: "info" }, /* @__PURE__ */ React.createElement("div", { className: "name" }, item.nome, item.tipoVenda === "caixa_fechada" && /* @__PURE__ */ React.createElement("span", { style: { color: "#8A93A6", fontWeight: 400 } }, " (caixa fechada)"), item.tipoVenda === "conjunto" && /* @__PURE__ */ React.createElement("span", { style: { color: "#8A93A6", fontWeight: 400 } }, " (conjunto)")), /* @__PURE__ */ React.createElement("div", { className: "qty-stepper", style: { display: "inline-flex" } }, /* @__PURE__ */ React.createElement("button", { onClick: () => changeQty(item.produtoId, -1, item.tipoVenda) }, "\u2013"), /* @__PURE__ */ React.createElement("span", null, item.quantidade), /* @__PURE__ */ React.createElement("button", { onClick: () => changeQty(item.produtoId, 1, item.tipoVenda) }, "+")), /* @__PURE__ */ React.createElement("button", { className: "remove", onClick: () => removeItem(item.produtoId, item.tipoVenda) }, "Remover")), /* @__PURE__ */ React.createElement("div", { className: "price" }, "R$ ", formatPreco(precoComDescontoQtd(item) * item.quantidade)))), items.length > 0 && /* @__PURE__ */ React.createElement("div", { className: "cart-coupon" }, /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "text",
      placeholder: "Cupom de desconto",
      value: codigoCupom,
      onChange: (e) => setCodigoCupom(e.target.value)
    }
  ), /* @__PURE__ */ React.createElement("button", { onClick: handleAplicarCupom }, "Aplicar")), erroCupom && /* @__PURE__ */ React.createElement("div", { className: "form-erro" }, erroCupom), cupom && /* @__PURE__ */ React.createElement("div", { className: "form-erro", style: { background: "rgba(46,139,79,0.1)", color: "var(--ro-green)" } }, "Cupom ", cupom.codigo, " aplicado!")), items.length > 0 && /* @__PURE__ */ React.createElement("div", { className: "cart-summary" }, /* @__PURE__ */ React.createElement("div", { className: "summary-row" }, /* @__PURE__ */ React.createElement("span", null, "Subtotal"), /* @__PURE__ */ React.createElement("span", null, "R$ ", formatPreco(subtotal))), desconto > 0 && /* @__PURE__ */ React.createElement("div", { className: "summary-row" }, /* @__PURE__ */ React.createElement("span", null, "Desconto"), /* @__PURE__ */ React.createElement("span", null, "- R$ ", formatPreco(desconto))), /* @__PURE__ */ React.createElement("div", { className: "summary-row" }, /* @__PURE__ */ React.createElement("span", null, "Frete"), /* @__PURE__ */ React.createElement("span", null, "A calcular")), /* @__PURE__ */ React.createElement("div", { className: "summary-row total" }, /* @__PURE__ */ React.createElement("span", null, "Total no Pix"), /* @__PURE__ */ React.createElement("span", null, "R$ ", formatPreco(total))), /* @__PURE__ */ React.createElement("div", { className: "summary-row", style: { fontSize: "12px", color: "#6B7690" } }, /* @__PURE__ */ React.createElement("span", null, "ou em ", PARCELAS_PADRAO_CARTAO, "x no cart\xE3o"), /* @__PURE__ */ React.createElement("span", null, "R$ ", formatPreco(precoComTaxaCartao(total)))), /* @__PURE__ */ React.createElement("div", { className: "checkout-legal" }, /* @__PURE__ */ React.createElement("span", { className: "seller-info" }, "Vendido e entregue por ", EMPRESA.razaoSocial, EMPRESA.cnpj ? ` \xB7 CNPJ ${EMPRESA.cnpj}` : ""), "Pagamento via Pix, cart\xE3o ou boleto. Voc\xEA tem o direito de desistir da compra em at\xE9 7 dias corridos ap\xF3s o recebimento, sem necessidade de justificativa (Art. 49, CDC). Ao finalizar, voc\xEA concorda com os", " ", /* @__PURE__ */ React.createElement(Link, { to: "/termos-de-uso", target: "_blank" }, "Termos de Uso"), " e a", " ", /* @__PURE__ */ React.createElement(Link, { to: "/politica-de-privacidade", target: "_blank" }, "Pol\xEDtica de Privacidade"), "."), /* @__PURE__ */ React.createElement("button", { className: "btn-primary", onClick: finalizarCompra }, "Finalizar compra"))));
}

// src/components/WhatsAppButton.jsx
function WhatsAppButton() {
  const mensagem = encodeURIComponent("Ol\xE1! Vim do site Radar de Ofertas e preciso de ajuda.");
  const link = `https://wa.me/${EMPRESA.whatsapp}?text=${mensagem}`;
  return /* @__PURE__ */ React.createElement(
    "a",
    {
      className: "whatsapp-float",
      href: link,
      target: "_blank",
      rel: "noreferrer",
      "aria-label": "Falar no WhatsApp"
    },
    /* @__PURE__ */ React.createElement("svg", { viewBox: "0 0 24 24", width: "28", height: "28", fill: "currentColor" }, /* @__PURE__ */ React.createElement("path", { d: "M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.84.5 3.55 1.36 5.03L2 22l5.24-1.37a9.9 9.9 0 0 0 4.8 1.22h.01c5.46 0 9.9-4.45 9.9-9.91C21.96 6.45 17.5 2 12.04 2zm5.78 14.16c-.25.7-1.24 1.28-2.03 1.45-.54.11-1.25.2-3.63-.78-3.05-1.26-5.01-4.33-5.16-4.54-.15-.2-1.23-1.64-1.23-3.13 0-1.49.77-2.22 1.05-2.53.27-.3.6-.38.8-.38.2 0 .4 0 .58.01.18.01.43-.07.68.51.25.6.85 2.08.92 2.23.07.15.12.33.02.53-.1.2-.15.33-.3.5-.15.18-.31.4-.44.53-.15.15-.3.31-.13.6.17.3.76 1.25 1.63 2.02 1.12 1 2.06 1.31 2.36 1.46.3.15.47.13.65-.08.18-.2.75-.87.95-1.17.2-.3.4-.25.68-.15.28.1 1.76.83 2.06.98.3.15.5.23.58.35.07.13.07.7-.18 1.4z" }))
  );
}

// src/components/AnalyticsTracker.jsx
import { useEffect as useEffect3, useRef as useRef2 } from "react";
import { useLocation } from "react-router-dom";
function AnalyticsTracker() {
  const location = useLocation();
  const ultimaPagina = useRef2(null);
  useEffect3(() => {
    if (ultimaPagina.current === location.pathname) return;
    ultimaPagina.current = location.pathname;
    registrarEvento("pageview");
  }, [location.pathname]);
  return null;
}

// src/components/PopupDestaque.jsx
import { useEffect as useEffect4, useRef as useRef3, useState as useState5 } from "react";
import { useNavigate as useNavigate2 } from "react-router-dom";
function formatPreco2(valor) {
  return Number(valor).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function formatPercentual(valor) {
  const arredondado = Math.round(valor * 100) / 100;
  return String(arredondado).replace(".", ",");
}
function chaveVisto(destaqueId) {
  const hoje = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
  return `destaque_visto_${destaqueId}_${hoje}`;
}
function pad(n) {
  return String(n).padStart(2, "0");
}
function tempoRestante(ms) {
  const totalSegundos = Math.max(0, Math.floor(ms / 1e3));
  return {
    dias: Math.floor(totalSegundos / 86400),
    horas: Math.floor(totalSegundos % 86400 / 3600),
    minutos: Math.floor(totalSegundos % 3600 / 60),
    segundos: totalSegundos % 60
  };
}
function PopupDestaque() {
  const navigate = useNavigate2();
  const [destaque, setDestaque] = useState5(null);
  const [visivel, setVisivel] = useState5(false);
  const [restante, setRestante] = useState5(null);
  const intervalRef = useRef3(null);
  useEffect4(() => {
    getDestaqueAtivo().then((dados) => {
      if (!dados) return;
      const chave = chaveVisto(dados.destaque_id);
      if (localStorage.getItem(chave)) return;
      setDestaque(dados);
      setVisivel(true);
      localStorage.setItem(chave, "1");
    }).catch(() => {
    });
  }, []);
  useEffect4(() => {
    if (!destaque) return void 0;
    const terminaEm = new Date(destaque.termina_em).getTime();
    function tick() {
      const ms = terminaEm - Date.now();
      if (ms <= 0) {
        setVisivel(false);
        clearInterval(intervalRef.current);
        return;
      }
      setRestante(tempoRestante(ms));
    }
    tick();
    intervalRef.current = setInterval(tick, 1e3);
    return () => clearInterval(intervalRef.current);
  }, [destaque]);
  if (!visivel || !destaque || !restante) return null;
  const modoEfetivo = modoVendaPadrao(destaque);
  const multiplicador = multiplicadorCaixa(destaque, modoEfetivo);
  const precoUnitFinal = precoUnitarioBase(destaque, modoEfetivo);
  const precoFinal2 = precoUnitFinal * multiplicador;
  const precoOriginalFinal = Number(destaque.preco_original) * multiplicador;
  const temDesconto = destaque.preco_promocional != null || precoFinal2 < precoOriginalFinal - 1e-3;
  const percentual = descontoPercentualModo(destaque, modoEfetivo);
  const nome = nomeExibidoProduto(destaque, modoEfetivo);
  function verOferta() {
    setVisivel(false);
    navigate(`/produto/${destaque.id}`);
  }
  return /* @__PURE__ */ React.createElement("div", { className: "destaque-popup-overlay", onClick: () => setVisivel(false) }, /* @__PURE__ */ React.createElement("div", { className: "destaque-popup-card", onClick: (e) => e.stopPropagation() }, /* @__PURE__ */ React.createElement(
    "button",
    {
      type: "button",
      className: "destaque-popup-close",
      onClick: () => setVisivel(false),
      "aria-label": "Fechar"
    },
    "\xD7"
  ), /* @__PURE__ */ React.createElement("div", { className: "destaque-popup-tag" }, /* @__PURE__ */ React.createElement("span", { className: "destaque-popup-dot" }), "RADAR DETECTOU UMA PROMO\xC7\xC3O"), /* @__PURE__ */ React.createElement("div", { className: "destaque-popup-thumb" }, destaque.imagem_capa ? /* @__PURE__ */ React.createElement("img", { src: destaque.imagem_capa, alt: nome }) : "\u{1F6D2}", temDesconto && /* @__PURE__ */ React.createElement("span", { className: "destaque-popup-badge" }, "-", formatPercentual(percentual), "%")), /* @__PURE__ */ React.createElement("div", { className: "destaque-popup-name" }, nome), /* @__PURE__ */ React.createElement("div", { className: "destaque-popup-price" }, temDesconto && /* @__PURE__ */ React.createElement("span", { className: "old" }, "R$ ", formatPreco2(precoOriginalFinal)), /* @__PURE__ */ React.createElement("span", { className: "new" }, "R$ ", formatPreco2(precoFinal2))), /* @__PURE__ */ React.createElement("div", { className: "destaque-popup-countdown" }, restante.dias > 0 && /* @__PURE__ */ React.createElement("div", { className: "box" }, /* @__PURE__ */ React.createElement("strong", null, pad(restante.dias)), /* @__PURE__ */ React.createElement("small", null, "dias")), /* @__PURE__ */ React.createElement("div", { className: "box" }, /* @__PURE__ */ React.createElement("strong", null, pad(restante.horas)), /* @__PURE__ */ React.createElement("small", null, "horas")), /* @__PURE__ */ React.createElement("div", { className: "box" }, /* @__PURE__ */ React.createElement("strong", null, pad(restante.minutos)), /* @__PURE__ */ React.createElement("small", null, "min")), /* @__PURE__ */ React.createElement("div", { className: "box" }, /* @__PURE__ */ React.createElement("strong", null, pad(restante.segundos)), /* @__PURE__ */ React.createElement("small", null, "seg"))), /* @__PURE__ */ React.createElement("button", { type: "button", className: "destaque-popup-cta", onClick: verOferta }, "Ver oferta agora \u2192")));
}

// src/pages/Home.jsx
import { useEffect as useEffect8, useState as useState10 } from "react";

// src/components/Header.jsx
import { useState as useState7 } from "react";
import { useNavigate as useNavigate4 } from "react-router-dom";

// src/components/SearchBar.jsx
import { useEffect as useEffect5, useRef as useRef4, useState as useState6 } from "react";
import { useNavigate as useNavigate3 } from "react-router-dom";
function formatPreco3(valor) {
  return Number(valor).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function SearchBar() {
  const navigate = useNavigate3();
  const [termo, setTermo] = useState6("");
  const [sugestoes, setSugestoes] = useState6([]);
  const [aberto, setAberto] = useState6(false);
  const containerRef = useRef4(null);
  useEffect5(() => {
    const termoLimpo = termo.trim();
    if (termoLimpo.length < 2) {
      setSugestoes([]);
      return;
    }
    const timer = setTimeout(() => {
      getProdutos({ busca: termoLimpo, limite: 6 }).then((produtos) => {
        setSugestoes(produtos);
        setAberto(true);
      }).catch(() => setSugestoes([]));
    }, 300);
    return () => clearTimeout(timer);
  }, [termo]);
  useEffect5(() => {
    function handleClickFora(e) {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setAberto(false);
      }
    }
    document.addEventListener("mousedown", handleClickFora);
    return () => document.removeEventListener("mousedown", handleClickFora);
  }, []);
  function irParaBusca() {
    const termoLimpo = termo.trim();
    if (!termoLimpo) return;
    setAberto(false);
    navigate(`/busca?q=${encodeURIComponent(termoLimpo)}`);
  }
  function handleSubmit(e) {
    e.preventDefault();
    irParaBusca();
  }
  function irParaProduto(produto) {
    setAberto(false);
    setTermo("");
    navigate(`/produto/${produto.id}`);
  }
  return /* @__PURE__ */ React.createElement("div", { className: "search-bar", ref: containerRef, style: { position: "relative" } }, /* @__PURE__ */ React.createElement("form", { onSubmit: handleSubmit }, /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "text",
      placeholder: "Buscar produtos, marcas e ofertas...",
      value: termo,
      onChange: (e) => setTermo(e.target.value),
      onFocus: () => sugestoes.length > 0 && setAberto(true)
    }
  ), /* @__PURE__ */ React.createElement("button", { type: "submit", "aria-label": "Buscar" }, /* @__PURE__ */ React.createElement("svg", { viewBox: "0 0 24 24", fill: "none" }, /* @__PURE__ */ React.createElement("circle", { cx: "11", cy: "11", r: "7", stroke: "currentColor", strokeWidth: "2" }), /* @__PURE__ */ React.createElement("path", { d: "M21 21l-4.3-4.3", stroke: "currentColor", strokeWidth: "2", strokeLinecap: "round" })))), aberto && sugestoes.length > 0 && /* @__PURE__ */ React.createElement("div", { className: "search-suggestions" }, sugestoes.map((produto) => /* @__PURE__ */ React.createElement(
    "button",
    {
      type: "button",
      key: produto.id,
      className: "search-suggestion-item",
      onClick: () => irParaProduto(produto)
    },
    /* @__PURE__ */ React.createElement("span", { className: "thumb" }, produto.imagem_capa ? /* @__PURE__ */ React.createElement("img", { src: produto.imagem_capa, alt: "" }) : "\u{1F6D2}"),
    /* @__PURE__ */ React.createElement("div", { className: "txt" }, /* @__PURE__ */ React.createElement("span", { className: "nome" }, produto.nome), /* @__PURE__ */ React.createElement("span", { className: "preco" }, "R$ ", formatPreco3(produto.preco_promocional ?? produto.preco_original)))
  )), /* @__PURE__ */ React.createElement("button", { type: "button", className: "search-suggestion-vertudo", onClick: irParaBusca }, 'Ver todos os resultados para "', termo, '"')));
}

// src/components/Header.jsx
function ContaMenu() {
  const navigate = useNavigate4();
  const { usuario, sair } = useUser();
  const [aberto, setAberto] = useState7(false);
  if (!usuario) {
    return /* @__PURE__ */ React.createElement("a", { href: "/login" }, /* @__PURE__ */ React.createElement("svg", { viewBox: "0 0 24 24", fill: "none" }, /* @__PURE__ */ React.createElement("path", { d: "M20 21c0-3.3-3.6-6-8-6s-8 2.7-8 6", stroke: "currentColor", strokeWidth: "1.8" }), /* @__PURE__ */ React.createElement("circle", { cx: "12", cy: "8", r: "4", stroke: "currentColor", strokeWidth: "1.8" })), /* @__PURE__ */ React.createElement("span", { className: "label" }, "Entrar"));
  }
  function handleSair() {
    sair();
    setAberto(false);
    navigate("/");
  }
  return /* @__PURE__ */ React.createElement("div", { style: { position: "relative" } }, /* @__PURE__ */ React.createElement("button", { onClick: () => setAberto((v) => !v), style: { background: "none", border: 0, cursor: "pointer" } }, /* @__PURE__ */ React.createElement("svg", { viewBox: "0 0 24 24", fill: "none" }, /* @__PURE__ */ React.createElement("path", { d: "M20 21c0-3.3-3.6-6-8-6s-8 2.7-8 6", stroke: "currentColor", strokeWidth: "1.8" }), /* @__PURE__ */ React.createElement("circle", { cx: "12", cy: "8", r: "4", stroke: "currentColor", strokeWidth: "1.8" })), /* @__PURE__ */ React.createElement("span", { className: "label" }, usuario.nome.split(" ")[0])), aberto && /* @__PURE__ */ React.createElement("div", { className: "conta-menu" }, /* @__PURE__ */ React.createElement("a", { href: "/pedidos" }, "Meus pedidos"), /* @__PURE__ */ React.createElement("button", { onClick: handleSair }, "Sair")));
}
function Header() {
  const { totalItens, openCart } = useCart();
  return /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("header", { className: "main" }, /* @__PURE__ */ React.createElement("div", { className: "wrap" }, /* @__PURE__ */ React.createElement("a", { className: "logo-mark", href: "/" }, /* @__PURE__ */ React.createElement("img", { src: "/logo.svg", alt: "Radar de Ofertas" }), /* @__PURE__ */ React.createElement("div", { className: "logo-text" }, /* @__PURE__ */ React.createElement("small", null, "ECONOMIA TODO DIA"))), /* @__PURE__ */ React.createElement(SearchBar, null), /* @__PURE__ */ React.createElement("div", { className: "header-actions" }, /* @__PURE__ */ React.createElement(ContaMenu, null), /* @__PURE__ */ React.createElement("a", { href: "/favoritos", style: { position: "relative" } }, /* @__PURE__ */ React.createElement("svg", { viewBox: "0 0 24 24", fill: "none" }, /* @__PURE__ */ React.createElement(
    "path",
    {
      d: "M12 21s-7-4.4-9.5-9C.8 8.4 2.4 4.8 6 4.2c2-.3 3.7.7 6 3 2.3-2.3 4-3.3 6-3 3.6.6 5.2 4.2 3.5 7.8C19 16.6 12 21 12 21z",
      stroke: "currentColor",
      strokeWidth: "1.7"
    }
  )), /* @__PURE__ */ React.createElement("span", { className: "label" }, "Favoritos")), /* @__PURE__ */ React.createElement("button", { onClick: openCart, "aria-label": "Abrir carrinho", style: { position: "relative" } }, /* @__PURE__ */ React.createElement("svg", { viewBox: "0 0 24 24", fill: "none" }, /* @__PURE__ */ React.createElement("circle", { cx: "9", cy: "21", r: "1.4", fill: "currentColor" }), /* @__PURE__ */ React.createElement("circle", { cx: "18", cy: "21", r: "1.4", fill: "currentColor" }), /* @__PURE__ */ React.createElement(
    "path",
    {
      d: "M2 3h2l2.6 12.6a2 2 0 0 0 2 1.6h8.8a2 2 0 0 0 2-1.6L21 7H6",
      stroke: "currentColor",
      strokeWidth: "1.7"
    }
  )), /* @__PURE__ */ React.createElement("span", { className: "label" }, "Carrinho"), totalItens > 0 && /* @__PURE__ */ React.createElement("span", { className: "badge" }, totalItens))))), /* @__PURE__ */ React.createElement("div", { className: "search-bar-mobile" }, /* @__PURE__ */ React.createElement("div", { className: "wrap" }, /* @__PURE__ */ React.createElement(SearchBar, null))));
}

// src/components/CategoryNav.jsx
import { useEffect as useEffect6, useState as useState8 } from "react";
function CategoryNav() {
  const [categorias, setCategorias] = useState8([]);
  useEffect6(() => {
    getCategorias().then(setCategorias).catch(() => setCategorias([]));
  }, []);
  return /* @__PURE__ */ React.createElement("nav", { className: "cats" }, /* @__PURE__ */ React.createElement("div", { className: "wrap" }, /* @__PURE__ */ React.createElement("a", { href: "/ofertas-do-dia" }, "Ofertas do dia"), categorias.map((categoria) => /* @__PURE__ */ React.createElement("a", { key: categoria.id, href: `/categoria/${categoria.id}` }, categoria.nome)), /* @__PURE__ */ React.createElement("a", { href: "/cupons" }, "Cupons")));
}

// src/components/Hero.jsx
import { Link as Link2 } from "react-router-dom";

// src/components/RadarBox.jsx
import { useMemo } from "react";
var DURACAO_VARREDURA = 4.5;
var MAX_BLIPS = 5;
function calcularDesconto(produto) {
  const original = Number(produto.preco_original);
  const promo = Number(produto.preco_promocional);
  if (!original || !promo || promo >= original) return null;
  return Math.round((original - promo) / original * 100);
}
function gerarBlips(produtos) {
  const lista = (produtos || []).filter((p) => p && p.id).slice(0, MAX_BLIPS);
  const total = lista.length;
  if (total === 0) return [];
  return lista.map((produto, i) => {
    const anguloBase = 360 / total * i;
    const jitter = i * 53 % 40 - 20;
    const angulo = (anguloBase + jitter + 360) % 360;
    const raio = 24 + i * 19 % 22;
    const desconto = calcularDesconto(produto);
    const rad = angulo * Math.PI / 180;
    return {
      id: produto.id,
      top: 50 - raio * Math.cos(rad),
      left: 50 + raio * Math.sin(rad),
      delay: angulo / 360 * DURACAO_VARREDURA,
      texto: desconto ? `-${desconto}% ${produto.nome}` : produto.nome
    };
  });
}
function RadarBox({ produtos }) {
  const blips = useMemo(() => gerarBlips(produtos), [produtos]);
  return /* @__PURE__ */ React.createElement("div", { className: "radar-box", style: { "--sweep-duration": `${DURACAO_VARREDURA}s` } }, /* @__PURE__ */ React.createElement("div", { className: "radar-ring", style: { width: "100%", height: "100%" } }), /* @__PURE__ */ React.createElement("div", { className: "radar-ring", style: { width: "75%", height: "75%" } }), /* @__PURE__ */ React.createElement("div", { className: "radar-ring", style: { width: "48%", height: "48%" } }), /* @__PURE__ */ React.createElement("div", { className: "radar-ring", style: { width: "22%", height: "22%" } }), /* @__PURE__ */ React.createElement("div", { className: "radar-crosshair" }), /* @__PURE__ */ React.createElement("div", { className: "radar-sweep" }), /* @__PURE__ */ React.createElement("div", { className: "radar-center" }), blips.map((blip) => /* @__PURE__ */ React.createElement(
    "div",
    {
      key: blip.id,
      className: "blip",
      style: { top: `${blip.top}%`, left: `${blip.left}%`, "--blip-delay": `${blip.delay}s` }
    },
    /* @__PURE__ */ React.createElement("span", { className: "tag tag-auto" }, blip.texto)
  )));
}

// src/components/Hero.jsx
function Hero({ produtos }) {
  return /* @__PURE__ */ React.createElement("section", { className: "hero" }, /* @__PURE__ */ React.createElement("div", { className: "wrap" }, /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("div", { className: "hero-eyebrow" }, /* @__PURE__ */ React.createElement("span", { className: "dot" }), " RADAR LIGADO \xB7 OFERTAS DETECTADAS HOJE"), /* @__PURE__ */ React.createElement("h1", null, "A gente acha a ", /* @__PURE__ */ React.createElement("span", null, "oferta"), ".", /* @__PURE__ */ React.createElement("br", null), "Voc\xEA s\xF3 economiza."), /* @__PURE__ */ React.createElement("p", { className: "sub" }, "Vasculhamos o mercado pra encontrar os melhores pre\xE7os, cupons e promo\xE7\xF5es rel\xE2mpago \u2014 tudo em um s\xF3 radar."), /* @__PURE__ */ React.createElement("p", { className: "hero-slogan" }, "De quem compra pra casa a quem compra pra revender: ", /* @__PURE__ */ React.createElement("strong", null, "todo mundo economiza.")), /* @__PURE__ */ React.createElement("div", { className: "hero-ctas" }, /* @__PURE__ */ React.createElement(Link2, { className: "btn-primary", to: "/ofertas-do-dia" }, "Ver ofertas do dia"))), /* @__PURE__ */ React.createElement(RadarBox, { produtos })));
}

// src/components/TrustBar.jsx
var ITENS = [
  {
    titulo: "Compra 100% segura",
    texto: "Seus dados sempre protegidos",
    icon: /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("path", { d: "M12 3l7 3v5c0 4.6-3 8.4-7 9.8C8 19.4 5 15.6 5 11V6l7-3z" }), /* @__PURE__ */ React.createElement("path", { d: "M9 12l2 2 4-4" }))
  },
  {
    titulo: "Troca facilitada",
    texto: "Arrependimento em at\xE9 7 dias",
    icon: /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("path", { d: "M4 12a8 8 0 0 1 14-5.2M20 12a8 8 0 0 1-14 5.2" }), /* @__PURE__ */ React.createElement("path", { d: "M18 3v4h-4M6 21v-4h4" }))
  },
  {
    titulo: "Pagamento facilitado",
    texto: "Pix, cart\xE3o ou boleto",
    icon: /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("rect", { x: "2", y: "5", width: "20", height: "14", rx: "2.5" }), /* @__PURE__ */ React.createElement("path", { d: "M2 10h20" }), /* @__PURE__ */ React.createElement("path", { d: "M6 14.5h4" }))
  }
];
function TrustBar() {
  return /* @__PURE__ */ React.createElement("section", { className: "trustbar" }, /* @__PURE__ */ React.createElement("div", { className: "wrap trustbar-grid" }, ITENS.map((item) => /* @__PURE__ */ React.createElement("div", { className: "trustbar-item", key: item.titulo }, /* @__PURE__ */ React.createElement("svg", { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "1.6", strokeLinecap: "round", strokeLinejoin: "round" }, item.icon), /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("b", null, item.titulo), /* @__PURE__ */ React.createElement("span", null, item.texto), item.titulo === "Compra 100% segura" && /* @__PURE__ */ React.createElement("img", { src: "/mercadopago-logo.png", alt: "Mercado Pago", className: "mp-logo-trustbar" }))))));
}

// src/components/CategoryIcon.jsx
var ICON_PATHS = {
  alimentos: /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("path", { d: "M7 3v7a2 2 0 0 0 2 2v9" }), /* @__PURE__ */ React.createElement("path", { d: "M7 3v7M10 3v7" }), /* @__PURE__ */ React.createElement("path", { d: "M17 3c-1.7 0-3 2-3 5s1.3 5 3 5v8" })),
  hortifruti: /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("path", { d: "M12 21c-4-1-7-4.5-7-9 0-3.5 2-6 4.5-7.5C11 3 12 2 12 2s1 1 2.5 2.5C17 6 19 8.5 19 12c0 4.5-3 8-7 9z" }), /* @__PURE__ */ React.createElement("path", { d: "M12 12c0-3 1.5-5 3-6" })),
  bebidas: /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("path", { d: "M7 3h10l-1.2 15a2 2 0 0 1-2 1.8H10.2a2 2 0 0 1-2-1.8L7 3z" }), /* @__PURE__ */ React.createElement("path", { d: "M6 3h12" }), /* @__PURE__ */ React.createElement("path", { d: "M8.5 9h7" })),
  temperos: /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("path", { d: "M9 2h6l1 4H8l1-4z" }), /* @__PURE__ */ React.createElement("path", { d: "M8 6h8l1.2 12.5a2 2 0 0 1-2 2.5H8.8a2 2 0 0 1-2-2.5L8 6z" }), /* @__PURE__ */ React.createElement("path", { d: "M9.5 11h5M9.5 15h5" })),
  limpeza: /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("path", { d: "M9 2h4l.5 3h-5L9 2z" }), /* @__PURE__ */ React.createElement("path", { d: "M8.5 5h5l1.5 3-2 1.5v9a2 2 0 0 1-2 2h-2a2 2 0 0 1-2-2v-9L7 8l1.5-3z" })),
  higiene: /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("path", { d: "M12 2s5 5.5 5 10a5 5 0 0 1-10 0c0-4.5 5-10 5-10z" })),
  bebe: /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("rect", { x: "7", y: "6", width: "10", height: "15", rx: "3" }), /* @__PURE__ */ React.createElement("path", { d: "M9 6V4a3 3 0 0 1 6 0v2" }), /* @__PURE__ */ React.createElement("path", { d: "M9 12h6" })),
  pet: /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("circle", { cx: "7", cy: "9", r: "2" }), /* @__PURE__ */ React.createElement("circle", { cx: "12", cy: "6", r: "2" }), /* @__PURE__ */ React.createElement("circle", { cx: "17", cy: "9", r: "2" }), /* @__PURE__ */ React.createElement("path", { d: "M12 22c-3 0-5.5-1.8-5.5-4.3 0-2 1.8-3.2 2.8-4.8.8-1.3 1.4-2.4 2.7-2.4s1.9 1.1 2.7 2.4c1 1.6 2.8 2.8 2.8 4.8 0 2.5-2.5 4.3-5.5 4.3z" })),
  casa: /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("path", { d: "M4 11.5 12 4l8 7.5" }), /* @__PURE__ */ React.createElement("path", { d: "M6 10v9a1 1 0 0 0 1 1h4v-6h2v6h4a1 1 0 0 0 1-1v-9" })),
  congelados: /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("path", { d: "M12 3v18M4.5 6.5l15 11M19.5 6.5l-15 11" }), /* @__PURE__ */ React.createElement("path", { d: "M12 3l-1.5 2M12 3l1.5 2M12 21l-1.5-2M12 21l1.5-2" })),
  padaria: /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("path", { d: "M12 3c1.5 0 2.5 1.5 2 3-1 0-2 1-2 2 0-1-1-2-2-2-.5-1.5.5-3 2-3z" }), /* @__PURE__ */ React.createElement("path", { d: "M5 10.5C5 8 8.5 7 12 7s7 1 7 3.5c0 1-.6 1.7-1.5 2.1.9.5 1.5 1.3 1.5 2.4 0 2.5-3.5 4-7 4s-7-1.5-7-4c0-1.1.6-1.9 1.5-2.4-.9-.4-1.5-1.1-1.5-2.1z" })),
  outros: /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("path", { d: "M3 12 12 3l9 9-9 9-9-9z" }), /* @__PURE__ */ React.createElement("circle", { cx: "12", cy: "12", r: "1.6" }))
};
var CATEGORY_ICONS = [
  { key: "alimentos", label: "Alimentos" },
  { key: "hortifruti", label: "Hortifruti" },
  { key: "bebidas", label: "Bebidas" },
  { key: "temperos", label: "\xD3leos e temperos" },
  { key: "padaria", label: "Padaria" },
  { key: "congelados", label: "Congelados" },
  { key: "limpeza", label: "Limpeza" },
  { key: "higiene", label: "Higiene e beleza" },
  { key: "bebe", label: "Beb\xEAs" },
  { key: "pet", label: "Pet" },
  { key: "casa", label: "Casa" },
  { key: "outros", label: "Outros" }
];
function CategoryIcon({ icone, size = 24 }) {
  const path = ICON_PATHS[icone] || ICON_PATHS.outros;
  return /* @__PURE__ */ React.createElement(
    "svg",
    {
      viewBox: "0 0 24 24",
      width: size,
      height: size,
      fill: "none",
      stroke: "currentColor",
      strokeWidth: "1.7",
      strokeLinecap: "round",
      strokeLinejoin: "round"
    },
    path
  );
}

// src/components/CategoryStrip.jsx
function CategoryStrip({ categorias }) {
  return /* @__PURE__ */ React.createElement("section", { className: "catstrip" }, /* @__PURE__ */ React.createElement("div", { className: "wrap" }, categorias.length === 0 && /* @__PURE__ */ React.createElement("p", { className: "empty-state" }, "Nenhuma categoria cadastrada ainda."), categorias.map((categoria) => /* @__PURE__ */ React.createElement("a", { key: categoria.id, href: `/categoria/${categoria.id}` }, /* @__PURE__ */ React.createElement("div", { className: "ic" }, /* @__PURE__ */ React.createElement(CategoryIcon, { icone: categoria.icone })), /* @__PURE__ */ React.createElement("span", null, categoria.nome)))));
}

// src/components/ProductCard.jsx
function formatPreco4(valor) {
  return Number(valor).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function formatPercentual2(valor) {
  const arredondado = Math.round(valor * 100) / 100;
  return String(arredondado).replace(".", ",");
}
function ProductCard({ produto }) {
  const modoEfetivo = modoVendaPadrao(produto);
  const multiplicador = multiplicadorCaixa(produto, modoEfetivo);
  const precoUnitFinal = precoUnitarioBase(produto, modoEfetivo);
  const precoFinal2 = precoUnitFinal * multiplicador;
  const precoOriginalFinal = Number(produto.preco_original) * multiplicador;
  const precoUnitario = precoFinal2 / multiplicador;
  const temDesconto = produto.preco_promocional != null || precoFinal2 < precoOriginalFinal;
  const precoFinalCents = Math.round(precoFinal2 * 100) / 100;
  const precoOriginalCents = Math.round(precoOriginalFinal * 100) / 100;
  const percentualDesconto = temDesconto && precoOriginalCents > 0 ? (1 - precoFinalCents / precoOriginalCents) * 100 : 0;
  return /* @__PURE__ */ React.createElement("a", { className: "card", href: `/produto/${produto.id}` }, /* @__PURE__ */ React.createElement("div", { className: "thumb" }, produto.imagem_capa ? /* @__PURE__ */ React.createElement("img", { src: produto.imagem_capa, alt: produto.nome }) : "\u{1F6D2}", temDesconto && /* @__PURE__ */ React.createElement("span", { className: "discount" }, "-", formatPercentual2(percentualDesconto), "%"), /* @__PURE__ */ React.createElement("div", { className: "fav" }, "\u2661")), /* @__PURE__ */ React.createElement("div", { className: "body" }, /* @__PURE__ */ React.createElement("div", { className: "name" }, produto.nome), temDesconto && /* @__PURE__ */ React.createElement("div", { className: "price-old" }, "R$ ", formatPreco4(precoOriginalFinal)), /* @__PURE__ */ React.createElement("div", { className: "price-new" }, "R$ ", formatPreco4(precoFinal2), " ", /* @__PURE__ */ React.createElement("small", null, "no PIX")), /* @__PURE__ */ React.createElement("div", { className: "price-cartao" }, "R$ ", formatPreco4(precoComTaxaCartao(precoFinal2)), " em ", PARCELAS_PADRAO_CARTAO, "x"), multiplicador > 1 && /* @__PURE__ */ React.createElement("div", { className: "price-unit" }, "R$ ", formatPreco4(precoUnitario), " a unidade")));
}

// src/components/ProductSection.jsx
function ProductSection({ title, produtos, flash = false, seeAllHref }) {
  return /* @__PURE__ */ React.createElement("section", { className: `section${flash ? " flash" : ""}` }, /* @__PURE__ */ React.createElement("div", { className: "wrap" }, /* @__PURE__ */ React.createElement("div", { className: "section-head" }, /* @__PURE__ */ React.createElement("h2", null, flash && /* @__PURE__ */ React.createElement("span", { className: "ico-flame" }, "\u26A1"), title), seeAllHref && /* @__PURE__ */ React.createElement("a", { className: "see-all", href: seeAllHref }, "Ver tudo")), produtos.length === 0 ? /* @__PURE__ */ React.createElement("p", { className: "empty-state" }, "Nenhum produto cadastrado ainda.") : /* @__PURE__ */ React.createElement("div", { className: "grid" }, produtos.map((produto) => /* @__PURE__ */ React.createElement(ProductCard, { key: produto.id, produto })))));
}

// src/components/CouponBanner.jsx
import { useEffect as useEffect7, useState as useState9 } from "react";
function formatPreco5(valor) {
  return Number(valor).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function descricaoCupom(cupom) {
  const minimo = cupom.valor_minimo_pedido ? ` em compras acima de R$ ${formatPreco5(cupom.valor_minimo_pedido)}` : "";
  const validade = ` \xB7 v\xE1lido at\xE9 ${new Date(cupom.data_validade).toLocaleDateString("pt-BR")}`;
  if (cupom.tipo === "percentual") return `${cupom.valor}% off${minimo}${validade}`;
  if (cupom.tipo === "valor_fixo") return `R$ ${formatPreco5(cupom.valor)} de desconto${minimo}${validade}`;
  return `Frete gr\xE1tis${minimo}${validade}`;
}
function CouponBanner() {
  const [cupom, setCupom] = useState9(null);
  useEffect7(() => {
    getCupomDestaque().then(setCupom).catch(() => setCupom(null));
  }, []);
  if (!cupom) return null;
  return /* @__PURE__ */ React.createElement("section", { className: "section" }, /* @__PURE__ */ React.createElement("div", { className: "wrap" }, /* @__PURE__ */ React.createElement("div", { className: "coupon-banner" }, /* @__PURE__ */ React.createElement("div", { className: "txt" }, /* @__PURE__ */ React.createElement("b", null, "Cupom ", cupom.codigo, " ativo"), /* @__PURE__ */ React.createElement("span", null, descricaoCupom(cupom))), /* @__PURE__ */ React.createElement("div", { className: "coupon-code" }, cupom.codigo))));
}

// src/components/Footer.jsx
function Footer() {
  return /* @__PURE__ */ React.createElement("footer", null, /* @__PURE__ */ React.createElement("div", { className: "wrap" }, /* @__PURE__ */ React.createElement("div", { className: "foot-brand" }, /* @__PURE__ */ React.createElement("b", { style: { fontFamily: "'Montserrat'", fontWeight: 800, color: "var(--ro-yellow)", fontSize: "15px" } }, "RADAR DE OFERTAS"), /* @__PURE__ */ React.createElement("p", { style: { fontSize: "12.5px", marginTop: "14px", maxWidth: "260px", lineHeight: 1.6 } }, "O radar que encontra as melhores ofertas da internet pra voc\xEA economizar de verdade."), /* @__PURE__ */ React.createElement("div", { className: "foot-badges" }, /* @__PURE__ */ React.createElement("span", null, "\u{1F512} Compra segura ", /* @__PURE__ */ React.createElement("img", { src: "/mercadopago-logo.png", alt: "Mercado Pago", className: "mp-logo-inline" })), /* @__PURE__ */ React.createElement("span", null, "\u{1F4B3} Pix e cart\xE3o"), /* @__PURE__ */ React.createElement("span", null, "\u{1F9FE} Boleto"), /* @__PURE__ */ React.createElement("a", { href: `https://wa.me/${EMPRESA.whatsapp}`, target: "_blank", rel: "noreferrer", style: { color: "inherit" } }, /* @__PURE__ */ React.createElement("span", null, "\u{1F4AC} WhatsApp: ", EMPRESA.whatsappExibicao)))), /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("h4", null, "Ajuda"), /* @__PURE__ */ React.createElement("ul", null, /* @__PURE__ */ React.createElement("li", null, /* @__PURE__ */ React.createElement("a", { href: "/pedidos" }, "Meus pedidos")), /* @__PURE__ */ React.createElement("li", null, /* @__PURE__ */ React.createElement("a", { href: "/trocas-devolucoes" }, "Trocas e devolu\xE7\xF5es")), /* @__PURE__ */ React.createElement("li", null, /* @__PURE__ */ React.createElement("a", { href: `https://wa.me/${EMPRESA.whatsapp}`, target: "_blank", rel: "noreferrer" }, "Fale conosco no WhatsApp")), /* @__PURE__ */ React.createElement("li", null, /* @__PURE__ */ React.createElement("a", { href: "/termos-de-uso" }, "Termos de uso")), /* @__PURE__ */ React.createElement("li", null, /* @__PURE__ */ React.createElement("a", { href: "/politica-de-privacidade" }, "Pol\xEDtica de privacidade")))), /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("h4", null, "Formas de pagamento"), /* @__PURE__ */ React.createElement("ul", null, /* @__PURE__ */ React.createElement("li", null, "Pix"), /* @__PURE__ */ React.createElement("li", null, "Cart\xE3o de cr\xE9dito e d\xE9bito"), /* @__PURE__ */ React.createElement("li", null, "Boleto")))), /* @__PURE__ */ React.createElement("div", { className: "footer-bottom" }, "\xA9 2026 Radar de Ofertas", EMPRESA.cnpj ? ` \xB7 CNPJ ${EMPRESA.cnpj}` : "", " \xB7 Todos os direitos reservados"));
}

// src/pages/Home.jsx
function Home() {
  const [categorias, setCategorias] = useState10([]);
  const [produtos, setProdutos] = useState10([]);
  useEffect8(() => {
    getCategorias().then(setCategorias).catch(() => setCategorias([]));
    getProdutos().then(setProdutos).catch(() => setProdutos([]));
  }, []);
  const ofertas = produtos.filter((p) => p.em_oferta);
  const idsOfertas = new Set(ofertas.map((p) => p.id));
  const maisBuscados = produtos.filter((p) => !idsOfertas.has(p.id));
  return /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement(Header, null), /* @__PURE__ */ React.createElement(CategoryNav, null), /* @__PURE__ */ React.createElement(Hero, { produtos: ofertas }), /* @__PURE__ */ React.createElement(TrustBar, null), /* @__PURE__ */ React.createElement(CategoryStrip, { categorias }), /* @__PURE__ */ React.createElement(ProductSection, { title: "Ofertas rel\xE2mpago", produtos: ofertas, flash: true, seeAllHref: "/ofertas-do-dia" }), /* @__PURE__ */ React.createElement(CouponBanner, null), maisBuscados.length > 0 && /* @__PURE__ */ React.createElement(ProductSection, { title: "Mais buscados da semana", produtos: maisBuscados, seeAllHref: "/mais-buscados" }), /* @__PURE__ */ React.createElement(Footer, null));
}

// src/pages/Login.jsx
import { useState as useState11 } from "react";
import { useNavigate as useNavigate5, useSearchParams } from "react-router-dom";
function LoginForm({ onSwitchTab }) {
  const navigate = useNavigate5();
  const [searchParams] = useSearchParams();
  const { recarregar } = useUser();
  const [form, setForm] = useState11({ email: "", senha: "" });
  const [erro, setErro] = useState11("");
  const [carregando, setCarregando] = useState11(false);
  const [mostrarSenha, setMostrarSenha] = useState11(false);
  async function handleSubmit(e) {
    e.preventDefault();
    setErro("");
    setCarregando(true);
    try {
      const { token } = await login(form);
      localStorage.setItem("token", token);
      recarregar();
      navigate(searchParams.get("redirect") || "/");
    } catch (err) {
      setErro(err.message);
    } finally {
      setCarregando(false);
    }
  }
  return /* @__PURE__ */ React.createElement("form", { onSubmit: handleSubmit }, /* @__PURE__ */ React.createElement("h2", null, "Bem-vindo de volta"), /* @__PURE__ */ React.createElement("p", { className: "hint" }, "Entre pra ver suas ofertas salvas e pedidos."), erro && /* @__PURE__ */ React.createElement("div", { className: "form-erro" }, erro), /* @__PURE__ */ React.createElement("div", { className: "field" }, /* @__PURE__ */ React.createElement("label", null, "E-mail"), /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "email",
      placeholder: "seuemail@exemplo.com",
      value: form.email,
      onChange: (e) => setForm({ ...form, email: e.target.value }),
      required: true
    }
  )), /* @__PURE__ */ React.createElement("div", { className: "field" }, /* @__PURE__ */ React.createElement("label", null, "Senha"), /* @__PURE__ */ React.createElement("div", { className: "password-wrap" }, /* @__PURE__ */ React.createElement(
    "input",
    {
      type: mostrarSenha ? "text" : "password",
      placeholder: "Digite sua senha",
      value: form.senha,
      onChange: (e) => setForm({ ...form, senha: e.target.value }),
      required: true
    }
  ), /* @__PURE__ */ React.createElement(
    "button",
    {
      type: "button",
      className: "toggle-senha",
      onClick: () => setMostrarSenha((v) => !v),
      "aria-label": mostrarSenha ? "Ocultar senha" : "Mostrar senha"
    },
    mostrarSenha ? "\u{1F648}" : "\u{1F441}\uFE0F"
  ))), /* @__PURE__ */ React.createElement("div", { className: "row-between" }, /* @__PURE__ */ React.createElement("label", { className: "checkbox" }, /* @__PURE__ */ React.createElement("input", { type: "checkbox" }), " Manter conectado"), /* @__PURE__ */ React.createElement("a", { className: "link-yellow", href: "#" }, "Esqueci minha senha")), /* @__PURE__ */ React.createElement("button", { type: "submit", className: "btn-submit", disabled: carregando }, carregando ? "Entrando..." : "Entrar"), /* @__PURE__ */ React.createElement("p", { className: "switch-line" }, "N\xE3o tem conta?", " ", /* @__PURE__ */ React.createElement("button", { type: "button", className: "link-yellow", onClick: onSwitchTab }, "Criar agora")));
}
function SignupForm({ onSwitchTab }) {
  const navigate = useNavigate5();
  const [searchParams] = useSearchParams();
  const { recarregar } = useUser();
  const [form, setForm] = useState11({ nome: "", email: "", telefone: "", cpf: "", senha: "", confirmarSenha: "" });
  const [erro, setErro] = useState11("");
  const [carregando, setCarregando] = useState11(false);
  const [mostrarSenha, setMostrarSenha] = useState11(false);
  const [mostrarConfirmarSenha, setMostrarConfirmarSenha] = useState11(false);
  async function handleSubmit(e) {
    e.preventDefault();
    setErro("");
    if (form.senha !== form.confirmarSenha) {
      setErro("As senhas n\xE3o coincidem.");
      return;
    }
    setCarregando(true);
    try {
      const { token } = await registrar(form);
      localStorage.setItem("token", token);
      recarregar();
      navigate(searchParams.get("redirect") || "/");
    } catch (err) {
      setErro(err.message);
    } finally {
      setCarregando(false);
    }
  }
  return /* @__PURE__ */ React.createElement("form", { onSubmit: handleSubmit }, /* @__PURE__ */ React.createElement("h2", null, "Crie sua conta"), /* @__PURE__ */ React.createElement("p", { className: "hint" }, "Leva menos de 1 minuto."), erro && /* @__PURE__ */ React.createElement("div", { className: "form-erro" }, erro), /* @__PURE__ */ React.createElement("div", { className: "field" }, /* @__PURE__ */ React.createElement("label", null, "Nome completo"), /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "text",
      placeholder: "Como podemos te chamar",
      value: form.nome,
      onChange: (e) => setForm({ ...form, nome: e.target.value }),
      required: true
    }
  )), /* @__PURE__ */ React.createElement("div", { className: "field" }, /* @__PURE__ */ React.createElement("label", null, "E-mail"), /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "email",
      placeholder: "seuemail@exemplo.com",
      value: form.email,
      onChange: (e) => setForm({ ...form, email: e.target.value }),
      required: true
    }
  )), /* @__PURE__ */ React.createElement("div", { className: "field" }, /* @__PURE__ */ React.createElement("label", null, "Celular"), /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "tel",
      placeholder: "(00) 00000-0000",
      value: form.telefone,
      onChange: (e) => setForm({ ...form, telefone: e.target.value })
    }
  )), /* @__PURE__ */ React.createElement("div", { className: "field" }, /* @__PURE__ */ React.createElement("label", null, "CPF (opcional)"), /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "text",
      placeholder: "000.000.000-00",
      value: form.cpf,
      onChange: (e) => setForm({ ...form, cpf: e.target.value })
    }
  )), /* @__PURE__ */ React.createElement("div", { className: "field-row" }, /* @__PURE__ */ React.createElement("div", { className: "field" }, /* @__PURE__ */ React.createElement("label", null, "Senha"), /* @__PURE__ */ React.createElement("div", { className: "password-wrap" }, /* @__PURE__ */ React.createElement(
    "input",
    {
      type: mostrarSenha ? "text" : "password",
      placeholder: "Crie uma senha",
      value: form.senha,
      onChange: (e) => setForm({ ...form, senha: e.target.value }),
      required: true
    }
  ), /* @__PURE__ */ React.createElement(
    "button",
    {
      type: "button",
      className: "toggle-senha",
      onClick: () => setMostrarSenha((v) => !v),
      "aria-label": mostrarSenha ? "Ocultar senha" : "Mostrar senha"
    },
    mostrarSenha ? "\u{1F648}" : "\u{1F441}\uFE0F"
  ))), /* @__PURE__ */ React.createElement("div", { className: "field" }, /* @__PURE__ */ React.createElement("label", null, "Confirmar senha"), /* @__PURE__ */ React.createElement("div", { className: "password-wrap" }, /* @__PURE__ */ React.createElement(
    "input",
    {
      type: mostrarConfirmarSenha ? "text" : "password",
      placeholder: "Repita a senha",
      value: form.confirmarSenha,
      onChange: (e) => setForm({ ...form, confirmarSenha: e.target.value }),
      required: true
    }
  ), /* @__PURE__ */ React.createElement(
    "button",
    {
      type: "button",
      className: "toggle-senha",
      onClick: () => setMostrarConfirmarSenha((v) => !v),
      "aria-label": mostrarConfirmarSenha ? "Ocultar senha" : "Mostrar senha"
    },
    mostrarConfirmarSenha ? "\u{1F648}" : "\u{1F441}\uFE0F"
  )))), /* @__PURE__ */ React.createElement("label", { className: "terms-check" }, /* @__PURE__ */ React.createElement("input", { type: "checkbox", required: true }), /* @__PURE__ */ React.createElement("span", null, "Aceito os ", /* @__PURE__ */ React.createElement("a", { className: "link-yellow", href: "/termos-de-uso", target: "_blank" }, "termos de uso"), " e a", " ", /* @__PURE__ */ React.createElement("a", { className: "link-yellow", href: "/politica-de-privacidade", target: "_blank" }, "pol\xEDtica de privacidade"), " do Radar de Ofertas.")), /* @__PURE__ */ React.createElement("button", { type: "submit", className: "btn-submit", disabled: carregando }, carregando ? "Criando conta..." : "Criar conta"), /* @__PURE__ */ React.createElement("p", { className: "switch-line" }, "J\xE1 tem conta?", " ", /* @__PURE__ */ React.createElement("button", { type: "button", className: "link-yellow", onClick: onSwitchTab }, "Entrar")));
}
function Login() {
  const [tab, setTab] = useState11("login");
  return /* @__PURE__ */ React.createElement("div", { className: "screen" }, /* @__PURE__ */ React.createElement("a", { className: "logo-top-center", href: "/" }, /* @__PURE__ */ React.createElement("img", { src: "/logo.svg", alt: "Radar de Ofertas" })), /* @__PURE__ */ React.createElement("div", { className: "brand-panel" }, /* @__PURE__ */ React.createElement(RadarBox, null), /* @__PURE__ */ React.createElement("h1", null, "Entre e receba ", /* @__PURE__ */ React.createElement("span", null, "ofertas"), " antes de todo mundo"), /* @__PURE__ */ React.createElement("p", null, "Sua conta salva favoritos, acompanha pedidos e libera cupons exclusivos assim que o radar detecta um pre\xE7o bom."), /* @__PURE__ */ React.createElement("div", { className: "brand-foot" }, /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("span", { className: "dot" }), "Compra segura"), /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("span", { className: "dot" }), "Pix e cart\xE3o"), /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("span", { className: "dot" }), "Cupons exclusivos"))), /* @__PURE__ */ React.createElement("div", { className: "form-panel" }, /* @__PURE__ */ React.createElement("div", { className: "form-card" }, /* @__PURE__ */ React.createElement("div", { className: "tabs" }, /* @__PURE__ */ React.createElement("button", { className: tab === "login" ? "active" : "", onClick: () => setTab("login") }, "Entrar"), /* @__PURE__ */ React.createElement("button", { className: tab === "signup" ? "active" : "", onClick: () => setTab("signup") }, "Criar conta")), tab === "login" ? /* @__PURE__ */ React.createElement(LoginForm, { onSwitchTab: () => setTab("signup") }) : /* @__PURE__ */ React.createElement(SignupForm, { onSwitchTab: () => setTab("login") }))));
}

// src/pages/ConfirmarEmail.jsx
import { useEffect as useEffect9, useState as useState12 } from "react";
import { useSearchParams as useSearchParams2, Link as Link3 } from "react-router-dom";
function ConfirmarEmail() {
  const [searchParams] = useSearchParams2();
  const [status, setStatus] = useState12("carregando");
  const [erro, setErro] = useState12("");
  useEffect9(() => {
    const token = searchParams.get("token");
    if (!token) {
      setStatus("erro");
      setErro("Link de confirma\xE7\xE3o inv\xE1lido.");
      return;
    }
    confirmarEmail(token).then(() => setStatus("sucesso")).catch((err) => {
      setStatus("erro");
      setErro(err.message || "N\xE3o foi poss\xEDvel confirmar seu e-mail.");
    });
  }, [searchParams]);
  return /* @__PURE__ */ React.createElement(
    "div",
    {
      style: {
        maxWidth: 420,
        margin: "80px auto",
        padding: "32px 28px",
        textAlign: "center",
        border: "1px solid #e3e8f0",
        borderRadius: 16
      }
    },
    status === "carregando" && /* @__PURE__ */ React.createElement("p", null, "Confirmando seu e-mail..."),
    status === "sucesso" && /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("h2", null, "E-mail confirmado!"), /* @__PURE__ */ React.createElement("p", null, "Sua conta foi validada com sucesso."), /* @__PURE__ */ React.createElement(Link3, { to: "/" }, "Voltar para a loja")),
    status === "erro" && /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("h2", null, "N\xE3o foi poss\xEDvel confirmar"), /* @__PURE__ */ React.createElement("p", null, erro), /* @__PURE__ */ React.createElement(Link3, { to: "/" }, "Voltar para a loja"))
  );
}

// src/pages/ProductPage.jsx
import { useEffect as useEffect10, useState as useState13 } from "react";
import { useParams, useNavigate as useNavigate6, Link as Link4 } from "react-router-dom";
function formatPreco6(valor) {
  return Number(valor).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function formatPercentual3(valor) {
  const arredondado = Math.round(valor * 100) / 100;
  return String(arredondado).replace(".", ",");
}
function melhorDesconto2(descontos, quantidade) {
  if (!descontos || descontos.length === 0) return 0;
  const aplicaveis = descontos.filter((d) => quantidade >= Number(d.quantidade_minima));
  if (aplicaveis.length === 0) return 0;
  return Math.max(...aplicaveis.map((d) => Number(d.desconto_percentual)));
}
function proximaFaixa(descontos, quantidade) {
  if (!descontos || descontos.length === 0) return null;
  const futuras = descontos.filter((d) => Number(d.quantidade_minima) > quantidade).sort((a, b) => a.quantidade_minima - b.quantidade_minima);
  return futuras[0] || null;
}
var ROTULO_TIER = {
  unidade: "unidade",
  conjunto: "conjunto",
  caixa_fechada: "caixa"
};
function ProductPage() {
  const { id } = useParams();
  const navigate = useNavigate6();
  const { addItem } = useCart();
  const { usuario } = useUser();
  const { showToast } = useToast();
  const [produto, setProduto] = useState13(null);
  const [naoEncontrado, setNaoEncontrado] = useState13(false);
  const [relacionados, setRelacionados] = useState13([]);
  const [avaliacoes, setAvaliacoes] = useState13([]);
  const [quantidade, setQuantidade] = useState13(1);
  const [tipoVenda, setTipoVenda] = useState13("unidade");
  const [tab, setTab] = useState13("desc");
  const [imagemAtiva, setImagemAtiva] = useState13(0);
  const [favoritado, setFavoritado] = useState13(false);
  const [cepFrete, setCepFrete] = useState13(() => getUltimoCep());
  const [calculandoFrete, setCalculandoFrete] = useState13(false);
  const [resultadoFrete, setResultadoFrete] = useState13(null);
  const [erroFrete, setErroFrete] = useState13("");
  useEffect10(() => {
    setProduto(null);
    setNaoEncontrado(false);
    setQuantidade(1);
    setImagemAtiva(0);
    setTab("desc");
    setFavoritado(false);
    getProduto(id).then((data) => {
      setProduto(data);
      setTipoVenda(modoVendaPadrao(data));
      getProdutos({ categoria_id: data.categoria_id, excluir_id: data.id }).then(setRelacionados);
      registrarEvento("view_produto", { produtoId: data.id });
    }).catch(() => setNaoEncontrado(true));
    getAvaliacoes(id).then(setAvaliacoes).catch(() => setAvaliacoes([]));
    if (usuario) {
      verificarFavorito(id).then((res) => setFavoritado(res.favoritado)).catch(() => setFavoritado(false));
    }
  }, [id, usuario]);
  async function alternarFavorito() {
    if (!usuario) {
      navigate(`/login?redirect=/produto/${id}`);
      return;
    }
    if (favoritado) {
      setFavoritado(false);
      await removerFavorito(id);
      showToast("Removido dos favoritos");
    } else {
      setFavoritado(true);
      await adicionarFavorito(id);
      showToast("Adicionado aos favoritos \u2665");
    }
  }
  function comprarAgora() {
    addItem(produto, quantidade, tipoVenda);
    navigate(usuario ? "/checkout/endereco" : "/checkout/dados");
  }
  function adicionarAoCarrinho() {
    addItem(produto, quantidade, tipoVenda);
    showToast(`${produto.nome} adicionado ao carrinho`);
  }
  async function compartilharProduto() {
    const url = `${window.location.origin}/produto/${produto.id}`;
    const texto = `Olha essa promo no radar: ${nomeExibido} \u{1F525}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: nomeExibido, text: texto, url });
      } catch (err) {
      }
      return;
    }
    window.open(`https://wa.me/?text=${encodeURIComponent(`${texto} ${url}`)}`, "_blank", "noopener");
  }
  function selecionarTier(tier) {
    setTipoVenda(tier);
    setQuantidade(1);
    setImagemAtiva(0);
  }
  async function calcularFreteProduto() {
    const cepLimpo = cepFrete.replace(/\D/g, "");
    if (cepLimpo.length !== 8) {
      setErroFrete("Digite um CEP v\xE1lido (8 d\xEDgitos).");
      setResultadoFrete(null);
      return;
    }
    setCalculandoFrete(true);
    setErroFrete("");
    try {
      const resp = await calcularFrete([{ produtoId: produto.id, quantidade, tipoVenda }], cepLimpo);
      setResultadoFrete(resp);
      salvarUltimoCep(cepLimpo);
      registrarEvento("calculou_frete", { produtoId: produto.id });
    } catch (err) {
      setErroFrete(err.message || "N\xE3o foi poss\xEDvel calcular o frete agora.");
      setResultadoFrete(null);
    } finally {
      setCalculandoFrete(false);
    }
  }
  useEffect10(() => {
    if (resultadoFrete) {
      calcularFreteProduto();
    }
  }, [quantidade, tipoVenda]);
  if (naoEncontrado) {
    return /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement(Header, null), /* @__PURE__ */ React.createElement(CategoryNav, null), /* @__PURE__ */ React.createElement("section", { className: "section" }, /* @__PURE__ */ React.createElement("div", { className: "wrap" }, /* @__PURE__ */ React.createElement("div", { className: "empty-state-box" }, /* @__PURE__ */ React.createElement("span", { className: "empty-state-icon" }, "\u{1F6D2}"), /* @__PURE__ */ React.createElement("h3", null, "Produto n\xE3o encontrado"), /* @__PURE__ */ React.createElement("p", null, "Esse produto pode ter sido removido ou o link est\xE1 incorreto."), /* @__PURE__ */ React.createElement(Link4, { className: "btn btn-yellow", to: "/" }, "Voltar para a home")))), /* @__PURE__ */ React.createElement(Footer, null));
  }
  if (!produto) {
    return /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement(Header, null), /* @__PURE__ */ React.createElement(CategoryNav, null), /* @__PURE__ */ React.createElement("section", { className: "product-section" }, /* @__PURE__ */ React.createElement("div", { className: "wrap product-grid" }, /* @__PURE__ */ React.createElement("div", { className: "skeleton-block", style: { aspectRatio: "1/1", borderRadius: 14 } }), /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("div", { className: "skeleton-line", style: { width: "40%", height: 12 } }), /* @__PURE__ */ React.createElement("div", { className: "skeleton-line", style: { width: "80%", height: 24, marginTop: 12 } }), /* @__PURE__ */ React.createElement("div", { className: "skeleton-line", style: { width: "55%", height: 36, marginTop: 20 } }), /* @__PURE__ */ React.createElement("div", { className: "skeleton-line", style: { width: "100%", height: 50, marginTop: 24 } })))));
  }
  const modoEfetivo = modoVendaEfetivo(produto, tipoVenda);
  const multiplicador = multiplicadorCaixa(produto, modoEfetivo);
  const precoUnitFinal = precoUnitarioBase(produto, modoEfetivo);
  const precoFinal2 = precoUnitFinal * multiplicador;
  const precoOriginalFinal = Number(produto.preco_original) * multiplicador;
  const precoFinalCents = Math.round(precoFinal2 * 100) / 100;
  const precoOriginalCents = Math.round(precoOriginalFinal * 100) / 100;
  const temDesconto = precoFinalCents < precoOriginalCents;
  const percentual = temDesconto ? (1 - precoFinalCents / precoOriginalCents) * 100 : 0;
  const descontoTierPercentual = descontoPercentualModo(produto, modoEfetivo);
  const mediaNota = avaliacoes.length ? avaliacoes.reduce((soma, av) => soma + av.nota, 0) / avaliacoes.length : 0;
  const unidadeVenda = ROTULO_TIER[modoEfetivo] || "unidade";
  const quantidadeEquivalenteDesconto = quantidadeParaDesconto(produto, quantidade);
  const descontosAplicaveis = modoEfetivo === "caixa_fechada" ? produto.descontos : null;
  const descontoQtd = melhorDesconto2(descontosAplicaveis, quantidadeEquivalenteDesconto);
  const precoComDesconto = precoFinal2 * (1 - descontoQtd / 100);
  const precoUnitario = precoComDesconto / multiplicador;
  const precoComDescontoCents = Math.round(precoComDesconto * 100) / 100;
  const temDescontoTotal = temDesconto || descontoQtd > 0;
  const percentualTotal = temDescontoTotal && precoOriginalCents > 0 ? (1 - precoComDescontoCents / precoOriginalCents) * 100 : 0;
  const proxima = proximaFaixa(descontosAplicaveis, quantidadeEquivalenteDesconto);
  const fotosAtivas = fotosParaTipo(produto.imagens, tipoImagemParaModo(modoEfetivo));
  const nomeExibido = nomeExibidoProduto(produto, modoEfetivo);
  const tiersDisponiveis = [
    produto.vende_unidade && { key: "unidade", label: "Unidade avulsa", desconto: 0 },
    produto.vende_conjunto && {
      key: "conjunto",
      label: `Conjunto (${produto.quantidade_conjunto || 0} un.)`,
      desconto: Number(produto.desconto_conjunto_percentual) || 0
    },
    produto.vende_caixa && {
      key: "caixa_fechada",
      label: `Caixa fechada (${produto.unidades_por_caixa || 0} un.)`,
      desconto: Number(produto.desconto_caixa_percentual) || 0
    }
  ].filter(Boolean);
  return /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement(Header, null), /* @__PURE__ */ React.createElement(CategoryNav, null), /* @__PURE__ */ React.createElement("div", { className: "wrap" }, /* @__PURE__ */ React.createElement("button", { type: "button", className: "mobile-back-btn", onClick: () => navigate(-1), "aria-label": "Voltar" }, /* @__PURE__ */ React.createElement("svg", { viewBox: "0 0 24 24", fill: "none", width: "18", height: "18" }, /* @__PURE__ */ React.createElement("path", { d: "M15 6l-6 6 6 6", stroke: "currentColor", strokeWidth: "2.2", strokeLinecap: "round", strokeLinejoin: "round" })), "Voltar")), /* @__PURE__ */ React.createElement("div", { className: "wrap breadcrumb" }, /* @__PURE__ */ React.createElement(Link4, { to: "/" }, "In\xEDcio"), /* @__PURE__ */ React.createElement("span", { className: "sep" }, "/"), /* @__PURE__ */ React.createElement("span", null, produto.categoria_nome), /* @__PURE__ */ React.createElement("span", { className: "sep" }, "/"), /* @__PURE__ */ React.createElement("span", { className: "current" }, produto.nome)), /* @__PURE__ */ React.createElement("section", { className: "product-section" }, /* @__PURE__ */ React.createElement("div", { className: "wrap product-grid" }, /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("div", { className: "gallery-main" }, temDesconto && /* @__PURE__ */ React.createElement("span", { className: "discount-flag" }, "-", formatPercentual3(percentual), "% OFF"), fotosAtivas.length > 0 ? /* @__PURE__ */ React.createElement("img", { src: fotosAtivas[imagemAtiva]?.url, alt: nomeExibido }) : "\u{1F6D2}"), fotosAtivas.length > 1 && /* @__PURE__ */ React.createElement("div", { className: "gallery-thumbs" }, fotosAtivas.map((imagem, i) => /* @__PURE__ */ React.createElement(
    "div",
    {
      key: imagem.id,
      className: `thumb${i === imagemAtiva ? " active" : ""}`,
      onClick: () => setImagemAtiva(i)
    },
    /* @__PURE__ */ React.createElement("img", { src: imagem.url, alt: "" })
  )))), /* @__PURE__ */ React.createElement("div", { className: "product-info" }, /* @__PURE__ */ React.createElement("div", { className: "eyebrow" }, produto.categoria_nome), /* @__PURE__ */ React.createElement("h1", null, nomeExibido), avaliacoes.length > 0 && /* @__PURE__ */ React.createElement("div", { className: "rating-row" }, /* @__PURE__ */ React.createElement("span", { className: "stars" }, "\u2605".repeat(Math.round(mediaNota)), "\u2606".repeat(5 - Math.round(mediaNota))), /* @__PURE__ */ React.createElement("span", null, mediaNota.toFixed(1)), /* @__PURE__ */ React.createElement("a", { href: "#avaliacoes", onClick: () => setTab("aval") }, avaliacoes.length, " avalia\xE7\xF5es")), tiersDisponiveis.length > 1 && /* @__PURE__ */ React.createElement("div", { className: "venda-modo-toggle" }, tiersDisponiveis.map((t) => /* @__PURE__ */ React.createElement(
    "button",
    {
      key: t.key,
      type: "button",
      className: `venda-modo-btn${tipoVenda === t.key ? " active" : ""}`,
      onClick: () => selecionarTier(t.key)
    },
    t.label,
    t.desconto > 0 && /* @__PURE__ */ React.createElement("span", { style: { marginLeft: "6px", color: tipoVenda === t.key ? "inherit" : "var(--ro-green)" } }, "-", formatPercentual3(t.desconto), "%")
  ))), /* @__PURE__ */ React.createElement("div", { className: "price-block" }, descontoTierPercentual > 0 && (modoEfetivo === "conjunto" || modoEfetivo === "caixa_fechada") && /* @__PURE__ */ React.createElement(
    "div",
    {
      style: {
        display: "inline-flex",
        alignItems: "center",
        gap: "8px",
        background: "rgba(22,163,74,0.12)",
        border: "1px solid var(--ro-green)",
        color: "#0F7A38",
        fontSize: "12.5px",
        padding: "8px 14px",
        borderRadius: "20px",
        fontWeight: 700,
        marginBottom: "12px"
      }
    },
    "\u{1F525} ",
    formatPercentual3(descontoTierPercentual),
    "% OFF comprando em ",
    unidadeVenda === "caixa" ? "caixa fechada" : unidadeVenda
  ), (temDesconto || descontoQtd > 0) && /* @__PURE__ */ React.createElement("div", { className: "price-old" }, "R$ ", formatPreco6(precoOriginalFinal * quantidade)), /* @__PURE__ */ React.createElement("div", { className: "price-new" }, "R$ ", formatPreco6(precoComDesconto * quantidade), /* @__PURE__ */ React.createElement("span", { className: "pix-label" }, "no PIX"), temDescontoTotal && /* @__PURE__ */ React.createElement("span", { className: "off" }, "-", formatPercentual3(percentualTotal), "%")), /* @__PURE__ */ React.createElement("div", { className: "price-cartao" }, "R$ ", formatPreco6(precoComTaxaCartao(precoComDesconto * quantidade)), " em ", PARCELAS_PADRAO_CARTAO, "x no cart\xE3o"), multiplicador > 1 && /* @__PURE__ */ React.createElement("div", { className: "pix-note" }, "\u{1F4E6} ", modoEfetivo === "conjunto" ? "Conjunto" : "Caixa", " com ", multiplicador, " unidades \u2014 R$ ", formatPreco6(precoUnitario), " a unidade"), quantidade > 1 && /* @__PURE__ */ React.createElement("div", { className: "installments" }, "R$ ", formatPreco6(precoComDesconto), " cada ", unidadeVenda), descontoQtd > 0 && /* @__PURE__ */ React.createElement("div", { className: "pix-note", style: { color: "var(--ro-green)" } }, "\u{1F389} Voc\xEA est\xE1 economizando ", descontoQtd, "% comprando ", quantidade, " ", unidadeVenda, "s")), /* @__PURE__ */ React.createElement("div", { className: "qty-row" }, /* @__PURE__ */ React.createElement("div", { className: "qty-stepper" }, /* @__PURE__ */ React.createElement("button", { onClick: () => setQuantidade((q) => Math.max(1, q - 1)) }, "\u2013"), /* @__PURE__ */ React.createElement("span", null, quantidade), /* @__PURE__ */ React.createElement("button", { onClick: () => setQuantidade((q) => Math.min(produto.estoque_atual, q + 1)) }, "+")), produto.estoque_atual <= 20 && /* @__PURE__ */ React.createElement("span", { className: "stock-note" }, "\xDAltimas ", produto.estoque_atual, " ", unidadeVenda, "s")), proxima && /* @__PURE__ */ React.createElement(
    "div",
    {
      style: {
        display: "inline-flex",
        alignItems: "center",
        gap: "8px",
        background: "rgba(255,122,0,0.12)",
        border: "1px solid var(--ro-yellow)",
        color: "#B35900",
        fontSize: "12.5px",
        padding: "8px 14px",
        borderRadius: "20px",
        fontWeight: 700,
        marginBottom: "16px"
      }
    },
    "\u{1F3AF} Compre mais ",
    Number(proxima.quantidade_minima) - quantidade,
    " ",
    unidadeVenda,
    "(s) e ganhe ",
    Number(proxima.desconto_percentual),
    "% de desconto!"
  ), descontosAplicaveis && descontosAplicaveis.length > 0 && /* @__PURE__ */ React.createElement("div", { className: "trust-badges", style: { marginBottom: "16px" } }, /* @__PURE__ */ React.createElement("div", { style: { fontWeight: 700, marginBottom: "4px" } }, "\u{1F4B0} Compre mais e economize"), descontosAplicaveis.map((d) => /* @__PURE__ */ React.createElement(
    "div",
    {
      key: d.id,
      style: descontoQtd === Number(d.desconto_percentual) ? { color: "var(--ro-green)", fontWeight: 700 } : void 0
    },
    "A partir de ",
    d.quantidade_minima,
    " ",
    unidadeVenda,
    "s: ",
    /* @__PURE__ */ React.createElement("b", null, Number(d.desconto_percentual), "% off")
  ))), /* @__PURE__ */ React.createElement("div", { className: "pix-note", style: { marginBottom: "10px" } }, "\u{1F69A} Despachado em at\xE9 1-2 dias \xFAteis ap\xF3s a confirma\xE7\xE3o do pedido"), /* @__PURE__ */ React.createElement("div", { style: { marginBottom: "16px" } }, /* @__PURE__ */ React.createElement("div", { style: { display: "flex", gap: "8px", flexWrap: "wrap" } }, /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "text",
      placeholder: "Seu CEP",
      value: cepFrete,
      onChange: (e) => setCepFrete(e.target.value),
      maxLength: 9,
      style: {
        flex: "1 1 140px",
        padding: "10px 12px",
        borderRadius: "8px",
        border: "1px solid #D8DEE9",
        fontSize: "13px"
      }
    }
  ), /* @__PURE__ */ React.createElement(
    "button",
    {
      type: "button",
      className: "btn-secondary",
      onClick: calcularFreteProduto,
      disabled: calculandoFrete,
      style: { padding: "10px 16px" }
    },
    calculandoFrete ? "Calculando..." : "Calcular frete"
  )), erroFrete && /* @__PURE__ */ React.createElement("p", { style: { color: "#C0392B", fontSize: "12.5px", marginTop: "6px" } }, erroFrete), resultadoFrete && /* @__PURE__ */ React.createElement("div", { style: { marginTop: "8px" } }, resultadoFrete.opcoes.map((op) => /* @__PURE__ */ React.createElement("div", { key: op.id, className: "pix-note", style: { fontSize: "12.5px" } }, "\u{1F4E6} ", op.transportadora, ": R$ ", formatPreco6(op.valor), " \u2014 at\xE9 ", op.prazo, " dia(s) \xFAtil(eis)")))), /* @__PURE__ */ React.createElement("div", { className: "action-row" }, /* @__PURE__ */ React.createElement("button", { className: "btn-secondary", onClick: adicionarAoCarrinho }, "Adicionar ao carrinho"), /* @__PURE__ */ React.createElement("button", { className: "btn-primary", onClick: comprarAgora }, "Comprar agora"), /* @__PURE__ */ React.createElement(
    "button",
    {
      className: `btn-fav${favoritado ? " active" : ""}`,
      "aria-label": "Favoritar",
      onClick: alternarFavorito
    },
    favoritado ? "\u2665" : "\u2661"
  ), /* @__PURE__ */ React.createElement("button", { className: "btn-share", "aria-label": "Compartilhar", onClick: compartilharProduto }, /* @__PURE__ */ React.createElement("svg", { viewBox: "0 0 24 24", fill: "none", width: "20", height: "20" }, /* @__PURE__ */ React.createElement("circle", { cx: "18", cy: "5", r: "2.6", stroke: "currentColor", strokeWidth: "1.8" }), /* @__PURE__ */ React.createElement("circle", { cx: "6", cy: "12", r: "2.6", stroke: "currentColor", strokeWidth: "1.8" }), /* @__PURE__ */ React.createElement("circle", { cx: "18", cy: "19", r: "2.6", stroke: "currentColor", strokeWidth: "1.8" }), /* @__PURE__ */ React.createElement("path", { d: "M8.3 10.7 15.7 6.3M8.3 13.3l7.4 4.4", stroke: "currentColor", strokeWidth: "1.8", strokeLinecap: "round" })))), /* @__PURE__ */ React.createElement("div", { className: "trust-badges" }, produto.frete_gratis_ativo && /* @__PURE__ */ React.createElement("div", null, "\u{1F69A} Frete gr\xE1tis acima de R$ ", formatPreco6(produto.frete_gratis_valor_minimo)), /* @__PURE__ */ React.createElement("div", null, "\u{1F512} Compra 100% segura ", /* @__PURE__ */ React.createElement("img", { src: "/mercadopago-logo.png", alt: "Mercado Pago", className: "mp-logo-inline" })), /* @__PURE__ */ React.createElement("div", null, "\u{1F4C5} Arrependimento em at\xE9 7 dias (Art. 49, CDC)"), produto.devolucao_gratis_ativo && /* @__PURE__ */ React.createElement("div", null, "\u21A9\uFE0F Devolu\xE7\xE3o gr\xE1tis em ", produto.devolucao_gratis_dias, " dias"), produto.garantia_ativo && /* @__PURE__ */ React.createElement("div", null, "\u2705 Garantia: ", produto.garantia_descricao || `${produto.garantia_dias} dias`), /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("a", { href: `https://wa.me/${EMPRESA.whatsapp}`, target: "_blank", rel: "noreferrer", style: { color: "inherit" } }, "\u{1F4AC} D\xFAvidas? Fale conosco no WhatsApp"))), /* @__PURE__ */ React.createElement("p", { style: { fontSize: "11.5px", color: "#8A93A6", marginTop: "10px" } }, "Voc\xEA pode desistir da compra em at\xE9 7 dias ap\xF3s o recebimento, sem justificativa.", " ", /* @__PURE__ */ React.createElement(Link4, { to: "/termos-de-uso", target: "_blank" }, "Saiba mais"), "."))), /* @__PURE__ */ React.createElement("div", { className: "wrap tabs-section", id: "avaliacoes" }, /* @__PURE__ */ React.createElement("div", { className: "tabs-nav" }, /* @__PURE__ */ React.createElement("button", { className: tab === "desc" ? "active" : "", onClick: () => setTab("desc") }, "Descri\xE7\xE3o"), /* @__PURE__ */ React.createElement("button", { className: tab === "aval" ? "active" : "", onClick: () => setTab("aval") }, "Avalia\xE7\xF5es (", avaliacoes.length, ")")), /* @__PURE__ */ React.createElement("div", { className: `tab-panel${tab === "desc" ? " active" : ""}` }, /* @__PURE__ */ React.createElement("p", null, produto.descricao || "Sem descri\xE7\xE3o cadastrada ainda.")), /* @__PURE__ */ React.createElement("div", { className: `tab-panel${tab === "aval" ? " active" : ""}` }, avaliacoes.length === 0 ? /* @__PURE__ */ React.createElement("p", null, "Nenhuma avalia\xE7\xE3o ainda.") : avaliacoes.map((av) => /* @__PURE__ */ React.createElement("div", { className: "review", key: av.id }, /* @__PURE__ */ React.createElement("div", { className: "who" }, av.usuario_nome, " ", /* @__PURE__ */ React.createElement("span", { className: "stars" }, "\u2605".repeat(av.nota), "\u2606".repeat(5 - av.nota))), /* @__PURE__ */ React.createElement("p", null, av.comentario)))))), relacionados.length > 0 && /* @__PURE__ */ React.createElement(ProductSection, { title: "Quem viu este tamb\xE9m comprou", produtos: relacionados }), /* @__PURE__ */ React.createElement(Footer, null));
}

// src/pages/Categoria.jsx
import { useEffect as useEffect11, useState as useState14 } from "react";
import { useParams as useParams2 } from "react-router-dom";

// src/components/ProductGridSection.jsx
function ProductGridSection({
  titulo,
  subtitulo,
  breadcrumbLabel,
  carregando,
  produtos,
  textoVazio = "Nenhum produto encontrado."
}) {
  return /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement(Header, null), /* @__PURE__ */ React.createElement(CategoryNav, null), breadcrumbLabel && /* @__PURE__ */ React.createElement("div", { className: "wrap breadcrumb" }, /* @__PURE__ */ React.createElement("a", { href: "/" }, "In\xEDcio"), /* @__PURE__ */ React.createElement("span", { className: "sep" }, "/"), /* @__PURE__ */ React.createElement("span", { className: "current" }, breadcrumbLabel)), /* @__PURE__ */ React.createElement("section", { className: "section" }, /* @__PURE__ */ React.createElement("div", { className: "wrap" }, /* @__PURE__ */ React.createElement("h1", { className: "page-title" }, titulo), subtitulo && /* @__PURE__ */ React.createElement("p", { className: "page-subtitle" }, subtitulo), carregando ? /* @__PURE__ */ React.createElement("div", { className: "grid" }, Array.from({ length: 5 }).map((_, i) => /* @__PURE__ */ React.createElement("div", { className: "card card-skeleton", key: i }, /* @__PURE__ */ React.createElement("div", { className: "thumb skeleton-block" }), /* @__PURE__ */ React.createElement("div", { className: "body" }, /* @__PURE__ */ React.createElement("div", { className: "skeleton-line", style: { width: "90%" } }), /* @__PURE__ */ React.createElement("div", { className: "skeleton-line", style: { width: "50%" } }))))) : produtos.length === 0 ? /* @__PURE__ */ React.createElement("div", { className: "empty-state-box" }, /* @__PURE__ */ React.createElement("span", { className: "empty-state-icon" }, "\u{1F50D}"), /* @__PURE__ */ React.createElement("h3", null, "Nada por aqui ainda"), /* @__PURE__ */ React.createElement("p", null, textoVazio), /* @__PURE__ */ React.createElement("a", { className: "btn btn-yellow", href: "/" }, "Voltar para a home")) : /* @__PURE__ */ React.createElement("div", { className: "grid" }, produtos.map((produto) => /* @__PURE__ */ React.createElement(ProductCard, { key: produto.id, produto }))))), /* @__PURE__ */ React.createElement(Footer, null));
}

// src/pages/Categoria.jsx
function Categoria() {
  const { id } = useParams2();
  const [categoria, setCategoria] = useState14(null);
  const [produtos, setProdutos] = useState14([]);
  const [carregando, setCarregando] = useState14(true);
  useEffect11(() => {
    setCarregando(true);
    getCategorias().then((categorias) => setCategoria(categorias.find((c) => c.id === id) || null)).catch(() => setCategoria(null));
    getProdutos({ categoria_id: id }).then(setProdutos).catch(() => setProdutos([])).finally(() => setCarregando(false));
  }, [id]);
  return /* @__PURE__ */ React.createElement(
    ProductGridSection,
    {
      titulo: categoria ? categoria.nome : "Categoria",
      breadcrumbLabel: categoria ? categoria.nome : "Categoria",
      carregando,
      produtos,
      textoVazio: "Ainda n\xE3o temos produtos cadastrados nessa categoria. Volte em breve \u2014 o radar est\xE1 sempre procurando novas ofertas."
    }
  );
}

// src/pages/OfertasDoDia.jsx
import { useEffect as useEffect12, useState as useState15 } from "react";
function OfertasDoDia() {
  const [produtos, setProdutos] = useState15([]);
  const [carregando, setCarregando] = useState15(true);
  useEffect12(() => {
    getProdutos().then((todos) => setProdutos(todos.filter((p) => p.em_oferta))).catch(() => setProdutos([])).finally(() => setCarregando(false));
  }, []);
  return /* @__PURE__ */ React.createElement(
    ProductGridSection,
    {
      titulo: "\u26A1 Ofertas do dia",
      subtitulo: "Os melhores descontos que o radar encontrou hoje.",
      breadcrumbLabel: "Ofertas do dia",
      carregando,
      produtos,
      textoVazio: "Nenhuma oferta ativa no momento. O radar est\xE1 vasculhando o mercado \u2014 volte mais tarde."
    }
  );
}

// src/pages/MaisBuscados.jsx
import { useEffect as useEffect13, useState as useState16 } from "react";
function MaisBuscados() {
  const [produtos, setProdutos] = useState16([]);
  const [carregando, setCarregando] = useState16(true);
  useEffect13(() => {
    getProdutos().then(setProdutos).catch(() => setProdutos([])).finally(() => setCarregando(false));
  }, []);
  return /* @__PURE__ */ React.createElement(
    ProductGridSection,
    {
      titulo: "Mais buscados da semana",
      breadcrumbLabel: "Mais buscados",
      carregando,
      produtos,
      textoVazio: "Ainda n\xE3o h\xE1 produtos suficientes para montar esse ranking."
    }
  );
}

// src/pages/Cupons.jsx
import { useEffect as useEffect14, useState as useState17 } from "react";
function formatPreco7(valor) {
  return Number(valor).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function descricaoCupom2(cupom) {
  const minimo = cupom.valor_minimo_pedido ? ` em compras acima de R$ ${formatPreco7(cupom.valor_minimo_pedido)}` : "";
  if (cupom.tipo === "percentual") return `${cupom.valor}% de desconto${minimo}`;
  if (cupom.tipo === "valor_fixo") return `R$ ${formatPreco7(cupom.valor)} de desconto${minimo}`;
  return `Frete gr\xE1tis${minimo}`;
}
function Cupons() {
  const [cupom, setCupom] = useState17(null);
  const [carregando, setCarregando] = useState17(true);
  const { showToast } = useToast();
  useEffect14(() => {
    getCupomDestaque().then(setCupom).catch(() => setCupom(null)).finally(() => setCarregando(false));
  }, []);
  function copiar() {
    navigator.clipboard?.writeText(cupom.codigo).then(() => showToast("C\xF3digo copiado!"));
  }
  return /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement(Header, null), /* @__PURE__ */ React.createElement(CategoryNav, null), /* @__PURE__ */ React.createElement("div", { className: "wrap breadcrumb" }, /* @__PURE__ */ React.createElement("a", { href: "/" }, "In\xEDcio"), /* @__PURE__ */ React.createElement("span", { className: "sep" }, "/"), /* @__PURE__ */ React.createElement("span", { className: "current" }, "Cupons")), /* @__PURE__ */ React.createElement("section", { className: "section" }, /* @__PURE__ */ React.createElement("div", { className: "wrap" }, /* @__PURE__ */ React.createElement("h1", { className: "page-title" }, "Cupons de desconto"), carregando ? /* @__PURE__ */ React.createElement("p", { className: "hint" }, "Carregando cupons...") : cupom ? /* @__PURE__ */ React.createElement("div", { className: "coupon-banner coupon-banner-page" }, /* @__PURE__ */ React.createElement("div", { className: "txt" }, /* @__PURE__ */ React.createElement("b", null, "Cupom ", cupom.codigo, " ativo"), /* @__PURE__ */ React.createElement("span", null, descricaoCupom2(cupom), " \xB7 v\xE1lido at\xE9 ", new Date(cupom.data_validade).toLocaleDateString("pt-BR"))), /* @__PURE__ */ React.createElement("button", { className: "coupon-code coupon-code-btn", onClick: copiar }, cupom.codigo, " ", /* @__PURE__ */ React.createElement("span", { className: "coupon-copy-hint" }, "copiar"))) : /* @__PURE__ */ React.createElement("div", { className: "empty-state-box" }, /* @__PURE__ */ React.createElement("span", { className: "empty-state-icon" }, "\u{1F3F7}\uFE0F"), /* @__PURE__ */ React.createElement("h3", null, "Nenhum cupom ativo no momento"), /* @__PURE__ */ React.createElement("p", null, "O radar avisa assim que um novo cupom for detectado. Fique de olho!"), /* @__PURE__ */ React.createElement("a", { className: "btn btn-yellow", href: "/" }, "Voltar para a home")))), /* @__PURE__ */ React.createElement(Footer, null));
}

// src/components/LegalLayout.jsx
function LegalLayout({ titulo, atualizadoEm, children }) {
  return /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement(Header, null), /* @__PURE__ */ React.createElement(CategoryNav, null), /* @__PURE__ */ React.createElement("div", { className: "wrap legal-content" }, /* @__PURE__ */ React.createElement("h1", null, titulo), /* @__PURE__ */ React.createElement("p", { className: "legal-updated" }, "\xDAltima atualiza\xE7\xE3o: ", atualizadoEm), children), /* @__PURE__ */ React.createElement(Footer, null));
}

// src/pages/TermosDeUso.jsx
function TermosDeUso() {
  return /* @__PURE__ */ React.createElement(LegalLayout, { titulo: "Termos de Uso", atualizadoEm: "13 de julho de 2026" }, /* @__PURE__ */ React.createElement("h2", null, "1. Aceita\xE7\xE3o dos termos"), /* @__PURE__ */ React.createElement("p", null, "Ao acessar ou utilizar o site ", EMPRESA.razaoSocial, ", voc\xEA concorda com estes Termos de Uso. Se n\xE3o concordar com qualquer parte destes termos, pedimos que n\xE3o utilize o site."), /* @__PURE__ */ React.createElement("h2", null, "2. Quem somos"), /* @__PURE__ */ React.createElement("p", null, "O ", EMPRESA.razaoSocial, " \xE9 uma loja virtual pr\xF3pria, especializada na categoria de Alimentos. Diferente de um marketplace ou site de afiliados, todos os produtos vendidos aqui s\xE3o comercializados diretamente pelo ", EMPRESA.razaoSocial, ".", EMPRESA.cnpj ? ` CNPJ: ${EMPRESA.cnpj}.` : ""), EMPRESA.cnpj && /* @__PURE__ */ React.createElement("p", null, /* @__PURE__ */ React.createElement("b", null, "Identifica\xE7\xE3o legal:"), " ", EMPRESA.nomeEmpresarial, " \u2014 CNPJ ", EMPRESA.cnpj, " \u2014 Endere\xE7o: ", EMPRESA.enderecoCompleto, "."), /* @__PURE__ */ React.createElement("h2", null, "3. Cadastro e conta do usu\xE1rio"), /* @__PURE__ */ React.createElement("p", null, "Para comprar, favoritar produtos ou acompanhar pedidos, \xE9 necess\xE1rio criar uma conta com nome, e-mail e senha. Voc\xEA \xE9 respons\xE1vel por manter a confidencialidade da sua senha e por todas as atividades realizadas com sua conta. Avise-nos imediatamente em caso de uso n\xE3o autorizado."), /* @__PURE__ */ React.createElement("h2", null, "4. Pre\xE7os e pagamento"), /* @__PURE__ */ React.createElement("p", null, "Os pre\xE7os exibidos incluem os tributos aplic\xE1veis e est\xE3o sujeitos a altera\xE7\xE3o sem aviso pr\xE9vio, exceto para pedidos j\xE1 confirmados. Os pagamentos s\xE3o processados pelo", " ", /* @__PURE__ */ React.createElement("b", null, "Mercado Pago"), " (Pix, cart\xE3o de cr\xE9dito/d\xE9bito e boleto). O ", EMPRESA.razaoSocial, " n\xE3o armazena dados completos de cart\xE3o de cr\xE9dito \u2014 a tokeniza\xE7\xE3o \xE9 feita diretamente pelo Mercado Pago."), /* @__PURE__ */ React.createElement("h2", null, "5. Frete e entrega"), /* @__PURE__ */ React.createElement("p", null, "O c\xE1lculo de frete e a gera\xE7\xE3o de etiquetas de envio s\xE3o realizados atrav\xE9s da plataforma", " ", /* @__PURE__ */ React.createElement("b", null, "Melhor Envio"), ", que consolida transportadoras como Correios e Jadlog. O prazo de entrega estimado \xE9 exibido antes da finaliza\xE7\xE3o da compra."), /* @__PURE__ */ React.createElement("h2", null, "6. Direito de arrependimento"), /* @__PURE__ */ React.createElement("p", null, "Nos termos do ", /* @__PURE__ */ React.createElement("b", null, "Art. 49 do C\xF3digo de Defesa do Consumidor"), ", voc\xEA tem o direito de desistir da compra em at\xE9 ", /* @__PURE__ */ React.createElement("b", null, "7 (sete) dias corridos"), " a contar do recebimento do produto, sem necessidade de justificativa, com direito \xE0 devolu\xE7\xE3o integral dos valores pagos, incluindo o frete. Para exercer esse direito, entre em contato pelo canal de atendimento informado no rodap\xE9 do site."), /* @__PURE__ */ React.createElement("p", null, "Al\xE9m desse direito legal, alguns produtos contam com condi\xE7\xF5es adicionais de devolu\xE7\xE3o gr\xE1tis e garantia estendida, definidas individualmente e exibidas na p\xE1gina de cada produto."), /* @__PURE__ */ React.createElement("h2", null, "7. Cupons e promo\xE7\xF5es"), /* @__PURE__ */ React.createElement("p", null, "Cupons de desconto t\xEAm regras pr\xF3prias de validade, valor m\xEDnimo de pedido e limite de uso, exibidas no momento da aplica\xE7\xE3o. O ", EMPRESA.razaoSocial, " pode encerrar promo\xE7\xF5es a qualquer momento, respeitando os pedidos j\xE1 confirmados."), /* @__PURE__ */ React.createElement("h2", null, "8. Propriedade intelectual"), /* @__PURE__ */ React.createElement("p", null, "Marca, logotipo, layout e conte\xFAdo do site s\xE3o de propriedade do ", EMPRESA.razaoSocial, " e n\xE3o podem ser reproduzidos sem autoriza\xE7\xE3o pr\xE9via."), /* @__PURE__ */ React.createElement("h2", null, "9. Altera\xE7\xF5es destes termos"), /* @__PURE__ */ React.createElement("p", null, "Podemos atualizar estes Termos de Uso periodicamente. A vers\xE3o vigente estar\xE1 sempre dispon\xEDvel nesta p\xE1gina, com a data da \xFAltima atualiza\xE7\xE3o indicada no topo."), /* @__PURE__ */ React.createElement("h2", null, "10. Legisla\xE7\xE3o aplic\xE1vel"), /* @__PURE__ */ React.createElement("p", null, "Estes termos s\xE3o regidos pelas leis brasileiras, em especial o C\xF3digo de Defesa do Consumidor e o Marco Civil da Internet. Fica eleito o foro do domic\xEDlio do consumidor para dirimir eventuais conflitos."));
}

// src/pages/PoliticaDePrivacidade.jsx
function PoliticaDePrivacidade() {
  return /* @__PURE__ */ React.createElement(LegalLayout, { titulo: "Pol\xEDtica de Privacidade", atualizadoEm: "13 de julho de 2026" }, /* @__PURE__ */ React.createElement("p", null, "Esta Pol\xEDtica de Privacidade descreve como o ", EMPRESA.razaoSocial, " coleta, usa e protege os dados pessoais dos usu\xE1rios, em conformidade com a", " ", /* @__PURE__ */ React.createElement("b", null, "Lei Geral de Prote\xE7\xE3o de Dados (Lei n\xBA 13.709/2018 \u2014 LGPD)"), "."), /* @__PURE__ */ React.createElement("h2", null, "1. Controlador dos dados"), /* @__PURE__ */ React.createElement("p", null, "O ", EMPRESA.razaoSocial, EMPRESA.cnpj ? ` (CNPJ ${EMPRESA.cnpj})` : "", " \xE9 o controlador dos dados pessoais tratados atrav\xE9s deste site."), /* @__PURE__ */ React.createElement("h2", null, "2. Quais dados coletamos"), /* @__PURE__ */ React.createElement("ul", null, /* @__PURE__ */ React.createElement("li", null, "Dados de cadastro: nome, e-mail, telefone e senha (armazenada de forma criptografada)."), /* @__PURE__ */ React.createElement("li", null, "Dados de endere\xE7o: para c\xE1lculo de frete e entrega dos pedidos."), /* @__PURE__ */ React.createElement("li", null, "Hist\xF3rico de navega\xE7\xE3o e compras: produtos visualizados, favoritados e comprados."), /* @__PURE__ */ React.createElement("li", null, "Dados de pagamento: processados diretamente pelo Mercado Pago \u2014 o ", EMPRESA.razaoSocial, " ", "n\xE3o tem acesso ao n\xFAmero completo do cart\xE3o.")), /* @__PURE__ */ React.createElement("h2", null, "3. Como usamos os dados"), /* @__PURE__ */ React.createElement("ul", null, /* @__PURE__ */ React.createElement("li", null, "Processar e entregar pedidos;"), /* @__PURE__ */ React.createElement("li", null, "Calcular frete atrav\xE9s da API do Melhor Envio;"), /* @__PURE__ */ React.createElement("li", null, "Processar pagamentos atrav\xE9s do Mercado Pago;"), /* @__PURE__ */ React.createElement("li", null, "Enviar comunica\xE7\xF5es sobre pedidos, cupons e novidades (quando autorizado);"), /* @__PURE__ */ React.createElement("li", null, "Prevenir fraudes e cumprir obriga\xE7\xF5es legais.")), /* @__PURE__ */ React.createElement("h2", null, "4. Compartilhamento de dados"), /* @__PURE__ */ React.createElement("p", null, "Compartilhamos dados pessoais somente com parceiros estritamente necess\xE1rios para operar a loja:"), /* @__PURE__ */ React.createElement("ul", null, /* @__PURE__ */ React.createElement("li", null, /* @__PURE__ */ React.createElement("b", null, "Mercado Pago"), " \u2014 processamento de pagamentos (Pix, cart\xE3o e boleto)."), /* @__PURE__ */ React.createElement("li", null, /* @__PURE__ */ React.createElement("b", null, "Melhor Envio"), " \u2014 c\xE1lculo de frete e emiss\xE3o de etiquetas de transporte."), /* @__PURE__ */ React.createElement("li", null, "Autoridades p\xFAblicas, quando exigido por lei ou ordem judicial.")), /* @__PURE__ */ React.createElement("p", null, "N\xE3o vendemos dados pessoais a terceiros."), /* @__PURE__ */ React.createElement("h2", null, "5. Cookies"), /* @__PURE__ */ React.createElement("p", null, "Utilizamos cookies essenciais para o funcionamento do site (ex: manter o carrinho de compras e a sess\xE3o de login). Caso passemos a utilizar cookies de an\xE1lise ou publicidade no futuro, solicitaremos seu consentimento antes."), /* @__PURE__ */ React.createElement("h2", null, "6. Seguran\xE7a dos dados"), /* @__PURE__ */ React.createElement("p", null, "Senhas s\xE3o armazenadas com hash criptogr\xE1fico (nunca em texto puro), a comunica\xE7\xE3o com o site \xE9 feita via HTTPS, e o acesso ao painel administrativo \xE9 restrito e segregado do login de clientes."), /* @__PURE__ */ React.createElement("h2", null, "7. Seus direitos como titular dos dados"), /* @__PURE__ */ React.createElement("p", null, "Nos termos da LGPD, voc\xEA pode solicitar a qualquer momento:"), /* @__PURE__ */ React.createElement("ul", null, /* @__PURE__ */ React.createElement("li", null, "Confirma\xE7\xE3o da exist\xEAncia de tratamento dos seus dados;"), /* @__PURE__ */ React.createElement("li", null, "Acesso, corre\xE7\xE3o ou atualiza\xE7\xE3o dos seus dados;"), /* @__PURE__ */ React.createElement("li", null, "Anonimiza\xE7\xE3o, bloqueio ou elimina\xE7\xE3o de dados desnecess\xE1rios ou tratados em desacordo com a lei;"), /* @__PURE__ */ React.createElement("li", null, "Portabilidade dos dados a outro fornecedor;"), /* @__PURE__ */ React.createElement("li", null, "Elimina\xE7\xE3o dos dados tratados com base no seu consentimento;"), /* @__PURE__ */ React.createElement("li", null, "Revoga\xE7\xE3o do consentimento, a qualquer momento.")), /* @__PURE__ */ React.createElement("h2", null, "8. Prazo de reten\xE7\xE3o"), /* @__PURE__ */ React.createElement("p", null, "Mantemos os dados pessoais pelo tempo necess\xE1rio para cumprir as finalidades descritas nesta pol\xEDtica, incluindo obriga\xE7\xF5es legais e fiscais (ex: hist\xF3rico de pedidos), mesmo ap\xF3s o encerramento da conta."), /* @__PURE__ */ React.createElement("h2", null, "9. Como exercer seus direitos"), /* @__PURE__ */ React.createElement("p", null, "Solicita\xE7\xF5es relacionadas aos seus dados pessoais podem ser feitas pelo e-mail", " ", /* @__PURE__ */ React.createElement("a", { href: `mailto:${EMPRESA.emailPrivacidade}` }, EMPRESA.emailPrivacidade), "."), /* @__PURE__ */ React.createElement("h2", null, "10. Altera\xE7\xF5es desta pol\xEDtica"), /* @__PURE__ */ React.createElement("p", null, "Esta Pol\xEDtica de Privacidade pode ser atualizada periodicamente. A vers\xE3o vigente estar\xE1 sempre dispon\xEDvel nesta p\xE1gina, com a data da \xFAltima atualiza\xE7\xE3o indicada no topo."));
}

// src/pages/PoliticaDeTrocasDevolucoes.jsx
function PoliticaDeTrocasDevolucoes() {
  return /* @__PURE__ */ React.createElement(LegalLayout, { titulo: "Trocas e Devolu\xE7\xF5es", atualizadoEm: "28 de setembro de 2026" }, /* @__PURE__ */ React.createElement("p", null, "Esta pol\xEDtica explica como funcionam trocas, devolu\xE7\xF5es e cancelamentos de pedidos feitos no", " ", EMPRESA.razaoSocial, ", em conformidade com o C\xF3digo de Defesa do Consumidor (Lei n\xBA 8.078/1990) e o Decreto n\xBA 7.962/2013, que regula o com\xE9rcio eletr\xF4nico."), /* @__PURE__ */ React.createElement("h2", null, "1. Direito de arrependimento (compra \xE0 dist\xE2ncia)"), /* @__PURE__ */ React.createElement("p", null, "Como a compra \xE9 feita fora de um estabelecimento f\xEDsico, voc\xEA tem o direito de desistir do pedido em at\xE9 ", /* @__PURE__ */ React.createElement("b", null, "7 (sete) dias corridos"), " a contar da data de recebimento do produto, sem precisar justificar o motivo (Art. 49 do CDC). Nesse caso, devolvemos o valor total pago, incluindo o frete."), /* @__PURE__ */ React.createElement("p", null, "Como parte dos nossos produtos s\xE3o perec\xEDveis ou de consumo imediato, o direito de arrependimento se aplica apenas a itens ainda lacrados, dentro do prazo de validade e nas condi\xE7\xF5es originais de entrega. Uma vez aberta ou consumida a embalagem, o produto s\xF3 pode ser trocado em caso de v\xEDcio, defeito ou problema de qualidade constatado."), /* @__PURE__ */ React.createElement("h2", null, "2. Produto com defeito, avariado ou diferente do pedido"), /* @__PURE__ */ React.createElement("p", null, "Se o produto chegar danificado, com defeito, incompleto ou diferente do que foi comprado, voc\xEA tem at\xE9 ", /* @__PURE__ */ React.createElement("b", null, "30 (trinta) dias corridos"), " a contar do recebimento para solicitar a troca ou o reembolso, conforme o Art. 18 do CDC. Recomendamos registrar fotos do produto e da embalagem no momento do recebimento, o que agiliza a an\xE1lise."), /* @__PURE__ */ React.createElement("h2", null, "3. Como solicitar"), /* @__PURE__ */ React.createElement("p", null, "Entre em contato pelo WhatsApp ", EMPRESA.whatsappExibicao, " ou pelo e-mail ", EMPRESA.emailContato, ", informando o n\xFAmero do pedido e o motivo da solicita\xE7\xE3o. Nossa equipe vai orientar os pr\xF3ximos passos, incluindo, quando necess\xE1rio, a coleta ou o envio do produto de volta."), /* @__PURE__ */ React.createElement("h2", null, "4. Condi\xE7\xF5es para devolu\xE7\xE3o"), /* @__PURE__ */ React.createElement("p", null, "Sempre que poss\xEDvel, o produto deve ser devolvido na embalagem original, sem sinais de uso incompat\xEDveis com uma simples avalia\xE7\xE3o, acompanhado da nota fiscal ou do comprovante da compra. Para itens perec\xEDveis, a devolu\xE7\xE3o f\xEDsica pode n\xE3o ser exigida \u2014 nesses casos a an\xE1lise \xE9 feita com base em fotos e no relato do problema."), /* @__PURE__ */ React.createElement("h2", null, "5. Prazo e forma de reembolso"), /* @__PURE__ */ React.createElement("p", null, "Ap\xF3s a confirma\xE7\xE3o da troca ou devolu\xE7\xE3o, o reembolso \xE9 processado em at\xE9 ", /* @__PURE__ */ React.createElement("b", null, "10 (dez) dias \xFAteis"), ". O valor volta pelo mesmo meio de pagamento utilizado na compra: no cart\xE3o de cr\xE9dito, o estorno pode levar at\xE9 duas faturas para aparecer, dependendo da operadora; no Pix ou boleto, o valor \xE9 devolvido via Pix ou transfer\xEAncia para uma conta de mesma titularidade do comprador."), /* @__PURE__ */ React.createElement("h2", null, "6. Custos de frete na devolu\xE7\xE3o"), /* @__PURE__ */ React.createElement("p", null, "Quando a devolu\xE7\xE3o ocorre por arrependimento ou por um problema de nossa responsabilidade (produto com defeito, errado ou avariado), o custo do frete de devolu\xE7\xE3o \xE9 nosso. Quando a devolu\xE7\xE3o \xE9 solicitada por outro motivo n\xE3o coberto por lei, o custo do frete pode ser repassado ao comprador \u2014 isso ser\xE1 sempre informado antes da confirma\xE7\xE3o da troca."), /* @__PURE__ */ React.createElement("h2", null, "7. Cancelamento de pedido"), /* @__PURE__ */ React.createElement("p", null, "Pedidos ainda n\xE3o enviados podem ser cancelados a qualquer momento pelos mesmos canais de atendimento, com reembolso integral. Pedidos j\xE1 despachados seguem as regras de arrependimento e devolu\xE7\xE3o descritas acima."), /* @__PURE__ */ React.createElement("p", null, "Esta pol\xEDtica complementa os nossos ", /* @__PURE__ */ React.createElement("a", { href: "/termos-de-uso" }, "Termos de Uso"), " e nossa", " ", /* @__PURE__ */ React.createElement("a", { href: "/politica-de-privacidade" }, "Pol\xEDtica de Privacidade"), ". Em caso de d\xFAvida, fale com a gente antes de devolver o produto \u2014 geralmente conseguimos resolver mais r\xE1pido assim."));
}

// src/pages/MeusPedidos.jsx
import { useEffect as useEffect15, useState as useState18 } from "react";
function formatPreco8(valor) {
  return Number(valor).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
var STATUS_LABEL = {
  pagamento_pendente: "Pagamento pendente",
  pago: "Pagamento aprovado",
  em_preparacao: "Em prepara\xE7\xE3o",
  enviado: "Enviado",
  entregue: "Entregue",
  cancelado: "Cancelado"
};
var STATUS_BADGE = {
  pagamento_pendente: "warn",
  pago: "info",
  em_preparacao: "info",
  enviado: "info",
  entregue: "ok",
  cancelado: "danger"
};
var FORMA_PAGAMENTO_LABEL = {
  pix: "Pix",
  cartao: "Cart\xE3o de cr\xE9dito",
  boleto: "Boleto"
};
function PedidoItens({ pedidoId }) {
  const [detalhe, setDetalhe] = useState18(null);
  const [carregando, setCarregando] = useState18(true);
  const [erro, setErro] = useState18("");
  useEffect15(() => {
    let ativo = true;
    setCarregando(true);
    setErro("");
    getMeuPedido(pedidoId).then((dados) => {
      if (ativo) setDetalhe(dados);
    }).catch(() => {
      if (ativo) setErro("N\xE3o foi poss\xEDvel carregar os itens deste pedido.");
    }).finally(() => {
      if (ativo) setCarregando(false);
    });
    return () => {
      ativo = false;
    };
  }, [pedidoId]);
  if (carregando) return /* @__PURE__ */ React.createElement("p", { className: "hint" }, "Carregando itens...");
  if (erro) return /* @__PURE__ */ React.createElement("p", { className: "hint" }, erro);
  if (!detalhe) return null;
  return /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("div", { className: "pedido-itens-lista" }, detalhe.itens.map((item, idx) => /* @__PURE__ */ React.createElement("div", { key: item.produto_id || idx, className: "pedido-item" }, /* @__PURE__ */ React.createElement("div", { className: "thumb" }, item.produto_imagem ? /* @__PURE__ */ React.createElement("img", { src: item.produto_imagem, alt: item.produto_nome }) : "\u{1F4E6}"), /* @__PURE__ */ React.createElement("div", { className: "info" }, /* @__PURE__ */ React.createElement("span", { className: "name" }, item.produto_nome), /* @__PURE__ */ React.createElement("span", { className: "qty" }, "Qtd: ", item.quantidade, " \xB7 R$ ", formatPreco8(item.preco_unitario), " un.")), /* @__PURE__ */ React.createElement("span", { className: "item-price" }, "R$ ", formatPreco8(item.subtotal_item))))), /* @__PURE__ */ React.createElement("div", { className: "pedido-resumo" }, /* @__PURE__ */ React.createElement("div", { className: "summary-row" }, /* @__PURE__ */ React.createElement("span", null, "Subtotal"), /* @__PURE__ */ React.createElement("span", null, "R$ ", formatPreco8(detalhe.subtotal))), Number(detalhe.valor_desconto) > 0 && /* @__PURE__ */ React.createElement("div", { className: "summary-row" }, /* @__PURE__ */ React.createElement("span", null, "Desconto"), /* @__PURE__ */ React.createElement("span", null, "- R$ ", formatPreco8(detalhe.valor_desconto))), /* @__PURE__ */ React.createElement("div", { className: "summary-row" }, /* @__PURE__ */ React.createElement("span", null, "Frete", detalhe.frete_transportadora ? ` (${detalhe.frete_transportadora})` : ""), /* @__PURE__ */ React.createElement("span", null, "R$ ", formatPreco8(detalhe.valor_frete))), /* @__PURE__ */ React.createElement("div", { className: "summary-row total" }, /* @__PURE__ */ React.createElement("span", null, "Total"), /* @__PURE__ */ React.createElement("span", null, "R$ ", formatPreco8(detalhe.valor_total)))), /* @__PURE__ */ React.createElement("div", { className: "pedido-info-extra" }, /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("b", null, "Forma de pagamento"), /* @__PURE__ */ React.createElement("span", null, FORMA_PAGAMENTO_LABEL[detalhe.forma_pagamento] || detalhe.forma_pagamento)), detalhe.endereco && /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("b", null, "Endere\xE7o de entrega"), /* @__PURE__ */ React.createElement("span", null, detalhe.endereco.rua, ", ", detalhe.endereco.numero, detalhe.endereco.complemento ? ` - ${detalhe.endereco.complemento}` : "", /* @__PURE__ */ React.createElement("br", null), detalhe.endereco.bairro, " - ", detalhe.endereco.cidade, "/", detalhe.endereco.estado, /* @__PURE__ */ React.createElement("br", null), "CEP ", detalhe.endereco.cep))));
}
function PedidoCard({ pedido }) {
  const [aberto, setAberto] = useState18(false);
  return /* @__PURE__ */ React.createElement("div", { className: "pedido-card" }, /* @__PURE__ */ React.createElement("button", { className: "pedido-card-head", onClick: () => setAberto((v) => !v) }, /* @__PURE__ */ React.createElement("div", { className: "pedido-card-info" }, /* @__PURE__ */ React.createElement("span", { className: "pedido-numero" }, "Pedido #", pedido.numero), /* @__PURE__ */ React.createElement("span", { className: "pedido-data" }, "Feito em ", new Date(pedido.criado_em).toLocaleDateString("pt-BR"))), /* @__PURE__ */ React.createElement("div", { className: "pedido-card-info" }, /* @__PURE__ */ React.createElement("span", { className: `badge ${STATUS_BADGE[pedido.status] || "info"}` }, STATUS_LABEL[pedido.status] || pedido.status), /* @__PURE__ */ React.createElement("span", { className: "pedido-total" }, "R$ ", formatPreco8(pedido.valor_total))), /* @__PURE__ */ React.createElement("span", { className: "pedido-chevron" }, aberto ? "\u25B2" : "\u25BC")), aberto && /* @__PURE__ */ React.createElement("div", { className: "pedido-card-body" }, /* @__PURE__ */ React.createElement(PedidoItens, { pedidoId: pedido.id }), /* @__PURE__ */ React.createElement("div", { className: "pedido-timeline" }, Object.entries(STATUS_LABEL).map(([status, label]) => {
    const ordem = Object.keys(STATUS_LABEL);
    const passou = ordem.indexOf(pedido.status) >= ordem.indexOf(status);
    if (status === "cancelado" && pedido.status !== "cancelado") return null;
    return /* @__PURE__ */ React.createElement("div", { key: status, className: `pedido-timeline-step ${passou ? "done" : ""}` }, /* @__PURE__ */ React.createElement("span", { className: "dot" }), label);
  }))));
}
function MeusPedidos() {
  const [pedidos, setPedidos] = useState18([]);
  const [carregando, setCarregando] = useState18(true);
  const [erro, setErro] = useState18("");
  useEffect15(() => {
    getMeusPedidos().then(setPedidos).catch(() => setErro("N\xE3o foi poss\xEDvel carregar seus pedidos. Fa\xE7a login novamente.")).finally(() => setCarregando(false));
  }, []);
  return /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement(Header, null), /* @__PURE__ */ React.createElement("section", { className: "section" }, /* @__PURE__ */ React.createElement("div", { className: "wrap", style: { maxWidth: "820px" } }, /* @__PURE__ */ React.createElement("h1", { className: "page-title" }, "Meus pedidos"), carregando && /* @__PURE__ */ React.createElement("p", { className: "hint" }, "Carregando seus pedidos..."), !carregando && erro && /* @__PURE__ */ React.createElement("div", { className: "empty-state-box" }, /* @__PURE__ */ React.createElement("p", null, erro), /* @__PURE__ */ React.createElement("a", { className: "btn btn-yellow", href: "/login" }, "Entrar")), !carregando && !erro && pedidos.length === 0 && /* @__PURE__ */ React.createElement("div", { className: "empty-state-box" }, /* @__PURE__ */ React.createElement("span", { className: "empty-state-icon" }, "\u{1F4E6}"), /* @__PURE__ */ React.createElement("h3", null, "Voc\xEA ainda n\xE3o tem pedidos"), /* @__PURE__ */ React.createElement("p", null, "Quando voc\xEA fizer uma compra, o hist\xF3rico aparece aqui."), /* @__PURE__ */ React.createElement("a", { className: "btn btn-yellow", href: "/" }, "Ver ofertas")), !carregando && !erro && pedidos.length > 0 && /* @__PURE__ */ React.createElement("div", { className: "pedidos-lista" }, pedidos.map((pedido) => /* @__PURE__ */ React.createElement(PedidoCard, { key: pedido.id, pedido }))))), /* @__PURE__ */ React.createElement(Footer, null));
}

// src/pages/Favoritos.jsx
import { useEffect as useEffect16, useState as useState19 } from "react";
function Favoritos() {
  const { usuario, carregando: carregandoUsuario } = useUser();
  const [produtos, setProdutos] = useState19([]);
  const [carregando, setCarregando] = useState19(true);
  useEffect16(() => {
    if (carregandoUsuario) return;
    if (!usuario) {
      setCarregando(false);
      return;
    }
    getFavoritos().then(setProdutos).catch(() => setProdutos([])).finally(() => setCarregando(false));
  }, [usuario, carregandoUsuario]);
  return /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement(Header, null), /* @__PURE__ */ React.createElement("section", { className: "section" }, /* @__PURE__ */ React.createElement("div", { className: "wrap" }, /* @__PURE__ */ React.createElement("h1", { className: "page-title" }, "Meus favoritos"), (carregando || carregandoUsuario) && /* @__PURE__ */ React.createElement("p", { className: "hint" }, "Carregando..."), !carregando && !carregandoUsuario && !usuario && /* @__PURE__ */ React.createElement("div", { className: "empty-state-box" }, /* @__PURE__ */ React.createElement("span", { className: "empty-state-icon" }, "\u2661"), /* @__PURE__ */ React.createElement("h3", null, "Entre para ver seus favoritos"), /* @__PURE__ */ React.createElement("p", null, "Fa\xE7a login para salvar e acompanhar os produtos que voc\xEA curtiu."), /* @__PURE__ */ React.createElement("a", { className: "btn btn-yellow", href: "/login?redirect=/favoritos" }, "Entrar")), !carregando && usuario && produtos.length === 0 && /* @__PURE__ */ React.createElement("div", { className: "empty-state-box" }, /* @__PURE__ */ React.createElement("span", { className: "empty-state-icon" }, "\u2661"), /* @__PURE__ */ React.createElement("h3", null, "Voc\xEA ainda n\xE3o tem favoritos"), /* @__PURE__ */ React.createElement("p", null, "Clique no cora\xE7\xE3o de um produto para salv\xE1-lo aqui."), /* @__PURE__ */ React.createElement("a", { className: "btn btn-yellow", href: "/" }, "Ver ofertas")), !carregando && usuario && produtos.length > 0 && /* @__PURE__ */ React.createElement("div", { className: "grid" }, produtos.map((produto) => /* @__PURE__ */ React.createElement(ProductCard, { key: produto.id, produto }))))), /* @__PURE__ */ React.createElement(Footer, null));
}

// src/pages/Busca.jsx
import { useEffect as useEffect17, useState as useState20 } from "react";
import { useSearchParams as useSearchParams3 } from "react-router-dom";
function Busca() {
  const [searchParams] = useSearchParams3();
  const termo = searchParams.get("q") || "";
  const [produtos, setProdutos] = useState20([]);
  const [carregando, setCarregando] = useState20(true);
  useEffect17(() => {
    setCarregando(true);
    getProdutos({ busca: termo }).then(setProdutos).catch(() => setProdutos([])).finally(() => setCarregando(false));
  }, [termo]);
  return /* @__PURE__ */ React.createElement(
    ProductGridSection,
    {
      titulo: `Resultados para "${termo}"`,
      breadcrumbLabel: "Busca",
      carregando,
      produtos,
      textoVazio: "Nenhum produto encontrado para essa busca. Tente outro termo ou explore as categorias."
    }
  );
}

// src/pages/NotFound.jsx
function NotFound() {
  return /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement(Header, null), /* @__PURE__ */ React.createElement("section", { className: "section notfound" }, /* @__PURE__ */ React.createElement("div", { className: "wrap notfound-wrap" }, /* @__PURE__ */ React.createElement("div", { className: "notfound-radar" }, /* @__PURE__ */ React.createElement(RadarBox, null)), /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("span", { className: "eyebrow" }, "ERRO 404"), /* @__PURE__ */ React.createElement("h1", { className: "display" }, "O radar n\xE3o encontrou essa p\xE1gina."), /* @__PURE__ */ React.createElement("p", { className: "sub" }, "O link pode estar errado ou a p\xE1gina pode ter sido movida. Que tal voltar para a home e continuar economizando?"), /* @__PURE__ */ React.createElement("a", { className: "btn-primary", href: "/", style: { display: "inline-block" } }, "Voltar para a home")))), /* @__PURE__ */ React.createElement(Footer, null));
}

// src/pages/checkout/Endereco.jsx
import { useEffect as useEffect18, useState as useState21 } from "react";
import { useNavigate as useNavigate7 } from "react-router-dom";

// src/components/CheckoutHeader.jsx
function CheckoutHeader() {
  return /* @__PURE__ */ React.createElement("header", { className: "checkout" }, /* @__PURE__ */ React.createElement("div", { className: "wrap" }, /* @__PURE__ */ React.createElement("a", { className: "logo-mark", href: "/" }, /* @__PURE__ */ React.createElement("img", { src: "/logo.svg", alt: "Radar de Ofertas" })), /* @__PURE__ */ React.createElement("div", { className: "secure-note" }, "\u{1F512} Ambiente de compra seguro")));
}

// src/components/CheckoutSteps.jsx
var ETAPAS = ["Carrinho", "Endere\xE7o e frete", "Pagamento", "Confirma\xE7\xE3o"];
function CheckoutSteps({ atual }) {
  return /* @__PURE__ */ React.createElement("div", { className: "steps" }, ETAPAS.map((etapa, i) => {
    const numero = i + 1;
    const status = numero < atual ? "done" : numero === atual ? "active" : "";
    return /* @__PURE__ */ React.createElement("div", { key: etapa, style: { display: "contents" } }, i > 0 && /* @__PURE__ */ React.createElement("div", { className: "step-sep" }), /* @__PURE__ */ React.createElement("div", { className: `step${status ? ` ${status}` : ""}` }, /* @__PURE__ */ React.createElement("span", { className: "num" }, numero < atual ? "\u2713" : numero), " ", etapa));
  }));
}

// src/pages/checkout/Endereco.jsx
function formatPreco9(valor) {
  return Number(valor).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
var ENDERECO_VAZIO = { apelido: "", cep: "", rua: "", numero: "", complemento: "", bairro: "", cidade: "", estado: "" };
var CAMPOS_ENDERECO = [
  { chave: "rua", rotulo: "Rua" },
  { chave: "numero", rotulo: "N\xFAmero" },
  { chave: "bairro", rotulo: "Bairro" },
  { chave: "cidade", rotulo: "Cidade" },
  { chave: "estado", rotulo: "Estado" }
];
var CIDADE_RETIRADA = "blumenau";
var UF_RETIRADA = "SC";
function normalizarTexto(texto) {
  return (texto || "").trim().toLowerCase();
}
var OPCAO_COMBINAR = {
  id: "combinar",
  transportadora: "Retirar ou combinar comigo",
  prazo: "chega em at\xE9 2 dias \xFAteis, hor\xE1rio combinado por WhatsApp",
  valor: 0
};
function CheckoutEndereco() {
  const navigate = useNavigate7();
  const { items, subtotal, desconto, cupom } = useCart();
  const [enderecos, setEnderecos] = useState21([]);
  const [enderecoSelecionado, setEnderecoSelecionado] = useState21(null);
  const [mostrarForm, setMostrarForm] = useState21(false);
  const [novoEndereco, setNovoEndereco] = useState21(ENDERECO_VAZIO);
  const [buscandoCep, setBuscandoCep] = useState21(false);
  const [erroCep, setErroCep] = useState21("");
  const [erroEndereco, setErroEndereco] = useState21("");
  const [salvandoEndereco, setSalvandoEndereco] = useState21(false);
  const [calculando, setCalculando] = useState21(false);
  const [opcoesFrete, setOpcoesFrete] = useState21(null);
  const [freteSelecionado, setFreteSelecionado] = useState21(null);
  const [erroFrete, setErroFrete] = useState21("");
  const [erroAvancar, setErroAvancar] = useState21("");
  useEffect18(() => {
    if (!localStorage.getItem("token")) {
      navigate("/login?redirect=/checkout/endereco");
      return;
    }
    if (items.length === 0) {
      navigate("/");
      return;
    }
    getEnderecos().then((lista) => {
      setEnderecos(lista);
      if (lista.length > 0) {
        setEnderecoSelecionado(lista.find((e) => e.padrao) || lista[0]);
      } else {
        setMostrarForm(true);
        const cepSalvo = getUltimoCep();
        if (cepSalvo) {
          setNovoEndereco((atual) => ({ ...atual, cep: cepSalvo }));
          handleBuscarCep(cepSalvo);
        }
      }
    });
  }, []);
  useEffect18(() => {
    if (enderecoSelecionado && !opcoesFrete && !calculando) {
      handleCalcularFrete();
    }
  }, [enderecoSelecionado]);
  async function handleBuscarCep(cep) {
    setErroCep("");
    if (cep.replace(/\D/g, "").length !== 8) return;
    setBuscandoCep(true);
    try {
      const dados = await buscarCep(cep);
      setNovoEndereco((atual) => ({
        ...atual,
        cep,
        rua: dados.logradouro,
        bairro: dados.bairro,
        cidade: dados.localidade,
        estado: dados.uf
      }));
    } catch (err) {
      setErroCep(err.message);
    } finally {
      setBuscandoCep(false);
    }
  }
  function handleCepChange(valor) {
    setNovoEndereco({ ...novoEndereco, cep: valor });
    if (valor.replace(/\D/g, "").length === 8) {
      handleBuscarCep(valor);
    }
  }
  function camposEnderecoFaltando() {
    return CAMPOS_ENDERECO.filter(({ chave }) => !novoEndereco[chave] || !novoEndereco[chave].trim()).map(
      ({ rotulo }) => rotulo
    );
  }
  async function salvarNovoEndereco() {
    setErroEndereco("");
    const faltando = camposEnderecoFaltando();
    if (faltando.length > 0) {
      setErroEndereco(`Preencha para continuar: ${faltando.join(", ")}.`);
      return;
    }
    setSalvandoEndereco(true);
    try {
      const criado = await criarEndereco({ ...novoEndereco, padrao: enderecos.length === 0 });
      setEnderecos((atual) => [...atual, criado]);
      setEnderecoSelecionado(criado);
      setMostrarForm(false);
      setNovoEndereco(ENDERECO_VAZIO);
    } catch (err) {
      setErroCep(err.message);
    } finally {
      setSalvandoEndereco(false);
    }
  }
  async function handleCalcularFrete() {
    setErroFrete("");
    setCalculando(true);
    setOpcoesFrete(null);
    setFreteSelecionado(null);
    try {
      const resultado = await calcularFrete(
        items.map((i) => ({ produtoId: i.produtoId, quantidade: i.quantidade, tipoVenda: i.tipoVenda })),
        enderecoSelecionado.cep
      );
      resultado.opcoes = [...resultado.opcoes].sort((a, b) => a.valor - b.valor);
      setOpcoesFrete(resultado);
      setFreteSelecionado(resultado.opcoes[0]);
      salvarUltimoCep(enderecoSelecionado.cep);
      registrarEvento("calculou_frete");
    } catch (err) {
      setErroFrete(err.message);
    } finally {
      setCalculando(false);
    }
  }
  function irParaPagamento() {
    setErroAvancar("");
    if (!enderecoSelecionado) {
      setErroAvancar("Selecione ou cadastre um endere\xE7o de entrega para continuar.");
      return;
    }
    if (!freteSelecionado) {
      setErroAvancar("Selecione uma forma de envio para continuar.");
      return;
    }
    navigate("/checkout/pagamento", {
      state: { endereco: enderecoSelecionado, frete: freteSelecionado }
    });
  }
  const valorFrete = freteSelecionado?.valor ?? 0;
  const total = subtotal - desconto + valorFrete;
  const elegivelCombinar = !!enderecoSelecionado && normalizarTexto(enderecoSelecionado.cidade) === CIDADE_RETIRADA && (enderecoSelecionado.estado || "").trim().toUpperCase() === UF_RETIRADA;
  return /* @__PURE__ */ React.createElement("div", { className: "checkout-page" }, /* @__PURE__ */ React.createElement(CheckoutHeader, null), /* @__PURE__ */ React.createElement(CheckoutSteps, { atual: 2 }), /* @__PURE__ */ React.createElement("div", { className: "page" }, /* @__PURE__ */ React.createElement("div", { className: "wrap checkout-grid" }, /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("div", { className: "panel" }, /* @__PURE__ */ React.createElement("h3", null, "Endere\xE7o de entrega"), enderecoSelecionado && !mostrarForm && /* @__PURE__ */ React.createElement("div", { className: "saved-addr" }, /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("b", null, enderecoSelecionado.apelido || "Endere\xE7o"), /* @__PURE__ */ React.createElement("span", null, enderecoSelecionado.rua, ", ", enderecoSelecionado.numero, " \u2014 ", enderecoSelecionado.bairro, /* @__PURE__ */ React.createElement("br", null), enderecoSelecionado.cidade, "/", enderecoSelecionado.estado, " \xB7 CEP ", enderecoSelecionado.cep)), /* @__PURE__ */ React.createElement("button", { onClick: () => setMostrarForm(true) }, "Usar outro endere\xE7o")), mostrarForm && /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("div", { className: "field-row" }, /* @__PURE__ */ React.createElement("div", { className: "field" }, /* @__PURE__ */ React.createElement("label", null, "CEP"), /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "text",
      placeholder: "00000-000",
      value: novoEndereco.cep,
      onChange: (e) => handleCepChange(e.target.value),
      onBlur: (e) => handleBuscarCep(e.target.value)
    }
  )), /* @__PURE__ */ React.createElement("div", { className: "field" }, /* @__PURE__ */ React.createElement("label", null, "Rua"), /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "text",
      placeholder: "Preenchido automaticamente",
      value: novoEndereco.rua,
      onChange: (e) => setNovoEndereco({ ...novoEndereco, rua: e.target.value })
    }
  ))), buscandoCep && /* @__PURE__ */ React.createElement("p", { className: "empty-state" }, "Buscando CEP..."), erroCep && /* @__PURE__ */ React.createElement("div", { className: "form-erro" }, erroCep), /* @__PURE__ */ React.createElement("div", { className: "field-row-3" }, /* @__PURE__ */ React.createElement("div", { className: "field" }, /* @__PURE__ */ React.createElement("label", null, "Bairro"), /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "text",
      placeholder: "Bairro",
      value: novoEndereco.bairro,
      onChange: (e) => setNovoEndereco({ ...novoEndereco, bairro: e.target.value })
    }
  )), /* @__PURE__ */ React.createElement("div", { className: "field" }, /* @__PURE__ */ React.createElement("label", null, "N\xFAmero"), /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "text",
      placeholder: "N\xBA",
      value: novoEndereco.numero,
      onChange: (e) => setNovoEndereco({ ...novoEndereco, numero: e.target.value })
    }
  )), /* @__PURE__ */ React.createElement("div", { className: "field" }, /* @__PURE__ */ React.createElement("label", null, "Complemento"), /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "text",
      placeholder: "Opcional",
      value: novoEndereco.complemento,
      onChange: (e) => setNovoEndereco({ ...novoEndereco, complemento: e.target.value })
    }
  ))), /* @__PURE__ */ React.createElement("div", { className: "field-row-city" }, /* @__PURE__ */ React.createElement("div", { className: "field" }, /* @__PURE__ */ React.createElement("label", null, "Cidade"), /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "text",
      placeholder: "Preenchido automaticamente pelo CEP",
      value: novoEndereco.cidade,
      onChange: (e) => setNovoEndereco({ ...novoEndereco, cidade: e.target.value })
    }
  )), /* @__PURE__ */ React.createElement("div", { className: "field" }, /* @__PURE__ */ React.createElement("label", null, "Estado"), /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "text",
      placeholder: "UF",
      maxLength: 2,
      value: novoEndereco.estado,
      onChange: (e) => setNovoEndereco({ ...novoEndereco, estado: e.target.value.toUpperCase() })
    }
  ))), erroEndereco && /* @__PURE__ */ React.createElement("div", { className: "form-erro", style: { marginTop: "8px" } }, erroEndereco), /* @__PURE__ */ React.createElement(
    "button",
    {
      className: "btn btn-yellow",
      style: { width: "100%", marginTop: "10px" },
      disabled: salvandoEndereco,
      onClick: salvarNovoEndereco
    },
    salvandoEndereco ? "Salvando..." : "Usar este endere\xE7o"
  )), enderecoSelecionado && !mostrarForm && /* @__PURE__ */ React.createElement("button", { className: "btn btn-dark", onClick: handleCalcularFrete, disabled: calculando }, calculando ? "Calculando..." : "Calcular frete para este endere\xE7o"), calculando && /* @__PURE__ */ React.createElement("div", { className: "calc-loading show" }, /* @__PURE__ */ React.createElement("div", { className: "spinner-sm" }), "Consultando transportadoras parceiras..."), erroFrete && /* @__PURE__ */ React.createElement("div", { className: "form-erro" }, erroFrete), (opcoesFrete || elegivelCombinar) && /* @__PURE__ */ React.createElement("div", { className: "shipping-options show" }, /* @__PURE__ */ React.createElement("h3", { style: { marginTop: "18px" } }, "Escolha a forma de envio"), opcoesFrete?.freteGratisElegivel && /* @__PURE__ */ React.createElement("div", { className: "free-shipping-hint" }, "\u{1F389} Este pedido tem direito a frete gr\xE1tis!"), (opcoesFrete?.opcoes || []).map((opcao) => /* @__PURE__ */ React.createElement(
    "div",
    {
      key: opcao.id,
      className: `ship-card${freteSelecionado?.id === opcao.id ? " selected" : ""}`,
      onClick: () => setFreteSelecionado(opcao)
    },
    /* @__PURE__ */ React.createElement("div", { className: "ic" }, "\u{1F69A}"),
    /* @__PURE__ */ React.createElement("div", { className: "txt" }, /* @__PURE__ */ React.createElement("b", null, opcao.transportadora), /* @__PURE__ */ React.createElement("span", null, opcao.prazo)),
    /* @__PURE__ */ React.createElement("div", { className: `price${opcao.valor === 0 ? " free" : ""}` }, opcao.valor === 0 ? "Gr\xE1tis" : `R$ ${formatPreco9(opcao.valor)}`),
    /* @__PURE__ */ React.createElement("div", { className: "radio" })
  )), elegivelCombinar && /* @__PURE__ */ React.createElement(
    "div",
    {
      className: `ship-card local-pickup${freteSelecionado?.id === "combinar" ? " selected" : ""}`,
      onClick: () => setFreteSelecionado(OPCAO_COMBINAR)
    },
    /* @__PURE__ */ React.createElement("div", { className: "ic" }, "\u{1F4CD}"),
    /* @__PURE__ */ React.createElement("div", { className: "txt" }, /* @__PURE__ */ React.createElement("b", null, "Retirar ou combinar comigo"), /* @__PURE__ */ React.createElement("span", null, "Voc\xEA \xE9 de Gaspar ou regi\xE3o? Chega em at\xE9 2 dias \xFAteis, combinando o hor\xE1rio por WhatsApp")),
    /* @__PURE__ */ React.createElement("div", { className: "price free" }, "Gr\xE1tis"),
    /* @__PURE__ */ React.createElement("div", { className: "radio" })
  )))), /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("div", { className: "panel" }, /* @__PURE__ */ React.createElement("h3", null, "Resumo do pedido"), /* @__PURE__ */ React.createElement("div", { className: "summary-items" }, items.map((item) => /* @__PURE__ */ React.createElement("div", { className: "summary-item", key: `${item.produtoId}-${item.tipoVenda || "u"}` }, /* @__PURE__ */ React.createElement("div", { className: "thumb" }, "\u{1F6D2}"), /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("div", { className: "name" }, item.nome), /* @__PURE__ */ React.createElement("div", { className: "qty" }, "Qtd: ", item.quantidade, item.tipoVenda === "caixa_fechada" ? " caixa(s)" : item.tipoVenda === "conjunto" ? " conjunto(s)" : "")), /* @__PURE__ */ React.createElement("div", { className: "price" }, "R$ ", formatPreco9(precoComDescontoQtd(item) * item.quantidade))))), /* @__PURE__ */ React.createElement("div", { className: "summary-row" }, /* @__PURE__ */ React.createElement("span", null, "Subtotal"), /* @__PURE__ */ React.createElement("span", null, "R$ ", formatPreco9(subtotal))), cupom && /* @__PURE__ */ React.createElement("div", { className: "summary-row" }, /* @__PURE__ */ React.createElement("span", null, "Cupom ", cupom.codigo), /* @__PURE__ */ React.createElement("span", { className: "green" }, "- R$ ", formatPreco9(desconto))), /* @__PURE__ */ React.createElement("div", { className: "summary-row" }, /* @__PURE__ */ React.createElement("span", null, "Frete"), freteSelecionado ? /* @__PURE__ */ React.createElement("span", { className: valorFrete === 0 ? "green" : "" }, valorFrete === 0 ? "Gr\xE1tis" : `R$ ${formatPreco9(valorFrete)}`) : /* @__PURE__ */ React.createElement("span", { className: "pending" }, "a calcular")), /* @__PURE__ */ React.createElement("div", { className: "summary-row total" }, /* @__PURE__ */ React.createElement("span", null, "Total"), /* @__PURE__ */ React.createElement("span", null, "R$ ", formatPreco9(total))), erroAvancar && /* @__PURE__ */ React.createElement("div", { className: "form-erro", style: { marginBottom: "10px" } }, erroAvancar), /* @__PURE__ */ React.createElement("button", { className: "btn-primary", onClick: irParaPagamento }, "Ir para o pagamento"), /* @__PURE__ */ React.createElement("div", { className: "trust-mini" }, "\u{1F69A} Despacho do pedido em at\xE9 1-2 dias \xFAteis"), /* @__PURE__ */ React.createElement("div", { className: "trust-mini" }, "\u{1F512} Seus dados est\xE3o protegidos ", /* @__PURE__ */ React.createElement("img", { src: "/mercadopago-logo.png", alt: "Mercado Pago", className: "mp-logo-inline" })))))));
}

// src/pages/checkout/DadosPessoais.jsx
import { useEffect as useEffect19, useState as useState22 } from "react";
import { Link as Link5, useNavigate as useNavigate8 } from "react-router-dom";
var VAZIO = {
  email: "",
  primeiroNome: "",
  ultimoNome: "",
  cpf: "",
  telefone: "",
  pessoaJuridica: false,
  razaoSocial: "",
  cnpj: "",
  aceitaPromocoes: false
};
function CheckoutDadosPessoais() {
  const navigate = useNavigate8();
  const { items } = useCart();
  const { recarregar } = useUser();
  const [form, setForm] = useState22(VAZIO);
  const [erro, setErro] = useState22("");
  const [contaExistente, setContaExistente] = useState22(false);
  const [carregando, setCarregando] = useState22(false);
  useEffect19(() => {
    if (localStorage.getItem("token")) {
      navigate("/checkout/endereco");
      return;
    }
    if (items.length === 0) {
      navigate("/");
    }
  }, []);
  function camposFaltando() {
    const faltando = [];
    if (!form.email.trim()) faltando.push("E-mail");
    if (!form.primeiroNome.trim()) faltando.push("Primeiro nome");
    if (!form.ultimoNome.trim()) faltando.push("\xDAltimo nome");
    if (form.pessoaJuridica) {
      if (!form.razaoSocial.trim()) faltando.push("Raz\xE3o social");
      if (!form.cnpj.trim()) faltando.push("CNPJ");
    }
    return faltando;
  }
  async function handleSubmit(e) {
    e.preventDefault();
    setErro("");
    setContaExistente(false);
    const faltando = camposFaltando();
    if (faltando.length > 0) {
      setErro(`Preencha os campos obrigat\xF3rios para continuar: ${faltando.join(", ")}.`);
      return;
    }
    setCarregando(true);
    try {
      const { token } = await criarContaConvidado({
        nome: form.primeiroNome,
        sobrenome: form.ultimoNome,
        email: form.email,
        cpf: form.cpf,
        telefone: form.telefone,
        razaoSocial: form.pessoaJuridica ? form.razaoSocial : void 0,
        cnpj: form.pessoaJuridica ? form.cnpj : void 0,
        aceitaPromocoes: form.aceitaPromocoes
      });
      localStorage.setItem("token", token);
      recarregar();
      navigate("/checkout/endereco");
    } catch (err) {
      setErro(err.message);
      if (err.message.includes("J\xE1 existe uma conta")) setContaExistente(true);
    } finally {
      setCarregando(false);
    }
  }
  return /* @__PURE__ */ React.createElement("div", { className: "checkout-page" }, /* @__PURE__ */ React.createElement(CheckoutHeader, null), /* @__PURE__ */ React.createElement("div", { className: "page active" }, /* @__PURE__ */ React.createElement("div", { className: "wrap", style: { maxWidth: 560 } }, /* @__PURE__ */ React.createElement("div", { className: "panel" }, /* @__PURE__ */ React.createElement("div", { style: { display: "flex", alignItems: "center", gap: 10, marginBottom: 6 } }, /* @__PURE__ */ React.createElement(
    "span",
    {
      style: {
        width: 28,
        height: 28,
        borderRadius: "50%",
        background: "var(--ro-yellow, #FF7A00)",
        color: "#fff",
        fontWeight: 800,
        fontSize: 14,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        flexShrink: 0
      }
    },
    "1"
  ), /* @__PURE__ */ React.createElement("h3", { style: { margin: 0 } }, "Dados pessoais")), /* @__PURE__ */ React.createElement("p", { className: "hint", style: { marginBottom: 18 } }, "Solicitamos apenas as informa\xE7\xF5es essenciais para fazer seu pedido."), erro && /* @__PURE__ */ React.createElement("div", { className: "form-erro" }, erro, contaExistente && /* @__PURE__ */ React.createElement(React.Fragment, null, " ", /* @__PURE__ */ React.createElement(Link5, { className: "link-yellow", to: "/login?redirect=/checkout/endereco" }, "Fazer login"))), /* @__PURE__ */ React.createElement("form", { onSubmit: handleSubmit }, /* @__PURE__ */ React.createElement("div", { className: "field" }, /* @__PURE__ */ React.createElement("label", null, "E-mail"), /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "email",
      placeholder: "seuemail@exemplo.com",
      value: form.email,
      onChange: (e) => setForm({ ...form, email: e.target.value })
    }
  )), /* @__PURE__ */ React.createElement("div", { className: "field-row" }, /* @__PURE__ */ React.createElement("div", { className: "field" }, /* @__PURE__ */ React.createElement("label", null, "Primeiro nome"), /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "text",
      placeholder: "Seu nome",
      value: form.primeiroNome,
      onChange: (e) => setForm({ ...form, primeiroNome: e.target.value })
    }
  )), /* @__PURE__ */ React.createElement("div", { className: "field" }, /* @__PURE__ */ React.createElement("label", null, "\xDAltimo nome"), /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "text",
      placeholder: "Seu sobrenome",
      value: form.ultimoNome,
      onChange: (e) => setForm({ ...form, ultimoNome: e.target.value })
    }
  ))), /* @__PURE__ */ React.createElement("div", { className: "field-row" }, /* @__PURE__ */ React.createElement("div", { className: "field" }, /* @__PURE__ */ React.createElement("label", null, "CPF (opcional)"), /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "text",
      placeholder: "000.000.000-00",
      value: form.cpf,
      onChange: (e) => setForm({ ...form, cpf: e.target.value })
    }
  )), /* @__PURE__ */ React.createElement("div", { className: "field" }, /* @__PURE__ */ React.createElement("label", null, "Telefone"), /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "tel",
      placeholder: "(00) 00000-0000",
      value: form.telefone,
      onChange: (e) => setForm({ ...form, telefone: e.target.value })
    }
  ))), /* @__PURE__ */ React.createElement(
    "button",
    {
      type: "button",
      className: "link-yellow",
      style: { background: "none", border: "none", padding: 0, cursor: "pointer", fontSize: 13 },
      onClick: () => setForm({ ...form, pessoaJuridica: !form.pessoaJuridica })
    },
    form.pessoaJuridica ? "\u2212 Remover dados de pessoa jur\xEDdica" : "+ Incluir dados de pessoa jur\xEDdica"
  ), form.pessoaJuridica && /* @__PURE__ */ React.createElement("div", { className: "field-row", style: { marginTop: 10 } }, /* @__PURE__ */ React.createElement("div", { className: "field" }, /* @__PURE__ */ React.createElement("label", null, "Raz\xE3o social"), /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "text",
      value: form.razaoSocial,
      onChange: (e) => setForm({ ...form, razaoSocial: e.target.value })
    }
  )), /* @__PURE__ */ React.createElement("div", { className: "field" }, /* @__PURE__ */ React.createElement("label", null, "CNPJ"), /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "text",
      placeholder: "00.000.000/0000-00",
      value: form.cnpj,
      onChange: (e) => setForm({ ...form, cnpj: e.target.value })
    }
  ))), /* @__PURE__ */ React.createElement("label", { className: "checkbox", style: { margin: "14px 0 20px" } }, /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "checkbox",
      checked: form.aceitaPromocoes,
      onChange: (e) => setForm({ ...form, aceitaPromocoes: e.target.checked })
    }
  ), "Quero receber e-mails com promo\xE7\xF5es e novidades do Radar de Ofertas."), /* @__PURE__ */ React.createElement("button", { type: "submit", className: "btn-primary", style: { width: "100%" }, disabled: carregando }, carregando ? "Avan\xE7ando..." : "Ir para a entrega")), /* @__PURE__ */ React.createElement("p", { className: "switch-line", style: { marginTop: 16 } }, "J\xE1 tem conta?", " ", /* @__PURE__ */ React.createElement(Link5, { className: "link-yellow", to: "/login?redirect=/checkout/endereco" }, "Entrar"))))));
}

// src/pages/checkout/Pagamento.jsx
import { useEffect as useEffect20, useRef as useRef5, useState as useState23 } from "react";
import { useLocation as useLocation2, useNavigate as useNavigate9 } from "react-router-dom";
function formatPreco10(valor) {
  return Number(valor).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function apenasNumeros(valor) {
  return (valor || "").replace(/\D/g, "");
}
function extrairDiasPrazo(prazoTexto) {
  if (!prazoTexto) return null;
  const match = String(prazoTexto).match(/(\d+)/);
  return match ? Number(match[1]) : null;
}
function CheckoutPagamento() {
  const navigate = useNavigate9();
  const location = useLocation2();
  const { items, subtotal, desconto, cupom } = useCart();
  const endereco = location.state?.endereco;
  const frete = location.state?.frete;
  const [usuario, setUsuario] = useState23(null);
  const [metodo, setMetodo] = useState23("pix");
  const [cpf, setCpf] = useState23("");
  const [cartao, setCartao] = useState23({ numero: "", nome: "", validade: "", cvv: "" });
  const [parcelas, setParcelas] = useState23(1);
  const [installmentOptions, setInstallmentOptions] = useState23([]);
  const [paymentMethodId, setPaymentMethodId] = useState23(null);
  const [issuerId, setIssuerId] = useState23(null);
  const [carregandoParcelas, setCarregandoParcelas] = useState23(false);
  const mpRef = useRef5(null);
  const [etapa, setEtapa] = useState23("form");
  const [erro, setErro] = useState23("");
  const [resultado, setResultado] = useState23(null);
  const pollRef = useRef5(null);
  const conversionFiredRef = useRef5(false);
  useEffect20(() => {
    return () => clearInterval(pollRef.current);
  }, []);
  useEffect20(() => {
    if (etapa === "success" && !conversionFiredRef.current) {
      conversionFiredRef.current = true;
      if (typeof window !== "undefined" && typeof window.gtag === "function") {
        window.gtag("event", "purchase", {
          transaction_id: String(resultado?.numero || resultado?.pedidoNumero || ""),
          value: Number(total) || 0,
          currency: "BRL",
          items: items.map((i) => ({
            item_id: i.produtoId,
            item_name: i.nome,
            quantity: i.quantidade,
            price: precoComDescontoQtd(i)
          }))
        });
        window.gtag("event", "conversion", {
          send_to: "AW-18483620778/jpf8CIy7zpIdEKrX1u1E",
          value: Number(total) || 0,
          currency: "BRL",
          transaction_id: String(resultado?.numero || resultado?.pedidoNumero || "")
        });
      }
    }
  }, [etapa]);
  const valorFrete = Number(frete?.valor || 0);
  const total = subtotal - desconto + valorFrete;
  const totalExibido = metodo === "cartao" ? precoComTaxaCartao(total, parcelas) : total;
  const ehEntregaCombinada = frete?.id === "combinar";
  const numeroCartaoDigitos = apenasNumeros(cartao.numero);
  const cartaoBin = numeroCartaoDigitos.slice(0, 6);
  function getMp() {
    if (!mpRef.current) {
      mpRef.current = new window.MercadoPago(import.meta.env.VITE_MERCADOPAGO_PUBLIC_KEY, { locale: "pt-BR" });
    }
    return mpRef.current;
  }
  useEffect20(() => {
    if (cartaoBin.length < 6) {
      setInstallmentOptions([]);
      setPaymentMethodId(null);
      setIssuerId(null);
      return;
    }
    let cancelado = false;
    setCarregandoParcelas(true);
    const mp = getMp();
    Promise.all([
      mp.getPaymentMethods({ bin: cartaoBin }),
      mp.getInstallments({ bin: cartaoBin, amount: String(total) })
    ]).then(([metodosResp, parcelasResp]) => {
      if (cancelado) return;
      setPaymentMethodId(metodosResp.results?.[0]?.id || null);
      const opcoes = parcelasResp?.[0]?.payer_costs || [];
      setInstallmentOptions(opcoes);
      setIssuerId(parcelasResp?.[0]?.issuer?.id || null);
      setParcelas((atual) => opcoes.some((o) => o.installments === atual) ? atual : opcoes[0]?.installments || 1);
    }).catch(() => {
      if (!cancelado) {
        setInstallmentOptions([]);
        setPaymentMethodId(null);
        setIssuerId(null);
      }
    }).finally(() => {
      if (!cancelado) setCarregandoParcelas(false);
    });
    return () => {
      cancelado = true;
    };
  }, [cartaoBin, total]);
  useEffect20(() => {
    if (!localStorage.getItem("token")) {
      navigate("/login");
      return;
    }
    if (!endereco || !frete) {
      navigate("/checkout/endereco");
      return;
    }
    getMe().then(setUsuario);
  }, []);
  useEffect20(() => {
    return () => clearInterval(pollRef.current);
  }, []);
  function dadosBase() {
    return {
      itens: items.map((i) => ({ produtoId: i.produtoId, quantidade: i.quantidade, tipoVenda: i.tipoVenda })),
      enderecoId: endereco.id,
      frete: { valor: valorFrete, transportadora: frete.transportadora, prazo: frete.prazo },
      cupomCodigo: cupom?.codigo,
      nome: usuario.nome,
      email: usuario.email,
      cpf: apenasNumeros(cpf)
    };
  }
  function iniciarPolling(pedidoId) {
    pollRef.current = setInterval(async () => {
      const res = await statusPagamento(pedidoId);
      if (res.status === "pago") {
        clearInterval(pollRef.current);
        setResultado({ numero: res.numero });
        setEtapa("success");
      }
    }, 5e3);
  }
  async function pagarComPix() {
    setErro("");
    if (apenasNumeros(cpf).length !== 11) {
      setErro("Informe um CPF v\xE1lido para continuar.");
      return;
    }
    setEtapa("processando");
    try {
      const res = await pagarPix(dadosBase());
      setResultado(res);
      registrarEvento("pedido_criado");
      setEtapa("pix-aguardando");
      iniciarPolling(res.pedidoId);
    } catch (err) {
      setErro(err.message);
      setEtapa("form");
    }
  }
  async function confirmarPagamentoNaEntrega() {
    setErro("");
    setEtapa("processando");
    try {
      const res = await confirmarPedidoCombinar(dadosBase());
      setResultado(res);
      registrarEvento("pedido_criado");
      setEtapa("combinar-entrega");
    } catch (err) {
      setErro(err.message);
      setEtapa("form");
    }
  }
  async function pagarComCartao(e) {
    e.preventDefault();
    setErro("");
    if (apenasNumeros(cpf).length !== 11) {
      setErro("Informe um CPF v\xE1lido para continuar.");
      return;
    }
    if (!paymentMethodId) {
      setErro("N\xE3o foi poss\xEDvel identificar a bandeira do cart\xE3o.");
      return;
    }
    setEtapa("processando");
    try {
      const [mes, ano] = cartao.validade.split("/").map((s) => s.trim());
      const numeroCartao = apenasNumeros(cartao.numero);
      const mp = getMp();
      const tokenResp = await mp.createCardToken({
        cardNumber: numeroCartao,
        cardholderName: cartao.nome,
        cardExpirationMonth: mes,
        cardExpirationYear: ano?.length === 2 ? `20${ano}` : ano,
        securityCode: cartao.cvv,
        identificationType: "CPF",
        identificationNumber: apenasNumeros(cpf)
      });
      const res = await pagarCartao({
        ...dadosBase(),
        token: tokenResp.id,
        installments: parcelas,
        paymentMethodId,
        issuerId
      });
      setResultado(res);
      registrarEvento("pedido_criado");
      if (res.status === "approved") {
        setEtapa("success");
      } else if (res.status === "rejected") {
        setEtapa("failure");
      } else {
        setEtapa("cartao-pendente");
        iniciarPolling(res.pedidoId);
      }
    } catch (err) {
      setErro(err.message);
      setEtapa("form");
    }
  }
  async function pagarComBoleto() {
    setErro("");
    if (apenasNumeros(cpf).length !== 11) {
      setErro("Informe um CPF v\xE1lido para continuar.");
      return;
    }
    setEtapa("processando");
    try {
      const res = await pagarBoleto({ ...dadosBase(), endereco });
      setResultado(res);
      registrarEvento("pedido_criado");
      setEtapa("boleto-gerado");
      iniciarPolling(res.pedidoId);
    } catch (err) {
      setErro(err.message);
      setEtapa("form");
    }
  }
  if (!usuario || !endereco || !frete) {
    return /* @__PURE__ */ React.createElement("div", { className: "checkout-page" }, /* @__PURE__ */ React.createElement(CheckoutHeader, null), /* @__PURE__ */ React.createElement("p", { className: "empty-state" }, "Carregando..."));
  }
  const diasPrazoFrete = extrairDiasPrazo(frete.prazo);
  const previsaoEntregaDias = diasPrazoFrete != null ? diasPrazoFrete + 2 : null;
  return /* @__PURE__ */ React.createElement("div", { className: "checkout-page" }, /* @__PURE__ */ React.createElement(CheckoutHeader, null), /* @__PURE__ */ React.createElement(CheckoutSteps, { atual: 3 }), etapa === "processando" && /* @__PURE__ */ React.createElement("div", { className: "processing" }, /* @__PURE__ */ React.createElement("div", { className: "spinner" }), /* @__PURE__ */ React.createElement("h2", null, "Processando pagamento..."), /* @__PURE__ */ React.createElement("p", null, "Isso leva s\xF3 alguns segundos, n\xE3o feche esta p\xE1gina.")), etapa === "pix-aguardando" && /* @__PURE__ */ React.createElement("div", { className: "wrap" }, /* @__PURE__ */ React.createElement("div", { className: "result" }, /* @__PURE__ */ React.createElement("div", { className: "pix-box" }, /* @__PURE__ */ React.createElement("div", { className: "qr" }, resultado.qrCodeBase64 ? /* @__PURE__ */ React.createElement("img", { src: `data:image/png;base64,${resultado.qrCodeBase64}`, alt: "QR Code Pix" }) : "\u25A6"), /* @__PURE__ */ React.createElement("p", { style: { fontSize: "13px", marginBottom: "10px" } }, "Escaneie o QR Code com o app do seu banco"), /* @__PURE__ */ React.createElement("div", { className: "copia" }, /* @__PURE__ */ React.createElement("input", { type: "text", readOnly: true, value: resultado.qrCode || "" }), /* @__PURE__ */ React.createElement("button", { onClick: () => navigator.clipboard.writeText(resultado.qrCode || "") }, "Copiar")), /* @__PURE__ */ React.createElement("p", { className: "pix-note" }, "O pedido \xE9 confirmado automaticamente ap\xF3s o pagamento")))), etapa === "cartao-pendente" && /* @__PURE__ */ React.createElement("div", { className: "wrap" }, /* @__PURE__ */ React.createElement("div", { className: "result" }, /* @__PURE__ */ React.createElement("div", { className: "boleto-box" }, /* @__PURE__ */ React.createElement("div", { className: "icon" }, "\u23F3"), /* @__PURE__ */ React.createElement("p", null, "Seu pagamento est\xE1 em an\xE1lise pela operadora do cart\xE3o. Assim que for aprovado, seu pedido ser\xE1 confirmado automaticamente aqui.")))), etapa === "boleto-gerado" && /* @__PURE__ */ React.createElement("div", { className: "wrap" }, /* @__PURE__ */ React.createElement("div", { className: "result" }, /* @__PURE__ */ React.createElement("div", { className: "boleto-box" }, /* @__PURE__ */ React.createElement("div", { className: "icon" }, "\u{1F9FE}"), /* @__PURE__ */ React.createElement("p", null, "O boleto foi gerado. O pedido \xE9 liberado assim que o pagamento for compensado."), /* @__PURE__ */ React.createElement("a", { className: "btn-outline-dark", href: resultado.boletoUrl, target: "_blank", rel: "noreferrer" }, "Ver boleto")))), etapa === "combinar-entrega" && /* @__PURE__ */ React.createElement("div", { className: "wrap" }, /* @__PURE__ */ React.createElement("div", { className: "result" }, /* @__PURE__ */ React.createElement("div", { className: "result-icon ok" }, "\u2713"), /* @__PURE__ */ React.createElement("h2", null, "Pedido confirmado!"), /* @__PURE__ */ React.createElement("p", null, "Chega em at\xE9 2 dias \xFAteis. Fale com a gente agora no WhatsApp para combinar o dia, hor\xE1rio e o pagamento."), /* @__PURE__ */ React.createElement("div", { className: "order-number" }, "#", resultado.pedidoNumero), /* @__PURE__ */ React.createElement("div", { className: "result-actions" }, /* @__PURE__ */ React.createElement(
    "a",
    {
      className: "btn-whatsapp",
      href: `https://wa.me/${EMPRESA.whatsapp}?text=${encodeURIComponent(
        `Ol\xE1! Fiz o pedido #${resultado.pedidoNumero} no Radar de Ofertas e escolhi combinar a retirada/entrega. Podemos combinar o dia, hor\xE1rio e o pagamento?`
      )}`,
      target: "_blank",
      rel: "noreferrer"
    },
    "\u{1F4AC} Falar no WhatsApp"
  ), /* @__PURE__ */ React.createElement("button", { className: "btn-outline-dark", style: { marginTop: "10px" }, onClick: () => navigate("/") }, "Continuar comprando")))), etapa === "success" && /* @__PURE__ */ React.createElement("div", { className: "wrap" }, /* @__PURE__ */ React.createElement("div", { className: "result" }, /* @__PURE__ */ React.createElement("div", { className: "result-icon ok" }, "\u2713"), /* @__PURE__ */ React.createElement("h2", null, "Pedido confirmado!"), /* @__PURE__ */ React.createElement("p", null, "Recebemos seu pagamento e j\xE1 estamos preparando tudo."), previsaoEntregaDias != null && /* @__PURE__ */ React.createElement("p", { style: { fontSize: "13px", color: "#46536B", marginTop: "-6px", marginBottom: "10px" } }, "\u{1F4E6} Previs\xE3o de chegada: at\xE9 ", previsaoEntregaDias, " dias \xFAteis"), /* @__PURE__ */ React.createElement("div", { className: "order-number" }, "#", resultado.numero || resultado.pedidoNumero), /* @__PURE__ */ React.createElement("div", { className: "result-actions" }, /* @__PURE__ */ React.createElement("button", { className: "btn-primary", style: { marginTop: 0 }, onClick: () => navigate("/") }, "Continuar comprando")))), etapa === "failure" && /* @__PURE__ */ React.createElement("div", { className: "wrap" }, /* @__PURE__ */ React.createElement("div", { className: "result" }, /* @__PURE__ */ React.createElement("div", { className: "result-icon fail" }, "\u2715"), /* @__PURE__ */ React.createElement("h2", null, "N\xE3o foi poss\xEDvel confirmar o pagamento"), /* @__PURE__ */ React.createElement("p", null, "Seu pedido foi salvo, mas o pagamento n\xE3o passou."), /* @__PURE__ */ React.createElement("div", { className: "fail-reason" }, resultado.statusDetail || "Cart\xE3o recusado pela operadora."), /* @__PURE__ */ React.createElement("div", { className: "result-actions" }, /* @__PURE__ */ React.createElement("button", { className: "btn-primary", style: { marginTop: 0 }, onClick: () => setEtapa("form") }, "Tentar novamente")))), etapa === "form" && /* @__PURE__ */ React.createElement("div", { className: "page active" }, /* @__PURE__ */ React.createElement("div", { className: "wrap checkout-grid" }, /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("div", { className: "panel" }, /* @__PURE__ */ React.createElement("h3", null, "Forma de pagamento"), erro && /* @__PURE__ */ React.createElement("div", { className: "form-erro" }, erro), /* @__PURE__ */ React.createElement("div", { className: "field" }, /* @__PURE__ */ React.createElement("label", null, "CPF do titular"), /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "text",
      placeholder: "000.000.000-00",
      value: cpf,
      onChange: (e) => setCpf(e.target.value)
    }
  )), /* @__PURE__ */ React.createElement("div", { className: "method-options" }, /* @__PURE__ */ React.createElement("div", { className: `method-card${metodo === "pix" ? " selected" : ""}`, onClick: () => setMetodo("pix") }, /* @__PURE__ */ React.createElement("div", { className: "ic" }, "\u{1F4B0}"), /* @__PURE__ */ React.createElement("div", { className: "txt" }, /* @__PURE__ */ React.createElement("b", null, "Pix"), /* @__PURE__ */ React.createElement("span", null, "Aprova\xE7\xE3o imediata")), /* @__PURE__ */ React.createElement("div", { className: "radio" })), /* @__PURE__ */ React.createElement("div", { className: `method-card${metodo === "cartao" ? " selected" : ""}`, onClick: () => setMetodo("cartao") }, /* @__PURE__ */ React.createElement("div", { className: "ic" }, "\u{1F4B3}"), /* @__PURE__ */ React.createElement("div", { className: "txt" }, /* @__PURE__ */ React.createElement("b", null, "Cart\xE3o de cr\xE9dito"), /* @__PURE__ */ React.createElement("span", null, "Em at\xE9 12x")), /* @__PURE__ */ React.createElement("div", { className: "radio" })), /* @__PURE__ */ React.createElement("div", { className: `method-card${metodo === "boleto" ? " selected" : ""}`, onClick: () => setMetodo("boleto") }, /* @__PURE__ */ React.createElement("div", { className: "ic" }, "\u{1F9FE}"), /* @__PURE__ */ React.createElement("div", { className: "txt" }, /* @__PURE__ */ React.createElement("b", null, "Boleto banc\xE1rio"), /* @__PURE__ */ React.createElement("span", null, "Compensa\xE7\xE3o em at\xE9 2 dias \xFAteis")), /* @__PURE__ */ React.createElement("div", { className: "radio" }))), metodo === "pix" && /* @__PURE__ */ React.createElement("div", { className: "method-detail show" }, /* @__PURE__ */ React.createElement("p", { style: { fontSize: "13px", color: "#46536B", marginBottom: "14px" } }, "Ao confirmar, vamos gerar um QR Code Pix para voc\xEA pagar."), /* @__PURE__ */ React.createElement("button", { className: "btn-primary", onClick: pagarComPix }, "Gerar Pix"), ehEntregaCombinada && /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("div", { className: "pix-ou-divisor" }, "ou"), /* @__PURE__ */ React.createElement("p", { style: { fontSize: "13px", color: "#46536B", marginBottom: "14px" } }, "Pague na hora da entrega/retirada: o Pix \xE9 combinado direto com a gente pelo WhatsApp."), /* @__PURE__ */ React.createElement("button", { className: "btn-outline-dark", onClick: confirmarPagamentoNaEntrega }, "Pagar na entrega"))), metodo === "cartao" && /* @__PURE__ */ React.createElement("form", { className: "method-detail show", onSubmit: pagarComCartao }, /* @__PURE__ */ React.createElement("div", { className: "field" }, /* @__PURE__ */ React.createElement("label", null, "N\xFAmero do cart\xE3o"), /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "text",
      placeholder: "0000 0000 0000 0000",
      value: cartao.numero,
      onChange: (e) => setCartao({ ...cartao, numero: e.target.value }),
      required: true
    }
  )), /* @__PURE__ */ React.createElement("div", { className: "field" }, /* @__PURE__ */ React.createElement("label", null, "Nome impresso no cart\xE3o"), /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "text",
      placeholder: "Como est\xE1 no cart\xE3o",
      value: cartao.nome,
      onChange: (e) => setCartao({ ...cartao, nome: e.target.value }),
      required: true
    }
  )), /* @__PURE__ */ React.createElement("div", { className: "field-row" }, /* @__PURE__ */ React.createElement("div", { className: "field" }, /* @__PURE__ */ React.createElement("label", null, "Validade"), /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "text",
      placeholder: "MM/AA",
      value: cartao.validade,
      onChange: (e) => setCartao({ ...cartao, validade: e.target.value }),
      required: true
    }
  )), /* @__PURE__ */ React.createElement("div", { className: "field" }, /* @__PURE__ */ React.createElement("label", null, "CVV"), /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "text",
      placeholder: "000",
      value: cartao.cvv,
      onChange: (e) => setCartao({ ...cartao, cvv: e.target.value }),
      required: true
    }
  ))), /* @__PURE__ */ React.createElement("div", { className: "field" }, /* @__PURE__ */ React.createElement("label", null, "Parcelas"), /* @__PURE__ */ React.createElement(
    "select",
    {
      value: parcelas,
      onChange: (e) => setParcelas(Number(e.target.value)),
      disabled: carregandoParcelas || installmentOptions.length === 0
    },
    installmentOptions.length === 0 ? /* @__PURE__ */ React.createElement("option", { value: 1 }, carregandoParcelas ? "Calculando parcelas..." : "Digite o n\xFAmero do cart\xE3o") : installmentOptions.map((opt) => {
      const totalParcela = precoComTaxaCartao(total, opt.installments);
      const valorParcela = totalParcela / opt.installments;
      return /* @__PURE__ */ React.createElement("option", { key: opt.installments, value: opt.installments }, opt.installments, "x de R$ ", formatPreco10(valorParcela), " \u2014 total R$ ", formatPreco10(totalParcela));
    })
  )), /* @__PURE__ */ React.createElement("button", { className: "btn-primary", type: "submit" }, "Pagar com cart\xE3o")), metodo === "boleto" && /* @__PURE__ */ React.createElement("div", { className: "method-detail show" }, /* @__PURE__ */ React.createElement("div", { className: "boleto-box" }, /* @__PURE__ */ React.createElement("div", { className: "icon" }, "\u{1F9FE}"), /* @__PURE__ */ React.createElement("p", null, "O boleto ser\xE1 gerado ap\xF3s a confirma\xE7\xE3o e enviado para seu e-mail. O pedido \xE9 liberado assim que o pagamento for compensado."), /* @__PURE__ */ React.createElement("button", { className: "btn-outline-dark", onClick: pagarComBoleto }, "Gerar boleto"))))), /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("div", { className: "panel" }, /* @__PURE__ */ React.createElement("h3", null, "Resumo do pedido"), /* @__PURE__ */ React.createElement("div", { className: "summary-items" }, items.map((item) => /* @__PURE__ */ React.createElement("div", { className: "summary-item", key: `${item.produtoId}-${item.tipoVenda || "u"}` }, /* @__PURE__ */ React.createElement("div", { className: "thumb" }, "\u{1F6D2}"), /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("div", { className: "name" }, item.nome), /* @__PURE__ */ React.createElement("div", { className: "qty" }, "Qtd: ", item.quantidade, item.tipoVenda === "caixa_fechada" ? " caixa(s)" : item.tipoVenda === "conjunto" ? " conjunto(s)" : "")), /* @__PURE__ */ React.createElement("div", { className: "price" }, "R$ ", formatPreco10(precoComDescontoQtd(item) * item.quantidade))))), /* @__PURE__ */ React.createElement("div", { className: "summary-row" }, /* @__PURE__ */ React.createElement("span", null, "Subtotal"), /* @__PURE__ */ React.createElement("span", null, "R$ ", formatPreco10(subtotal))), /* @__PURE__ */ React.createElement("div", { className: "summary-row" }, /* @__PURE__ */ React.createElement("span", null, "Frete"), /* @__PURE__ */ React.createElement("span", { className: valorFrete === 0 ? "green" : "" }, valorFrete === 0 ? "Gr\xE1tis" : `R$ ${formatPreco10(valorFrete)}`)), cupom && /* @__PURE__ */ React.createElement("div", { className: "summary-row" }, /* @__PURE__ */ React.createElement("span", null, "Cupom ", cupom.codigo), /* @__PURE__ */ React.createElement("span", { className: "green" }, "- R$ ", formatPreco10(desconto))), /* @__PURE__ */ React.createElement("div", { className: "summary-row total" }, /* @__PURE__ */ React.createElement("span", null, "Total", metodo === "cartao" ? ` (no cart\xE3o, ${parcelas}x)` : metodo === "pix" ? " no Pix" : " no boleto"), /* @__PURE__ */ React.createElement("span", null, "R$ ", formatPreco10(totalExibido))), metodo === "cartao" && /* @__PURE__ */ React.createElement("div", { className: "summary-row", style: { fontSize: "12px", color: "#6B7690" } }, /* @__PURE__ */ React.createElement("span", null, "Taxa do cart\xE3o (", parcelas, "x)"), /* @__PURE__ */ React.createElement("span", null, "+ R$ ", formatPreco10(totalExibido - total))), /* @__PURE__ */ React.createElement("div", { className: "trust-mini" }, "\u{1F512} Seus dados est\xE3o protegidos ", /* @__PURE__ */ React.createElement("img", { src: "/mercadopago-logo.png", alt: "Mercado Pago", className: "mp-logo-inline" })))))));
}

// src/pages/admin/AdminLogin.jsx
import { useState as useState24 } from "react";
import { useNavigate as useNavigate10 } from "react-router-dom";

// src/services/adminApi.js
var API_URL2 = import.meta.env.VITE_API_URL || "http://localhost:3333/api";
function authHeaders2() {
  const token = localStorage.getItem("admin_token");
  return token ? { Authorization: `Bearer ${token}` } : {};
}
async function request2(path, options = {}) {
  const response = await fetch(`${API_URL2}${path}`, {
    ...options,
    headers: { ...authHeaders2(), ...options.headers }
  });
  if (response.status === 204) return null;
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(data?.erro || `Erro ao chamar ${path}: ${response.status}`);
  }
  return data;
}
function post2(path, body) {
  return request2(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
}
function put(path, body) {
  return request2(path, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
}
function del2(path) {
  return request2(path, { method: "DELETE" });
}
function adminLogin(dados) {
  return post2("/admin/auth/login", dados);
}
function getAdminMe() {
  return request2("/admin/auth/me");
}
function getAdminDashboard(periodo) {
  return request2(periodo ? `/admin/dashboard?periodo=${periodo}` : "/admin/dashboard");
}
function getAdminAnalytics(periodo) {
  return request2(periodo ? `/admin/analytics?periodo=${periodo}` : "/admin/analytics");
}
function getAdminContas({ busca, pagina } = {}) {
  const params = new URLSearchParams();
  if (busca) params.set("busca", busca);
  if (pagina) params.set("pagina", pagina);
  const query = params.toString();
  return request2(`/admin/analytics/contas${query ? `?${query}` : ""}`);
}
function getAdminCategorias() {
  return request2("/admin/categorias");
}
function criarAdminCategoria(dados) {
  return post2("/admin/categorias", dados);
}
function atualizarAdminCategoria(id, dados) {
  return put(`/admin/categorias/${id}`, dados);
}
function excluirAdminCategoria(id) {
  return del2(`/admin/categorias/${id}`);
}
function getAdminProdutos() {
  return request2("/admin/produtos");
}
function getAdminProduto(id) {
  return request2(`/admin/produtos/${id}`);
}
function criarAdminProduto(dados) {
  return post2("/admin/produtos", dados);
}
function atualizarAdminProduto(id, dados) {
  return put(`/admin/produtos/${id}`, dados);
}
function excluirAdminProduto(id) {
  return del2(`/admin/produtos/${id}`);
}
function adicionarImagemProduto(id, url, tipo = "caixa") {
  return post2(`/admin/produtos/${id}/imagens`, { url, tipo });
}
function removerImagemProduto(id, imagemId) {
  return del2(`/admin/produtos/${id}/imagens/${imagemId}`);
}
function adicionarDescontoProduto(id, dados) {
  return post2(`/admin/produtos/${id}/descontos`, dados);
}
function removerDescontoProduto(id, descontoId) {
  return del2(`/admin/produtos/${id}/descontos/${descontoId}`);
}
function simularFreteRegioes(dados) {
  return post2("/admin/produtos/simular-frete-regioes", dados);
}
function getConfigLoja() {
  return request2("/admin/config");
}
function atualizarConfigLoja(dados) {
  return put("/admin/config", dados);
}
function getAdminCupons() {
  return request2("/admin/cupons");
}
function criarAdminCupom(dados) {
  return post2("/admin/cupons", dados);
}
function atualizarAdminCupom(id, dados) {
  return put(`/admin/cupons/${id}`, dados);
}
function getAdminPedidos() {
  return request2("/admin/pedidos");
}
function getAdminPedido(id) {
  return request2(`/admin/pedidos/${id}`);
}
function atualizarStatusPedido(id, status) {
  return put(`/admin/pedidos/${id}/status`, { status });
}
function excluirAdminPedido(id) {
  return del2(`/admin/pedidos/${id}`);
}
function getAdminDestaque() {
  return request2("/admin/destaque");
}
function ativarAdminDestaque(dados) {
  return post2("/admin/destaque", dados);
}
function desativarAdminDestaque() {
  return put("/admin/destaque/desativar", {});
}

// src/pages/admin/AdminLogin.jsx
function AdminLogin() {
  const navigate = useNavigate10();
  const [form, setForm] = useState24({ email: "", senha: "" });
  const [erro, setErro] = useState24("");
  const [carregando, setCarregando] = useState24(false);
  async function handleSubmit(e) {
    e.preventDefault();
    setErro("");
    setCarregando(true);
    try {
      const { token } = await adminLogin(form);
      localStorage.setItem("admin_token", token);
      navigate("/admin");
    } catch (err) {
      setErro(err.message);
    } finally {
      setCarregando(false);
    }
  }
  return /* @__PURE__ */ React.createElement("div", { className: "admin-app", style: { display: "block" } }, /* @__PURE__ */ React.createElement("div", { className: "admin-login" }, /* @__PURE__ */ React.createElement("div", { className: "admin-login-card" }, /* @__PURE__ */ React.createElement("h2", null, "Painel Administrativo"), /* @__PURE__ */ React.createElement("p", { className: "hint" }, "Radar de Ofertas \u2014 acesso restrito"), erro && /* @__PURE__ */ React.createElement("div", { className: "form-erro" }, erro), /* @__PURE__ */ React.createElement("form", { onSubmit: handleSubmit }, /* @__PURE__ */ React.createElement("div", { className: "field" }, /* @__PURE__ */ React.createElement("label", null, "E-mail"), /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "email",
      value: form.email,
      onChange: (e) => setForm({ ...form, email: e.target.value }),
      required: true
    }
  )), /* @__PURE__ */ React.createElement("div", { className: "field" }, /* @__PURE__ */ React.createElement("label", null, "Senha"), /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "password",
      value: form.senha,
      onChange: (e) => setForm({ ...form, senha: e.target.value }),
      required: true
    }
  )), /* @__PURE__ */ React.createElement("button", { className: "btn btn-yellow", style: { width: "100%" }, type: "submit", disabled: carregando }, carregando ? "Entrando..." : "Entrar")))));
}

// src/components/admin/AdminLayout.jsx
import { useEffect as useEffect21, useState as useState25 } from "react";
import { NavLink, Navigate, Outlet, useNavigate as useNavigate11 } from "react-router-dom";
var ITENS_NAV = [
  {
    grupo: "Vis\xE3o geral",
    itens: [
      { to: "/admin", label: "Dashboard", fim: true },
      { to: "/admin/analytics", label: "Analytics" }
    ]
  },
  {
    grupo: "Cat\xE1logo",
    itens: [
      { to: "/admin/produtos", label: "Produtos" },
      { to: "/admin/categorias", label: "Categorias" }
    ]
  },
  {
    grupo: "Vendas",
    itens: [
      { to: "/admin/pedidos", label: "Pedidos" },
      { to: "/admin/cupons", label: "Cupons" },
      { to: "/admin/destaque", label: "Destaque" }
    ]
  }
];
function AdminLayout() {
  const navigate = useNavigate11();
  const [admin, setAdmin] = useState25(null);
  const [carregando, setCarregando] = useState25(true);
  useEffect21(() => {
    if (!localStorage.getItem("admin_token")) {
      setCarregando(false);
      return;
    }
    getAdminMe().then(setAdmin).catch(() => localStorage.removeItem("admin_token")).finally(() => setCarregando(false));
  }, []);
  function sair() {
    localStorage.removeItem("admin_token");
    navigate("/admin/login");
  }
  if (carregando) return null;
  if (!localStorage.getItem("admin_token") || !admin) return /* @__PURE__ */ React.createElement(Navigate, { to: "/admin/login", replace: true });
  return /* @__PURE__ */ React.createElement("div", { className: "admin-app" }, /* @__PURE__ */ React.createElement("aside", { className: "admin-sidebar" }, /* @__PURE__ */ React.createElement("div", { className: "brand" }, /* @__PURE__ */ React.createElement("img", { src: "/logo.svg", alt: "Radar de Ofertas" }), /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("small", null, "PAINEL ADMIN"))), ITENS_NAV.map((grupo) => /* @__PURE__ */ React.createElement("div", { className: "admin-nav-group", key: grupo.grupo }, /* @__PURE__ */ React.createElement("small", null, grupo.grupo), grupo.itens.map((item) => /* @__PURE__ */ React.createElement(
    NavLink,
    {
      key: item.to,
      to: item.to,
      end: item.fim,
      className: ({ isActive }) => `admin-nav-item${isActive ? " active" : ""}`
    },
    item.label
  ))))), /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("div", { className: "admin-topbar" }, /* @__PURE__ */ React.createElement("h1", null, "Painel Administrativo"), /* @__PURE__ */ React.createElement("div", { className: "user" }, /* @__PURE__ */ React.createElement("div", { className: "avatar" }, admin.nome?.slice(0, 2).toUpperCase() || "RO"), /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("div", { className: "user-name" }, admin.nome), /* @__PURE__ */ React.createElement("button", { className: "user-role", onClick: sair }, "Sair")))), /* @__PURE__ */ React.createElement("div", { className: "admin-main" }, /* @__PURE__ */ React.createElement(Outlet, null))));
}

// src/pages/admin/AdminDashboard.jsx
import { useEffect as useEffect22, useState as useState26 } from "react";
import { Link as Link6 } from "react-router-dom";
function formatPreco11(valor) {
  return Number(valor).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
var DIAS_SEMANA = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "S\xE1b"];
var PERIODOS = [
  { valor: "7d", label: "7 dias" },
  { valor: "30d", label: "30 dias" },
  { valor: "90d", label: "90 dias" }
];
function AdminDashboard() {
  const [dados, setDados] = useState26(null);
  const [periodo, setPeriodo] = useState26("30d");
  const [emailsCopiados, setEmailsCopiados] = useState26(false);
  useEffect22(() => {
    setDados(null);
    getAdminDashboard(periodo).then(setDados);
  }, [periodo]);
  if (!dados) return /* @__PURE__ */ React.createElement("p", { className: "empty-state" }, "Carregando...");
  const maiorVenda = Math.max(...dados.vendasSemana.map((d) => d.total), 1);
  const financeiro = dados.financeiro || {};
  const margemPositiva = (financeiro.margemPercentual || 0) >= 0;
  const corMargem = margemPositiva ? "#1f8a4c" : "var(--ro-red)";
  return /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("div", { style: { display: "flex", justifyContent: "flex-end", gap: 8, marginBottom: 16 } }, PERIODOS.map((p) => /* @__PURE__ */ React.createElement(
    "button",
    {
      key: p.valor,
      type: "button",
      onClick: () => setPeriodo(p.valor),
      style: {
        padding: "6px 14px",
        borderRadius: 999,
        border: "1px solid " + (periodo === p.valor ? "var(--ro-red)" : "#ddd"),
        background: periodo === p.valor ? "var(--ro-red)" : "#fff",
        color: periodo === p.valor ? "#fff" : "#333",
        cursor: "pointer",
        fontSize: 13,
        fontWeight: 600
      }
    },
    p.label
  ))), /* @__PURE__ */ React.createElement("div", { className: "admin-kpi-grid" }, /* @__PURE__ */ React.createElement("div", { className: "admin-kpi-card" }, /* @__PURE__ */ React.createElement("div", { className: "label" }, "Vendas hoje"), /* @__PURE__ */ React.createElement("div", { className: "value" }, "R$ ", formatPreco11(dados.vendasHoje)), /* @__PURE__ */ React.createElement("div", { className: "delta" }, dados.pedidosHoje, " pedido(s)")), /* @__PURE__ */ React.createElement("div", { className: "admin-kpi-card" }, /* @__PURE__ */ React.createElement("div", { className: "label" }, "Pedidos pendentes"), /* @__PURE__ */ React.createElement("div", { className: "value" }, dados.pedidosPendentes), /* @__PURE__ */ React.createElement("div", { className: "delta", style: { color: "#B35900" } }, dados.pedidosPendentes > 0 ? "Precisam de aten\xE7\xE3o" : "Tudo em dia")), /* @__PURE__ */ React.createElement("div", { className: "admin-kpi-card" }, /* @__PURE__ */ React.createElement("div", { className: "label" }, "Ticket m\xE9dio"), /* @__PURE__ */ React.createElement("div", { className: "value" }, "R$ ", formatPreco11(dados.ticketMedio))), /* @__PURE__ */ React.createElement("div", { className: "admin-kpi-card" }, /* @__PURE__ */ React.createElement("div", { className: "label" }, "Produtos ativos"), /* @__PURE__ */ React.createElement("div", { className: "value" }, dados.produtosAtivos), /* @__PURE__ */ React.createElement("div", { className: "delta", style: { color: "var(--ro-red)" } }, dados.estoqueBaixo.length, " com estoque baixo")), /* @__PURE__ */ React.createElement("div", { className: "admin-kpi-card" }, /* @__PURE__ */ React.createElement("div", { className: "label" }, "E-mails para promo\xE7\xF5es"), /* @__PURE__ */ React.createElement("div", { className: "value" }, dados.emailsPromocionais?.total || 0), /* @__PURE__ */ React.createElement("div", { className: "delta" }, "cadastros e convidados que aceitaram receber ofertas"))), /* @__PURE__ */ React.createElement("div", { className: "admin-panel" }, /* @__PURE__ */ React.createElement("div", { className: "admin-panel-head" }, /* @__PURE__ */ React.createElement("h3", null, "Resumo financeiro (", PERIODOS.find((p) => p.valor === periodo)?.label, ")")), /* @__PURE__ */ React.createElement("div", { className: "admin-kpi-grid" }, /* @__PURE__ */ React.createElement("div", { className: "admin-kpi-card" }, /* @__PURE__ */ React.createElement("div", { className: "label" }, "Receita de produtos"), /* @__PURE__ */ React.createElement("div", { className: "value" }, "R$ ", formatPreco11(financeiro.receitaProdutos || 0))), /* @__PURE__ */ React.createElement("div", { className: "admin-kpi-card" }, /* @__PURE__ */ React.createElement("div", { className: "label" }, "Custo dos produtos"), /* @__PURE__ */ React.createElement("div", { className: "value" }, "R$ ", formatPreco11(financeiro.custoProdutos || 0)), financeiro.unidadesSemCusto > 0 && /* @__PURE__ */ React.createElement("div", { className: "delta", style: { color: "#B35900" } }, financeiro.unidadesSemCusto, " un. sem custo cadastrado")), /* @__PURE__ */ React.createElement("div", { className: "admin-kpi-card" }, /* @__PURE__ */ React.createElement("div", { className: "label" }, "Total em taxas de envio"), /* @__PURE__ */ React.createElement("div", { className: "value" }, "R$ ", formatPreco11(financeiro.totalTaxasEnvio || 0))), /* @__PURE__ */ React.createElement("div", { className: "admin-kpi-card" }, /* @__PURE__ */ React.createElement("div", { className: "label" }, "Lucro bruto"), /* @__PURE__ */ React.createElement("div", { className: "value", style: { color: corMargem } }, "R$ ", formatPreco11(financeiro.lucroBruto || 0)), /* @__PURE__ */ React.createElement("div", { className: "delta", style: { color: corMargem } }, "margem de ", (financeiro.margemPercentual || 0).toFixed(1), "%")))), /* @__PURE__ */ React.createElement("div", { className: "admin-two-col" }, /* @__PURE__ */ React.createElement("div", { className: "admin-panel" }, /* @__PURE__ */ React.createElement("div", { className: "admin-panel-head" }, /* @__PURE__ */ React.createElement("h3", null, "Vendas dos \xFAltimos 7 dias")), /* @__PURE__ */ React.createElement("div", { className: "admin-bars" }, dados.vendasSemana.map((d) => /* @__PURE__ */ React.createElement("div", { className: "bar-wrap", key: d.dia }, /* @__PURE__ */ React.createElement("div", { className: "bar", style: { height: `${Math.max(d.total / maiorVenda * 100, 2)}%` } }), /* @__PURE__ */ React.createElement("div", { className: "bar-label" }, DIAS_SEMANA[new Date(d.dia).getUTCDay()]))))), /* @__PURE__ */ React.createElement("div", { className: "admin-panel" }, /* @__PURE__ */ React.createElement("div", { className: "admin-panel-head" }, /* @__PURE__ */ React.createElement("h3", null, "Estoque baixo"), /* @__PURE__ */ React.createElement(Link6, { to: "/admin/produtos" }, "Ver produtos")), dados.estoqueBaixo.length === 0 ? /* @__PURE__ */ React.createElement("p", { className: "empty-state" }, "Nenhum produto com estoque baixo.") : dados.estoqueBaixo.map((p) => /* @__PURE__ */ React.createElement("div", { className: "admin-low-stock-item", key: p.id }, /* @__PURE__ */ React.createElement("span", null, p.nome), /* @__PURE__ */ React.createElement("span", { className: "admin-stock-pill" }, p.estoque_atual, " un."))))), /* @__PURE__ */ React.createElement("div", { className: "admin-two-col" }, /* @__PURE__ */ React.createElement("div", { className: "admin-panel" }, /* @__PURE__ */ React.createElement("div", { className: "admin-panel-head" }, /* @__PURE__ */ React.createElement("h3", null, "Mais vendidos")), !dados.maisVendidos || dados.maisVendidos.length === 0 ? /* @__PURE__ */ React.createElement("p", { className: "empty-state" }, "Sem vendas no per\xEDodo.") : /* @__PURE__ */ React.createElement("table", null, /* @__PURE__ */ React.createElement("thead", null, /* @__PURE__ */ React.createElement("tr", null, /* @__PURE__ */ React.createElement("th", null, "Produto"), /* @__PURE__ */ React.createElement("th", null, "Unidades"), /* @__PURE__ */ React.createElement("th", null, "Receita"))), /* @__PURE__ */ React.createElement("tbody", null, dados.maisVendidos.map((p) => /* @__PURE__ */ React.createElement("tr", { key: p.produtoId }, /* @__PURE__ */ React.createElement("td", null, p.nome), /* @__PURE__ */ React.createElement("td", { className: "mono" }, p.unidadesVendidas), /* @__PURE__ */ React.createElement("td", { className: "mono" }, "R$ ", formatPreco11(p.receitaGerada))))))), /* @__PURE__ */ React.createElement("div", { className: "admin-panel" }, /* @__PURE__ */ React.createElement("div", { className: "admin-panel-head" }, /* @__PURE__ */ React.createElement("h3", null, "Impacto das ofertas"), /* @__PURE__ */ React.createElement(Link6, { to: "/admin/produtos" }, "Ver produtos")), !dados.impactoOfertas || dados.impactoOfertas.length === 0 ? /* @__PURE__ */ React.createElement("p", { className: "empty-state" }, "Nenhum produto em oferta com hist\xF3rico suficiente ainda.") : dados.impactoOfertas.map((o) => /* @__PURE__ */ React.createElement("div", { className: "admin-low-stock-item", key: o.produtoId }, /* @__PURE__ */ React.createElement("span", null, o.nome), /* @__PURE__ */ React.createElement(
    "span",
    {
      className: `badge ${o.variacaoPercentual == null ? "info" : o.variacaoPercentual >= 0 ? "ok" : "danger"}`
    },
    o.variacaoPercentual == null ? `${o.unidadesDepois} un. ap\xF3s oferta` : `${o.variacaoPercentual >= 0 ? "+" : ""}${o.variacaoPercentual.toFixed(0)}%`
  ))))), /* @__PURE__ */ React.createElement("div", { className: "admin-panel" }, /* @__PURE__ */ React.createElement("div", { className: "admin-panel-head" }, /* @__PURE__ */ React.createElement("h3", null, "Pedidos recentes"), /* @__PURE__ */ React.createElement(Link6, { to: "/admin/pedidos" }, "Ver todos")), dados.pedidosRecentes.length === 0 ? /* @__PURE__ */ React.createElement("p", { className: "empty-state" }, "Nenhum pedido ainda.") : /* @__PURE__ */ React.createElement("table", null, /* @__PURE__ */ React.createElement("thead", null, /* @__PURE__ */ React.createElement("tr", null, /* @__PURE__ */ React.createElement("th", null, "Pedido"), /* @__PURE__ */ React.createElement("th", null, "Cliente"), /* @__PURE__ */ React.createElement("th", null, "Telefone"), /* @__PURE__ */ React.createElement("th", null, "Valor"), /* @__PURE__ */ React.createElement("th", null, "Status"))), /* @__PURE__ */ React.createElement("tbody", null, dados.pedidosRecentes.map((p) => /* @__PURE__ */ React.createElement("tr", { key: p.id }, /* @__PURE__ */ React.createElement("td", { className: "mono" }, "#", p.numero), /* @__PURE__ */ React.createElement("td", null, p.cliente_nome), /* @__PURE__ */ React.createElement("td", { className: "mono" }, p.cliente_telefone || "-"), /* @__PURE__ */ React.createElement("td", { className: "mono" }, "R$ ", formatPreco11(p.valor_total)), /* @__PURE__ */ React.createElement("td", null, /* @__PURE__ */ React.createElement("span", { className: "badge info" }, p.status))))))), /* @__PURE__ */ React.createElement("div", { className: "admin-panel" }, /* @__PURE__ */ React.createElement("div", { className: "admin-panel-head" }, /* @__PURE__ */ React.createElement("h3", null, "E-mails para promo\xE7\xF5es"), /* @__PURE__ */ React.createElement(
    "button",
    {
      type: "button",
      className: "btn-secondary",
      onClick: () => {
        const emails = (dados.emailsPromocionais?.lista || []).map((e) => e.email).join(", ");
        navigator.clipboard.writeText(emails);
        setEmailsCopiados(true);
        setTimeout(() => setEmailsCopiados(false), 2e3);
      }
    },
    emailsCopiados ? "Copiado!" : "Copiar e-mails"
  )), !dados.emailsPromocionais || dados.emailsPromocionais.lista.length === 0 ? /* @__PURE__ */ React.createElement("p", { className: "empty-state" }, "Ningu\xE9m optou por receber promo\xE7\xF5es ainda.") : /* @__PURE__ */ React.createElement("table", null, /* @__PURE__ */ React.createElement("thead", null, /* @__PURE__ */ React.createElement("tr", null, /* @__PURE__ */ React.createElement("th", null, "Nome"), /* @__PURE__ */ React.createElement("th", null, "E-mail"), /* @__PURE__ */ React.createElement("th", null, "Telefone"), /* @__PURE__ */ React.createElement("th", null, "Origem"), /* @__PURE__ */ React.createElement("th", null, "Data"))), /* @__PURE__ */ React.createElement("tbody", null, dados.emailsPromocionais.lista.map((e, i) => /* @__PURE__ */ React.createElement("tr", { key: i }, /* @__PURE__ */ React.createElement("td", null, e.nome), /* @__PURE__ */ React.createElement("td", { className: "mono" }, e.email), /* @__PURE__ */ React.createElement("td", { className: "mono" }, e.telefone || "-"), /* @__PURE__ */ React.createElement("td", null, /* @__PURE__ */ React.createElement("span", { className: `badge ${e.origem === "checkout_convidado" ? "info" : "ok"}` }, e.origem === "checkout_convidado" ? "Convidado" : "Cadastro")), /* @__PURE__ */ React.createElement("td", { className: "mono" }, new Date(e.criadoEm).toLocaleDateString("pt-BR"))))))));
}

// src/pages/admin/AdminAnalytics.jsx
import { useEffect as useEffect23, useState as useState27 } from "react";
var DIAS_SEMANA2 = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "S\xE1b"];
var PERIODOS2 = [
  { valor: "hoje", label: "Hoje" },
  { valor: "7d", label: "7 dias" },
  { valor: "30d", label: "30 dias" },
  { valor: "90d", label: "90 dias" }
];
function formatNumero(valor) {
  return Number(valor).toLocaleString("pt-BR");
}
function formatPreco12(valor) {
  return Number(valor).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function formatData(data) {
  return new Date(data).toLocaleDateString("pt-BR");
}
function AdminAnalytics() {
  const [dados, setDados] = useState27(null);
  const [periodo, setPeriodo] = useState27("30d");
  const [contas, setContas] = useState27(null);
  const [busca, setBusca] = useState27("");
  const [pagina, setPagina] = useState27(1);
  useEffect23(() => {
    setDados(null);
    getAdminAnalytics(periodo).then(setDados);
  }, [periodo]);
  useEffect23(() => {
    setPagina(1);
  }, [busca]);
  useEffect23(() => {
    setContas(null);
    getAdminContas({ busca, pagina }).then(setContas);
  }, [busca, pagina]);
  if (!dados) return /* @__PURE__ */ React.createElement("p", { className: "empty-state" }, "Carregando...");
  const maiorVisita = Math.max(...dados.visitas.porDia.map((d) => d.visitas), 1);
  return /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("div", { style: { display: "flex", justifyContent: "flex-end", gap: 8, marginBottom: 16 } }, PERIODOS2.map((p) => /* @__PURE__ */ React.createElement(
    "button",
    {
      key: p.valor,
      type: "button",
      onClick: () => setPeriodo(p.valor),
      style: {
        padding: "6px 14px",
        borderRadius: 999,
        border: "1px solid " + (periodo === p.valor ? "var(--ro-red)" : "#ddd"),
        background: periodo === p.valor ? "var(--ro-red)" : "#fff",
        color: periodo === p.valor ? "#fff" : "#333",
        cursor: "pointer",
        fontSize: 13,
        fontWeight: 600
      }
    },
    p.label
  ))), /* @__PURE__ */ React.createElement("div", { className: "admin-kpi-grid" }, /* @__PURE__ */ React.createElement("div", { className: "admin-kpi-card" }, /* @__PURE__ */ React.createElement("div", { className: "label" }, "Contas criadas"), /* @__PURE__ */ React.createElement("div", { className: "value" }, formatNumero(dados.contas.total)), /* @__PURE__ */ React.createElement("div", { className: "delta" }, "+", formatNumero(dados.contas.novasNoPeriodo), " no per\xEDodo")), /* @__PURE__ */ React.createElement("div", { className: "admin-kpi-card" }, /* @__PURE__ */ React.createElement("div", { className: "label" }, "Visitas no per\xEDodo"), /* @__PURE__ */ React.createElement("div", { className: "value" }, formatNumero(dados.visitas.totalNoPeriodo)), /* @__PURE__ */ React.createElement("div", { className: "delta" }, "sess\xF5es \xFAnicas")), /* @__PURE__ */ React.createElement("div", { className: "admin-kpi-card" }, /* @__PURE__ */ React.createElement("div", { className: "label" }, "Pedidos no per\xEDodo"), /* @__PURE__ */ React.createElement("div", { className: "value" }, formatNumero(dados.conversaoGeral.pedidosNoPeriodo))), /* @__PURE__ */ React.createElement("div", { className: "admin-kpi-card" }, /* @__PURE__ */ React.createElement("div", { className: "label" }, "Taxa de convers\xE3o geral"), /* @__PURE__ */ React.createElement("div", { className: "value" }, dados.conversaoGeral.taxaConversaoPercentual.toFixed(2), "%"), /* @__PURE__ */ React.createElement("div", { className: "delta" }, "pedidos / visitas \xFAnicas"))), /* @__PURE__ */ React.createElement("div", { className: "admin-panel" }, /* @__PURE__ */ React.createElement("div", { className: "admin-panel-head" }, /* @__PURE__ */ React.createElement("h3", null, "Funil de navega\xE7\xE3o")), (() => {
    const f = dados.funil;
    const etapas = [
      { label: "Visitantes", valor: f.visitantes },
      { label: "Viram um produto", valor: f.viramProduto },
      { label: "Calcularam o frete", valor: f.calcularamFrete },
      { label: "Chegaram no pagamento", valor: f.chegaramPagamento },
      { label: "Finalizaram a compra", valor: f.finalizaramCompra }
    ];
    const base = etapas[0].valor || 1;
    if (etapas[0].valor === 0) {
      return /* @__PURE__ */ React.createElement("p", { className: "empty-state" }, "Sem dados de navega\xE7\xE3o no per\xEDodo.");
    }
    return /* @__PURE__ */ React.createElement("div", { className: "admin-funil" }, etapas.map((etapa, i) => {
      const pctDoTotal = etapa.valor / base * 100;
      const anterior = i > 0 ? etapas[i - 1].valor : null;
      const pctRetencao = anterior != null ? anterior > 0 ? etapa.valor / anterior * 100 : 0 : null;
      return /* @__PURE__ */ React.createElement("div", { className: "admin-funil-step", key: etapa.label }, /* @__PURE__ */ React.createElement("div", { className: "rotulo" }, etapa.label, /* @__PURE__ */ React.createElement("span", null, pctDoTotal.toFixed(1), "% do total")), /* @__PURE__ */ React.createElement("div", { className: "barra-wrap" }, /* @__PURE__ */ React.createElement("div", { className: "barra", style: { width: `${Math.max(pctDoTotal, 4)}%` } }, formatNumero(etapa.valor))), /* @__PURE__ */ React.createElement("div", { className: "queda" }, pctRetencao !== null && (pctRetencao >= 99.95 ? "sem queda" : /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("b", null, "-", (100 - pctRetencao).toFixed(0), "%"), " vs. etapa anterior"))));
    }));
  })(), /* @__PURE__ */ React.createElement("p", { style: { fontSize: 12, color: "#8A93A6", marginTop: 12 } }, "Quantas sess\xF5es (visitantes \xFAnicos) chegaram em cada etapa, do primeiro acesso at\xE9 a compra finalizada -- use pra ver em qual etapa as pessoas est\xE3o desistindo.")), /* @__PURE__ */ React.createElement("div", { className: "admin-two-col" }, /* @__PURE__ */ React.createElement("div", { className: "admin-panel" }, /* @__PURE__ */ React.createElement("div", { className: "admin-panel-head" }, /* @__PURE__ */ React.createElement("h3", null, "Visitas por dia (", PERIODOS2.find((p) => p.valor === periodo)?.label, ")")), dados.visitas.porDia.every((d) => d.visitas === 0) ? /* @__PURE__ */ React.createElement("p", { className: "empty-state" }, "Sem visitas registradas no per\xEDodo.") : /* @__PURE__ */ React.createElement("div", { className: "admin-bars" }, dados.visitas.porDia.map((d) => /* @__PURE__ */ React.createElement("div", { className: "bar-wrap", key: d.dia }, /* @__PURE__ */ React.createElement("div", { className: "bar", style: { height: `${Math.max(d.visitas / maiorVisita * 100, 2)}%` } }), /* @__PURE__ */ React.createElement("div", { className: "bar-label" }, DIAS_SEMANA2[new Date(d.dia).getUTCDay()]))))), /* @__PURE__ */ React.createElement("div", { className: "admin-panel" }, /* @__PURE__ */ React.createElement("div", { className: "admin-panel-head" }, /* @__PURE__ */ React.createElement("h3", null, "Visitas por dispositivo")), dados.visitas.porDispositivo.length === 0 ? /* @__PURE__ */ React.createElement("p", { className: "empty-state" }, "Sem dados de visitas ainda.") : dados.visitas.porDispositivo.map((d) => /* @__PURE__ */ React.createElement("div", { className: "admin-low-stock-item", key: d.dispositivo }, /* @__PURE__ */ React.createElement("span", { style: { textTransform: "capitalize" } }, d.dispositivo), /* @__PURE__ */ React.createElement("span", { className: "admin-stock-pill" }, formatNumero(d.visitantes)))))), /* @__PURE__ */ React.createElement("div", { className: "admin-two-col" }, /* @__PURE__ */ React.createElement("div", { className: "admin-panel" }, /* @__PURE__ */ React.createElement("div", { className: "admin-panel-head" }, /* @__PURE__ */ React.createElement("h3", null, "Produtos mais visualizados")), dados.produtosMaisVisualizados.length === 0 ? /* @__PURE__ */ React.createElement("p", { className: "empty-state" }, "Sem visualiza\xE7\xF5es registradas no per\xEDodo.") : /* @__PURE__ */ React.createElement("table", null, /* @__PURE__ */ React.createElement("thead", null, /* @__PURE__ */ React.createElement("tr", null, /* @__PURE__ */ React.createElement("th", null, "Produto"), /* @__PURE__ */ React.createElement("th", null, "Visualiza\xE7\xF5es"), /* @__PURE__ */ React.createElement("th", null, "Visitantes \xFAnicos"))), /* @__PURE__ */ React.createElement("tbody", null, dados.produtosMaisVisualizados.map((p) => /* @__PURE__ */ React.createElement("tr", { key: p.produtoId }, /* @__PURE__ */ React.createElement("td", null, p.nome), /* @__PURE__ */ React.createElement("td", { className: "mono" }, formatNumero(p.visualizacoes)), /* @__PURE__ */ React.createElement("td", { className: "mono" }, formatNumero(p.visitantesUnicos))))))), /* @__PURE__ */ React.createElement("div", { className: "admin-panel" }, /* @__PURE__ */ React.createElement("div", { className: "admin-panel-head" }, /* @__PURE__ */ React.createElement("h3", null, "Produtos com melhor convers\xE3o")), dados.produtosMelhorConversao.length === 0 ? /* @__PURE__ */ React.createElement("p", { className: "empty-state" }, "Ainda n\xE3o h\xE1 visualiza\xE7\xF5es suficientes (m\xEDn. 5) para calcular convers\xE3o.") : /* @__PURE__ */ React.createElement("table", null, /* @__PURE__ */ React.createElement("thead", null, /* @__PURE__ */ React.createElement("tr", null, /* @__PURE__ */ React.createElement("th", null, "Produto"), /* @__PURE__ */ React.createElement("th", null, "Visualiza\xE7\xF5es"), /* @__PURE__ */ React.createElement("th", null, "Pedidos"), /* @__PURE__ */ React.createElement("th", null, "Convers\xE3o"))), /* @__PURE__ */ React.createElement("tbody", null, dados.produtosMelhorConversao.map((p) => /* @__PURE__ */ React.createElement("tr", { key: p.produtoId }, /* @__PURE__ */ React.createElement("td", null, p.nome), /* @__PURE__ */ React.createElement("td", { className: "mono" }, formatNumero(p.visualizacoes)), /* @__PURE__ */ React.createElement("td", { className: "mono" }, formatNumero(p.pedidos)), /* @__PURE__ */ React.createElement("td", null, /* @__PURE__ */ React.createElement("span", { className: `badge ${p.taxaConversaoPercentual >= 5 ? "ok" : "info"}` }, p.taxaConversaoPercentual.toFixed(1), "%")))))))), /* @__PURE__ */ React.createElement("div", { className: "admin-panel" }, /* @__PURE__ */ React.createElement("div", { className: "admin-panel-head" }, /* @__PURE__ */ React.createElement("h3", null, "P\xE1ginas mais visitadas")), dados.visitas.paginasMaisVisitadas.length === 0 ? /* @__PURE__ */ React.createElement("p", { className: "empty-state" }, "Sem dados de p\xE1ginas ainda.") : /* @__PURE__ */ React.createElement("table", null, /* @__PURE__ */ React.createElement("thead", null, /* @__PURE__ */ React.createElement("tr", null, /* @__PURE__ */ React.createElement("th", null, "P\xE1gina"), /* @__PURE__ */ React.createElement("th", null, "Visualiza\xE7\xF5es"), /* @__PURE__ */ React.createElement("th", null, "Visitantes \xFAnicos"))), /* @__PURE__ */ React.createElement("tbody", null, dados.visitas.paginasMaisVisitadas.map((p) => /* @__PURE__ */ React.createElement("tr", { key: p.pagina }, /* @__PURE__ */ React.createElement("td", { className: "mono" }, p.pagina), /* @__PURE__ */ React.createElement("td", { className: "mono" }, formatNumero(p.visualizacoes)), /* @__PURE__ */ React.createElement("td", { className: "mono" }, formatNumero(p.visitantes_unicos))))))), /* @__PURE__ */ React.createElement("div", { className: "admin-panel" }, /* @__PURE__ */ React.createElement("div", { className: "admin-panel-head" }, /* @__PURE__ */ React.createElement("h3", null, "Contas criadas no site"), /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "text",
      placeholder: "Buscar por nome ou e-mail...",
      value: busca,
      onChange: (e) => setBusca(e.target.value),
      style: { padding: "6px 12px", borderRadius: 8, border: "1px solid #ddd", fontSize: 13 }
    }
  )), !contas ? /* @__PURE__ */ React.createElement("p", { className: "empty-state" }, "Carregando...") : contas.contas.length === 0 ? /* @__PURE__ */ React.createElement("p", { className: "empty-state" }, "Nenhuma conta encontrada.") : /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("table", null, /* @__PURE__ */ React.createElement("thead", null, /* @__PURE__ */ React.createElement("tr", null, /* @__PURE__ */ React.createElement("th", null, "Nome"), /* @__PURE__ */ React.createElement("th", null, "E-mail"), /* @__PURE__ */ React.createElement("th", null, "Telefone"), /* @__PURE__ */ React.createElement("th", null, "Criada em"), /* @__PURE__ */ React.createElement("th", null, "Pedidos"), /* @__PURE__ */ React.createElement("th", null, "Total gasto"))), /* @__PURE__ */ React.createElement("tbody", null, contas.contas.map((c) => /* @__PURE__ */ React.createElement("tr", { key: c.id }, /* @__PURE__ */ React.createElement("td", null, c.nome), /* @__PURE__ */ React.createElement("td", { className: "mono" }, c.email), /* @__PURE__ */ React.createElement("td", { className: "mono" }, c.telefone || "-"), /* @__PURE__ */ React.createElement("td", { className: "mono" }, formatData(c.criadoEm)), /* @__PURE__ */ React.createElement("td", { className: "mono" }, c.totalPedidos), /* @__PURE__ */ React.createElement("td", { className: "mono" }, "R$ ", formatPreco12(c.totalGasto)))))), contas.totalPaginas > 1 && /* @__PURE__ */ React.createElement("div", { style: { display: "flex", justifyContent: "center", gap: 8, marginTop: 16 } }, /* @__PURE__ */ React.createElement(
    "button",
    {
      type: "button",
      disabled: pagina <= 1,
      onClick: () => setPagina((p) => Math.max(1, p - 1)),
      style: { padding: "6px 14px", borderRadius: 8, border: "1px solid #ddd", background: "#fff", cursor: pagina <= 1 ? "default" : "pointer" }
    },
    "Anterior"
  ), /* @__PURE__ */ React.createElement("span", { style: { alignSelf: "center", fontSize: 13, color: "#666" } }, "P\xE1gina ", contas.paginaAtual, " de ", contas.totalPaginas), /* @__PURE__ */ React.createElement(
    "button",
    {
      type: "button",
      disabled: pagina >= contas.totalPaginas,
      onClick: () => setPagina((p) => Math.min(contas.totalPaginas, p + 1)),
      style: { padding: "6px 14px", borderRadius: 8, border: "1px solid #ddd", background: "#fff", cursor: pagina >= contas.totalPaginas ? "default" : "pointer" }
    },
    "Pr\xF3xima"
  )))));
}

// src/pages/admin/AdminProdutos.jsx
import { useEffect as useEffect24, useRef as useRef6, useState as useState28 } from "react";
function formatPreco13(valor) {
  return Number(valor).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function calcularMargem(precoCusto, precoOriginal, precoPromocional) {
  const custo = Number(String(precoCusto).replace(",", "."));
  const promo = Number(String(precoPromocional).replace(",", "."));
  const original = Number(String(precoOriginal).replace(",", "."));
  const venda = promo > 0 ? promo : original;
  if (!custo || custo <= 0 || !venda || venda <= 0) return null;
  const lucro = venda - custo;
  const margem = lucro / venda * 100;
  return { venda, custo, lucro, margem };
}
var MAX_IMAGENS = 5;
function sugestoesPreco(precoCusto, config) {
  const custo = Number(String(precoCusto).replace(",", "."));
  if (!custo || custo <= 0 || !config) return null;
  return [
    { label: "M\xEDnima", margem: Number(config.margem_minima) },
    { label: "Padr\xE3o", margem: Number(config.margem_padrao) },
    { label: "Ideal", margem: Number(config.margem_ideal) }
  ].map((item) => ({ ...item, preco: custo / (1 - item.margem / 100) }));
}
var PRODUTO_VAZIO = {
  nome: "",
  categoria_id: "",
  status: "ativo",
  em_oferta: false,
  preco_custo: "",
  preco_original: "",
  preco_promocional: "",
  estoque_atual: "",
  estoque_minimo_alerta: "",
  descricao: "",
  peso_kg: "0.3",
  altura_cm: "10",
  largura_cm: "15",
  comprimento_cm: "20",
  frete_gratis_ativo: true,
  frete_gratis_valor_minimo: "99",
  devolucao_gratis_ativo: true,
  devolucao_gratis_dias: "7",
  garantia_ativo: false,
  garantia_dias: "30",
  garantia_descricao: "",
  modo_venda: "unidade",
  vende_unidade: true,
  vende_conjunto: false,
  vende_caixa: false,
  nome_unidade_avulsa: "",
  unidades_por_caixa: "",
  caixa_peso_kg: "",
  caixa_altura_cm: "",
  caixa_largura_cm: "",
  caixa_comprimento_cm: "",
  caixa_peso_cheio_kg: "",
  preco_unidade_avulsa: "",
  quantidade_conjunto: "",
  desconto_conjunto_percentual: "",
  preco_fixo_conjunto: "",
  nome_conjunto: "",
  desconto_caixa_percentual: "",
  preco_fixo_caixa: "",
  nome_caixa: ""
};
function AdminProdutos() {
  const [produtos, setProdutos] = useState28([]);
  const [categorias, setCategorias] = useState28([]);
  const [mostrarForm, setMostrarForm] = useState28(false);
  const [editandoId, setEditandoId] = useState28(null);
  const [form, setForm] = useState28(PRODUTO_VAZIO);
  const [imagens, setImagens] = useState28([]);
  const [enviandoImagem, setEnviandoImagem] = useState28(false);
  const [erroImagem, setErroImagem] = useState28("");
  const fileInputRef = useRef6(null);
  const fileInputAvulsaRef = useRef6(null);
  const fileInputConjuntoRef = useRef6(null);
  const [busca, setBusca] = useState28("");
  const [erro, setErro] = useState28("");
  const [salvando, setSalvando] = useState28(false);
  const [configMargem, setConfigMargem] = useState28(null);
  const [mostrarConfigMargem, setMostrarConfigMargem] = useState28(false);
  const [formConfigMargem, setFormConfigMargem] = useState28({ margem_minima: "", margem_padrao: "", margem_ideal: "" });
  const [descontos, setDescontos] = useState28([]);
  const [novoDesconto, setNovoDesconto] = useState28({ quantidade_minima: "", desconto_percentual: "" });
  const [erroDesconto, setErroDesconto] = useState28("");
  const [simulacaoFrete, setSimulacaoFrete] = useState28(null);
  const [simulandoFrete, setSimulandoFrete] = useState28(false);
  function carregar() {
    getAdminProdutos().then(setProdutos);
  }
  function carregarConfigMargem() {
    getConfigLoja().then((config) => {
      setConfigMargem(config);
      if (config) {
        setFormConfigMargem({
          margem_minima: config.margem_minima,
          margem_padrao: config.margem_padrao,
          margem_ideal: config.margem_ideal
        });
      }
    });
  }
  useEffect24(() => {
    carregar();
    getAdminCategorias().then(setCategorias);
    carregarConfigMargem();
  }, []);
  async function salvarConfigMargem() {
    const dados = {
      margem_minima: String(formConfigMargem.margem_minima).replace(",", "."),
      margem_padrao: String(formConfigMargem.margem_padrao).replace(",", "."),
      margem_ideal: String(formConfigMargem.margem_ideal).replace(",", ".")
    };
    const atualizado = await atualizarConfigLoja(dados);
    setConfigMargem(atualizado);
    setMostrarConfigMargem(false);
  }
  function abrirNovo() {
    setEditandoId(null);
    setForm(PRODUTO_VAZIO);
    setImagens([]);
    setDescontos([]);
    setSimulacaoFrete(null);
    setErro("");
    setMostrarForm(true);
  }
  async function abrirEdicao(produto) {
    const detalhado = await getAdminProduto(produto.id);
    setEditandoId(produto.id);
    setForm({
      nome: detalhado.nome,
      categoria_id: detalhado.categoria_id,
      status: detalhado.status,
      em_oferta: !!detalhado.em_oferta,
      preco_custo: detalhado.preco_custo != null ? detalhado.preco_custo : "",
      preco_original: detalhado.preco_original,
      preco_promocional: detalhado.preco_promocional || "",
      preco_unidade_avulsa: detalhado.preco_unidade_avulsa || "",
      estoque_atual: detalhado.estoque_atual,
      estoque_minimo_alerta: detalhado.estoque_minimo_alerta,
      descricao: detalhado.descricao || "",
      peso_kg: detalhado.peso_kg,
      altura_cm: detalhado.altura_cm,
      largura_cm: detalhado.largura_cm,
      comprimento_cm: detalhado.comprimento_cm,
      frete_gratis_ativo: detalhado.frete_gratis_ativo,
      frete_gratis_valor_minimo: detalhado.frete_gratis_valor_minimo || "",
      devolucao_gratis_ativo: detalhado.devolucao_gratis_ativo,
      devolucao_gratis_dias: detalhado.devolucao_gratis_dias || "",
      garantia_ativo: detalhado.garantia_ativo,
      garantia_dias: detalhado.garantia_dias || "",
      garantia_descricao: detalhado.garantia_descricao || "",
      modo_venda: detalhado.modo_venda || "unidade",
      vende_unidade: detalhado.vende_unidade !== false,
      vende_conjunto: !!detalhado.vende_conjunto,
      vende_caixa: !!detalhado.vende_caixa,
      // Se o produto ainda não tem um nome de anúncio próprio pra esse modo, começa preenchido
      // com o nome já cadastrado (em vez de em branco) -- assim produtos antigos aparecem com o
      // nome que já tinham, e o lojista só precisa editar se quiser diferenciar.
      nome_unidade_avulsa: detalhado.nome_unidade_avulsa || (detalhado.vende_unidade !== false ? detalhado.nome : "") || "",
      unidades_por_caixa: detalhado.unidades_por_caixa || "",
      caixa_peso_kg: detalhado.caixa_peso_kg || "",
      caixa_altura_cm: detalhado.caixa_altura_cm || "",
      caixa_largura_cm: detalhado.caixa_largura_cm || "",
      caixa_comprimento_cm: detalhado.caixa_comprimento_cm || "",
      caixa_peso_cheio_kg: detalhado.caixa_peso_cheio_kg || "",
      quantidade_conjunto: detalhado.quantidade_conjunto || "",
      desconto_conjunto_percentual: detalhado.desconto_conjunto_percentual || "",
      preco_fixo_conjunto: detalhado.preco_fixo_conjunto || "",
      nome_conjunto: detalhado.nome_conjunto || (detalhado.vende_conjunto ? detalhado.nome : "") || "",
      desconto_caixa_percentual: detalhado.desconto_caixa_percentual || "",
      preco_fixo_caixa: detalhado.preco_fixo_caixa || "",
      nome_caixa: detalhado.nome_caixa || (detalhado.vende_caixa ? detalhado.nome : "") || ""
    });
    setImagens(detalhado.imagens || []);
    setDescontos(detalhado.descontos || []);
    setSimulacaoFrete(null);
    setErro("");
    setMostrarForm(true);
  }
  async function adicionarFaixaDesconto() {
    setErroDesconto("");
    if (!novoDesconto.quantidade_minima || !novoDesconto.desconto_percentual) {
      setErroDesconto("Preencha a quantidade e o desconto.");
      return;
    }
    try {
      const dados = {
        quantidade_minima: novoDesconto.quantidade_minima,
        desconto_percentual: String(novoDesconto.desconto_percentual).replace(",", ".")
      };
      const criado = await adicionarDescontoProduto(editandoId, dados);
      setDescontos((atual) => [...atual, criado].sort((a, b) => a.quantidade_minima - b.quantidade_minima));
      setNovoDesconto({ quantidade_minima: "", desconto_percentual: "" });
    } catch (err) {
      setErroDesconto(err.message);
    }
  }
  async function removerFaixaDesconto(descontoId) {
    await removerDescontoProduto(editandoId, descontoId);
    setDescontos((atual) => atual.filter((d) => d.id !== descontoId));
  }
  async function simularFrete() {
    setSimulandoFrete(true);
    setSimulacaoFrete(null);
    try {
      const dados = {
        peso_kg: normalizarNumero(form.peso_kg),
        altura_cm: form.altura_cm,
        largura_cm: form.largura_cm,
        comprimento_cm: form.comprimento_cm,
        valor: normalizarNumero(form.preco_promocional) || normalizarNumero(form.preco_original)
      };
      const resultado = await simularFreteRegioes(dados);
      setSimulacaoFrete(resultado);
    } catch (err) {
      setErro(err.message);
    } finally {
      setSimulandoFrete(false);
    }
  }
  async function alternarOferta(produto) {
    const atualizado = await atualizarAdminProduto(produto.id, { ...produto, em_oferta: !produto.em_oferta });
    setProdutos((atual) => atual.map((p) => p.id === produto.id ? { ...p, em_oferta: atualizado.em_oferta } : p));
  }
  async function excluir(produto) {
    const confirmado = window.confirm(`Excluir o produto "${produto.nome}"? Essa a\xE7\xE3o n\xE3o pode ser desfeita.`);
    if (!confirmado) return;
    const resultado = await excluirAdminProduto(produto.id);
    if (resultado?.pausado) {
      window.alert(resultado.aviso);
    }
    carregar();
  }
  function normalizarNumero(valor) {
    if (valor === "" || valor == null) return valor;
    return String(valor).replace(",", ".");
  }
  async function salvar() {
    setErro("");
    setSalvando(true);
    try {
      const nomeCalculado = form.nome_unidade_avulsa || form.nome_caixa || form.nome_conjunto || form.nome || "";
      const dados = {
        ...form,
        nome: nomeCalculado,
        preco_custo: normalizarNumero(form.preco_custo) || null,
        preco_original: normalizarNumero(form.preco_original),
        preco_promocional: normalizarNumero(form.preco_promocional) || null,
        preco_unidade_avulsa: normalizarNumero(form.preco_unidade_avulsa) || null,
        nome_unidade_avulsa: form.nome_unidade_avulsa || null,
        peso_kg: normalizarNumero(form.peso_kg),
        frete_gratis_valor_minimo: normalizarNumero(form.frete_gratis_valor_minimo) || null,
        caixa_peso_kg: normalizarNumero(form.caixa_peso_kg) || null,
        unidades_por_caixa: form.unidades_por_caixa || null,
        caixa_altura_cm: form.caixa_altura_cm || null,
        caixa_largura_cm: form.caixa_largura_cm || null,
        caixa_comprimento_cm: form.caixa_comprimento_cm || null,
        caixa_peso_cheio_kg: normalizarNumero(form.caixa_peso_cheio_kg) || null,
        vende_unidade: !!form.vende_unidade,
        vende_conjunto: !!form.vende_conjunto,
        vende_caixa: !!form.vende_caixa,
        quantidade_conjunto: form.vende_conjunto ? form.quantidade_conjunto || null : null,
        desconto_conjunto_percentual: normalizarNumero(form.desconto_conjunto_percentual) || 0,
        preco_fixo_conjunto: normalizarNumero(form.preco_fixo_conjunto) || null,
        nome_conjunto: form.nome_conjunto || null,
        desconto_caixa_percentual: normalizarNumero(form.desconto_caixa_percentual) || 0,
        preco_fixo_caixa: normalizarNumero(form.preco_fixo_caixa) || null,
        nome_caixa: form.nome_caixa || null
      };
      if (!dados.vende_unidade && !dados.vende_conjunto && !dados.vende_caixa) {
        setErro("Escolha pelo menos um modo de venda: unidade avulsa, conjunto ou caixa fechada.");
        setSalvando(false);
        return;
      }
      if (!nomeCalculado) {
        setErro("Preencha o nome do an\xFAncio em pelo menos um dos modos de venda marcados.");
        setSalvando(false);
        return;
      }
      if (editandoId) {
        await atualizarAdminProduto(editandoId, dados);
      } else {
        await criarAdminProduto(dados);
      }
      setMostrarForm(false);
      carregar();
    } catch (err) {
      setErro(err.message);
    } finally {
      setSalvando(false);
    }
  }
  function lerComoBase64(arquivo) {
    return new Promise((resolve, reject) => {
      const leitor = new FileReader();
      leitor.onload = () => resolve(leitor.result);
      leitor.onerror = reject;
      leitor.readAsDataURL(arquivo);
    });
  }
  async function handleArquivosSelecionados(e, tipo = "caixa") {
    const arquivos = Array.from(e.target.files || []);
    e.target.value = "";
    if (arquivos.length === 0 || !editandoId) return;
    setErroImagem("");
    const imagensDoTipo = imagens.filter(
      (img) => tipo === "caixa" ? img.tipo !== "unidade" && img.tipo !== "conjunto" : img.tipo === tipo
    );
    const vagas = MAX_IMAGENS - imagensDoTipo.length;
    if (vagas <= 0) {
      setErroImagem(`M\xE1ximo de ${MAX_IMAGENS} fotos por produto.`);
      return;
    }
    const selecionados = arquivos.slice(0, vagas);
    setEnviandoImagem(true);
    try {
      for (const arquivo of selecionados) {
        const base64 = await lerComoBase64(arquivo);
        const imagem = await adicionarImagemProduto(editandoId, base64, tipo);
        setImagens((atual) => [...atual, imagem]);
      }
    } catch (err) {
      setErroImagem(err.message);
    } finally {
      setEnviandoImagem(false);
    }
  }
  async function removerImagem(imagemId) {
    await removerImagemProduto(editandoId, imagemId);
    setImagens(imagens.filter((img) => img.id !== imagemId));
  }
  const produtosFiltrados = produtos.filter((p) => p.nome.toLowerCase().includes(busca.toLowerCase()));
  const imagensCaixa = imagens.filter((img) => img.tipo !== "unidade" && img.tipo !== "conjunto");
  const imagensAvulsa = imagens.filter((img) => img.tipo === "unidade");
  const imagensConjunto = imagens.filter((img) => img.tipo === "conjunto");
  if (mostrarForm) {
    return /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("div", { className: "admin-panel-head", style: { marginBottom: "20px" } }, /* @__PURE__ */ React.createElement("h3", { style: { fontSize: "16px" } }, editandoId ? "Editar produto" : "Novo produto"), /* @__PURE__ */ React.createElement("button", { className: "btn btn-outline", onClick: () => setMostrarForm(false) }, "\u2190 Voltar para a lista")), /* @__PURE__ */ React.createElement("div", { className: "admin-panel" }, erro && /* @__PURE__ */ React.createElement("div", { className: "form-erro" }, erro), /* @__PURE__ */ React.createElement("div", { className: "admin-form-grid" }, /* @__PURE__ */ React.createElement("div", { className: "admin-form-section" }, /* @__PURE__ */ React.createElement("div", { className: "admin-form-section-header" }, /* @__PURE__ */ React.createElement("h4", null, "Modos de venda"), /* @__PURE__ */ React.createElement("p", null, "Marque todos os jeitos que esse produto pode ser vendido. D\xE1 pra marcar s\xF3 um, dois ou os tr\xEAs -- o site mostra automaticamente as op\xE7\xF5es marcadas na p\xE1gina do produto. As se\xE7\xF5es abaixo mudam de acordo com o que voc\xEA marcar aqui.")), /* @__PURE__ */ React.createElement("div", { className: "field full", style: { margin: 0 } }, /* @__PURE__ */ React.createElement("div", { className: `admin-toggle-row admin-mode-card${form.vende_unidade ? " selected" : ""}` }, /* @__PURE__ */ React.createElement("div", { className: "txt" }, /* @__PURE__ */ React.createElement("b", null, "Unidade avulsa"), /* @__PURE__ */ React.createElement("span", null, "Vende 1 unidade por vez, no pre\xE7o normal cadastrado abaixo.")), /* @__PURE__ */ React.createElement("label", { className: "admin-mode-checkbox" }, /* @__PURE__ */ React.createElement(
      "input",
      {
        type: "checkbox",
        checked: form.vende_unidade,
        onChange: (e) => setForm({ ...form, vende_unidade: e.target.checked })
      }
    ), /* @__PURE__ */ React.createElement("span", { className: "box" }))), /* @__PURE__ */ React.createElement("div", { className: `admin-toggle-row admin-mode-card${form.vende_conjunto ? " selected" : ""}` }, /* @__PURE__ */ React.createElement("div", { className: "txt" }, /* @__PURE__ */ React.createElement("b", null, "Conjunto (kit)"), /* @__PURE__ */ React.createElement("span", null, "Vende um pacote com uma quantidade fixa de unidades, com desconto pr\xF3prio.")), /* @__PURE__ */ React.createElement("label", { className: "admin-mode-checkbox" }, /* @__PURE__ */ React.createElement(
      "input",
      {
        type: "checkbox",
        checked: form.vende_conjunto,
        onChange: (e) => setForm({ ...form, vende_conjunto: e.target.checked })
      }
    ), /* @__PURE__ */ React.createElement("span", { className: "box" }))), /* @__PURE__ */ React.createElement("div", { className: `admin-toggle-row admin-mode-card${form.vende_caixa ? " selected" : ""}`, style: { marginBottom: 0 } }, /* @__PURE__ */ React.createElement("div", { className: "txt" }, /* @__PURE__ */ React.createElement("b", null, "Caixa fechada"), /* @__PURE__ */ React.createElement("span", null, "Vende a caixa fechada inteira, com desconto pr\xF3prio.")), /* @__PURE__ */ React.createElement("label", { className: "admin-mode-checkbox" }, /* @__PURE__ */ React.createElement(
      "input",
      {
        type: "checkbox",
        checked: form.vende_caixa,
        onChange: (e) => setForm({ ...form, vende_caixa: e.target.checked })
      }
    ), /* @__PURE__ */ React.createElement("span", { className: "box" }))))), /* @__PURE__ */ React.createElement("div", { className: "field" }, /* @__PURE__ */ React.createElement("label", null, "Categoria"), /* @__PURE__ */ React.createElement(
      "select",
      {
        value: form.categoria_id,
        onChange: (e) => setForm({ ...form, categoria_id: e.target.value })
      },
      /* @__PURE__ */ React.createElement("option", { value: "" }, "Selecione..."),
      categorias.map((c) => /* @__PURE__ */ React.createElement("option", { key: c.id, value: c.id }, c.nome))
    )), /* @__PURE__ */ React.createElement("div", { className: "field" }, /* @__PURE__ */ React.createElement("label", null, "Status"), /* @__PURE__ */ React.createElement("select", { value: form.status, onChange: (e) => setForm({ ...form, status: e.target.value }) }, /* @__PURE__ */ React.createElement("option", { value: "ativo" }, "Ativo"), /* @__PURE__ */ React.createElement("option", { value: "pausado" }, "Pausado"))), /* @__PURE__ */ React.createElement("div", { className: "field full" }, /* @__PURE__ */ React.createElement(
      "div",
      {
        className: "admin-toggle-row",
        style: { border: "1px solid var(--ro-line)", borderRadius: "10px", padding: "14px 16px" }
      },
      /* @__PURE__ */ React.createElement("div", { className: "txt" }, /* @__PURE__ */ React.createElement("b", null, "\u2B50 Em oferta"), /* @__PURE__ */ React.createElement("span", null, 'Aparece nas Ofertas do dia, na se\xE7\xE3o "Ofertas rel\xE2mpago" e no radar da home. Produtos n\xE3o marcados ficam de fora dessas \xE1reas.')),
      /* @__PURE__ */ React.createElement("label", { className: "admin-switch" }, /* @__PURE__ */ React.createElement(
        "input",
        {
          type: "checkbox",
          checked: form.em_oferta,
          onChange: (e) => setForm({ ...form, em_oferta: e.target.checked })
        }
      ), /* @__PURE__ */ React.createElement("span", { className: "admin-slider" }))
    )), /* @__PURE__ */ React.createElement("div", { className: "field" }, /* @__PURE__ */ React.createElement("label", null, "Estoque (unidades)"), /* @__PURE__ */ React.createElement(
      "input",
      {
        type: "number",
        value: form.estoque_atual,
        onChange: (e) => setForm({ ...form, estoque_atual: e.target.value })
      }
    )), /* @__PURE__ */ React.createElement("div", { className: "field" }, /* @__PURE__ */ React.createElement("label", null, "Alertar estoque baixo quando menor que"), /* @__PURE__ */ React.createElement(
      "input",
      {
        type: "number",
        value: form.estoque_minimo_alerta,
        onChange: (e) => setForm({ ...form, estoque_minimo_alerta: e.target.value })
      }
    )), /* @__PURE__ */ React.createElement("div", { className: "field full" }, /* @__PURE__ */ React.createElement("label", null, "Descri\xE7\xE3o"), /* @__PURE__ */ React.createElement(
      "textarea",
      {
        rows: "4",
        value: form.descricao,
        onChange: (e) => setForm({ ...form, descricao: e.target.value })
      }
    )), /* @__PURE__ */ React.createElement("div", { className: "admin-form-section" }, /* @__PURE__ */ React.createElement("div", { className: "admin-form-section-header" }, /* @__PURE__ */ React.createElement("h4", null, "Pre\xE7o de custo e margem"), /* @__PURE__ */ React.createElement("p", null, "Usado s\xF3 pra calcular sua margem de lucro abaixo -- n\xE3o aparece pro cliente.")), /* @__PURE__ */ React.createElement("div", { className: "field" }, /* @__PURE__ */ React.createElement("label", null, "Pre\xE7o de custo (R$)"), /* @__PURE__ */ React.createElement(
      "input",
      {
        type: "text",
        placeholder: "Quanto voc\xEA pagou pelo produto",
        value: form.preco_custo,
        onChange: (e) => setForm({ ...form, preco_custo: e.target.value })
      }
    )), (() => {
      const sugestoes = sugestoesPreco(form.preco_custo, configMargem);
      if (!sugestoes) return null;
      return /* @__PURE__ */ React.createElement("div", { className: "field full" }, /* @__PURE__ */ React.createElement("div", { style: { display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "8px" } }, /* @__PURE__ */ React.createElement("label", { style: { margin: 0 } }, "Sugest\xF5es de pre\xE7o de venda"), /* @__PURE__ */ React.createElement(
        "button",
        {
          type: "button",
          className: "admin-icon-btn",
          onClick: () => setMostrarConfigMargem(true),
          "aria-label": "Configurar margens"
        },
        "\u2699\uFE0F"
      )), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", gap: "10px", flexWrap: "wrap" } }, sugestoes.map((s) => /* @__PURE__ */ React.createElement(
        "button",
        {
          type: "button",
          key: s.label,
          onClick: () => setForm({ ...form, preco_original: s.preco.toFixed(2).replace(".", ",") }),
          style: {
            border: "1.5px solid var(--ro-line)",
            borderRadius: "8px",
            padding: "8px 14px",
            background: "#fff",
            cursor: "pointer",
            textAlign: "left"
          }
        },
        /* @__PURE__ */ React.createElement("div", { style: { fontSize: "11px", color: "#8A93A6", fontWeight: 700 } }, "Margem ", s.label, " (", s.margem, "%)"),
        /* @__PURE__ */ React.createElement("div", { style: { fontSize: "14px", fontWeight: 700 } }, "R$ ", formatPreco13(s.preco))
      ))), /* @__PURE__ */ React.createElement("div", { className: "hint" }, "Clique numa sugest\xE3o pra preencher o pre\xE7o original. Voc\xEA ainda pode editar livremente."));
    })(), (() => {
      const resultado = calcularMargem(form.preco_custo, form.preco_original, form.preco_promocional);
      if (!resultado) return null;
      const positiva = resultado.lucro > 0;
      return /* @__PURE__ */ React.createElement("div", { className: "field full", style: { margin: 0 } }, /* @__PURE__ */ React.createElement(
        "div",
        {
          className: "admin-toggle-row",
          style: { border: "1px solid var(--ro-line)", borderRadius: "10px", padding: "14px 16px" }
        },
        /* @__PURE__ */ React.createElement("div", { className: "txt" }, /* @__PURE__ */ React.createElement("b", null, "Margem deste produto"), /* @__PURE__ */ React.createElement("span", null, "Venda R$ ", formatPreco13(resultado.venda), " \u2212 custo R$ ", formatPreco13(resultado.custo))),
        /* @__PURE__ */ React.createElement("span", { className: `badge ${positiva ? "ok" : "danger"}`, style: { fontSize: "13px" } }, positiva ? "+" : "", "R$ ", formatPreco13(resultado.lucro), " (", resultado.margem.toFixed(1), "%)")
      ));
    })()), /* @__PURE__ */ React.createElement("div", { className: "admin-form-section" }, /* @__PURE__ */ React.createElement("div", { className: "admin-form-section-header" }, /* @__PURE__ */ React.createElement("h4", null, "Pre\xE7o de venda da unidade"), /* @__PURE__ */ React.createElement("p", null, "Esse \xE9 o pre\xE7o normal de 1 unidade do produto -- \xE9 tamb\xE9m a base usada pra calcular os descontos do conjunto e da caixa fechada mais abaixo.")), /* @__PURE__ */ React.createElement("div", { className: "field" }, /* @__PURE__ */ React.createElement("label", null, "Pre\xE7o original (R$)"), /* @__PURE__ */ React.createElement(
      "input",
      {
        type: "text",
        value: form.preco_original,
        onChange: (e) => setForm({ ...form, preco_original: e.target.value })
      }
    )), /* @__PURE__ */ React.createElement("div", { className: "field" }, /* @__PURE__ */ React.createElement("label", null, "Pre\xE7o promocional (R$)"), /* @__PURE__ */ React.createElement(
      "input",
      {
        type: "text",
        value: form.preco_promocional,
        onChange: (e) => setForm({ ...form, preco_promocional: e.target.value })
      }
    ))), (form.vende_unidade || form.vende_conjunto) && /* @__PURE__ */ React.createElement("div", { className: "admin-form-section" }, /* @__PURE__ */ React.createElement("div", { className: "admin-form-section-header" }, /* @__PURE__ */ React.createElement("h4", null, "Peso e dimens\xF5es da unidade"), /* @__PURE__ */ React.createElement("p", null, "Medidas de 1 unidade avulsa do produto, sem caixa -- usadas como base do c\xE1lculo de frete da unidade e do conjunto. N\xE3o aparece quando o produto vende s\xF3 em caixa fechada, porque nesse caso o frete usa as dimens\xF5es da caixa.")), /* @__PURE__ */ React.createElement("div", { className: "field" }, /* @__PURE__ */ React.createElement("label", null, "Peso (kg)"), /* @__PURE__ */ React.createElement("input", { type: "text", value: form.peso_kg, onChange: (e) => setForm({ ...form, peso_kg: e.target.value }) })), /* @__PURE__ */ React.createElement("div", { className: "field" }, /* @__PURE__ */ React.createElement("label", null, "Altura (cm)"), /* @__PURE__ */ React.createElement("input", { type: "number", value: form.altura_cm, onChange: (e) => setForm({ ...form, altura_cm: e.target.value }) })), /* @__PURE__ */ React.createElement("div", { className: "field" }, /* @__PURE__ */ React.createElement("label", null, "Largura (cm)"), /* @__PURE__ */ React.createElement("input", { type: "number", value: form.largura_cm, onChange: (e) => setForm({ ...form, largura_cm: e.target.value }) })), /* @__PURE__ */ React.createElement("div", { className: "field" }, /* @__PURE__ */ React.createElement("label", null, "Comprimento (cm)"), /* @__PURE__ */ React.createElement("input", { type: "number", value: form.comprimento_cm, onChange: (e) => setForm({ ...form, comprimento_cm: e.target.value }) })), form.vende_unidade && !form.vende_caixa && /* @__PURE__ */ React.createElement("div", { className: "field full" }, /* @__PURE__ */ React.createElement("label", null, "Unidades por caixa fechada (opcional)"), /* @__PURE__ */ React.createElement(
      "input",
      {
        type: "number",
        placeholder: "Ex: 12",
        value: form.unidades_por_caixa,
        onChange: (e) => setForm({ ...form, unidades_por_caixa: e.target.value })
      }
    ), /* @__PURE__ */ React.createElement("div", { className: "hint" }, "Opcional: se preenchido, calculamos o frete certo quando o cliente comprar menos que 1 caixa fechada."))), form.vende_unidade && /* @__PURE__ */ React.createElement("div", { className: "admin-form-section" }, /* @__PURE__ */ React.createElement("div", { className: "admin-form-section-header" }, /* @__PURE__ */ React.createElement("h4", null, "Unidade avulsa"), /* @__PURE__ */ React.createElement("p", null, "Nome e pre\xE7o usados quando o cliente compra na unidade.")), /* @__PURE__ */ React.createElement("div", { className: "field full" }, /* @__PURE__ */ React.createElement("label", null, "Nome do an\xFAncio (unidade avulsa)"), /* @__PURE__ */ React.createElement(
      "input",
      {
        type: "text",
        placeholder: "Ex: Kinder Bueno ao Leite 43g",
        value: form.nome_unidade_avulsa,
        onChange: (e) => setForm({ ...form, nome_unidade_avulsa: e.target.value })
      }
    ), /* @__PURE__ */ React.createElement("div", { className: "hint" }, "Nome mostrado na p\xE1gina do produto quando o cliente seleciona unidade avulsa.")), (form.vende_conjunto || form.vende_caixa) && /* @__PURE__ */ React.createElement("div", { className: "field full" }, /* @__PURE__ */ React.createElement("label", null, "Pre\xE7o da unidade avulsa (R$)"), /* @__PURE__ */ React.createElement(
      "input",
      {
        type: "text",
        placeholder: "Deixe em branco pra usar o pre\xE7o de venda acima",
        value: form.preco_unidade_avulsa,
        onChange: (e) => setForm({ ...form, preco_unidade_avulsa: e.target.value })
      }
    ), /* @__PURE__ */ React.createElement("div", { className: "hint" }, "Pre\xE7o cobrado por unidade quando o cliente compra avulso, em vez de conjunto ou caixa fechada. Deixe em branco pra cobrar o mesmo pre\xE7o da unidade usado no c\xE1lculo do conjunto/caixa -- preencha pra incentivar a compra do conjunto ou da caixa fechada."))), form.vende_conjunto && /* @__PURE__ */ React.createElement("div", { className: "admin-form-section" }, /* @__PURE__ */ React.createElement("div", { className: "admin-form-section-header" }, /* @__PURE__ */ React.createElement("h4", null, "Conjunto (kit)"), /* @__PURE__ */ React.createElement("p", null, "Pacote com uma quantidade fixa de unidades, com desconto pr\xF3prio sobre o pre\xE7o normal da unidade.")), /* @__PURE__ */ React.createElement("div", { className: "field" }, /* @__PURE__ */ React.createElement("label", null, "Quantidade de unidades no conjunto"), /* @__PURE__ */ React.createElement(
      "input",
      {
        type: "number",
        placeholder: "Ex: 5",
        value: form.quantidade_conjunto,
        onChange: (e) => setForm({ ...form, quantidade_conjunto: e.target.value })
      }
    )), /* @__PURE__ */ React.createElement("div", { className: "field" }, /* @__PURE__ */ React.createElement("label", null, "Desconto do conjunto (%)"), /* @__PURE__ */ React.createElement(
      "input",
      {
        type: "text",
        placeholder: "Ex: 10",
        value: form.desconto_conjunto_percentual,
        onChange: (e) => setForm({ ...form, desconto_conjunto_percentual: e.target.value }),
        disabled: !!form.preco_fixo_conjunto
      }
    ), /* @__PURE__ */ React.createElement("div", { className: "hint" }, "Desconto sobre o pre\xE7o normal da unidade. Deixe em branco ou 0 pra n\xE3o dar desconto.")), /* @__PURE__ */ React.createElement("div", { className: "field" }, /* @__PURE__ */ React.createElement("label", null, "Pre\xE7o fixo do conjunto (R$)"), /* @__PURE__ */ React.createElement(
      "input",
      {
        type: "text",
        placeholder: "Ex: 45,00 -- deixe em branco pra usar o desconto (%) acima",
        value: form.preco_fixo_conjunto,
        onChange: (e) => setForm({ ...form, preco_fixo_conjunto: e.target.value })
      }
    ), /* @__PURE__ */ React.createElement("div", { className: "hint" }, "Pre\xE7o total do conjunto inteiro, j\xE1 certo. Se preencher aqui, isso manda em vez do desconto percentual acima (o percentual fica desativado).")), /* @__PURE__ */ React.createElement("div", { className: "field full" }, /* @__PURE__ */ React.createElement("label", null, "Nome do produto (conjunto)"), /* @__PURE__ */ React.createElement(
      "input",
      {
        type: "text",
        placeholder: "Deixe em branco pra usar o mesmo nome do produto",
        value: form.nome_conjunto,
        onChange: (e) => setForm({ ...form, nome_conjunto: e.target.value })
      }
    ), /* @__PURE__ */ React.createElement("div", { className: "hint" }, "Nome mostrado na p\xE1gina do produto quando o cliente seleciona conjunto."))), form.vende_caixa && /* @__PURE__ */ React.createElement("div", { className: "admin-form-section" }, /* @__PURE__ */ React.createElement("div", { className: "admin-form-section-header" }, /* @__PURE__ */ React.createElement("h4", null, "Caixa fechada"), /* @__PURE__ */ React.createElement("p", null, "Nome, desconto e dimens\xF5es da caixa fechada inteira.")), /* @__PURE__ */ React.createElement("div", { className: "field full" }, /* @__PURE__ */ React.createElement("label", null, "Nome do an\xFAncio (caixa fechada)"), /* @__PURE__ */ React.createElement(
      "input",
      {
        type: "text",
        placeholder: "Ex: Kinder Bueno ao Leite - Display C/30",
        value: form.nome_caixa,
        onChange: (e) => setForm({ ...form, nome_caixa: e.target.value })
      }
    ), /* @__PURE__ */ React.createElement("div", { className: "hint" }, "Nome mostrado na p\xE1gina do produto quando o cliente seleciona caixa fechada.")), /* @__PURE__ */ React.createElement("div", { className: "field" }, /* @__PURE__ */ React.createElement("label", null, "Unidades por caixa fechada"), /* @__PURE__ */ React.createElement(
      "input",
      {
        type: "number",
        placeholder: "Ex: 12",
        value: form.unidades_por_caixa,
        onChange: (e) => setForm({ ...form, unidades_por_caixa: e.target.value })
      }
    ), /* @__PURE__ */ React.createElement("div", { className: "hint" }, "Quantidade de unidades dentro de cada caixa vendida.")), /* @__PURE__ */ React.createElement("div", { className: "field" }, /* @__PURE__ */ React.createElement("label", null, "Desconto da caixa fechada (%)"), /* @__PURE__ */ React.createElement(
      "input",
      {
        type: "text",
        placeholder: "Ex: 20",
        value: form.desconto_caixa_percentual,
        onChange: (e) => setForm({ ...form, desconto_caixa_percentual: e.target.value }),
        disabled: !!form.preco_fixo_caixa
      }
    ), /* @__PURE__ */ React.createElement("div", { className: "hint" }, "Desconto sobre o pre\xE7o normal da unidade. Deixe em branco ou 0 pra n\xE3o dar desconto.")), /* @__PURE__ */ React.createElement("div", { className: "field" }, /* @__PURE__ */ React.createElement("label", null, "Pre\xE7o fixo da caixa fechada (R$)"), /* @__PURE__ */ React.createElement(
      "input",
      {
        type: "text",
        placeholder: "Ex: 180,00 -- deixe em branco pra usar o desconto (%) acima",
        value: form.preco_fixo_caixa,
        onChange: (e) => setForm({ ...form, preco_fixo_caixa: e.target.value })
      }
    ), /* @__PURE__ */ React.createElement("div", { className: "hint" }, "Pre\xE7o total da caixa fechada inteira, j\xE1 certo. Se preencher aqui, isso manda em vez do desconto percentual acima (o percentual fica desativado).")), /* @__PURE__ */ React.createElement("div", { className: "field full", style: { borderTop: "1px dashed var(--ro-line)", paddingTop: "14px", marginTop: "4px" } }, /* @__PURE__ */ React.createElement("label", { style: { fontSize: "12.5px", fontWeight: 700 } }, "Peso e dimens\xF5es da caixa fechada"), /* @__PURE__ */ React.createElement("div", { className: "hint", style: { marginBottom: "10px" } }, "Usados pra calcular o frete real da caixa fechada.")), /* @__PURE__ */ React.createElement("div", { className: "field" }, /* @__PURE__ */ React.createElement("label", null, "Peso da embalagem vazia (kg)"), /* @__PURE__ */ React.createElement(
      "input",
      {
        type: "text",
        value: form.caixa_peso_kg,
        onChange: (e) => setForm({ ...form, caixa_peso_kg: e.target.value })
      }
    ), /* @__PURE__ */ React.createElement("div", { className: "hint" }, "S\xF3 o peso da caixa/embalagem vazia, sem o produto \u2014 o peso dos produtos \xE9 somado automaticamente na hora de calcular o frete, conforme a quantidade comprada.")), /* @__PURE__ */ React.createElement("div", { className: "field" }, /* @__PURE__ */ React.createElement("label", null, "Altura da caixa fechada (cm)"), /* @__PURE__ */ React.createElement(
      "input",
      {
        type: "number",
        value: form.caixa_altura_cm,
        onChange: (e) => setForm({ ...form, caixa_altura_cm: e.target.value })
      }
    )), /* @__PURE__ */ React.createElement("div", { className: "field" }, /* @__PURE__ */ React.createElement("label", null, "Largura da caixa fechada (cm)"), /* @__PURE__ */ React.createElement(
      "input",
      {
        type: "number",
        value: form.caixa_largura_cm,
        onChange: (e) => setForm({ ...form, caixa_largura_cm: e.target.value })
      }
    )), /* @__PURE__ */ React.createElement("div", { className: "field" }, /* @__PURE__ */ React.createElement("label", null, "Comprimento da caixa fechada (cm)"), /* @__PURE__ */ React.createElement(
      "input",
      {
        type: "number",
        value: form.caixa_comprimento_cm,
        onChange: (e) => setForm({ ...form, caixa_comprimento_cm: e.target.value })
      }
    )), /* @__PURE__ */ React.createElement("div", { className: "field full" }, /* @__PURE__ */ React.createElement("label", null, "Peso da caixa fechada, j\xE1 com o produto dentro (kg) \u2014 opcional"), /* @__PURE__ */ React.createElement(
      "input",
      {
        type: "text",
        placeholder: "Ex: 4,37 (pese a caixa fechada numa balan\xE7a)",
        value: form.caixa_peso_cheio_kg,
        onChange: (e) => setForm({ ...form, caixa_peso_cheio_kg: e.target.value })
      }
    ), /* @__PURE__ */ React.createElement("div", { className: "hint" }, "Se voc\xEA pesar a caixa fechada j\xE1 pronta (com o produto dentro) numa balan\xE7a e preencher aqui, esse peso \xE9 usado direto no c\xE1lculo do frete \u2014 no lugar de somar peso da embalagem vazia + peso de 1 unidade \xD7 unidades por caixa. Deixe em branco pra manter o c\xE1lculo autom\xE1tico."))), /* @__PURE__ */ React.createElement("div", { className: "field full" }, /* @__PURE__ */ React.createElement("button", { type: "button", className: "btn btn-outline", onClick: simularFrete, disabled: simulandoFrete }, simulandoFrete ? "Simulando..." : "\u{1F4E6} Simular frete por regi\xE3o"), /* @__PURE__ */ React.createElement("div", { className: "hint" }, "Usa o peso/dimens\xF5es de 1 unidade preenchidos acima e cota o frete real (Melhor Envio) pra uma cidade de cada regi\xE3o do pa\xEDs \u2014 ajuda a decidir se vale a pena dar frete gr\xE1tis s\xF3 pra algumas regi\xF5es."), simulacaoFrete && /* @__PURE__ */ React.createElement("table", { style: { marginTop: "10px" } }, /* @__PURE__ */ React.createElement("thead", null, /* @__PURE__ */ React.createElement("tr", null, /* @__PURE__ */ React.createElement("th", null, "Regi\xE3o"), /* @__PURE__ */ React.createElement("th", null, "Cidade"), /* @__PURE__ */ React.createElement("th", null, "Transportadora"), /* @__PURE__ */ React.createElement("th", null, "Prazo"), /* @__PURE__ */ React.createElement("th", null, "Valor"))), /* @__PURE__ */ React.createElement("tbody", null, simulacaoFrete.map((r) => /* @__PURE__ */ React.createElement("tr", { key: r.regiao }, /* @__PURE__ */ React.createElement("td", null, r.regiao), /* @__PURE__ */ React.createElement("td", null, r.cidade), r.erro ? /* @__PURE__ */ React.createElement("td", { colSpan: "3", className: "hint" }, r.erro) : /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("td", null, r.transportadora), /* @__PURE__ */ React.createElement("td", null, r.prazo), /* @__PURE__ */ React.createElement("td", { className: "mono" }, "R$ ", formatPreco13(r.valor)))))))), form.vende_caixa && /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("div", { className: "field full" }, /* @__PURE__ */ React.createElement("label", { style: { fontSize: "13px", fontWeight: 700, marginTop: "12px" } }, "Desconto por quantidade (s\xF3 caixa fechada)"), /* @__PURE__ */ React.createElement("div", { className: "hint", style: { marginBottom: "10px" } }, "Quanto desconto extra dar quando o cliente comprar mais de uma caixa fechada. Essa faixa de desconto s\xF3 se aplica \xE0 compra em caixa fechada \u2014 n\xE3o entra em unidade avulsa nem em conjunto.")), editandoId ? /* @__PURE__ */ React.createElement("div", { className: "field full" }, erroDesconto && /* @__PURE__ */ React.createElement("div", { className: "form-erro" }, erroDesconto), descontos.map((d) => /* @__PURE__ */ React.createElement("div", { key: d.id, style: { display: "flex", alignItems: "center", gap: "10px", marginBottom: "8px" } }, /* @__PURE__ */ React.createElement("span", { style: { fontSize: "13px", flex: 1 } }, "A partir de ", d.quantidade_minima, ": ", Number(d.desconto_percentual), "% de desconto"), /* @__PURE__ */ React.createElement("button", { className: "admin-icon-btn", onClick: () => removerFaixaDesconto(d.id) }, "\xD7"))), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", gap: "10px", alignItems: "flex-end" } }, /* @__PURE__ */ React.createElement("div", { className: "field", style: { margin: 0 } }, /* @__PURE__ */ React.createElement("label", null, "Quantidade m\xEDnima (caixas)"), /* @__PURE__ */ React.createElement(
      "input",
      {
        type: "number",
        placeholder: "Ex: 5",
        value: novoDesconto.quantidade_minima,
        onChange: (e) => setNovoDesconto({ ...novoDesconto, quantidade_minima: e.target.value })
      }
    )), /* @__PURE__ */ React.createElement("div", { className: "field", style: { margin: 0 } }, /* @__PURE__ */ React.createElement("label", null, "Desconto (%)"), /* @__PURE__ */ React.createElement(
      "input",
      {
        type: "text",
        placeholder: "Ex: 10",
        value: novoDesconto.desconto_percentual,
        onChange: (e) => setNovoDesconto({ ...novoDesconto, desconto_percentual: e.target.value })
      }
    )), /* @__PURE__ */ React.createElement("button", { type: "button", className: "btn btn-outline", onClick: adicionarFaixaDesconto }, "+ Adicionar faixa"))) : /* @__PURE__ */ React.createElement("div", { className: "field full hint" }, "Salve o produto primeiro para poder adicionar faixas de desconto.")), /* @__PURE__ */ React.createElement("div", { className: "field full" }, /* @__PURE__ */ React.createElement("label", { style: { fontSize: "13px", fontWeight: 700, marginTop: "12px" } }, "Fotos"), /* @__PURE__ */ React.createElement("div", { className: "hint", style: { marginBottom: "4px" } }, "Se um formato de venda n\xE3o tiver foto pr\xF3pria, usamos a prioridade padr\xE3o: unidade \u2192 caixa \u2192 conjunto.")), editandoId && /* @__PURE__ */ React.createElement("div", { className: "field full" }, /* @__PURE__ */ React.createElement("label", null, form.vende_caixa ? "Fotos da caixa fechada" : "Fotos principais", " (", imagensCaixa.length, "/", MAX_IMAGENS, ")"), erroImagem && /* @__PURE__ */ React.createElement("div", { className: "form-erro" }, erroImagem), imagensCaixa.map((img) => /* @__PURE__ */ React.createElement("div", { key: img.id, style: { display: "flex", alignItems: "center", gap: "10px", marginBottom: "8px" } }, /* @__PURE__ */ React.createElement("img", { src: img.url, alt: "", style: { width: "40px", height: "40px", objectFit: "cover", borderRadius: "6px" } }), /* @__PURE__ */ React.createElement("span", { style: { fontSize: "12px", flex: 1, overflow: "hidden", textOverflow: "ellipsis" } }, img.principal ? "Foto de capa" : "Foto do produto"), /* @__PURE__ */ React.createElement("button", { className: "admin-icon-btn", onClick: () => removerImagem(img.id) }, "\xD7"))), /* @__PURE__ */ React.createElement(
      "input",
      {
        type: "file",
        accept: "image/*",
        multiple: true,
        ref: fileInputRef,
        style: { display: "none" },
        onChange: (e) => handleArquivosSelecionados(e, "caixa")
      }
    ), /* @__PURE__ */ React.createElement(
      "button",
      {
        type: "button",
        className: "btn btn-outline",
        onClick: () => fileInputRef.current?.click(),
        disabled: enviandoImagem || imagensCaixa.length >= MAX_IMAGENS
      },
      enviandoImagem ? "Enviando..." : imagensCaixa.length >= MAX_IMAGENS ? "Limite de fotos atingido" : "\u{1F4F7} Escolher fotos do computador"
    ), /* @__PURE__ */ React.createElement("div", { className: "hint" }, "At\xE9 ", MAX_IMAGENS, " fotos por produto.")), !editandoId && /* @__PURE__ */ React.createElement("div", { className: "field full hint" }, "Salve o produto primeiro para poder adicionar fotos."), form.vende_unidade && (form.vende_conjunto || form.vende_caixa) && editandoId && /* @__PURE__ */ React.createElement("div", { className: "field full" }, /* @__PURE__ */ React.createElement("label", null, "Fotos da unidade avulsa (", imagensAvulsa.length, "/", MAX_IMAGENS, ")"), erroImagem && /* @__PURE__ */ React.createElement("div", { className: "form-erro" }, erroImagem), imagensAvulsa.map((img) => /* @__PURE__ */ React.createElement("div", { key: img.id, style: { display: "flex", alignItems: "center", gap: "10px", marginBottom: "8px" } }, /* @__PURE__ */ React.createElement("img", { src: img.url, alt: "", style: { width: "40px", height: "40px", objectFit: "cover", borderRadius: "6px" } }), /* @__PURE__ */ React.createElement("span", { style: { fontSize: "12px", flex: 1, overflow: "hidden", textOverflow: "ellipsis" } }, "Foto da unidade avulsa"), /* @__PURE__ */ React.createElement("button", { className: "admin-icon-btn", onClick: () => removerImagem(img.id) }, "\xD7"))), /* @__PURE__ */ React.createElement(
      "input",
      {
        type: "file",
        accept: "image/*",
        multiple: true,
        ref: fileInputAvulsaRef,
        style: { display: "none" },
        onChange: (e) => handleArquivosSelecionados(e, "unidade")
      }
    ), /* @__PURE__ */ React.createElement(
      "button",
      {
        type: "button",
        className: "btn btn-outline",
        onClick: () => fileInputAvulsaRef.current?.click(),
        disabled: enviandoImagem || imagensAvulsa.length >= MAX_IMAGENS
      },
      enviandoImagem ? "Enviando..." : imagensAvulsa.length >= MAX_IMAGENS ? "Limite de fotos atingido" : "\u{1F4F7} Escolher fotos do computador"
    ), /* @__PURE__ */ React.createElement("div", { className: "hint" }, 'Fotos mostradas quando o cliente escolhe "Unidade avulsa" no produto. Se nenhuma for cadastrada, usamos a prioridade padr\xE3o (unidade \u2192 caixa \u2192 conjunto).')), form.vende_conjunto && editandoId && /* @__PURE__ */ React.createElement("div", { className: "field full" }, /* @__PURE__ */ React.createElement("label", null, "Fotos do conjunto (", imagensConjunto.length, "/", MAX_IMAGENS, ")"), erroImagem && /* @__PURE__ */ React.createElement("div", { className: "form-erro" }, erroImagem), imagensConjunto.map((img) => /* @__PURE__ */ React.createElement("div", { key: img.id, style: { display: "flex", alignItems: "center", gap: "10px", marginBottom: "8px" } }, /* @__PURE__ */ React.createElement("img", { src: img.url, alt: "", style: { width: "40px", height: "40px", objectFit: "cover", borderRadius: "6px" } }), /* @__PURE__ */ React.createElement("span", { style: { fontSize: "12px", flex: 1, overflow: "hidden", textOverflow: "ellipsis" } }, "Foto do conjunto"), /* @__PURE__ */ React.createElement("button", { className: "admin-icon-btn", onClick: () => removerImagem(img.id) }, "\xD7"))), /* @__PURE__ */ React.createElement(
      "input",
      {
        type: "file",
        accept: "image/*",
        multiple: true,
        ref: fileInputConjuntoRef,
        style: { display: "none" },
        onChange: (e) => handleArquivosSelecionados(e, "conjunto")
      }
    ), /* @__PURE__ */ React.createElement(
      "button",
      {
        type: "button",
        className: "btn btn-outline",
        onClick: () => fileInputConjuntoRef.current?.click(),
        disabled: enviandoImagem || imagensConjunto.length >= MAX_IMAGENS
      },
      enviandoImagem ? "Enviando..." : imagensConjunto.length >= MAX_IMAGENS ? "Limite de fotos atingido" : "\u{1F4F7} Escolher fotos do computador"
    ), /* @__PURE__ */ React.createElement("div", { className: "hint" }, 'Fotos mostradas quando o cliente escolhe "Conjunto" no produto. Se nenhuma for cadastrada, usamos a prioridade padr\xE3o (unidade \u2192 caixa \u2192 conjunto).'))), /* @__PURE__ */ React.createElement("div", { style: { marginTop: "6px", marginBottom: "6px" } }, /* @__PURE__ */ React.createElement("h3", { style: { fontFamily: "'Montserrat'", fontWeight: 800, fontSize: "13px", marginBottom: "4px" } }, "Condi\xE7\xF5es deste produto"), /* @__PURE__ */ React.createElement("p", { style: { fontSize: "12px", color: "#8A93A6" } }, "Cada produto pode ter regras diferentes de frete, devolu\xE7\xE3o e garantia.")), /* @__PURE__ */ React.createElement("div", { className: "admin-toggle-row" }, /* @__PURE__ */ React.createElement("div", { className: "txt" }, /* @__PURE__ */ React.createElement("b", null, "Frete gr\xE1tis acima de um valor"), /* @__PURE__ */ React.createElement("span", null, "Aplica frete gr\xE1tis quando o pedido atinge o valor m\xEDnimo")), /* @__PURE__ */ React.createElement("label", { className: "admin-switch" }, /* @__PURE__ */ React.createElement(
      "input",
      {
        type: "checkbox",
        checked: form.frete_gratis_ativo,
        onChange: (e) => setForm({ ...form, frete_gratis_ativo: e.target.checked })
      }
    ), /* @__PURE__ */ React.createElement("span", { className: "admin-slider" }))), form.frete_gratis_ativo && /* @__PURE__ */ React.createElement("div", { className: "admin-toggle-extra show" }, /* @__PURE__ */ React.createElement("div", { className: "field" }, /* @__PURE__ */ React.createElement("label", null, "Valor m\xEDnimo (R$)"), /* @__PURE__ */ React.createElement(
      "input",
      {
        type: "text",
        value: form.frete_gratis_valor_minimo,
        onChange: (e) => setForm({ ...form, frete_gratis_valor_minimo: e.target.value })
      }
    ))), /* @__PURE__ */ React.createElement("div", { className: "admin-toggle-row" }, /* @__PURE__ */ React.createElement("div", { className: "txt" }, /* @__PURE__ */ React.createElement("b", null, "Devolu\xE7\xE3o gr\xE1tis"), /* @__PURE__ */ React.createElement("span", null, "Permite devolu\xE7\xE3o sem custo dentro do prazo definido")), /* @__PURE__ */ React.createElement("label", { className: "admin-switch" }, /* @__PURE__ */ React.createElement(
      "input",
      {
        type: "checkbox",
        checked: form.devolucao_gratis_ativo,
        onChange: (e) => setForm({ ...form, devolucao_gratis_ativo: e.target.checked })
      }
    ), /* @__PURE__ */ React.createElement("span", { className: "admin-slider" }))), form.devolucao_gratis_ativo && /* @__PURE__ */ React.createElement("div", { className: "admin-toggle-extra show" }, /* @__PURE__ */ React.createElement("div", { className: "field" }, /* @__PURE__ */ React.createElement("label", null, "Prazo (dias)"), /* @__PURE__ */ React.createElement(
      "input",
      {
        type: "number",
        value: form.devolucao_gratis_dias,
        onChange: (e) => setForm({ ...form, devolucao_gratis_dias: e.target.value })
      }
    ))), /* @__PURE__ */ React.createElement("div", { className: "admin-toggle-row" }, /* @__PURE__ */ React.createElement("div", { className: "txt" }, /* @__PURE__ */ React.createElement("b", null, "Garantia do vendedor"), /* @__PURE__ */ React.createElement("span", null, "Cobertura adicional oferecida pela loja")), /* @__PURE__ */ React.createElement("label", { className: "admin-switch" }, /* @__PURE__ */ React.createElement(
      "input",
      {
        type: "checkbox",
        checked: form.garantia_ativo,
        onChange: (e) => setForm({ ...form, garantia_ativo: e.target.checked })
      }
    ), /* @__PURE__ */ React.createElement("span", { className: "admin-slider" }))), form.garantia_ativo && /* @__PURE__ */ React.createElement("div", { className: "admin-toggle-extra show" }, /* @__PURE__ */ React.createElement("div", { className: "field" }, /* @__PURE__ */ React.createElement("label", null, "Prazo (dias)"), /* @__PURE__ */ React.createElement(
      "input",
      {
        type: "number",
        value: form.garantia_dias,
        onChange: (e) => setForm({ ...form, garantia_dias: e.target.value })
      }
    )), /* @__PURE__ */ React.createElement("div", { className: "field" }, /* @__PURE__ */ React.createElement("label", null, "Descri\xE7\xE3o da garantia"), /* @__PURE__ */ React.createElement(
      "input",
      {
        type: "text",
        value: form.garantia_descricao,
        onChange: (e) => setForm({ ...form, garantia_descricao: e.target.value })
      }
    ))), /* @__PURE__ */ React.createElement("div", { className: "admin-toggle-row" }, /* @__PURE__ */ React.createElement("div", { className: "txt" }, /* @__PURE__ */ React.createElement("b", null, "Compra 100% segura"), /* @__PURE__ */ React.createElement("span", null, "Selo institucional exibido em todos os produtos da loja")), /* @__PURE__ */ React.createElement("span", { style: { fontSize: "12px", color: "#8A93A6", fontWeight: 700 } }, "Sempre ativo")), /* @__PURE__ */ React.createElement("div", { className: "admin-form-actions" }, /* @__PURE__ */ React.createElement("button", { className: "btn btn-outline", onClick: () => setMostrarForm(false) }, "Cancelar"), /* @__PURE__ */ React.createElement("button", { className: "btn btn-yellow", onClick: salvar, disabled: salvando }, salvando ? "Salvando..." : "Salvar produto"))), mostrarConfigMargem && /* @__PURE__ */ React.createElement("div", { className: "admin-modal-overlay", onClick: () => setMostrarConfigMargem(false) }, /* @__PURE__ */ React.createElement("div", { className: "admin-modal-card", onClick: (e) => e.stopPropagation() }, /* @__PURE__ */ React.createElement("h3", null, "Configurar margens padr\xE3o da loja"), /* @__PURE__ */ React.createElement("p", { className: "hint", style: { marginBottom: "16px" } }, "Essas margens valem pra todos os produtos \u2014 usadas s\xF3 pra sugerir pre\xE7o de venda."), /* @__PURE__ */ React.createElement("div", { className: "field" }, /* @__PURE__ */ React.createElement("label", null, "Margem m\xEDnima (%)"), /* @__PURE__ */ React.createElement(
      "input",
      {
        type: "text",
        value: formConfigMargem.margem_minima,
        onChange: (e) => setFormConfigMargem({ ...formConfigMargem, margem_minima: e.target.value })
      }
    )), /* @__PURE__ */ React.createElement("div", { className: "field" }, /* @__PURE__ */ React.createElement("label", null, "Margem padr\xE3o (%)"), /* @__PURE__ */ React.createElement(
      "input",
      {
        type: "text",
        value: formConfigMargem.margem_padrao,
        onChange: (e) => setFormConfigMargem({ ...formConfigMargem, margem_padrao: e.target.value })
      }
    )), /* @__PURE__ */ React.createElement("div", { className: "field" }, /* @__PURE__ */ React.createElement("label", null, "Margem ideal (%)"), /* @__PURE__ */ React.createElement(
      "input",
      {
        type: "text",
        value: formConfigMargem.margem_ideal,
        onChange: (e) => setFormConfigMargem({ ...formConfigMargem, margem_ideal: e.target.value })
      }
    )), /* @__PURE__ */ React.createElement("div", { className: "admin-form-actions" }, /* @__PURE__ */ React.createElement("button", { className: "btn btn-outline", onClick: () => setMostrarConfigMargem(false) }, "Cancelar"), /* @__PURE__ */ React.createElement("button", { className: "btn btn-yellow", onClick: salvarConfigMargem }, "Salvar margens")))));
  }
  return /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("div", { className: "admin-toolbar" }, /* @__PURE__ */ React.createElement("div", { className: "admin-toolbar-left" }, /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "text",
      className: "admin-search-input",
      placeholder: "Buscar produto...",
      value: busca,
      onChange: (e) => setBusca(e.target.value)
    }
  )), /* @__PURE__ */ React.createElement("button", { className: "btn btn-yellow", onClick: abrirNovo }, "+ Novo produto")), /* @__PURE__ */ React.createElement("div", { className: "admin-panel", style: { padding: 0 } }, produtosFiltrados.length === 0 ? /* @__PURE__ */ React.createElement("p", { className: "empty-state", style: { padding: "20px" } }, "Nenhum produto cadastrado.") : /* @__PURE__ */ React.createElement("table", null, /* @__PURE__ */ React.createElement("thead", null, /* @__PURE__ */ React.createElement("tr", null, /* @__PURE__ */ React.createElement("th", null, "Produto"), /* @__PURE__ */ React.createElement("th", null, "Pre\xE7o"), /* @__PURE__ */ React.createElement("th", null, "Estoque"), /* @__PURE__ */ React.createElement("th", null, "Status"), /* @__PURE__ */ React.createElement("th", null, "Oferta"), /* @__PURE__ */ React.createElement("th", null))), /* @__PURE__ */ React.createElement("tbody", null, produtosFiltrados.map((produto) => /* @__PURE__ */ React.createElement("tr", { key: produto.id }, /* @__PURE__ */ React.createElement("td", null, /* @__PURE__ */ React.createElement("div", { className: "admin-cell-prod" }, /* @__PURE__ */ React.createElement("div", { className: "thumb" }, produto.imagem_capa ? /* @__PURE__ */ React.createElement("img", { src: produto.imagem_capa, alt: "" }) : "\u{1F6D2}"), /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("div", { className: "name" }, produto.nome), /* @__PURE__ */ React.createElement("div", { className: "cat" }, produto.categoria_nome)))), /* @__PURE__ */ React.createElement("td", { className: "mono" }, "R$ ", formatPreco13(produto.preco_promocional ?? produto.preco_original)), /* @__PURE__ */ React.createElement("td", null, produto.estoque_atual <= produto.estoque_minimo_alerta ? /* @__PURE__ */ React.createElement("span", { className: "badge danger" }, produto.estoque_atual, " un.") : `${produto.estoque_atual} un.`), /* @__PURE__ */ React.createElement("td", null, /* @__PURE__ */ React.createElement("span", { className: `badge ${produto.status === "ativo" ? "ok" : "warn"}` }, produto.status === "ativo" ? "Ativo" : "Pausado")), /* @__PURE__ */ React.createElement("td", null, /* @__PURE__ */ React.createElement(
    "button",
    {
      className: `badge ${produto.em_oferta ? "ok" : ""}`,
      style: !produto.em_oferta ? { background: "transparent", border: "1px solid var(--ro-line)", color: "#8A93A6", cursor: "pointer" } : { cursor: "pointer", border: 0 },
      onClick: () => alternarOferta(produto),
      title: "Clique para marcar/desmarcar como oferta"
    },
    produto.em_oferta ? "\u2B50 Em oferta" : "Marcar"
  )), /* @__PURE__ */ React.createElement("td", null, /* @__PURE__ */ React.createElement("button", { className: "admin-icon-btn", onClick: () => abrirEdicao(produto), "aria-label": "Editar" }, "\u270F\uFE0F"), /* @__PURE__ */ React.createElement("button", { className: "admin-icon-btn", onClick: () => excluir(produto), "aria-label": "Excluir" }, "\u{1F5D1}\uFE0F"))))))));
}

// src/pages/admin/AdminCategorias.jsx
import { useEffect as useEffect25, useState as useState29 } from "react";
var CATEGORIA_VAZIA = { nome: "", icone: CATEGORY_ICONS[0].key, status: "ativa", ordem_exibicao: 0 };
function AdminCategorias() {
  const [categorias, setCategorias] = useState29([]);
  const [modalAberto, setModalAberto] = useState29(false);
  const [editando, setEditando] = useState29(null);
  const [form, setForm] = useState29(CATEGORIA_VAZIA);
  const [erro, setErro] = useState29("");
  const [busca, setBusca] = useState29("");
  function carregar() {
    getAdminCategorias().then(setCategorias);
  }
  useEffect25(() => {
    carregar();
  }, []);
  function abrirNova() {
    setEditando(null);
    setForm(CATEGORIA_VAZIA);
    setErro("");
    setModalAberto(true);
  }
  function abrirEdicao(categoria) {
    setEditando(categoria);
    setForm({
      nome: categoria.nome,
      icone: categoria.icone,
      status: categoria.status,
      ordem_exibicao: categoria.ordem_exibicao
    });
    setErro("");
    setModalAberto(true);
  }
  async function salvar() {
    setErro("");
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
    const confirmado = window.confirm(`Excluir a categoria "${categoria.nome}"? Essa a\xE7\xE3o n\xE3o pode ser desfeita.`);
    if (!confirmado) return;
    const resultado = await excluirAdminCategoria(categoria.id);
    if (resultado?.pausada) {
      window.alert(resultado.aviso);
    }
    carregar();
  }
  const categoriasFiltradas = categorias.filter(
    (c) => c.nome.toLowerCase().includes(busca.toLowerCase())
  );
  return /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("div", { className: "admin-toolbar" }, /* @__PURE__ */ React.createElement("div", { className: "admin-toolbar-left" }, /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "text",
      className: "admin-search-input",
      placeholder: "Buscar categoria...",
      value: busca,
      onChange: (e) => setBusca(e.target.value)
    }
  )), /* @__PURE__ */ React.createElement("button", { className: "btn btn-yellow", onClick: abrirNova }, "+ Nova categoria")), /* @__PURE__ */ React.createElement("div", { className: "admin-panel", style: { padding: 0 } }, categoriasFiltradas.length === 0 ? /* @__PURE__ */ React.createElement("p", { className: "empty-state", style: { padding: "20px" } }, "Nenhuma categoria cadastrada.") : /* @__PURE__ */ React.createElement("table", null, /* @__PURE__ */ React.createElement("thead", null, /* @__PURE__ */ React.createElement("tr", null, /* @__PURE__ */ React.createElement("th", null, "Categoria"), /* @__PURE__ */ React.createElement("th", null, "Produtos"), /* @__PURE__ */ React.createElement("th", null, "Status"), /* @__PURE__ */ React.createElement("th", null))), /* @__PURE__ */ React.createElement("tbody", null, categoriasFiltradas.map((categoria) => /* @__PURE__ */ React.createElement("tr", { key: categoria.id }, /* @__PURE__ */ React.createElement("td", null, /* @__PURE__ */ React.createElement("div", { className: "admin-cell-prod" }, /* @__PURE__ */ React.createElement("div", { className: "thumb" }, /* @__PURE__ */ React.createElement(CategoryIcon, { icone: categoria.icone, size: 20 })), /* @__PURE__ */ React.createElement("div", { className: "name" }, categoria.nome))), /* @__PURE__ */ React.createElement("td", null, categoria.total_produtos), /* @__PURE__ */ React.createElement("td", null, /* @__PURE__ */ React.createElement("span", { className: `badge ${categoria.status === "ativa" ? "ok" : "warn"}` }, categoria.status === "ativa" ? "Ativa" : "Pausada")), /* @__PURE__ */ React.createElement("td", null, /* @__PURE__ */ React.createElement("button", { className: "admin-icon-btn", onClick: () => abrirEdicao(categoria), "aria-label": "Editar" }, "\u270F\uFE0F"), /* @__PURE__ */ React.createElement("button", { className: "admin-icon-btn", onClick: () => excluir(categoria), "aria-label": "Excluir" }, "\u{1F5D1}\uFE0F"))))))), modalAberto && /* @__PURE__ */ React.createElement("div", { className: "admin-modal-overlay", onClick: () => setModalAberto(false) }, /* @__PURE__ */ React.createElement("div", { className: "admin-modal-card", onClick: (e) => e.stopPropagation() }, /* @__PURE__ */ React.createElement("h3", null, editando ? "Editar categoria" : "Nova categoria"), erro && /* @__PURE__ */ React.createElement("div", { className: "form-erro" }, erro), /* @__PURE__ */ React.createElement("div", { className: "field" }, /* @__PURE__ */ React.createElement("label", null, "Nome da categoria"), /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "text",
      placeholder: "Ex: Gr\xE3os e cereais",
      value: form.nome,
      onChange: (e) => setForm({ ...form, nome: e.target.value })
    }
  )), /* @__PURE__ */ React.createElement("div", { className: "field" }, /* @__PURE__ */ React.createElement("label", null, "\xCDcone"), /* @__PURE__ */ React.createElement("div", { className: "admin-icon-picker" }, CATEGORY_ICONS.map(({ key, label }) => /* @__PURE__ */ React.createElement(
    "div",
    {
      key,
      className: `opt${form.icone === key ? " selected" : ""}`,
      onClick: () => setForm({ ...form, icone: key }),
      title: label
    },
    /* @__PURE__ */ React.createElement(CategoryIcon, { icone: key, size: 22 })
  )))), /* @__PURE__ */ React.createElement("div", { className: "field" }, /* @__PURE__ */ React.createElement("label", null, "Status"), /* @__PURE__ */ React.createElement("select", { value: form.status, onChange: (e) => setForm({ ...form, status: e.target.value }) }, /* @__PURE__ */ React.createElement("option", { value: "ativa" }, "Ativa"), /* @__PURE__ */ React.createElement("option", { value: "pausada" }, "Pausada"))), /* @__PURE__ */ React.createElement("div", { className: "admin-form-actions" }, /* @__PURE__ */ React.createElement("button", { className: "btn btn-outline", onClick: () => setModalAberto(false) }, "Cancelar"), /* @__PURE__ */ React.createElement("button", { className: "btn btn-yellow", onClick: salvar }, "Salvar categoria")))));
}

// src/pages/admin/AdminPedidos.jsx
import { useEffect as useEffect26, useState as useState30 } from "react";
function formatPreco14(valor) {
  return Number(valor).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
var FORMA_PAGAMENTO_LABEL2 = { pix: "Pix", cartao: "Cart\xE3o", boleto: "Boleto" };
var STATUS_LABEL2 = {
  pagamento_pendente: "Pagamento pendente",
  pago: "Pago",
  em_preparacao: "Em prepara\xE7\xE3o",
  enviado: "Enviado",
  entregue: "Entregue",
  cancelado: "Cancelado"
};
var STATUS_BADGE2 = {
  pagamento_pendente: "warn",
  pago: "info",
  em_preparacao: "info",
  enviado: "info",
  entregue: "ok",
  cancelado: "danger"
};
function AdminPedidos() {
  const [pedidos, setPedidos] = useState30([]);
  const [busca, setBusca] = useState30("");
  const [filtroStatus, setFiltroStatus] = useState30("");
  const [detalhe, setDetalhe] = useState30(null);
  const [carregandoDetalhe, setCarregandoDetalhe] = useState30(false);
  function carregar() {
    getAdminPedidos().then(setPedidos);
  }
  useEffect26(() => {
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
    const confirmado = window.confirm(`Excluir o pedido #${pedido.numero}? Essa a\xE7\xE3o n\xE3o pode ser desfeita.`);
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
    const bateBusca = p.numero.toLowerCase().includes(busca.toLowerCase()) || p.cliente_nome.toLowerCase().includes(busca.toLowerCase());
    const bateStatus = !filtroStatus || p.status === filtroStatus;
    return bateBusca && bateStatus;
  });
  return /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("div", { className: "admin-toolbar" }, /* @__PURE__ */ React.createElement("div", { className: "admin-toolbar-left" }, /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "text",
      className: "admin-search-input",
      placeholder: "Buscar por cliente ou n\xBA do pedido...",
      value: busca,
      onChange: (e) => setBusca(e.target.value)
    }
  ), /* @__PURE__ */ React.createElement("select", { value: filtroStatus, onChange: (e) => setFiltroStatus(e.target.value) }, /* @__PURE__ */ React.createElement("option", { value: "" }, "Todos os status"), Object.entries(STATUS_LABEL2).map(([valor, label]) => /* @__PURE__ */ React.createElement("option", { key: valor, value: valor }, label))))), /* @__PURE__ */ React.createElement("div", { className: "admin-panel", style: { padding: 0 } }, pedidosFiltrados.length === 0 ? /* @__PURE__ */ React.createElement("p", { className: "empty-state", style: { padding: "20px" } }, "Nenhum pedido encontrado.") : /* @__PURE__ */ React.createElement("table", null, /* @__PURE__ */ React.createElement("thead", null, /* @__PURE__ */ React.createElement("tr", null, /* @__PURE__ */ React.createElement("th", null, "Pedido"), /* @__PURE__ */ React.createElement("th", null, "Cliente"), /* @__PURE__ */ React.createElement("th", null, "Telefone"), /* @__PURE__ */ React.createElement("th", null, "Data"), /* @__PURE__ */ React.createElement("th", null, "Itens"), /* @__PURE__ */ React.createElement("th", null, "Frete"), /* @__PURE__ */ React.createElement("th", null, "Valor"), /* @__PURE__ */ React.createElement("th", null, "Status"), /* @__PURE__ */ React.createElement("th", null))), /* @__PURE__ */ React.createElement("tbody", null, pedidosFiltrados.map((pedido) => /* @__PURE__ */ React.createElement("tr", { key: pedido.id }, /* @__PURE__ */ React.createElement("td", { className: "mono" }, "#", pedido.numero), /* @__PURE__ */ React.createElement("td", null, pedido.cliente_nome), /* @__PURE__ */ React.createElement("td", { className: "mono" }, pedido.cliente_telefone || "-"), /* @__PURE__ */ React.createElement("td", null, new Date(pedido.criado_em).toLocaleString("pt-BR")), /* @__PURE__ */ React.createElement("td", null, pedido.total_itens), /* @__PURE__ */ React.createElement("td", null, pedido.frete_transportadora || "-"), /* @__PURE__ */ React.createElement("td", { className: "mono" }, "R$ ", formatPreco14(pedido.valor_total)), /* @__PURE__ */ React.createElement("td", null, /* @__PURE__ */ React.createElement(
    "select",
    {
      value: pedido.status,
      onChange: (e) => mudarStatus(pedido, e.target.value),
      style: { height: "30px", fontSize: "11.5px" }
    },
    Object.entries(STATUS_LABEL2).map(([valor, label]) => /* @__PURE__ */ React.createElement("option", { key: valor, value: valor }, label))
  ), /* @__PURE__ */ React.createElement("span", { className: `badge ${STATUS_BADGE2[pedido.status]}`, style: { marginLeft: "8px" } }, STATUS_LABEL2[pedido.status])), /* @__PURE__ */ React.createElement("td", null, /* @__PURE__ */ React.createElement("button", { className: "admin-icon-btn", onClick: () => abrirDetalhe(pedido), "aria-label": "Ver detalhes" }, "\u{1F4E6}"), /* @__PURE__ */ React.createElement("button", { className: "admin-icon-btn", onClick: () => excluir(pedido), "aria-label": "Excluir pedido" }, "\u{1F5D1}\uFE0F"))))))), detalhe && /* @__PURE__ */ React.createElement("div", { className: "admin-modal-overlay", onClick: () => setDetalhe(null) }, /* @__PURE__ */ React.createElement("div", { className: "admin-modal-card", onClick: (e) => e.stopPropagation() }, carregandoDetalhe ? /* @__PURE__ */ React.createElement("p", { className: "hint" }, "Carregando pedido...") : /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("h3", null, "Pedido #", detalhe.numero), /* @__PURE__ */ React.createElement("span", { className: `badge ${STATUS_BADGE2[detalhe.status]}`, style: { marginBottom: "16px", display: "inline-block" } }, STATUS_LABEL2[detalhe.status]), /* @__PURE__ */ React.createElement("p", { style: { fontSize: "13px", fontWeight: 700, marginBottom: "6px" } }, "Cliente"), /* @__PURE__ */ React.createElement("p", { style: { fontSize: "13px", marginBottom: "2px" } }, detalhe.cliente_nome), /* @__PURE__ */ React.createElement("p", { style: { fontSize: "13px", color: "#6B7690", marginBottom: "16px" } }, detalhe.cliente_email, " ", detalhe.cliente_telefone ? `\xB7 ${detalhe.cliente_telefone}` : ""), /* @__PURE__ */ React.createElement("p", { style: { fontSize: "13px", fontWeight: 700, marginBottom: "6px" } }, "Endere\xE7o de entrega"), detalhe.endereco ? /* @__PURE__ */ React.createElement("p", { style: { fontSize: "13px", marginBottom: "16px", lineHeight: 1.6 } }, detalhe.endereco.rua, ", ", detalhe.endereco.numero, detalhe.endereco.complemento ? ` \u2014 ${detalhe.endereco.complemento}` : "", /* @__PURE__ */ React.createElement("br", null), detalhe.endereco.bairro, " \xB7 ", detalhe.endereco.cidade, "/", detalhe.endereco.estado, /* @__PURE__ */ React.createElement("br", null), "CEP ", detalhe.endereco.cep) : /* @__PURE__ */ React.createElement("p", { className: "hint", style: { marginBottom: "16px" } }, "Endere\xE7o n\xE3o encontrado."), /* @__PURE__ */ React.createElement("p", { style: { fontSize: "13px", fontWeight: 700, marginBottom: "6px" } }, "Itens"), /* @__PURE__ */ React.createElement("div", { style: { marginBottom: "16px" } }, detalhe.itens?.map((item) => /* @__PURE__ */ React.createElement("div", { key: item.id, style: { display: "flex", justifyContent: "space-between", fontSize: "13px", marginBottom: "4px" } }, /* @__PURE__ */ React.createElement("span", null, item.quantidade, "x ", item.produto_nome), /* @__PURE__ */ React.createElement("span", { className: "mono" }, "R$ ", formatPreco14(item.subtotal_item))))), /* @__PURE__ */ React.createElement("p", { style: { fontSize: "13px", fontWeight: 700, marginBottom: "6px" } }, "Envio"), /* @__PURE__ */ React.createElement("p", { style: { fontSize: "13px", marginBottom: "16px" } }, detalhe.frete_transportadora || "Transportadora n\xE3o registrada", detalhe.frete_prazo ? ` \xB7 ${detalhe.frete_prazo}` : "", /* @__PURE__ */ React.createElement("br", null), /* @__PURE__ */ React.createElement("span", { className: "mono" }, "R$ ", formatPreco14(detalhe.valor_frete))), /* @__PURE__ */ React.createElement("p", { style: { fontSize: "13px", fontWeight: 700, marginBottom: "6px" } }, "Pagamento"), /* @__PURE__ */ React.createElement("p", { style: { fontSize: "13px", marginBottom: "16px" } }, FORMA_PAGAMENTO_LABEL2[detalhe.forma_pagamento] || detalhe.forma_pagamento, /* @__PURE__ */ React.createElement("br", null), "Subtotal R$ ", formatPreco14(detalhe.subtotal), Number(detalhe.valor_desconto) > 0 && ` \xB7 Desconto R$ ${formatPreco14(detalhe.valor_desconto)}`, /* @__PURE__ */ React.createElement("br", null), /* @__PURE__ */ React.createElement("b", null, "Total R$ ", formatPreco14(detalhe.valor_total))), /* @__PURE__ */ React.createElement("div", { className: "admin-form-actions" }, /* @__PURE__ */ React.createElement("button", { className: "btn btn-outline", onClick: () => excluir(detalhe) }, "Excluir pedido"), /* @__PURE__ */ React.createElement("button", { className: "btn btn-outline", onClick: () => setDetalhe(null) }, "Fechar"))))));
}

// src/pages/admin/AdminCupons.jsx
import { useEffect as useEffect27, useState as useState31 } from "react";
var CUPOM_VAZIO = {
  codigo: "",
  tipo: "percentual",
  valor: "",
  valor_minimo_pedido: "",
  data_inicio: (/* @__PURE__ */ new Date()).toISOString().slice(0, 10),
  data_validade: "",
  limite_uso_total: "",
  limite_uso_por_cliente: "1",
  status: "ativo",
  mostrar_home: false
};
function formatPreco15(valor) {
  return Number(valor).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function AdminCupons() {
  const [cupons, setCupons] = useState31([]);
  const [modalAberto, setModalAberto] = useState31(false);
  const [editando, setEditando] = useState31(null);
  const [form, setForm] = useState31(CUPOM_VAZIO);
  const [erro, setErro] = useState31("");
  const [busca, setBusca] = useState31("");
  function carregar() {
    getAdminCupons().then(setCupons);
  }
  useEffect27(() => {
    carregar();
  }, []);
  function abrirNovo() {
    setEditando(null);
    setForm(CUPOM_VAZIO);
    setErro("");
    setModalAberto(true);
  }
  function abrirEdicao(cupom) {
    setEditando(cupom);
    setForm({
      codigo: cupom.codigo,
      tipo: cupom.tipo,
      valor: cupom.valor,
      valor_minimo_pedido: cupom.valor_minimo_pedido || "",
      data_inicio: cupom.data_inicio.slice(0, 10),
      data_validade: cupom.data_validade.slice(0, 10),
      limite_uso_total: cupom.limite_uso_total || "",
      limite_uso_por_cliente: cupom.limite_uso_por_cliente || "",
      status: cupom.status,
      mostrar_home: cupom.mostrar_home
    });
    setErro("");
    setModalAberto(true);
  }
  async function salvar() {
    setErro("");
    try {
      const dados = {
        ...form,
        valor: form.valor ? String(form.valor).replace(",", ".") : "0",
        valor_minimo_pedido: form.valor_minimo_pedido ? String(form.valor_minimo_pedido).replace(",", ".") : null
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
  return /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("div", { className: "admin-toolbar" }, /* @__PURE__ */ React.createElement("div", { className: "admin-toolbar-left" }, /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "text",
      className: "admin-search-input",
      placeholder: "Buscar cupom...",
      value: busca,
      onChange: (e) => setBusca(e.target.value)
    }
  )), /* @__PURE__ */ React.createElement("button", { className: "btn btn-yellow", onClick: abrirNovo }, "+ Novo cupom")), /* @__PURE__ */ React.createElement("div", { className: "admin-panel", style: { padding: 0 } }, cuponsFiltrados.length === 0 ? /* @__PURE__ */ React.createElement("p", { className: "empty-state", style: { padding: "20px" } }, "Nenhum cupom cadastrado.") : /* @__PURE__ */ React.createElement("table", null, /* @__PURE__ */ React.createElement("thead", null, /* @__PURE__ */ React.createElement("tr", null, /* @__PURE__ */ React.createElement("th", null, "C\xF3digo"), /* @__PURE__ */ React.createElement("th", null, "Desconto"), /* @__PURE__ */ React.createElement("th", null, "Validade"), /* @__PURE__ */ React.createElement("th", null, "Usos"), /* @__PURE__ */ React.createElement("th", null, "Status"), /* @__PURE__ */ React.createElement("th", null))), /* @__PURE__ */ React.createElement("tbody", null, cuponsFiltrados.map((cupom) => /* @__PURE__ */ React.createElement("tr", { key: cupom.id }, /* @__PURE__ */ React.createElement("td", { className: "mono" }, cupom.codigo), /* @__PURE__ */ React.createElement("td", null, cupom.tipo === "percentual" && `${cupom.valor}% off`, cupom.tipo === "valor_fixo" && `R$ ${formatPreco15(cupom.valor)} off`, cupom.tipo === "frete_gratis" && "Frete gr\xE1tis"), /* @__PURE__ */ React.createElement("td", null, new Date(cupom.data_validade).toLocaleDateString("pt-BR")), /* @__PURE__ */ React.createElement("td", null, cupom.usos_atuais), /* @__PURE__ */ React.createElement("td", null, /* @__PURE__ */ React.createElement(
    "span",
    {
      className: `badge ${cupom.status === "ativo" ? "ok" : cupom.status === "expirado" ? "danger" : "warn"}`
    },
    cupom.status === "ativo" ? "Ativo" : cupom.status === "expirado" ? "Expirado" : "Pausado"
  )), /* @__PURE__ */ React.createElement("td", null, /* @__PURE__ */ React.createElement("button", { className: "admin-icon-btn", onClick: () => abrirEdicao(cupom), "aria-label": "Editar" }, "\u270F\uFE0F"))))))), modalAberto && /* @__PURE__ */ React.createElement("div", { className: "admin-modal-overlay", onClick: () => setModalAberto(false) }, /* @__PURE__ */ React.createElement("div", { className: "admin-modal-card", onClick: (e) => e.stopPropagation() }, /* @__PURE__ */ React.createElement("h3", null, editando ? "Editar cupom" : "Novo cupom"), erro && /* @__PURE__ */ React.createElement("div", { className: "form-erro" }, erro), /* @__PURE__ */ React.createElement("div", { className: "field" }, /* @__PURE__ */ React.createElement("label", null, "C\xF3digo"), /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "text",
      placeholder: "Ex: RADAR15",
      value: form.codigo,
      onChange: (e) => setForm({ ...form, codigo: e.target.value.toUpperCase() })
    }
  )), /* @__PURE__ */ React.createElement("div", { className: "field" }, /* @__PURE__ */ React.createElement("label", null, "Tipo"), /* @__PURE__ */ React.createElement("select", { value: form.tipo, onChange: (e) => setForm({ ...form, tipo: e.target.value }) }, /* @__PURE__ */ React.createElement("option", { value: "percentual" }, "Percentual"), /* @__PURE__ */ React.createElement("option", { value: "valor_fixo" }, "Valor fixo"), /* @__PURE__ */ React.createElement("option", { value: "frete_gratis" }, "Frete gr\xE1tis"))), form.tipo !== "frete_gratis" && /* @__PURE__ */ React.createElement("div", { className: "field" }, /* @__PURE__ */ React.createElement("label", null, "Valor ", form.tipo === "percentual" ? "(%)" : "(R$)"), /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "text",
      value: form.valor,
      onChange: (e) => setForm({ ...form, valor: e.target.value })
    }
  )), /* @__PURE__ */ React.createElement("div", { className: "field" }, /* @__PURE__ */ React.createElement("label", null, "Valor m\xEDnimo do pedido (R$)"), /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "text",
      placeholder: "Opcional",
      value: form.valor_minimo_pedido,
      onChange: (e) => setForm({ ...form, valor_minimo_pedido: e.target.value })
    }
  )), /* @__PURE__ */ React.createElement("div", { className: "field" }, /* @__PURE__ */ React.createElement("label", null, "Data de in\xEDcio"), /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "date",
      value: form.data_inicio,
      onChange: (e) => setForm({ ...form, data_inicio: e.target.value })
    }
  )), /* @__PURE__ */ React.createElement("div", { className: "field" }, /* @__PURE__ */ React.createElement("label", null, "Data de validade"), /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "date",
      value: form.data_validade,
      onChange: (e) => setForm({ ...form, data_validade: e.target.value })
    }
  )), /* @__PURE__ */ React.createElement("div", { className: "field" }, /* @__PURE__ */ React.createElement("label", null, "Limite de uso total"), /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "number",
      placeholder: "Ilimitado",
      value: form.limite_uso_total,
      onChange: (e) => setForm({ ...form, limite_uso_total: e.target.value })
    }
  )), /* @__PURE__ */ React.createElement("div", { className: "field" }, /* @__PURE__ */ React.createElement("label", null, "Limite de uso por cliente"), /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "number",
      value: form.limite_uso_por_cliente,
      onChange: (e) => setForm({ ...form, limite_uso_por_cliente: e.target.value })
    }
  )), /* @__PURE__ */ React.createElement("div", { className: "field" }, /* @__PURE__ */ React.createElement("label", null, "Status"), /* @__PURE__ */ React.createElement("select", { value: form.status, onChange: (e) => setForm({ ...form, status: e.target.value }) }, /* @__PURE__ */ React.createElement("option", { value: "ativo" }, "Ativo"), /* @__PURE__ */ React.createElement("option", { value: "pausado" }, "Pausado"), /* @__PURE__ */ React.createElement("option", { value: "expirado" }, "Expirado"))), /* @__PURE__ */ React.createElement("label", { style: { display: "flex", alignItems: "center", gap: "8px", fontSize: "13px", marginBottom: "16px" } }, /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "checkbox",
      checked: form.mostrar_home,
      onChange: (e) => setForm({ ...form, mostrar_home: e.target.checked })
    }
  ), "Mostrar este cupom em destaque na homepage"), /* @__PURE__ */ React.createElement("div", { className: "admin-form-actions" }, /* @__PURE__ */ React.createElement("button", { className: "btn btn-outline", onClick: () => setModalAberto(false) }, "Cancelar"), /* @__PURE__ */ React.createElement("button", { className: "btn btn-yellow", onClick: salvar }, "Salvar cupom")))));
}

// src/pages/admin/AdminDestaque.jsx
import { useEffect as useEffect28, useRef as useRef7, useState as useState32 } from "react";
var PRESETS_HORAS = [
  { label: "6 horas", valor: 6 },
  { label: "12 horas", valor: 12 },
  { label: "24 horas", valor: 24 },
  { label: "48 horas", valor: 48 },
  { label: "3 dias", valor: 72 }
];
function formatarContagem(ms) {
  if (ms <= 0) return "Encerrada";
  const totalSegundos = Math.floor(ms / 1e3);
  const dias = Math.floor(totalSegundos / 86400);
  const horas = Math.floor(totalSegundos % 86400 / 3600);
  const minutos = Math.floor(totalSegundos % 3600 / 60);
  const partes = [];
  if (dias > 0) partes.push(`${dias}d`);
  partes.push(`${horas}h`);
  partes.push(`${minutos}min`);
  return partes.join(" ");
}
function AdminDestaque() {
  const [produtos, setProdutos] = useState32([]);
  const [busca, setBusca] = useState32("");
  const [produtoSelecionado, setProdutoSelecionado] = useState32(null);
  const [horas, setHoras] = useState32(24);
  const [atual, setAtual] = useState32(null);
  const [agora, setAgora] = useState32(Date.now());
  const [erro, setErro] = useState32("");
  const [salvando, setSalvando] = useState32(false);
  const intervalRef = useRef7(null);
  function carregarAtual() {
    getAdminDestaque().then(setAtual);
  }
  useEffect28(() => {
    getAdminProdutos().then(setProdutos);
    carregarAtual();
    intervalRef.current = setInterval(() => setAgora(Date.now()), 1e3);
    return () => clearInterval(intervalRef.current);
  }, []);
  const produtosFiltrados = busca ? produtos.filter((p) => p.nome.toLowerCase().includes(busca.toLowerCase())) : [];
  const estaAtivo = atual && atual.ativo && new Date(atual.termina_em).getTime() > agora;
  const msRestante = atual ? new Date(atual.termina_em).getTime() - agora : 0;
  async function ativar() {
    setErro("");
    if (!produtoSelecionado) {
      setErro("Selecione um produto.");
      return;
    }
    setSalvando(true);
    try {
      await ativarAdminDestaque({ produto_id: produtoSelecionado.id, duracao_horas: horas });
      setProdutoSelecionado(null);
      setBusca("");
      carregarAtual();
    } catch (err) {
      setErro(err.message);
    } finally {
      setSalvando(false);
    }
  }
  async function desativar() {
    setSalvando(true);
    try {
      await desativarAdminDestaque();
      carregarAtual();
    } catch (err) {
      setErro(err.message);
    } finally {
      setSalvando(false);
    }
  }
  return /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("div", { className: "admin-panel" }, /* @__PURE__ */ React.createElement("div", { className: "admin-panel-head" }, /* @__PURE__ */ React.createElement("h3", null, "Promo\xE7\xE3o em destaque (popup do site)")), /* @__PURE__ */ React.createElement("p", { className: "hint", style: { marginBottom: 18 } }, "Escolha um produto e por quanto tempo ele fica em destaque. Enquanto estiver ativo, um popup chamativo com contagem regressiva aparece pra quem abrir o site (uma vez por dia por visitante)."), estaAtivo ? /* @__PURE__ */ React.createElement("div", { className: "destaque-admin-status ativo" }, /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("strong", null, atual.produto_nome), /* @__PURE__ */ React.createElement("div", { className: "hint", style: { margin: "4px 0 0" } }, "Termina em ", formatarContagem(msRestante))), /* @__PURE__ */ React.createElement(
    "button",
    {
      type: "button",
      className: "btn",
      style: { background: "#FDE7E4", color: "#B3261E" },
      onClick: desativar,
      disabled: salvando
    },
    "Desativar agora"
  )) : atual ? /* @__PURE__ */ React.createElement("div", { className: "destaque-admin-status inativo" }, /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("strong", null, "Nenhuma promo\xE7\xE3o ativa"), /* @__PURE__ */ React.createElement("div", { className: "hint", style: { margin: "4px 0 0" } }, "\xDAltima: ", atual.produto_nome, " (encerrada)"))) : /* @__PURE__ */ React.createElement("div", { className: "destaque-admin-status inativo" }, /* @__PURE__ */ React.createElement("strong", null, "Nenhuma promo\xE7\xE3o ativa ainda"))), /* @__PURE__ */ React.createElement("div", { className: "admin-panel" }, /* @__PURE__ */ React.createElement("div", { className: "admin-panel-head" }, /* @__PURE__ */ React.createElement("h3", null, "Ativar nova promo\xE7\xE3o em destaque")), erro && /* @__PURE__ */ React.createElement("p", { style: { color: "#B3261E", fontSize: 13, marginBottom: 12 } }, erro), /* @__PURE__ */ React.createElement("div", { className: "field" }, /* @__PURE__ */ React.createElement("label", null, "Produto"), /* @__PURE__ */ React.createElement(
    "input",
    {
      type: "text",
      style: { width: "100%" },
      placeholder: "Buscar produto...",
      value: produtoSelecionado ? produtoSelecionado.nome : busca,
      onChange: (e) => {
        setBusca(e.target.value);
        setProdutoSelecionado(null);
      }
    }
  ), busca && !produtoSelecionado && /* @__PURE__ */ React.createElement("div", { className: "destaque-admin-lista-produtos" }, produtosFiltrados.slice(0, 8).map((p) => /* @__PURE__ */ React.createElement(
    "button",
    {
      type: "button",
      key: p.id,
      className: "destaque-admin-item-produto",
      onClick: () => {
        setProdutoSelecionado(p);
        setBusca("");
      }
    },
    p.nome
  )), produtosFiltrados.length === 0 && /* @__PURE__ */ React.createElement("div", { className: "hint", style: { padding: "10px 4px" } }, "Nenhum produto encontrado."))), /* @__PURE__ */ React.createElement("div", { className: "field" }, /* @__PURE__ */ React.createElement("label", null, "Dura\xE7\xE3o"), /* @__PURE__ */ React.createElement("div", { style: { display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 10 } }, PRESETS_HORAS.map((p) => /* @__PURE__ */ React.createElement(
    "button",
    {
      type: "button",
      key: p.valor,
      className: "btn",
      style: {
        padding: "8px 14px",
        fontSize: 12.5,
        background: horas === p.valor ? "var(--ro-yellow)" : "#F2F4F7",
        color: horas === p.valor ? "var(--ro-black)" : "var(--ro-ink)"
      },
      onClick: () => setHoras(p.valor)
    },
    p.label
  ))), /* @__PURE__ */ React.createElement("input", { type: "number", min: "1", value: horas, onChange: (e) => setHoras(Number(e.target.value)) }), /* @__PURE__ */ React.createElement("div", { className: "hint" }, "Quantidade de horas a partir de agora (ex: 24 = termina amanh\xE3 nesse hor\xE1rio).")), /* @__PURE__ */ React.createElement("button", { type: "button", className: "btn btn-yellow", onClick: ativar, disabled: salvando }, salvando ? "Ativando..." : "Ativar destaque")));
}

// src/App.jsx
function App() {
  const location = useLocation3();
  const ehAdmin = location.pathname.startsWith("/admin");
  return /* @__PURE__ */ React.createElement(UserProvider, null, /* @__PURE__ */ React.createElement(CartProvider, null, /* @__PURE__ */ React.createElement(ToastProvider, null, /* @__PURE__ */ React.createElement(Routes, null, /* @__PURE__ */ React.createElement(Route, { path: "/", element: /* @__PURE__ */ React.createElement(Home, null) }), /* @__PURE__ */ React.createElement(Route, { path: "/login", element: /* @__PURE__ */ React.createElement(Login, null) }), /* @__PURE__ */ React.createElement(Route, { path: "/confirmar-email", element: /* @__PURE__ */ React.createElement(ConfirmarEmail, null) }), /* @__PURE__ */ React.createElement(Route, { path: "/produto/:id", element: /* @__PURE__ */ React.createElement(ProductPage, null) }), /* @__PURE__ */ React.createElement(Route, { path: "/categoria/:id", element: /* @__PURE__ */ React.createElement(Categoria, null) }), /* @__PURE__ */ React.createElement(Route, { path: "/ofertas-do-dia", element: /* @__PURE__ */ React.createElement(OfertasDoDia, null) }), /* @__PURE__ */ React.createElement(Route, { path: "/mais-buscados", element: /* @__PURE__ */ React.createElement(MaisBuscados, null) }), /* @__PURE__ */ React.createElement(Route, { path: "/cupons", element: /* @__PURE__ */ React.createElement(Cupons, null) }), /* @__PURE__ */ React.createElement(Route, { path: "/termos-de-uso", element: /* @__PURE__ */ React.createElement(TermosDeUso, null) }), /* @__PURE__ */ React.createElement(Route, { path: "/politica-de-privacidade", element: /* @__PURE__ */ React.createElement(PoliticaDePrivacidade, null) }), /* @__PURE__ */ React.createElement(Route, { path: "/trocas-devolucoes", element: /* @__PURE__ */ React.createElement(PoliticaDeTrocasDevolucoes, null) }), /* @__PURE__ */ React.createElement(Route, { path: "/pedidos", element: /* @__PURE__ */ React.createElement(MeusPedidos, null) }), /* @__PURE__ */ React.createElement(Route, { path: "/favoritos", element: /* @__PURE__ */ React.createElement(Favoritos, null) }), /* @__PURE__ */ React.createElement(Route, { path: "/busca", element: /* @__PURE__ */ React.createElement(Busca, null) }), /* @__PURE__ */ React.createElement(Route, { path: "/checkout/dados", element: /* @__PURE__ */ React.createElement(CheckoutDadosPessoais, null) }), /* @__PURE__ */ React.createElement(Route, { path: "/checkout/endereco", element: /* @__PURE__ */ React.createElement(CheckoutEndereco, null) }), /* @__PURE__ */ React.createElement(Route, { path: "/checkout/pagamento", element: /* @__PURE__ */ React.createElement(CheckoutPagamento, null) }), /* @__PURE__ */ React.createElement(Route, { path: "/admin/login", element: /* @__PURE__ */ React.createElement(AdminLogin, null) }), /* @__PURE__ */ React.createElement(Route, { path: "/admin", element: /* @__PURE__ */ React.createElement(AdminLayout, null) }, /* @__PURE__ */ React.createElement(Route, { index: true, element: /* @__PURE__ */ React.createElement(AdminDashboard, null) }), /* @__PURE__ */ React.createElement(Route, { path: "analytics", element: /* @__PURE__ */ React.createElement(AdminAnalytics, null) }), /* @__PURE__ */ React.createElement(Route, { path: "produtos", element: /* @__PURE__ */ React.createElement(AdminProdutos, null) }), /* @__PURE__ */ React.createElement(Route, { path: "categorias", element: /* @__PURE__ */ React.createElement(AdminCategorias, null) }), /* @__PURE__ */ React.createElement(Route, { path: "pedidos", element: /* @__PURE__ */ React.createElement(AdminPedidos, null) }), /* @__PURE__ */ React.createElement(Route, { path: "cupons", element: /* @__PURE__ */ React.createElement(AdminCupons, null) }), /* @__PURE__ */ React.createElement(Route, { path: "destaque", element: /* @__PURE__ */ React.createElement(AdminDestaque, null) })), /* @__PURE__ */ React.createElement(Route, { path: "*", element: /* @__PURE__ */ React.createElement(NotFound, null) })), !ehAdmin && /* @__PURE__ */ React.createElement(CartDrawer, null), !ehAdmin && /* @__PURE__ */ React.createElement(WhatsAppButton, null), !ehAdmin && /* @__PURE__ */ React.createElement(AnalyticsTracker, null), !ehAdmin && /* @__PURE__ */ React.createElement(PopupDestaque, null))));
}
export {
  App as default
};
