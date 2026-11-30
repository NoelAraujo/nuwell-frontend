/**
 * Simplex Intermediate Representation (SimplexProblemIR)
 * Standardized data format for linear programming & simplex problems.
 */

import { parsePolyExpressionIR } from './poly-expression'

export interface LinearTermMap {
  [variableName: string]: number
}

export interface SimplexConstraintIR {
  id?: string
  leftTerms: LinearTermMap
  operator: '<=' | '>=' | '='
  rightBound: number
  comment?: string
}

export interface SimplexProblemIR {
  objectiveType: 'max' | 'min'
  objectiveName: string
  objectiveTerms: LinearTermMap
  decisionVars: string[]
  constraints: SimplexConstraintIR[]
  slackVars?: string[]
  nonNegativityVars?: string[]
  rawInput?: string
  /**
   * True when any constraint carries a quadratic/cross term (key containing
   * '^' or '*', see poly-expression.ts). A real simplex tableau can't
   * represent these, so `compileIRToTableau` refuses them — but the
   * feasible-region overlay can still render the curved boundary directly
   * from this IR (see feasible-region-engine.ts).
   */
  hasNonlinearConstraints?: boolean
}

const KEYWORDS_TO_IGNORE = new Set([
  'ge',
  'geq',
  'le',
  'leq',
  'in',
  'mathbb',
  'r',
  'e',
  'and',
  'sob',
  'para',
  'sujeito',
  'sa',
  'st',
  'fo',
  'restricao',
  'restricoes',
  'restrições',
  'restrição',
  'max',
  'min',
  'subject',
  'to',
  'considere',
  'o',
  'seguinte',
  'problema',
  'funcao',
  'função',
  'objetivo',
  'objetiva',
  'objective',
  'function',
  'as',
  'com',
  'onde',
  'todo',
])

export function normalizeVarName(token: string): string {
  if (!token) return ''
  let cleaned = token.replace(/[{}]/g, '').trim()
  const matchSub = /^([a-zA-Z]+)_([a-zA-Z0-9]+)$/.exec(cleaned)
  if (matchSub) {
    return `${matchSub[1]}${matchSub[2]}`
  }
  return cleaned
}

export function parseLinearExpressionIR(expression: string): LinearTermMap | null {
  let source = String(expression || '').trim()
  if (!source) return null

  // Replace Unicode minus and multiplication
  source = source.replace(/[\u2212\u2013\u2014]/g, '-').replace(/[\u00D7\u00B7\u22C5]/g, '*')

  // Reject non-linear syntax (exponents, parentheses/grouping, fractions) instead of
  // silently mangling it into bogus linear coefficients (e.g. "(x_1-3)^2" or "x1^2/16").
  if (/[()^]|\\frac|\\sqrt/.test(source)) return null

  // Remove leading constraint/intro keywords if present
  source = source.replace(
    /^(?:subject to|s\.a\.|s\.t\.|sujeito [aà]:?|sob as restrições:?|sob:?|para:?|restrições:?|r\d+:?)\s*/gi,
    ''
  )

  // Normalize commas to dots for decimals
  source = source.replace(/(\d+),(\d+)/g, '$1.$2')
  // Remove multiplication symbols (*, \cdot, \times) between numbers and variables
  source = source.replace(/(\d+)\s*(?:\*|\\cdot|\\times)\s*/g, '$1 ')

  // Ensure leading sign if missing
  if (!/^[+-]/.test(source)) {
    source = `+${source}`
  }

  const terms: LinearTermMap = {}
  const regex = /([+-])\s*(\d*\.?\d*)\s*([a-zA-Z][a-zA-Z0-9_{}]*)?/g

  let match: RegExpExecArray | null
  let matchCount = 0

  while ((match = regex.exec(source)) !== null) {
    if (match.index === regex.lastIndex) {
      regex.lastIndex++
    }
    const signStr = match[1]
    const numStr = match[2]
    const varStr = match[3]

    if (!numStr && !varStr) continue

    const sign = signStr === '-' ? -1 : 1
    const val = numStr === '' || numStr === '.' ? 1 : Number(numStr)
    if (!Number.isFinite(val)) return null

    if (varStr) {
      const varName = normalizeVarName(varStr)
      if (KEYWORDS_TO_IGNORE.has(varName.toLowerCase())) {
        continue
      }
      terms[varName] = (terms[varName] || 0) + sign * val
      matchCount++
    } else {
      terms.CONSTANT = (terms.CONSTANT || 0) + sign * val
      matchCount++
    }
  }

  return matchCount > 0 ? terms : null
}

/**
 * Linear fast path first (handles every ordinary LP constraint), falling
 * back to the quadratic-capable parser only when the source has syntax the
 * linear parser explicitly refuses (parentheses, exponents, fractions) —
 * i.e. only for genuinely curved constraints (circle, ellipse, parabola).
 */
