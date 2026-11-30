import { requireMath } from '../math-engine/runtime'
import { inferFreeVariables, injectImplicitVars } from '../math-engine/expression-utils'
import { toMathJsExpressionMigrating } from '../equationPipeline'
import { inferLimitSpec } from './limit-classifier'
import { solveLimitWithNerdamer, type LimitRequest } from './nerdamer-limit-adapter'

import { traceFallback } from '../../monitoring/monitor'

const DEFAULT_MAX_DENOMINATOR = 24

type LimitSide = 'both' | 'left' | 'right'
type LimitRender = 'single' | 'left-right'
type LimitTarget = string | number | null | undefined

interface FiniteOverrides {
  latex?: string
  text?: string
}

interface InferredSpec {
  strategy?: string
  category?: string
  confidence?: string
  numeratorDegree?: number | string
  denominatorDegree?: number | string
  numeratorLeading?: number | string
  denominatorLeading?: number | string
  scale?: number | string
  rate?: number | string
  base?: string
  value?: number
  latex?: string
  text?: string
  power?: number
  coefficient?: number
  [key: string]: unknown
}

interface NumericLimitResult {
  kind: 'finite' | 'infinity' | 'oscillatory' | 'unknown' | 'does-not-exist'
  value?: number
  sign?: number
  numeric?: number
  latex?: string
  text?: string
  [key: string]: unknown
}

type NumericEvaluator = (x: number) => number
type EvaluatorFn = NumericEvaluator | null | undefined

interface LimitSideParsed {
  target: LimitTarget
  side: LimitSide
}

interface ParsedLimitLine {
  variable: string
  target: LimitTarget
  side: LimitSide
  render: LimitRender
  expressionLatex: string
  originalLatex: string
}

interface ReducedFraction {
  numerator: number
  denominator: number
}

function gcd(a: number, b: number): number {
  let x = Math.abs(Math.trunc(a))
  let y = Math.abs(Math.trunc(b))
  while (y) {
    const temp = x % y
    x = y
    y = temp
  }
  return x || 1
}

function reduceFraction(numerator: number, denominator: number): ReducedFraction {
  const divisor = gcd(numerator, denominator)
  const sign = denominator < 0 ? -1 : 1
  return {
    numerator: sign * (numerator / divisor),
    denominator: sign * (denominator / divisor),
  }
}

function approximateFraction(
  value: number,
  maxDenominator = DEFAULT_MAX_DENOMINATOR
): ReducedFraction | null {
  if (!Number.isFinite(value)) return null
  if (Math.abs(value) < 1e-12) return { numerator: 0, denominator: 1 }

  let best: ReducedFraction | null = null
  let bestError = Infinity
  for (let denominator = 1; denominator <= maxDenominator; denominator += 1) {
    const numerator = Math.round(value * denominator)
    const reduced = reduceFraction(numerator, denominator)
    const approximation = reduced.numerator / reduced.denominator
    const error = Math.abs(value - approximation)
    if (error < bestError) {
      bestError = error
      best = reduced
    }
  }

  const tolerance = Math.max(1e-6, Math.abs(value) * 1e-4)
  return bestError <= tolerance ? best : null
}

interface FormattedFinite {
  latex: string
  text: string
  numeric?: number
}

export function formatFiniteValue(value: number): FormattedFinite {
  if (!Number.isFinite(value)) {
    return { latex: String.raw`\text{indeterminado}`, text: 'indeterminado' }
  }
  if (Math.abs(value) < 1e-12) {
    return { latex: '0', text: '0', numeric: 0 }
  }

  const fraction = approximateFraction(value)
  if (fraction) {
    if (fraction.denominator === 1) {
      return {
        latex: String(fraction.numerator),
        text: String(fraction.numerator),
        numeric: fraction.numerator,
      }
    }
    return {
      latex: String.raw`\frac{${fraction.numerator}}{${fraction.denominator}}`,
      text: `${fraction.numerator}/${fraction.denominator}`,
      numeric: fraction.numerator / fraction.denominator,
    }
  }

  const rounded = Number(value.toPrecision(6))
  return {
    latex: String(rounded),
    text: String(rounded),
    numeric: rounded,
  }
}

