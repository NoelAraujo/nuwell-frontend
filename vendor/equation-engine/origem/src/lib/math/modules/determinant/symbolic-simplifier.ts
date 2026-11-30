import { traceFallback } from '../../../monitoring/monitor'
const EPS = 1e-10

function matchingClose(source: string, openIndex: number) {
  let depth = 0
  for (let index = openIndex; index < source.length; index += 1) {
    if (source[index] === '(') depth += 1
    else if (source[index] === ')') {
      depth -= 1
      if (depth === 0) return index
    }
  }
  return -1
}

function splitAdditive(expr: string) {
  let source = expr.trim()
  let currentSign = 1

  if (source.startsWith('+')) {
    source = source.slice(1).trim()
  } else if (source.startsWith('-')) {
    currentSign = -1
    source = source.slice(1).trim()
  }

  const parts: Array<{ sign: number; body: string }> = []
  let depth = 0
  let start = 0

  for (let index = 0; index < source.length; index += 1) {
    const char = source[index]
    if (char === '(') depth += 1
    else if (char === ')') depth -= 1
    else if (depth === 0 && (char === '+' || char === '-') && index > 0) {
      const body = source.slice(start, index).trim()
      if (body) parts.push({ sign: currentSign, body })
      currentSign = char === '+' ? 1 : -1
      start = index + 1
    }
  }

  const body = source.slice(start).trim()
  if (body) parts.push({ sign: currentSign, body })
  return parts
}

function splitProduct(expr: string) {
  const source = expr.trim()
  const factors = []
  let depth = 0
  let start = 0

  for (let index = 0; index < source.length; index += 1) {
    const char = source[index]
    if (char === '(') depth += 1
    else if (char === ')') depth -= 1
    else if (depth === 0 && char === '·') {
      factors.push(source.slice(start, index).trim())
      start = index + 1
    }
  }
  factors.push(source.slice(start).trim())
  return factors
}

type Monomial = { coeff: number; vars: string[] }

function mulPoly(left: Monomial[], right: Monomial[]) {
  return left.flatMap((leftMonomial) =>
    right.map((rightMonomial) => ({
      coeff: leftMonomial.coeff * rightMonomial.coeff,
      vars: [...leftMonomial.vars, ...rightMonomial.vars].sort(),
    }))
  )
}

function parsePoly(expr: string): Monomial[] {
  let source = expr.trim()
  if (!source) return []

  if (source.startsWith('(') && source.endsWith(')')) {
    const close = matchingClose(source, 0)
    if (close === source.length - 1) return parsePoly(source.slice(1, -1))
  }

  const addParts = splitAdditive(source)
  if (addParts.length > 1 || (addParts.length === 1 && addParts[0].sign === -1)) {
    return addParts.flatMap((part) =>
      parsePoly(part.body).map((monomial) => ({
        coeff: monomial.coeff * part.sign,
        vars: monomial.vars,
      }))
    )
  }

  const productParts = splitProduct(source)
  if (productParts.length > 1) {
    return productParts.reduce<Monomial[]>(
      (accumulator, factor) => mulPoly(accumulator, parsePoly(factor)),
      [{ coeff: 1, vars: [] }]
    )
  }

  const numeric = Number(source)
  if (source !== '' && Number.isFinite(numeric)) return [{ coeff: numeric, vars: [] }]
  if (source) return [{ coeff: 1, vars: [source] }]
  return []
}

function collectPoly(poly: Monomial[]) {
  const order: Array<{ key: string; vars: string[] }> = []
  const coeffMap = new Map<string, number>()

  for (const { coeff, vars } of poly) {
    const key = vars.join('·')
    if (!coeffMap.has(key)) order.push({ key, vars })
    coeffMap.set(key, (coeffMap.get(key) ?? 0) + coeff)
  }

  return order
    .map(({ key, vars }) => ({ coeff: coeffMap.get(key)!, vars }))
    .filter(({ coeff }) => Math.abs(coeff) > EPS)
}

function polynomialToString(poly: Monomial[]) {
  if (!poly.length) return '0'

  const rendered = poly.map(({ coeff, vars }) => {
    const varPart = vars.join('·')
    const rounded = Math.round(coeff * 1e6) / 1e6
    if (!varPart) return String(rounded)
    if (Math.abs(rounded - 1) < EPS) return varPart
    if (Math.abs(rounded + 1) < EPS) return `-${varPart}`
    return `${rounded}·${varPart}`
  })

  return rendered.join(' + ').replace(/\+ -/g, '- ')
}

export function simplifyExpr(expr: string) {
  const input = String(expr ?? '').trim()
  if (!input) return '0'
  try {
    const poly = parsePoly(input)
    const collected = collectPoly(poly)
    return polynomialToString(collected)
  } catch (error) {
    traceFallback('simplifyExpr', error)
    return input
  }
}