export function parseExpressionIR(expression: string): LinearTermMap | null {
  const linear = parseLinearExpressionIR(expression)
  if (linear) return linear
  return parsePolyExpressionIR(expression)
}

function baseVarNames(key: string): string[] {
  if (key === 'CONSTANT') return []
  if (key.includes('*')) return key.split('*')
  if (key.endsWith('^2')) return [key.slice(0, -2)]
  return [key]
}

function isNonlinearKey(key: string): boolean {
  return key !== 'CONSTANT' && (key.includes('^') || key.includes('*'))
}

/**
 * Combines "left OP right" into `{ terms, bound }` where `bound` is always a
 * plain number and `terms` holds every variable term (linear or quadratic)
 * from both sides. Handles both the common case (right side is a literal
 * number) and curved constraints where the bound expression itself carries a
 * variable, e.g. "x_2 \ge x_1^2 - 4".
 */
function combineConstraintSides(
  leftStr: string,
  rightStr: string
): { terms: LinearTermMap; bound: number } | null {
  const leftTerms = parseExpressionIR(leftStr)
  if (!leftTerms) return null

  const rightTrimmed = rightStr.trim().replace(/,/g, '.')
  const isPlainNumber = /^[+-]?(\d+\.?\d*|\.\d+)$/.test(rightTrimmed)
  const rightTerms = isPlainNumber
    ? ({ CONSTANT: Number(rightTrimmed) } as LinearTermMap)
    : parseExpressionIR(rightStr)
  if (!rightTerms) return null

  const terms: LinearTermMap = { ...leftTerms }
  Object.entries(rightTerms).forEach(([key, value]) => {
    if (key === 'CONSTANT') return
    terms[key] = (terms[key] || 0) - value
  })
  const bound = (rightTerms.CONSTANT || 0) - (leftTerms.CONSTANT || 0)
  delete terms.CONSTANT

  return { terms, bound }
}