export function createFiniteResult(value: number, overrides: FiniteOverrides = {}): {
  kind: 'finite'
  value: number
  latex: string
  text: string
  numeric: number
} {
  const formatted = formatFiniteValue(value)
  return {
    kind: 'finite',
    value,
    latex: overrides.latex || formatted.latex,
    text: overrides.text || formatted.text,
    numeric: value,
  }
}

export function createInfinityResult(sign: number): {
  kind: 'infinity'
  sign: number
  latex: string
  text: string
} {
  return {
    kind: 'infinity',
    sign: sign >= 0 ? 1 : -1,
    latex: sign >= 0 ? '+\\infty' : '-\\infty',
    text: sign >= 0 ? '+infty' : '-infty',
  }
}

export function createDoesNotExistResult(): {
  kind: 'does-not-exist'
  latex: string
  text: string
} {
  return {
    kind: 'does-not-exist',
    latex: String.raw`\text{nao existe}`,
    text: 'nao existe',
  }
}

export function createUnknownResult(): {
  kind: 'unknown'
  latex: string
  text: string
} {
  return {
    kind: 'unknown',
    latex: String.raw`\text{indeterminado}`,
    text: 'indeterminado',
  }
}

function createOscillatoryResult(): {
  kind: 'oscillatory'
  latex: string
  text: string
} {
  return {
    kind: 'oscillatory',
    latex: String.raw`\text{oscilatorio}`,
    text: 'oscilatorio',
  }
}

function normalizeTarget(rawTarget: unknown): LimitTarget {
  const target = String(rawTarget || '').trim()
  if (!target) return null
  if (target === 'infinity' || target === '+infinity' || target === 'inf' || target === '\\infty')
    return 'infinity'
  if (target === '-infinity' || target === '-inf' || target === '-\\infty') return '-infinity'
  const numeric = Number(target.replace(/,/g, '.'))
  return Number.isFinite(numeric) ? numeric : null
}

function parseLimitTarget(rawTarget: unknown): LimitSideParsed {
  const source = String(rawTarget || '').replace(/\s+/g, '')
  let side: LimitSide = 'both'
  let core = source
  if (source.endsWith('^-')) {
    side = 'left'
    core = source.slice(0, -2)
  } else if (source.endsWith('^+')) {
    side = 'right'
    core = source.slice(0, -2)
  }

  const normalized = normalizeTarget(core)
  return { target: normalized, side }
}

function stripDisplayedExpression(expressionLatex: unknown): string {
  return String(expressionLatex || '')
    .replace(/^\s*f\(([^)]+)\)\s*=\s*/, '')
    .replace(/,\s*\\quad.*$/, '')
    .trim()
}

function parseLimitExpressionLine(limitLatex: unknown): ParsedLimitLine | null {
  const raw = String(limitLatex || '').trim()
  if (!raw.includes('\\lim_')) return null

  // Tolera prefixos de comandos de estilo LaTeX (\displaystyle, \textstyle,
  // \scriptstyle, \scriptscriptstyle) antes do \lim_. Sem isso, equações com
  // esses prefixos no .tex caem em "retorna null" e o menu de overlay de
  // limite não aparece. A lista é explícita de propósito: um regex genérico
  // `\\[a-zA-Z]+` retrocede e come o próprio `\lim` (casa `\li`).
  const normalized = raw.replace(
    /^(?:\\(?:displaystyle|textstyle|scriptscriptstyle|scriptstyle)(?![a-zA-Z])\s*)+/,
    ''
  )

  const dual = normalized.match(
    /^\\lim_\{([A-Za-z])\s*\\to([^}]*)\}(.+?)=([^]+?)\\quad\\text\{e\}\\quad\\lim_\{\1\s*\\to([^}]*)\}(.+?)=([^]+)$/
  )
  if (dual) {
    const variable = dual[1] as string
    const leftTarget = parseLimitTarget(dual[2])
    const leftExpr = String(dual[3] || '').trim()
    const rightExpr = String(dual[6] || '').trim()
    const expressionLatex = leftExpr.length <= rightExpr.length ? leftExpr : rightExpr
    return {
      variable,
      target: leftTarget.target,
      side: 'both',
      render: 'left-right',
      expressionLatex,
      originalLatex: raw,
    }
  }

  const single = normalized.match(/^\\lim_\{([A-Za-z])\s*\\to([^}]*)\}(.+?)(?:=.+)?$/)
  if (!single) return null

  const variable = single[1]
  const approach = parseLimitTarget(single[2])
  return {
    variable,
    target: approach.target,
    side: approach.side,
    render: approach.side === 'both' ? 'single' : 'single',
    expressionLatex: String(single[3] || '').trim(),
    originalLatex: raw,
  }
}

