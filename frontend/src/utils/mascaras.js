// Funcoes de mascara/formatacao usadas nos campos de CPF e cartao de credito do checkout.
// Cada uma recebe o valor atual do input (ja digitado) e devolve o valor formatado pra
// exibir de volta no campo -- sempre a partir dos digitos puros, pra funcionar bem mesmo
// colando um valor ja formatado ou editando no meio do texto.

export function apenasDigitos(valor) {
  return (valor || '').replace(/\D/g, '')
}

// Formata CPF no padrao 000.000.000-00 conforme o usuario digita, limitando a 11 digitos.
export function formatarCPF(valor) {
  const d = apenasDigitos(valor).slice(0, 11)
  if (d.length <= 3) return d
  if (d.length <= 6) return `${d.slice(0, 3)}.${d.slice(3)}`
  if (d.length <= 9) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6)}`
  return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`
}

// Formata numero de cartao em blocos de 4 digitos separados por espaco (0000 0000 0000 0000),
// limitando a 19 digitos -- o maior numero de cartao em uso (a maioria das bandeiras usa 16).
export function formatarNumeroCartao(valor) {
  const d = apenasDigitos(valor).slice(0, 19)
  return d.replace(/(.{4})/g, '$1 ').trim()
}

// Formata validade no padrao MM/AA, limitando a 4 digitos.
export function formatarValidade(valor) {
  const d = apenasDigitos(valor).slice(0, 4)
  if (d.length <= 2) return d
  return `${d.slice(0, 2)}/${d.slice(2)}`
}

// CVV: so digitos, limitando a 4 (Amex usa 4; as demais bandeiras usam 3).
export function formatarCVV(valor) {
  return apenasDigitos(valor).slice(0, 4)
}