export function parseSimplexToIR(latex: string): SimplexProblemIR | null {
  const rawInput = String(latex || '').trim()
  if (!rawInput) return null

  const rawLines = rawInput
    .split(/\\\\|\n/)
    .map((line) => line.trim())
    .filter(Boolean)

  if (!rawLines.length) return null

  let objectiveType: 'max' | 'min' = 'max'
  let objectiveName = 'Z'
  let objectiveTerms: LinearTermMap | null = null
  const constraints: SimplexConstraintIR[] = []
  const nonNegativityVarsSet = new Set<string>()

  function cleanLine(line: string): string {
    return line
      .replace(/[\u2212\u2013\u2014]/g, '-')
      .replace(/[\u2264\u2266]/g, '<=')
      .replace(/[\u2265\u2267]/g, '>=')
      .replace(/[\u00D7\u00B7\u22C5]/g, '*')
      .replace(/\\begin\{.*?\}/gi, '')
      .replace(/\\end\{.*?\}/gi, '')
      .replace(/\\displaystyle|\\limits|\\small|\\large|\\Huge|\\normalsize/gi, '')
      .replace(/\\text\{([^}]*)\}/gi, '$1')
      .replace(/\\textbf\{([^}]*)\}/gi, '$1')
      .replace(/\\mathrm\{([^}]*)\}/gi, '$1')
      .replace(/\\mathit\{([^}]*)\}/gi, '$1')
      .replace(/\\max\b/gi, 'max')
      .replace(/\\min\b/gi, 'min')
      .replace(/\\leq?\b/gi, '<=')
      .replace(/\\geq?\b/gi, '>=')
      .replace(/\\quad|\\qquad|\\,|\\;/g, ' ')
      .replace(/&/g, '')
      .replace(/\$\$/g, '')
      .replace(/\\\[|\\\]/g, '')
      .replace(/\\/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
  }

  for (const rawLine of rawLines) {
    const line = cleanLine(rawLine)
    if (!line) continue

    if (
      /^(?:considere|considere o seguinte problema|função objetivo|função objetiva|objective function|sob as restrições|sob|para|restrições):?$/i.test(
        line
      )
    ) {
      continue
    }

    const isMax = /\[?\b(max|maximize|maximizar)\b\]?/i.test(line)
    const isMin = /\[?\b(min|minimize|minimizar)\b\]?/i.test(line)

    if ((isMax || isMin) && !objectiveTerms) {
      objectiveType = isMax ? 'max' : 'min'

      let exprPart = line
        .replace(
          /^(f\.o\.|f\.o|função objective|função objetivo|considere o seguinte problema|considere o problema):?/gi,
          ''
        )
        .replace(/\[?\b(max|maximize|maximizar|min|minimize|minimizar)\b\]?:?/gi, '')
        .trim()

      const objNameMatch = /^(?:([a-zA-Z](?:\([a-zA-Z0-9_,\s]+\))?)\s*=\s*)(.*)$/.exec(exprPart)
      if (objNameMatch) {
        objectiveName = objNameMatch[1].trim()
        exprPart = objNameMatch[2].trim()
      }

      const parsedObj = parseLinearExpressionIR(exprPart)
      if (parsedObj) {
        objectiveTerms = parsedObj
        continue
      }
    }

    // Check for non-negativity line / clause
    const isNonNegativityClause =
      /^\s*(?:[a-zA-Z0-9_{},\s]+)\s*(?:>=|\\ge|\\geq|\\in\s*\\mathbb\{R\}_\+)\s*0?\s*$/i.test(
        line
      ) && !line.includes('=')

    if (isNonNegativityClause) {
      const varMatches = line.match(/\b[a-zA-Z][a-zA-Z0-9_]*\b/g)
      if (varMatches) {
        varMatches.forEach((v) => {
          const norm = normalizeVarName(v)
          if (!KEYWORDS_TO_IGNORE.has(norm.toLowerCase())) {
            nonNegativityVarsSet.add(norm)
          }
        })
      }
      continue
    }

    let constraintLine = line
    let comment: string | undefined
    const commentMatch = /\(([^)]+)\)$/.exec(constraintLine)
    if (commentMatch) {
      comment = commentMatch[1].trim()
      constraintLine = constraintLine.replace(/\([^)]+\)$/, '').trim()
    }

    let constraintId: string | undefined
    const idMatch = /^(R\d+|s\.a\.|s\.t\.|subject to:?|sujeito [aà]:?)\s*:?\s*/i.exec(
      constraintLine
    )
    if (idMatch) {
      const prefix = idMatch[1].trim()
      if (/^R\d+$/i.test(prefix)) {
        constraintId = prefix.toUpperCase()
      }
      constraintLine = constraintLine.substring(idMatch[0].length).trim()
    }

    if (!constraintLine) continue

    const operatorToken = /<=|≤|\\le|\\leq|>=|≥|\\ge|\\geq|=/
    const normalizeOperator = (raw: string): '<=' | '>=' | '=' => {
      if (/<=|≤|\\le|\\leq/.test(raw)) return '<='
      if (/>=|≥|\\ge|\\geq/.test(raw)) return '>='
      return '='
    }

    const pushConstraint = (leftTerms: LinearTermMap, operator: '<=' | '>=' | '=', rightBound: number) => {
      // If this constraint is just "x >= 0" or "x1 >= 0", treat as non-negativity constraint
      const keys = Object.keys(leftTerms).filter((k) => k !== 'CONSTANT')
      if (
        operator === '>=' &&
        rightBound === 0 &&
        keys.length === 1 &&
        Math.abs(leftTerms[keys[0]] - 1) < 1e-9
      ) {
        nonNegativityVarsSet.add(keys[0])
        return
      }
      constraints.push({ id: constraintId, leftTerms, operator, rightBound, comment })
    }

    if (operatorToken.test(constraintLine)) {
      const rawParts = constraintLine
        .split(new RegExp(`(${operatorToken.source})`))
        .map((p) => p.trim())
        .filter((p) => p !== '')

      if (rawParts.length === 3) {
        const [leftStr, opStr, rightStr] = rawParts
        const operator = normalizeOperator(opStr)
        const combined = combineConstraintSides(leftStr, rightStr)

        if (combined) {
          pushConstraint(combined.terms, operator, combined.bound)
          continue
        }
      } else if (rawParts.length === 5) {
        // Chained double inequality, e.g. "4 <= x1 + x2 <= 16" or a curved
        // annulus like "4 <= x1^2 + x2^2 <= 16".
        const [lowStr, op1Str, exprStr, op2Str, highStr] = rawParts
        const op1 = normalizeOperator(op1Str)
        const op2 = normalizeOperator(op2Str)
        const lowBound = Number(lowStr.replace(/,/g, '.'))
        const highBound = Number(highStr.replace(/,/g, '.'))
        const exprTerms = parseExpressionIR(exprStr)

        if (
          exprTerms &&
          Number.isFinite(lowBound) &&
          Number.isFinite(highBound) &&
          op1 !== '=' &&
          op2 !== '=' &&
          op1 === op2
        ) {
          const constant = exprTerms.CONSTANT || 0
          const terms = { ...exprTerms }
          delete terms.CONSTANT
          const adjustedLow = lowBound - constant
          const adjustedHigh = highBound - constant

          if (op1 === '<=') {
            // lowBound <= expr <= highBound
            pushConstraint(terms, '>=', adjustedLow)
            pushConstraint(terms, '<=', adjustedHigh)
          } else {
            // lowBound >= expr >= highBound
            pushConstraint(terms, '<=', adjustedLow)
            pushConstraint(terms, '>=', adjustedHigh)
          }
          continue
        }
      }
    }
  }

  if (!objectiveTerms || !constraints.length) return null

  const allVarsSet = new Set<string>()
  Object.keys(objectiveTerms).forEach((key) => {
    baseVarNames(key).forEach((v) => {
      if (!KEYWORDS_TO_IGNORE.has(v.toLowerCase())) allVarsSet.add(v)
    })
  })
  let hasNonlinearConstraints = false
  constraints.forEach((c) => {
    Object.keys(c.leftTerms).forEach((key) => {
      if (isNonlinearKey(key)) hasNonlinearConstraints = true
      baseVarNames(key).forEach((v) => {
        if (!KEYWORDS_TO_IGNORE.has(v.toLowerCase())) allVarsSet.add(v)
      })
    })
  })

  const allVars = Array.from(allVarsSet)
  if (!allVars.length) return null

  allVars.sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }))

  const slackVars: string[] = []
  const decisionVars: string[] = []

  allVars.forEach((v) => {
    if (/^(?:x_?S\d+|s\d+)$/i.test(v)) {
      slackVars.push(v)
    } else {
      decisionVars.push(v)
    }
  })

  const finalDecisionVars = decisionVars.length > 0 ? decisionVars : allVars

  return {
    objectiveType,
    objectiveName,
    objectiveTerms,
    decisionVars: finalDecisionVars,
    constraints,
    slackVars: slackVars.length > 0 ? slackVars : undefined,
    nonNegativityVars:
      nonNegativityVarsSet.size > 0 ? Array.from(nonNegativityVarsSet) : finalDecisionVars,
    rawInput,
    hasNonlinearConstraints,
  }
}

