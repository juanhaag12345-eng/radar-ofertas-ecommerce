import { createContext, useContext, useEffect, useState } from 'react';

const CartContext = createContext(null);
const STORAGE_KEY = 'radar-ofertas-carrinho';

function precoFinal(produto) {
  const precoUnitario = Number(produto.preco_promocional ?? produto.preco_original);
  const multiplicador = produto.modo_venda === 'caixa_fechada' ? Number(produto.unidades_por_caixa) || 1 : 1;
  return precoUnitario * multiplicador;
}

function melhorDesconto(descontos, quantidade) {
  if (!descontos || descontos.length === 0) return 0;
  const aplicaveis = descontos.filter((d) => quantidade >= Number(d.quantidade_minima));
  if (aplicaveis.length === 0) return 0;
  return Math.max(...aplicaveis.map((d) => Number(d.desconto_percentual)));
}

function multiplicadorDescontoQtd(descontos, quantidade) {
  if (!descontos || descontos.length === 0) return 1;
  const ordenados = [...descontos].sort((a, b) => Number(a.quantidade_minima) - Number(b.quantidade_minima));
  let anteriorPercentual = 0;
  let multiplicador = 1;
  for (const d of ordenados) {
    if (quantidade >= Number(d.quantidade_minima)) {
      const incremento = Number(d.desconto_percentual) - anteriorPercentual;
      if (incremento > 0) multiplicador *= (1 - incremento / 100);
      anteriorPercentual = Number(d.desconto_percentual);
    }
  }
  return multiplicador;
}

export function precoComDescontoQtd(item) {
  const multiplicador = multiplicadorDescontoQtd(item.descontos, item.quantidade);
  return item.preco * multiplicador;
}

export function CartProvider({ children }) {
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

  function addItem(produto, quantidade = 1) {
    setItems((prev) => {
      const existente = prev.find((item) => item.produtoId === produto.id);
      if (existente) {
        return prev.map((item) =>
          item.produtoId === produto.id ? { ...item, quantidade: item.quantidade + quantidade } : item
        );
      }
      return [
        ...prev,
        {
          produtoId: produto.id,
          nome: produto.nome,
          preco: precoFinal(produto),
          descontos: produto.descontos || [],
          imagem: produto.imagem_capa || produto.imagens?.[0]?.url || null,
          quantidade,
        },
      ];
    });
    setIsOpen(true);
  }

  function removeItem(produtoId) {
    setItems((prev) => prev.filter((item) => item.produtoId !== produtoId));
  }

  function changeQty(produtoId, delta) {
    setItems((prev) =>
      prev
        .map((item) =>
          item.produtoId === produtoId ? { ...item, quantidade: item.quantidade + delta } : item
        )
        .filter((item) => item.quantidade > 0)
    );
  }

  const subtotal = items.reduce((soma, item) => soma + precoComDescontoQtd(item) * item.quantidade, 0);
  const totalItens = items.reduce((soma, item) => soma + item.quantidade, 0);
  const desconto = cupom?.desconto || 0;

  return (
    <CartContext.Provider
      value={{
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
        desconto,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  return useContext(CartContext);
}
