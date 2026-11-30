import { requireMath } from '../math-engine/runtime'
import type {
  ConstantNode,
  FunctionNode,
  MathNode,
  OperatorNode,
  ParenthesisNode,
  SymbolNode,
} from 'mathjs'

import { traceFallback } from '../../monitoring/monitor'

type PolynomialTerms = Map<number, number>

/**
 * mathjs node com os discriminadores visíveis em tempo de compilação. A base
 * `MathNode` só expõe `isUpdateNode?: boolean`; as filhas declaram
 * `isXxx: true` como literal, mas a base não os reúne — então `node.isXxx` em
 * código que trata o nó como `MathNode` precisa dessa intersecção. Os casts
 * para o subtipo concreto continuam existindo dentro de cada branch.
 */
type AnyNode = MathNode & {
  isParenthesisNode?: boolean
  isConstantNode?: boolean
  isSymbolNode?: boolean
  isOperatorNode?: boolean
  isFunctionNode?: boolean
}

function escapeRegex(text: string) {
  return String(text || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function compactExpression(expression: string) {
  return String(expression || '')
    .replace(/\s+/g, '')
    .replace(/\*\*/g, '^')
}

function parseLinearScale(raw: string, variable: string): number | null {
  const normalized = String(raw || '').replace(/\s+/g, '')
  if (!normalized || normalized === variable) return 1
  const variablePattern = escapeRegex(variable)

  const direct = new RegExp(`^([+-]?(?:\\d+(?:\\.\\d+)?))\\*?${variablePattern}$`).exec(normalized)
  if (direct) return Number(direct[1])

  const parenthesized = new RegExp(
    `^\\(([+-]?(?:\\d+(?:\\.\\d+)?))\\*?${variablePattern}\\)$`
  ).exec(normalized)
  if (parenthesized) return Number(parenthesized[1])

  return null
}

function combinePolynomialTerms(
  lhs: PolynomialTerms,
  rhs: PolynomialTerms,
  factor = 1
): PolynomialTerms {
  const terms = new Map<number, number>(lhs)
  for (const [degree, coefficient] of rhs.entries()) {
    terms.set(degree, (terms.get(degree) || 0) + factor * coefficient)
  }
  for (const [degree, coefficient] of Array.from(terms.entries())) {
    if (Math.abs(coefficient) < 1e-12) terms.delete(degree)
  }
  return terms
}

function multiplyPolynomialTerms(lhs: PolynomialTerms, rhs: PolynomialTerms): PolynomialTerms {
  const terms = new Map<number, number>()
  for (const [degreeA, coefficientA] of lhs.entries()) {
    for (const [degreeB, coefficientB] of rhs.entries()) {
      const degree = degreeA + degreeB
      terms.set(degree, (terms.get(degree) || 0) + coefficientA * coefficientB)
    }
  }
  for (const [degree, coefficient] of Array.from(terms.entries())) {
    if (Math.abs(coefficient) < 1e-12) terms.delete(degree)
  }
  return terms
}

function scalePolynomialTerms(source: PolynomialTerms, scalar: number): PolynomialTerms {
  const terms = new Map<number, number>()
  for (const [degree, coefficient] of source.entries()) {
    terms.set(degree, coefficient * scalar)
  }
  return terms
}

function constantPolynomial(value: number): PolynomialTerms {
  return new Map([[0, Number(value)]])
}

function analyzePolynomialNode(node: AnyNode | null | undefined, variable: string): PolynomialTerms | null {
  if (!node) return null

  if (node.isParenthesisNode) {
    return analyzePolynomialNode((node as ParenthesisNode).content, variable)
  }

  if (node.isConstantNode) {
    const numeric = Number((node as ConstantNode).value)
    return Number.isFinite(numeric) ? constantPolynomial(numeric) : null
  }

  if (node.isSymbolNode) {
    const symbolNode = node as SymbolNode
    if (symbolNode.name === variable) return new Map([[1, 1]])
    if (symbolNode.name === 'e') return constantPolynomial(Math.E)
    if (symbolNode.name === 'pi' || symbolNode.name === 'PI') return constantPolynomial(Math.PI)
    return null
  }

  if (node.isOperatorNode) {
    const opNode = node as OperatorNode
    const args = opNode.args || []
    if (opNode.fn === 'unaryMinus' && args.length === 1) {
      const inner = analyzePolynomialNode(args[0], variable)
      return inner ? scalePolynomialTerms(inner, -1) : null
    }

    if ((opNode.op === '+' || opNode.op === '-') && args.length === 2) {
      const left = analyzePolynomialNode(args[0], variable)
      const right = analyzePolynomialNode(args[1], variable)
      if (!left || !right) return null
      return combinePolynomialTerms(left, right, opNode.op === '+' ? 1 : -1)
    }

    if (opNode.op === '*' && args.length === 2) {
      const left = analyzePolynomialNode(args[0], variable)
      const right = analyzePolynomialNode(args[1], variable)
      if (!left || !right) return null
      return multiplyPolynomialTerms(left, right)
    }

    if (opNode.op === '/' && args.length === 2) {
      const left = analyzePolynomialNode(args[0], variable)
      const right = analyzePolynomialNode(args[1], variable)
      if (!left || !right || right.size !== 1 || !right.has(0)) return null
      const scalar = right.get(0) as number
      if (!Number.isFinite(scalar) || Math.abs(scalar) < 1e-12) return null
      return scalePolynomialTerms(left, 1 / scalar)
    }

    if (opNode.op === '^' && args.length === 2) {
      const exponentNode = args[1]
      const exponentValue = Number((exponentNode as ConstantNode | undefined)?.value)
      if (!Number.isInteger(exponentValue) || exponentValue < 0 || exponentValue > 8) return null
      const base = analyzePolynomialNode(args[0], variable)
      if (!base) return null
      let result = constantPolynomial(1)
      for (let index = 0; index < exponentValue; index += 1) {
        result = multiplyPolynomialTerms(result, base)
      }
      return result
    }
  }

  if (node.isFunctionNode) {
    const fnNode = node as FunctionNode
    const fnSymbol = fnNode.fn as SymbolNode | undefined
    const name = String(fnSymbol?.name || '').toLowerCase()
    if (name === 'sqrt') return null
    if (name === 'abs') return null
    if (name === 'exp') return null
    if (name === 'log' || name === 'ln') return null
    if (
      name === 'sin' ||
      name === 'cos' ||
      name === 'tan' ||
      name === 'asin' ||
      name === 'acos' ||
      name === 'atan'
    )
      return null
    try {
      const compiled = node.compile()
      const numeric = Number(compiled.evaluate({ [variable]: 1 }))
      return Number.isFinite(numeric) ? constantPolynomial(numeric) : null
    } catch (error) {
      traceFallback('analyzePolynomialNode', error)
      return null
    }
  }

  try {
    const compiled = node.compile()
    const numeric = Number(compiled.evaluate({ [variable]: 1 }))
    return Number.isFinite(numeric) ? constantPolynomial(numeric) : null
  } catch (error) {
    traceFallback('analyzePolynomialNode', error)
    return null
  }
}

function summarizePolynomial(terms: PolynomialTerms | null): { degree: number; leading: number } | null {
  if (!(terms instanceof Map) || terms.size === 0) return null
  const degrees = Array.from(terms.keys()).sort((left, right) => right - left)
  const degree = degrees[0]
  const leading = terms.get(degree)
  if (leading === undefined) return null
  return { degree, leading }
}

function unwrapNode(node: AnyNode | null | undefined): AnyNode | null | undefined {
  let current: AnyNode | null | undefined = node
  while (current?.isParenthesisNode) {
    current = (current as ParenthesisNode).content
  }
  return current
}

function isPlainVariableNode(node: AnyNode | null | undefined, variable: string): boolean {
  const current = unwrapNode(node)
  return !!(current?.isSymbolNode && (current as SymbolNode).name === variable)
}

function isNaturalLogOfVariable(node: AnyNode | null | undefined, variable: string): boolean {
  const current = unwrapNode(node)
  if (!current?.isFunctionNode) return false
  const fnNode = current as FunctionNode
  const fnSymbol = fnNode.fn as SymbolNode | undefined
  const name = String(fnSymbol?.name || '').toLowerCase()
  if (name !== 'log' && name !== 'ln') return false
  const args = Array.isArray(fnNode.args) ? fnNode.args : []
  return args.length === 1 && isPlainVariableNode(args[0], variable)
}

function inferLogOverPowerInfinitySpec(
  expressionMath: string,
  target: string | number | null | undefined,
  variable = 'x'
): {
  strategy: string
  category: string
  power: number
  coefficient: number
  confidence: string
} | null {
  const math = requireMath()
  if (target !== 'infinity') return null

  try {
    const node = unwrapNode(math.parse(expressionMath))
    if (
      !node?.isOperatorNode ||
      (node as OperatorNode).op !== '/' ||
      !Array.isArray((node as OperatorNode).args) ||
      (node as OperatorNode).args.length !== 2
    ) {
      return null
    }
    const opNode = node as OperatorNode
    const opArgs = opNode.args

    if (!isNaturalLogOfVariable(opArgs[0], variable)) {
      return null
    }

    const denominatorTerms = analyzePolynomialNode(opArgs[1], variable)
    if (!(denominatorTerms instanceof Map) || denominatorTerms.size !== 1) {
      return null
    }

    const [[power, coefficient]] = Array.from(denominatorTerms.entries())
    if (!Number.isInteger(power) || power <= 0) return null
    if (!Number.isFinite(coefficient) || Math.abs(coefficient) < 1e-12) return null

    return {
      strategy: 'log-over-power-at-infinity',
      category: 'log-over-power-at-infinity',
      power,
      coefficient,
      confidence: 'high',
    }
  } catch (error) {
    traceFallback('inferLogOverPowerInfinitySpec', error)
    return null
  }
}

export function inferRationalInfinitySpec(expressionMath: string, variable = 'x'): {
  strategy: string
  category: string
  numeratorDegree: number
  denominatorDegree: number
  numeratorLeading: number
  denominatorLeading: number
  confidence: string
} | null {
  const math = requireMath()
  try {
    let node = math.parse(expressionMath) as AnyNode
    while (node?.isParenthesisNode) {
      node = (node as ParenthesisNode).content
    }
    if (
      !node?.isOperatorNode ||
      (node as OperatorNode).op !== '/' ||
      !Array.isArray((node as OperatorNode).args) ||
      (node as OperatorNode).args.length !== 2
    ) {
      return null
    }
    const opNode = node as OperatorNode
    const opArgs = opNode.args

    const numerator = summarizePolynomial(analyzePolynomialNode(opArgs[0], variable))
    const denominator = summarizePolynomial(analyzePolynomialNode(opArgs[1], variable))
    if (!numerator || !denominator) return null

    return {
      strategy: 'rational-at-infinity',
      category: 'rational-at-infinity',
      numeratorDegree: numerator.degree,
      denominatorDegree: denominator.degree,
      numeratorLeading: numerator.leading,
      denominatorLeading: denominator.leading,
      confidence: 'high',
    }
  } catch (error) {
    traceFallback('inferRationalInfinitySpec', error)
    return null
  }
}

function inferScaledTrigSpec(
  expressionMath: string,
  target: string | number | null | undefined,
  variable = 'x'
): {
  strategy: string
  category: string
  base: string
  scale: number
  confidence: string
} | null {
  if (target !== 0) return null
  const compact = compactExpression(expressionMath)
  const variablePattern = escapeRegex(variable)

  const patterns = [
    {
      regex: new RegExp(`^\\(?sin\\((.+)\\)\\)?\\/\\(?${variablePattern}\\)?$`),
      base: 'sin-over-x',
    },
    {
      regex: new RegExp(`^\\(?tan\\((.+)\\)\\)?\\/\\(?${variablePattern}\\)?$`),
      base: 'tan-over-x',
    },
    {
      regex: new RegExp(`^\\(?asin\\((.+)\\)\\)?\\/\\(?${variablePattern}\\)?$`),
      base: 'asin-over-x',
    },
  ]

  for (const pattern of patterns) {
    const match = pattern.regex.exec(compact)
    if (!match) continue
    const scale = parseLinearScale(match[1], variable)
    if (scale === null) continue
    return {
      strategy: 'scaled-trig',
      category: pattern.base,
      base: pattern.base,
      scale,
      confidence: 'high',
    }
  }

  const cosPattern = new RegExp(
    `^\\(?1-cos\\((.+)\\)\\)?\\/\\(?(?:${variablePattern}\\^2|${variablePattern}\\*${variablePattern})\\)?$`
  )
  const cosMatch = cosPattern.exec(compact)
  if (cosMatch) {
    const scale = parseLinearScale(cosMatch[1], variable)
    if (scale !== null) {
      return {
        strategy: 'scaled-trig',
        category: 'one-minus-cos-over-x2',
        base: 'one-minus-cos-over-x2',
        scale,
        confidence: 'high',
      }
    }
  }

  return null
}

function inferDerivativeFormSpec(
  expressionMath: string,
  target: string | number | null | undefined,
  variable = 'x'
): {
  strategy: string
  category: string
  rate: number
  confidence: string
} | null {
  if (target !== 0) return null
  const compact = compactExpression(expressionMath)
  const variablePattern = escapeRegex(variable)

  const expMatch = new RegExp(`^\\(?exp\\((.+)\\)-1\\)?\\/\\(?${variablePattern}\\)?$`).exec(
    compact
  )
  if (expMatch) {
    const scale = parseLinearScale(expMatch[1], variable)
    if (scale !== null) {
      return {
        strategy: 'exp-derivative',
        category: 'exp-derivative',
        rate: scale,
        confidence: 'high',
      }
    }
  }

  const logMatch = new RegExp(
    `^\\(?log\\(1\\+(.+)\\)\\)?\\/\\(?${variablePattern}\\)?$|^\\(?ln\\(1\\+(.+)\\)\\)?\\/\\(?${variablePattern}\\)?$`
  ).exec(compact)
  const rawScale = logMatch ? logMatch[1] || logMatch[2] : null
  if (rawScale) {
    const scale = parseLinearScale(rawScale, variable)
    if (scale !== null) {
      return {
        strategy: 'log-derivative',
        category: 'log-derivative',
        rate: scale,
        confidence: 'high',
      }
    }
  }

  return null
}

function inferSpecialConstantSpec(
  expressionMath: string,
  target: string | number | null | undefined
): {
  strategy: string
  category: string
  value: number
  latex: string
  text: string
  confidence: string
} | null {
  const compact = compactExpression(expressionMath)
  if (compact === 'atan(x)' || compact === 'arctan(x)') {
    if (target === 'infinity') {
      return {
        strategy: 'special-constant',
        category: 'atan-infinity',
        value: Math.PI / 2,
        latex: String.raw`\frac{\pi}{2}`,
        text: 'pi/2',
        confidence: 'high',
      }
    }
    if (target === '-infinity') {
      return {
        strategy: 'special-constant',
        category: 'atan-negative-infinity',
        value: -Math.PI / 2,
        latex: String.raw`-\frac{\pi}{2}`,
        text: '-pi/2',
        confidence: 'high',
      }
    }
  }
  return null
}

function inferPiecewiseSpec(
  expressionMath: string,
  render: string | null | undefined
): { strategy: string; category: string; confidence: string } | null {
  const compact = compactExpression(expressionMath)
  if (/[<>]=?|==/.test(compact) || render === 'left-right') {
    return {
      strategy: 'numeric',
      category: 'piecewise-or-conditional',
      confidence: 'medium',
    }
  }
  return null
}

interface InferLimitSpecInput {
  expressionMath?: string
  variable?: string
  target?: string | number | null
  render?: string
}

export function inferLimitSpec({
  expressionMath,
  variable = 'x',
  target,
  render = 'single',
}: InferLimitSpecInput = {}) {
  if (!expressionMath) {
    return { strategy: 'numeric', category: 'unknown', confidence: 'low' }
  }

  if (target === 'infinity' || target === '-infinity') {
    const rational = inferRationalInfinitySpec(expressionMath, variable)
    if (rational) return rational
    const logOverPower = inferLogOverPowerInfinitySpec(expressionMath, target, variable)
    if (logOverPower) return logOverPower
    const constant = inferSpecialConstantSpec(expressionMath, target)
    if (constant) return constant
  }

  const trig = inferScaledTrigSpec(expressionMath, target, variable)
  if (trig) return trig

  const derivativeLike = inferDerivativeFormSpec(expressionMath, target, variable)
  if (derivativeLike) return derivativeLike

  const piecewise = inferPiecewiseSpec(expressionMath, render)
  if (piecewise) return piecewise

  return { strategy: 'numeric', category: 'numeric-fallback', confidence: 'medium' }
}
