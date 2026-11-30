import { requireMath, requireNerdamer } from '../math-engine/runtime'

import { traceFallback } from '../../monitoring/monitor'
import { validarNomeVariavel, validarTextoNerdamer } from '../seguranca/limites.js'

type NerdamerInstance = ReturnType<typeof requireNerdamer>

export interface FiniteLimitResult {
  kind: 'finite'
  value: number
  numeric: number
  text: string
  latex: string
}

export interface InfinityLimitResult {
  kind: 'infinity'
  sign: number
  latex: string
  text: string
}

export interface DoesNotExistLimitResult {
  kind: 'does-not-exist'
  latex: string
  text: string
}

export interface OscillatoryLimitResult {
  kind: 'oscillatory'
  latex: string
  text: string
}

export type LimitResult =
  | FiniteLimitResult
  | InfinityLimitResult
  | DoesNotExistLimitResult
  | OscillatoryLimitResult

export interface LimitRequest {
  expressionMath?: string
  variable?: string
  target?: string | number | null
  side?: 'both' | 'left' | 'right' | string
  [key: string]: unknown
}

export interface LimitResultPackage {
  combined: LimitResult | null
  left?: LimitResult
  right?: LimitResult
  source: 'nerdamer'
}

function getNerdamer(): NerdamerInstance | null {
  try {
    return requireNerdamer()
  } catch {
    return null
  }
}

