import { createContext, useContext, useEffect, useState } from 'react'
import { modoVendaEfetivo, precoUnitarioBase, multiplicadorCaixa, nomeExibidoProduto } from '../utils/precoProduto'

const CartContext = createContext(null)
const STORAGE_KEY = 'radar-ofertas-carrinho'

function precoFinal(produto, tipoVenda, quantidade) {
  const modoEfetivo = modoVendaEfetivo(produto, tipoVenda)
  return precoUnitarioBase(produto, modoEfetivo, quantidade) * multiplicadorCaixa(produto, modoEfetivo)
}

function melhorDesconto(descontos, quantidade) {
  if (!descontos || descontos.length === 0) return 0
  const aplicaveis = descontos.filter((d) => quantidade >= Number(d.quantidade_minima))
  if (aplicaveis.length === 0) return 0
  return Math.max(...aplicaveis.map((d) => Number(d.desconto_percentual)))
}

export function precoComDescontoQtd(item) {
  const desconto = melhorDesconto(item.descontos, item.quantidade)
  return item.preco * (1 - desconto / 100)
}

export function CartProvider({ children }) {
  const [items, setItems] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY)) || []
    } catch {
      return []
    }
  })
  const [isOpen, setIsOpen] = useState(false)
  const [cupom, setCupom] = useState(null)

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items))
  }, [items])

  function removerCupom() {
    setCupom(null)
  }

  // tipoVenda: 'unidade' ou 'caixa_fechada' -- só importa pra produtos com modo_venda 'ambos',
  // onde o mesmo produto pode estar no carrinho duas vezes (uma linha por unidade avulsa,
  // outra por caixa fechada), cada uma com preço e quantidade próprios.
  function addItem(produto, quantidade = 1, tipoVenda) {
    const modoEfetivo = modoVendaEfetivo(produto, tipoVenda)
    setItems((prev) => {
      const existente = prev.find((item) => item.produtoId === produto.id && item.tipoVenda === modoEfetivo)
      if (existente) {
        return prev.map((item) =>
          item.produtoId === produto.id && item.tipoVenda === modoEfetivo
            ? { ...item, quantidade: item.quantidade + quantidade }
            : item
        )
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
          descontos: modoEfetivo === 'caixa_fechada' ? (produto.descontos || []) : [],
          imagem: produto.imagem_capa || produto.imagens?.[0]?.url || null,
          quantidade,
          tipoVenda: modoEfetivo,
          unidadesPorCaixa: Number(produto.unidades_por_caixa) || 0,
          produtoModoVenda: produto.modo_venda,
        },
      ]
    })
    setIsOpen(true)
  }

  function removeItem(produtoId, tipoVenda) {
    setItems((prev) => prev.filter((item) => !(item.produtoId === produtoId && item.tipoVenda === tipoVenda)))
  }

  function changeQty(produtoId, delta, tipoVenda) {
    setItems((prev) =>
      prev
        .map((item) =>
          item.produtoId === produtoId && item.tipoVenda === tipoVenda
            ? { ...item, quantidade: item.quantidade + delta }
            : item
        )
        .filter((item) => item.quantidade > 0)
    )
  }

  const subtotal = items.reduce((soma, item) => soma + precoComDescontoQtd(item) * item.quantidade, 0)
  const totalItens = items.reduce((soma, item) => soma + item.quantidade, 0)
  const desconto = cupom?.desconto || 0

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
  )
}

export function useCart() {
  return useContext(CartContext)
}