export function compileIRToTableau(ir: SimplexProblemIR): {
  vars: string[]
  decisionVars: string[]
  basicVars: string[]
  matrix: number[][]
  constraintsCount: number
} | null {
  if (!ir || !ir.decisionVars.length || !ir.constraints.length) return null
  // A real simplex tableau only represents linear half-planes; a quadratic
  // constraint (circle, ellipse, parabola...) has no row here. Those go
  // through the feasible-region engine's IR-based path instead.
  if (ir.hasNonlinearConstraints) return null

  const decisionVars = ir.decisionVars
  const constraints = ir.constraints
  const constraintsCount = constraints.length

  const hasSlackInConstraints =
    constraints.every((c) => c.operator === '=') && (ir.slackVars?.length || 0) === constraintsCount

  let headerVars: string[] = []
  let basicVars: string[] = []
  let matrix: number[][] = []

  if (hasSlackInConstraints && ir.slackVars) {
    headerVars = [...decisionVars, ...ir.slackVars]
    basicVars = [...ir.slackVars]

    for (let i = 0; i < constraintsCount; i++) {
      const row = new Array(headerVars.length + 1).fill(0)
      headerVars.forEach((v, vIdx) => {
        row[vIdx] = constraints[i].leftTerms[v] || 0
      })
      row[row.length - 1] = constraints[i].rightBound
      matrix.push(row)
    }
  } else {
    // Este ramo monta o tableau primal com uma folga por linha, o que só vale
    // para `<=` com RHS não negativo. Um `>=` (ou uma igualdade sem as folgas
    // explícitas) precisaria de variável de excesso/artificial e de duas fases
    // — escrever a linha como se fosse `<=` invertia o sentido da restrição e
    // desenhava a região errada. Melhor recusar: sem tableau, quem tem 2
    // variáveis cai no caminho do IR, que preserva o operador.
    if (constraints.some((constraint) => constraint.operator !== '<=')) return null

    const slackNames = Array.from({ length: constraintsCount }, (_, i) => `s${i + 1}`)
    headerVars = [...decisionVars, ...slackNames]
    basicVars = [...slackNames]

    for (let i = 0; i < constraintsCount; i++) {
      const row = new Array(headerVars.length + 1).fill(0)
      decisionVars.forEach((v, vIdx) => {
        row[vIdx] = constraints[i].leftTerms[v] || 0
      })
      row[decisionVars.length + i] = 1
      row[row.length - 1] = constraints[i].rightBound
      if (row[row.length - 1] < 0) return null
      matrix.push(row)
    }
  }

  const objectiveRow = new Array(headerVars.length + 1).fill(0)
  const multiplier = ir.objectiveType === 'max' ? -1 : 1

  decisionVars.forEach((v, vIdx) => {
    objectiveRow[vIdx] = multiplier * (ir.objectiveTerms[v] || 0)
  })

  matrix.push(objectiveRow)
  basicVars.push(ir.objectiveName || 'Z')

  return {
    vars: headerVars,
    decisionVars,
    basicVars,
    matrix,
    constraintsCount,
  }
}
