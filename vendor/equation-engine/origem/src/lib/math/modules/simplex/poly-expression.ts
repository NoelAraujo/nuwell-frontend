/**
 * Degree-<=2 polynomial expression parser.
 *
 * `parseLinearExpressionIR` (in simplex-ir.ts) only understands sums of
 * `coefficient * variable` terms. It's fast and battle-tested for ordinary
 * LP constraints, but it silently mangles anything with parentheses,
 * exponents or fractions instead of rejecting it — e.g. "(x_1-3)^2" used to
 * parse as `{ CONSTANT: -6 }`. This module is the fallback used ONLY when
 * that guard trips: a small recursive-descent parser that expands real
 * quadratic expressions (circles, ellipses, parabolas) into a term map, or
 * returns null for anything genuinely unsupported (cubic terms, trig, a
 * variable in a denominator, ...).
 *
 * Term map key convention (shared with LinearTermMap):
 *  - 'CONSTANT'      -> constant term
 *  - 'x1'            -> linear coefficient of x1
 *  - 'x1^2'          -> quadratic coefficient of x1
 *  - 'x1*x2'         -> cross-term coefficient (vars sorted alphabetically)
 */

import type { LinearTermMap } from './simplex-ir'
import { normalizeVarName } from './simplex-ir'

interface Monomial {
  /** Sorted variable names, length 0 (constant), 1 (linear/square) or 2 (cross/square). */
  vars: string[]
  coeff: number
}

type Poly = Monomial[]

function polyFromConstant(value: number): Poly {
  return value === 0 ? [] : [{ vars: [], coeff: value }]
}

function polyFromVariable(name: string): Poly {
  return [{ vars: [name], coeff: 1 }]
}

function polyScale(poly: Poly, factor: number): Poly {
  return poly.map((m) => ({ vars: m.vars, coeff: m.coeff * factor }))
}

function polyNegate(poly: Poly): Poly {
  return polyScale(poly, -1)
}

function polyAdd(a: Poly, b: Poly): Poly {
  return [...a, ...b]
}

function polyMultiply(a: Poly, b: Poly): Poly | null {
  const result: Poly = []
  for (const ma of a) {
    for (const mb of b) {
      const vars = [...ma.vars, ...mb.vars].sort((x, y) => x.localeCompare(y))
      if (vars.length > 2) return null
      result.push({ vars, coeff: ma.coeff * mb.coeff })
    }
  }
  return result
}

function polyDivide(a: Poly, b: Poly): Poly | null {
  if (b.length === 0) return a.length === 0 ? [] : null
  if (b.length !== 1 || b[0].vars.length !== 0) return null // only division by a constant
  const denom = b[0].coeff
  if (denom === 0) return null
  return polyScale(a, 1 / denom)
}

function polyToMap(poly: Poly): LinearTermMap {
  const map: LinearTermMap = {}
  for (const m of poly) {
    let key: string
    if (m.vars.length === 0) key = 'CONSTANT'
    else if (m.vars.length === 1) key = m.vars[0]
    else key = m.vars[0] === m.vars[1] ? `${m.vars[0]}^2` : `${m.vars[0]}*${m.vars[1]}`
    map[key] = (map[key] || 0) + m.coeff
  }
  return map
}

type Token = { type: 'num' | 'ident' | 'op'; value: string }

function tokenize(source: string): Token[] | null {
  const tokens: Token[] = []
  const re = /\s+|(\d+\.\d+|\d+\.?|\.\d+)|([a-zA-Z][a-zA-Z0-9_{}]*)|([+\-*/^()])/g
  let lastIndex = 0
  let match: RegExpExecArray | null
  while ((match = re.exec(source)) !== null) {
    if (match.index !== lastIndex) return null // unrecognized character in the gap
    lastIndex = re.lastIndex
    if (match[1] !== undefined) tokens.push({ type: 'num', value: match[1] })
    else if (match[2] !== undefined) tokens.push({ type: 'ident', value: match[2] })
    else if (match[3] !== undefined) tokens.push({ type: 'op', value: match[3] })
    // whitespace: nothing pushed
  }
  if (lastIndex !== source.length) return null
  return tokens
}