function normalizeExpressionMath(
  expressionMath: unknown,
  expressionLatex: unknown,
  variable = 'x'
): string {
  function normalizeBareFunctions(text: unknown): string {
    const functions = ['asin', 'acos', 'atan', 'sin', 'cos', 'tan', 'log', 'ln', 'exp']
    let normalized = String(text || '')

    normalized = normalized.replace(/\bln(?=\()/g, 'log')

    for (const fn of functions) {
      normalized = normalized.replace(new RegExp(`\\b${fn}([A-Za-z])\\b`, 'g'), `${fn}($1)`)
      normalized = normalized.replace(
        new RegExp(
          `\\b${fn}((-?(?:\\d+(?:\\.\\d+)?\\*?)?${variable}(?:\\^\\(?-?\\d+\\)?)?))\\b`,
          'g'
        ),
        `${fn}($1)`
      )
    }

    normalized = normalized.replace(/\bln(?=\()/g, 'log')

    return normalized
  }

  if (typeof expressionMath === 'string' && expressionMath.trim()) {
    return normalizeBareFunctions(injectImplicitVars(expressionMath.trim(), [variable]))
  }

  const strippedLatex = stripDisplayedExpression(expressionLatex)
  if (!strippedLatex) return ''
  // Costura estruturada (W3.4a): o parser estruturado cobre os fragmentos que o
  // `limit-engine` envia. A paridade foi medida em
  // `__quality__/limit-root-fallback-parity.test.ts` (8 fragmentos: 5 iguais, 3
  // divergem mas são EQUIVALENTES no mathjs — `\sin^2 x` vira `sin(x)^2`,
  // `\sin x` vira `sin(x)`, `\ln x` vira `log(x)`). O callback `legacy:` virou
  // código morto e foi removido: o caminho estruturado sempre cobre este
  // consumidor, e a tolerância da costura é devolver a linha crua em fallback.
  const converted = toMathJsExpressionMigrating(strippedLatex, {
    prefer: 'structured',
  }).expression
  return normalizeBareFunctions(injectImplicitVars(converted, [variable]))
}

function inferVariable(expressionMath: unknown, fallback = 'x'): string {
  const detected = inferFreeVariables(String(expressionMath || ''))
  if (Array.isArray(detected) && detected.length) {
    return detected[0] as string
  }
  return fallback
}

interface LimitRequestInput {
  limitLatex?: string
  expressionMath?: string
  expressionLatex?: string
  variable?: string
  target?: LimitTarget
  side?: string
  render?: string
  sampleScale?: number
  hints?: Record<string, unknown>
  useComputedHorizontalGuide?: boolean
  [key: string]: unknown
}

interface BuiltLimitRequest extends LimitRequest {
  expressionMath: string
  expressionLatex: string
  limitLatex: string
  variable: string
  side: LimitSide
  render: LimitRender
  sampleScale: number
  hints: Record<string, unknown>
  useComputedHorizontalGuide: boolean
}

function buildLimitRequest(input: LimitRequestInput = {}): BuiltLimitRequest {
  const parsedLimit = parseLimitExpressionLine(input.limitLatex || '')
  const variable =
    input.variable || parsedLimit?.variable || inferVariable(input.expressionMath, 'x')
  const expressionLatex = input.expressionLatex || parsedLimit?.expressionLatex || ''
  const expressionMath = normalizeExpressionMath(input.expressionMath, expressionLatex, variable)
  const target = input.target ?? parsedLimit?.target ?? null
  const side = (input.side || parsedLimit?.side || 'both') as LimitSide
  const render = (input.render ||
    parsedLimit?.render ||
    (side === 'both' ? 'single' : 'single')) as LimitRender
  return {
    variable,
    target,
    side,
    render,
    expressionLatex,
    expressionMath,
    limitLatex: input.limitLatex || '',
    sampleScale: Number(input.sampleScale || 1),
    hints: { ...(input.hints || {}) },
    useComputedHorizontalGuide: !!input.useComputedHorizontalGuide,
  }
}

export function createEvaluator(
  request: LimitRequest,
  fallbackFn?: EvaluatorFn
): EvaluatorFn {
  const math = requireMath()
  if (request?.expressionMath) {
    try {
      const variable = request.variable || inferVariable(request.expressionMath, 'x')
      const compiled = math.parse(request.expressionMath).compile()
      return (x: number) => Number(compiled.evaluate({ [variable]: x }))
    } catch (error) {
      traceFallback('createEvaluator', error, { expression: request.expressionMath })
    }
  }

  if (typeof fallbackFn === 'function') {
    return fallbackFn
  }
  return null
}

function buildFiniteApproachSamples(
  target: LimitTarget,
  side: LimitSide,
  sampleScale: number | null = 1
): number[] {
  const numericTarget = Number(target) || 0
  const scale = Math.max(1, Math.abs(numericTarget), Math.abs(sampleScale || 1))
  const sign = side === 'left' ? -1 : 1
  const xs: number[] = []
  for (let index = 1; index <= 18; index += 1) {
    const step = scale / 2 ** index
    xs.push(numericTarget + sign * step)
  }
  return xs
}

function buildInfinitySamples(target: LimitTarget, sampleScale: number | null = 1): number[] {
  const direction = target === '-infinity' ? -1 : 1
  const scale = Math.max(1, Math.abs(sampleScale || 1))
  return [2, 4, 8, 16, 32, 64, 128, 256, 512].map((value) => direction * value * scale)
}

/**
 * Avalia `fn` em cada x e devolve só os valores finitos.
 *
 * Um throw por amostra é previsto — a série cruza pontos fora do domínio de
 * propósito — então a falha é descartada silenciosamente aqui e o total que
 * sobrou é reportado uma vez pelo chamador. Reportar por amostra encheria o
 * console para toda equação de limite classificada.
 */
function evaluateSeries(fn: NumericEvaluator, xs: number[]): number[] {
  const values: number[] = []
  for (const x of xs) {
    try {
      const value = fn(x)
      if (Number.isFinite(value)) values.push(value)
    } catch {
      // Fora do domínio: é o que a amostragem está medindo, não um defeito.
    }
  }
  return values
}

function isMonotonicIncreasing(values: number[]): boolean {
  for (let index = 1; index < values.length; index += 1) {
    if (values[index] < values[index - 1]) return false
  }
  return true
}

function classifySequence(values: number[]): NumericLimitResult {
  if (!Array.isArray(values) || values.length < 4) return createUnknownResult()

  const tail = values.slice(-5)
  const absTail = tail.map((value) => Math.abs(value))
  const samePositive = tail.every((value) => value > 0)
  const sameNegative = tail.every((value) => value < 0)

  if (
    (samePositive || sameNegative) &&
    isMonotonicIncreasing(absTail) &&
    absTail[absTail.length - 1] > 100
  ) {
    return createInfinityResult(samePositive ? 1 : -1)
  }

  const average = tail.reduce((sum, value) => sum + value, 0) / tail.length
  const maxDeviation = Math.max(...tail.map((value) => Math.abs(value - average)))
  const tolerance = Math.max(1e-5, Math.abs(average) * 0.08)
  if (maxDeviation <= tolerance) {
    return createFiniteResult(average)
  }

  const decreasingMagnitude = absTail
    .slice(1)
    .every((value, index) => value <= absTail[index] + 1e-8)
  if (decreasingMagnitude && absTail[absTail.length - 1] < 1e-3) {
    return createFiniteResult(0)
  }

  const firstTailMagnitude = absTail[0] || 0
  const lastTailMagnitude = absTail[absTail.length - 1] || 0
  if (
    decreasingMagnitude &&
    lastTailMagnitude < 0.05 &&
    lastTailMagnitude <= Math.max(firstTailMagnitude * 0.25, 0.02)
  ) {
    return createFiniteResult(0)
  }

  const bounded = absTail.every((value) => value < 20)
  const changesSign = tail.some(
    (value, index) => index > 0 && Math.sign(value) !== Math.sign(tail[index - 1])
  )
  if (bounded && changesSign) {
    return createOscillatoryResult()
  }

  return createUnknownResult()
}

function solveDirectionalNumeric(
  fn: NumericEvaluator,
  request: BuiltLimitRequest,
  side: LimitSide
): NumericLimitResult {
  const target = request.target
  const xs =
    target === 'infinity' || target === '-infinity'
      ? buildInfinitySamples(target, request.sampleScale)
      : buildFiniteApproachSamples(target, side, request.sampleScale)
  const values = evaluateSeries(fn, xs)
  return classifySequence(values)
}

function combineDirectionalResults(left: NumericLimitResult, right: NumericLimitResult): NumericLimitResult {
  if (!left || !right) return createUnknownResult()
  if (left.kind === 'finite' && right.kind === 'finite') {
    const tolerance = Math.max(
      1e-5,
      Math.abs((left.value as number) || 0) * 0.06,
      Math.abs((right.value as number) || 0) * 0.06
    )
    if (Math.abs((left.value as number) - (right.value as number)) <= tolerance) {
      return createFiniteResult(((left.value as number) + (right.value as number)) / 2)
    }
    return createDoesNotExistResult()
  }
  if (left.kind === 'infinity' && right.kind === 'infinity' && left.sign === right.sign) {
    return createInfinityResult(left.sign as number)
  }
  if (left.kind === 'oscillatory' || right.kind === 'oscillatory') {
    return createOscillatoryResult()
  }
  return createDoesNotExistResult()
}

function powInfinitySign(target: LimitTarget, power: number): number {
  if (target === 'infinity') return 1
  if (target === '-infinity') return power % 2 === 0 ? 1 : -1
  return 1
}

function solveExact(
  request: BuiltLimitRequest,
  inferred: InferredSpec
): { combined: NumericLimitResult } | null {
  switch (inferred.strategy) {
    case 'rational-at-infinity': {
      const degreeDelta = Number(inferred.numeratorDegree) - Number(inferred.denominatorDegree)
      const ratio = Number(inferred.numeratorLeading) / Number(inferred.denominatorLeading)
      if (degreeDelta < 0) return { combined: createFiniteResult(0) }
      if (degreeDelta === 0) return { combined: createFiniteResult(ratio) }
      return {
        combined: createInfinityResult(
          Math.sign(ratio) * powInfinitySign(request.target, degreeDelta)
        ),
      }
    }
    case 'scaled-trig': {
      if (inferred.base === 'one-minus-cos-over-x2') {
        return { combined: createFiniteResult(Number(inferred.scale || 1) ** 2 / 2) }
      }
      return { combined: createFiniteResult(Number(inferred.scale || 1)) }
    }
    case 'exp-derivative': {
      return { combined: createFiniteResult(Number(inferred.rate || 1)) }
    }
    case 'log-derivative': {
      return { combined: createFiniteResult(Number(inferred.rate || 1)) }
    }
    case 'log-over-power-at-infinity': {
      return { combined: createFiniteResult(0) }
    }
    case 'special-constant': {
      return {
        combined: createFiniteResult(Number(inferred.value), {
          latex: inferred.latex,
          text: inferred.text,
        }),
      }
    }
    default:
      return null
  }
}

function solveNumeric(request: BuiltLimitRequest, evaluator: EvaluatorFn): {
  combined: NumericLimitResult
  left?: NumericLimitResult
  right?: NumericLimitResult
} {
  if (typeof evaluator !== 'function') {
    return { combined: createUnknownResult() }
  }

  if (request.target === 'infinity' || request.target === '-infinity') {
    const combined = solveDirectionalNumeric(evaluator as NumericEvaluator, request, 'right')
    return { combined }
  }

  if (request.render === 'left-right') {
    const left = solveDirectionalNumeric(evaluator as NumericEvaluator, request, 'left')
    const right = solveDirectionalNumeric(evaluator as NumericEvaluator, request, 'right')
    return { left, right, combined: combineDirectionalResults(left, right) }
  }

  if (request.side === 'left' || request.side === 'right') {
    const combined = solveDirectionalNumeric(evaluator as NumericEvaluator, request, request.side)
    return { combined }
  }

  const left = solveDirectionalNumeric(evaluator as NumericEvaluator, request, 'left')
  const right = solveDirectionalNumeric(evaluator as NumericEvaluator, request, 'right')
  return { left, right, combined: combineDirectionalResults(left, right) }
}

export function solveLimit(
  request: BuiltLimitRequest,
  evaluator: EvaluatorFn,
  inferredSpec: InferredSpec = inferLimitSpec(request) as InferredSpec
): { combined: NumericLimitResult | null; left?: NumericLimitResult; right?: NumericLimitResult; source?: string } {
  const exact = solveExact(request, inferredSpec || {})
  if (exact) return exact
  const symbolic = solveLimitWithNerdamer(request)
  if (symbolic) {
    return {
      combined: (symbolic.combined ?? null) as NumericLimitResult | null,
      left: symbolic.left as NumericLimitResult | undefined,
      right: symbolic.right as NumericLimitResult | undefined,
      source: symbolic.source,
    }
  }
  return solveNumeric(request, evaluator)
}

interface AnalyzeLimitInputResult {
  request: BuiltLimitRequest
  inferred: InferredSpec
  evaluator: EvaluatorFn
  result: { combined: NumericLimitResult | null; left?: NumericLimitResult; right?: NumericLimitResult; source?: string }
}

export function analyzeLimitInput(
  input: LimitRequestInput = {},
  fallbackFn: EvaluatorFn = undefined
): AnalyzeLimitInputResult {
  const request = buildLimitRequest(input)
  const inferred = inferLimitSpec(request) as InferredSpec
  const evaluator = createEvaluator(request, fallbackFn)
  const result = solveLimit(request, evaluator, inferred)
  const resolvedInference =
    result?.source === 'nerdamer'
      ? {
          ...inferred,
          strategy: 'nerdamer-symbolic',
          category: 'nerdamer-symbolic',
          confidence: inferred?.confidence || 'high',
        }
      : inferred
  return { request, inferred: resolvedInference, evaluator, result }
}

export function formatTargetLatex(target: LimitTarget, side: LimitSide = 'both'): string {
  let core
  if (target === 'infinity') core = String.raw`\infty`
  else if (target === '-infinity') core = String.raw`-\infty`
  else core = String(Number(target))
  if (side === 'left') return `${core}^-`
  if (side === 'right') return `${core}^+`
  return core
}

/**
 * Remove o marcador de LADO (`^+`/`^-`) do alvo de um `\lim_{…}`, devolvendo a
 * forma bilateral limpa (`\lim_{x \to 0} …`).
 *
 * O marcador é escrito por `formatTargetLatex`, então é AQUI que se sabe
 * desfazê-lo: ele fica dentro do subscrito do `\lim`, logo antes do `}`.
 *
 * A limpeza antiga vivia na view e era `/\^\{?[+-]\}?/g`: como o `\}?` casava o
 * fechamento do subscrito, ela comia o `}` de `\lim_{x\to 0^-}` E o `^{-` de
 * `x^{-2}`, deixando o LaTeX desbalanceado (`\lim_{x \to 0 x2}`) — qualquer
 * limite lateral com expoente negativo saía quebrado no cabeçalho.
 */
export function stripLimitSideMarker(latex: unknown): string {
  return String(latex || '').replace(/(\\lim_\{[^{}]*?)\^[+-](?=\})/g, '$1')
}

export function buildComputedLimitLatex(analysis: AnalyzeLimitInputResult | null | undefined): string {
  const request = (analysis?.request || {}) as BuiltLimitRequest
  const result = (analysis?.result || {}) as { left?: NumericLimitResult; right?: NumericLimitResult; combined?: NumericLimitResult }
  const exprLatex = stripDisplayedExpression(request.expressionLatex || '')
  const variable = request.variable || 'x'

  if (request.render === 'left-right') {
    return String.raw`\lim_{${variable}\to ${formatTargetLatex(request.target, 'left')}}${exprLatex}=${result.left?.latex || String.raw`\text{?}`}\quad\text{e}\quad\lim_{${variable}\to ${formatTargetLatex(request.target, 'right')}}${exprLatex}=${result.right?.latex || String.raw`\text{?}`}`
  }

  return String.raw`\lim_{${variable}\to ${formatTargetLatex(request.target, request.side)}}${exprLatex}=${result.combined?.latex || String.raw`\text{?}`}`
}