function normalizeExpressionForNerdamer(expressionMath: string | null | undefined): string {
  return String(expressionMath || '')
    .trim()
    .replace(/\bln\s*\(/g, 'log(')
}

function normalizeTargetForNerdamer(target: string | number | null | undefined): string {
  if (target === 'infinity') return 'Infinity'
  if (target === '-infinity') return '-Infinity'
  if (typeof target === 'number' && Number.isFinite(target)) return String(target)
  return String(target || '').trim()
}

/**
 * Correção Nuwell (motor-seg): valida expressão/variável/alvo antes de
 * interpolar em `limit(...)`. `Infinity`/`-Infinity` são aceitos como alvo;
 * qualquer estrutura (`;`, `:=`, aspas, `\`) é recusada.
 */
function entradaNerdamerValida(expression: string, variable: string, target: string): boolean {
  try {
    validarTextoNerdamer(expression)
    validarNomeVariavel(variable)
    if (target === 'Infinity' || target === '-Infinity' || target === '+Infinity') return true
    validarTextoNerdamer(target)
    return true
  } catch (error) {
    traceFallback('nerdamer.limit.validacao', error, { expression, variable, target })
    return false
  }
}

function splitTopLevel(text: string): string[] {
  const parts: string[] = []
  let current = ''
  let parenDepth = 0
  let bracketDepth = 0

  for (const char of String(text || '')) {
    if (char === '(') parenDepth += 1
    if (char === ')') parenDepth = Math.max(0, parenDepth - 1)
    if (char === '[') bracketDepth += 1
    if (char === ']') bracketDepth = Math.max(0, bracketDepth - 1)

    if (char === ',' && parenDepth === 0 && bracketDepth === 0) {
      parts.push(current.trim())
      current = ''
      continue
    }

    current += char
  }

  if (current.trim()) parts.push(current.trim())
  return parts
}

function parseInterval(raw: string | null | undefined): string[] | null {
  const text = String(raw || '').trim()
  if (!text.startsWith('[') || !text.endsWith(']')) return null
  return splitTopLevel(text.slice(1, -1))
}

function toLatex(nerdamer: NerdamerInstance | null, expression: string): string {
  try {
    if (typeof nerdamer?.convertToLaTeX === 'function') {
      return String(nerdamer.convertToLaTeX(String(expression || '').trim()) || '')
        .trim()
        .replace(/^-\s+/, '-')
    }
  } catch (error) {
    traceFallback('toLatex', error)
  }
  return String(expression || '').trim()
}

function evaluateFiniteExpression(expression: string): number | null {
  const math = requireMath()
  try {
    const value = Number(math.evaluate(String(expression || '').trim()))
    return Number.isFinite(value) ? value : null
  } catch (error) {
    traceFallback('evaluateFiniteExpression', error, { expression })
    return null
  }
}

function createFiniteResult(nerdamer: NerdamerInstance | null, expression: string): FiniteLimitResult | null {
  const text = String(expression || '').trim()
  const value = evaluateFiniteExpression(text)
  if (value === null || !Number.isFinite(value)) return null
  return {
    kind: 'finite',
    value,
    numeric: value,
    text,
    latex: toLatex(nerdamer, text),
  }
}

function createInfinityResult(sign: number): InfinityLimitResult {
  return {
    kind: 'infinity',
    sign: sign >= 0 ? 1 : -1,
    latex: sign >= 0 ? '+\\infty' : '-\\infty',
    text: sign >= 0 ? '+infty' : '-infty',
  }
}

function createDoesNotExistResult(): DoesNotExistLimitResult {
  return {
    kind: 'does-not-exist',
    latex: String.raw`\text{nao existe}`,
    text: 'nao existe',
  }
}

function createOscillatoryResult(): OscillatoryLimitResult {
  return {
    kind: 'oscillatory',
    latex: String.raw`\text{oscilatorio}`,
    text: 'oscilatorio',
  }
}

function parseSingleResult(nerdamer: NerdamerInstance | null, raw: string | null | undefined): LimitResult | null {
  const text = String(raw || '').trim()
  if (!text || text.startsWith('limit(')) return null
  if (text === 'Infinity' || text === '+Infinity') return createInfinityResult(1)
  if (text === '-Infinity') return createInfinityResult(-1)
  return createFiniteResult(nerdamer, text)
}

function combineDirectionalResults(
  left: LimitResult | null | undefined,
  right: LimitResult | null | undefined,
  request?: LimitRequest | null
): LimitResult | null {
  if (!left || !right) return null

  if (left.kind === 'finite' && right.kind === 'finite') {
    const tolerance = Math.max(
      1e-5,
      Math.abs(left.value || 0) * 0.06,
      Math.abs(right.value || 0) * 0.06
    )
    if (Math.abs(left.value - right.value) <= tolerance) {
      return {
        kind: 'finite',
        value: (left.value + right.value) / 2,
        numeric: (left.value + right.value) / 2,
        text: left.text,
        latex: left.latex,
      }
    }
  }

  if (left.kind === 'infinity' && right.kind === 'infinity' && left.sign === right.sign) {
    return createInfinityResult(left.sign)
  }

  if (request?.target === 'infinity' || request?.target === '-infinity') {
    return createOscillatoryResult()
  }

  return createDoesNotExistResult()
}

const NERDAMER_LIMIT_SKIP_RE =
  /\babs\s*\(|\bfloor\s*\(|\bceil\s*\(|\bsign\s*\(|\bHeaviside\s*\(|\bround\s*\(/i

export function solveLimitWithNerdamer(request?: LimitRequest | null): LimitResultPackage | null {
  const nerdamer = getNerdamer()
  if (!nerdamer) return null

  const expression = normalizeExpressionForNerdamer(request?.expressionMath)
  const variable = String(request?.variable || 'x').trim()
  const target = normalizeTargetForNerdamer(request?.target)
  if (!expression || !variable || !target) return null
  if (!entradaNerdamerValida(expression, variable, target)) return null

  if (NERDAMER_LIMIT_SKIP_RE.test(expression)) return null

  try {
    nerdamer.flush?.()
  } catch (error) {
    traceFallback('nerdamer.flush', error)
  }

  let raw: string
  try {
    raw = String(nerdamer(`limit(${expression}, ${variable}, ${target})`).toString()).trim()
  } catch (error) {
    // Nerdamer não resolve todo limite; o chamador cai no método numérico.
    traceFallback('nerdamer.limit', error, { expression, variable, target })
    return null
  }

  if (!raw || raw.startsWith('limit(')) return null

  const interval = parseInterval(raw)
  if (interval && interval.length >= 2) {
    const left = parseSingleResult(nerdamer, interval[0])
    const right = parseSingleResult(nerdamer, interval[interval.length - 1])
    if (!left || !right) {
      if (request?.target === 'infinity' || request?.target === '-infinity') {
        return {
          combined: createOscillatoryResult(),
          source: 'nerdamer',
        }
      }
      return null
    }

    if (request?.side === 'left') {
      return { left, right, combined: left, source: 'nerdamer' }
    }

    if (request?.side === 'right') {
      return { left, right, combined: right, source: 'nerdamer' }
    }

    return {
      left,
      right,
      combined: combineDirectionalResults(left, right, request),
      source: 'nerdamer',
    }
  }

  const combined = parseSingleResult(nerdamer, raw)
  if (!combined) return null
  return { combined, source: 'nerdamer' }
}