function expandFracTokens(source: string): string {
  let result = source
  let previous: string
  do {
    previous = result
    result = result.replace(/frac\{([^{}]*)\}\{([^{}]*)\}/gi, '(($1))/(($2))')
  } while (result !== previous)
  return result
}

export function parsePolyExpressionIR(expression: string): LinearTermMap | null {
  let source = String(expression || '').trim()
  if (!source) return null

  source = source.replace(/[−–—]/g, '-').replace(/[×·⋅]/g, '*')
  if (/sqrt/i.test(source)) return null // non-polynomial, not supported

  source = expandFracTokens(source)
  source = source.replace(
    /^(?:subject to|s\.a\.|s\.t\.|sujeito [aà]:?|sob as restrições:?|sob:?|para:?|restrições:?|r\d+:?)\s*/gi,
    ''
  )
  source = source.replace(/(\d+),(\d+)/g, '$1.$2')

  const tokens = tokenize(source)
  if (!tokens || !tokens.length) return null

  let pos = 0
  const peek = () => tokens[pos] || null
  const advance = () => tokens[pos++]

  function parsePrimary(): Poly | null {
    const tok = peek()
    if (!tok) return null
    if (tok.type === 'num') {
      advance()
      const value = Number(tok.value)
      return Number.isFinite(value) ? polyFromConstant(value) : null
    }
    if (tok.type === 'ident') {
      advance()
      return polyFromVariable(normalizeVarName(tok.value))
    }
    if (tok.type === 'op' && tok.value === '(') {
      advance()
      const inner = parseExpr()
      if (!inner) return null
      const closeTok = peek()
      if (!closeTok || closeTok.type !== 'op' || closeTok.value !== ')') return null
      advance()
      return inner
    }
    return null
  }

  function parsePower(): Poly | null {
    const base = parsePrimary()
    if (!base) return null
    const tok = peek()
    if (tok && tok.type === 'op' && tok.value === '^') {
      advance()
      const expTok = peek()
      if (!expTok || expTok.type !== 'num') return null
      advance()
      const exponent = Number(expTok.value)
      if (!Number.isInteger(exponent) || exponent < 0 || exponent > 2) return null
      if (exponent === 0) return polyFromConstant(1)
      if (exponent === 1) return base
      return polyMultiply(base, base)
    }
    return base
  }

  function parseUnary(): Poly | null {
    const tok = peek()
    if (tok && tok.type === 'op' && tok.value === '-') {
      advance()
      const inner = parseUnary()
      return inner ? polyNegate(inner) : null
    }
    if (tok && tok.type === 'op' && tok.value === '+') {
      advance()
      return parseUnary()
    }
    return parsePower()
  }

  function startsFactor(tok: Token | null): boolean {
    if (!tok) return false
    if (tok.type === 'num' || tok.type === 'ident') return true
    return tok.type === 'op' && tok.value === '('
  }

  function parseTerm(): Poly | null {
    let result = parseUnary()
    if (!result) return null
    for (;;) {
      const tok = peek()
      if (tok && tok.type === 'op' && (tok.value === '*' || tok.value === '/')) {
        const isDiv = tok.value === '/'
        advance()
        const rhs = parseUnary()
        if (!rhs) return null
        result = isDiv ? polyDivide(result, rhs) : polyMultiply(result, rhs)
        if (!result) return null
        continue
      }
      if (startsFactor(tok)) {
        const rhs = parseUnary()
        if (!rhs) return null
        result = polyMultiply(result, rhs)
        if (!result) return null
        continue
      }
      break
    }
    return result
  }

  function parseExpr(): Poly | null {
    let result = parseTerm()
    if (!result) return null
    for (;;) {
      const tok = peek()
      if (tok && tok.type === 'op' && (tok.value === '+' || tok.value === '-')) {
        const isMinus = tok.value === '-'
        advance()
        const rhs = parseTerm()
        if (!rhs) return null
        result = polyAdd(result, isMinus ? polyNegate(rhs) : rhs)
        continue
      }
      break
    }
    return result
  }

  const poly = parseExpr()
  if (!poly) return null
  if (pos !== tokens.length) return null // leftover tokens: malformed expression

  const map = polyToMap(poly)
  return Object.keys(map).length > 0 ? map : null
}
