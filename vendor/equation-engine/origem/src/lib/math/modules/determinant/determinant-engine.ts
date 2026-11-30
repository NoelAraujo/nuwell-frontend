import { toNumericMatrix } from '../matrix-parser'
import { requireNerdamer } from '../../math-engine/runtime'
import { simplifyExpr } from './symbolic-simplifier'

import { traceFallback } from '../../../monitoring/monitor'
import { formatCompactNumber } from '../../shared/format'

const EPS = 1e-10

type StringMatrix = string[][]
type NumericMatrix = number[][]
type ExpandTerm = {
  col: number
  pivot: string
  sign: number
  signFactor: string
  exponent: string
  minor: StringMatrix
  minorDet: string
  simplifiedMinorDet: string | null
  cofactor: string
  simplifiedCofactor: string | null
  contribution: string
  simplifiedContribution: string | null
}

function formatNumber(value: number) {
  if (Math.abs(value) < EPS) return '0'
  return formatCompactNumber(value, 4)
}

function needsParens(text: string) {
  const source = String(text || '')
  let depth = 0
  let afterFirst = false
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index]
    if (char === '(' || char === '[') depth += 1
    else if (char === ')' || char === ']') depth -= 1
    else if ((char === '+' || char === '-') && depth === 0 && afterFirst) return true
    afterFirst = true
  }
  return false
}

function applySign(sign: number, expr: string) {
  const text = String(expr || '0')
  if (sign === 1) return text
  if (text === '0') return '0'
  if (text.startsWith('-')) {
    const inner = text.slice(1)
    return inner.startsWith('(') && inner.endsWith(')') ? inner.slice(1, -1) : inner
  }
  return needsParens(text) ? `-(${text})` : `-${text}`
}

function multiplySymbolic(leftInput: string, rightInput: string) {
  const left = String(leftInput || '0')
  const right = String(rightInput || '0')
  if (left === '0' || right === '0') return '0'
  if (left === '1') return right
  if (right === '1') return left
  if (left === '-1') return applySign(-1, right)
  if (right === '-1') return applySign(-1, left)

  const leftNumeric = Number(left)
  const rightNumeric = Number(right)
  if (Number.isFinite(leftNumeric) && Number.isFinite(rightNumeric)) {
    return formatNumber(leftNumeric * rightNumeric)
  }

  const safeLeft = needsParens(left) ? `(${left})` : left
  const safeRight = needsParens(right) ? `(${right})` : right
  return `${safeLeft}·${safeRight}`
}

function getMinor<T extends readonly unknown[]>(matrix: T[], rowIndex: number, columnIndex: number): T[] {
  return matrix
    .filter((_row: T, currentRow: number) => currentRow !== rowIndex)
    .map((row: T) => row.filter((_cell: T[number], currentColumn: number) => currentColumn !== columnIndex) as unknown as T)
}

function determinantSymbolic(matrix: StringMatrix) {
  const size = matrix.length
  if (size === 0) return '1'
  if (size === 1) return String(matrix[0][0])
  if (size === 2) {
    const a = String(matrix[0][0])
    const b = String(matrix[0][1])
    const c = String(matrix[1][0])
    const d = String(matrix[1][1])
    const ad = multiplySymbolic(a, d)
    const bc = multiplySymbolic(b, c)
    if (bc === '0') return ad
    if (ad === '0') return applySign(-1, bc)
    if (bc.startsWith('-')) return `${ad} + ${bc.slice(1)}`
    return `${ad} - ${needsParens(bc) ? `(${bc})` : bc}`
  }

  const terms: string[] = []
  for (let columnIndex = 0; columnIndex < size; columnIndex += 1) {
    const sign = columnIndex % 2 === 0 ? 1 : -1
    const pivot = String(matrix[0][columnIndex])
    if (pivot === '0') continue
    const minor = getMinor(matrix, 0, columnIndex)
    const minorDet = determinantSymbolic(minor)
    if (minorDet === '0') continue
    const unsigned = multiplySymbolic(pivot, minorDet)
    if (unsigned === '0') continue
    terms.push(applySign(sign, unsigned))
  }

  if (!terms.length) return '0'
  return terms.join(' + ').replace(/\+ -/g, '- ')
}

function determinantNumeric(matrix: NumericMatrix) {
  const size = matrix.length
  if (size === 0) return 1
  if (size === 1) return Number(matrix[0][0])
  if (size === 2) {
    return Number(matrix[0][0]) * Number(matrix[1][1]) - Number(matrix[0][1]) * Number(matrix[1][0])
  }

  let total = 0
  for (let columnIndex = 0; columnIndex < size; columnIndex += 1) {
    const pivot = Number(matrix[0][columnIndex])
    if (Math.abs(pivot) < EPS) continue
    const sign = columnIndex % 2 === 0 ? 1 : -1
    total += sign * pivot * determinantNumeric(getMinor(matrix, 0, columnIndex))
  }
  return total
}

function protectSymbolsForNerdamer(expr: string) {
  const placeholderByIdentifier = new Map<string, string>()
  const placeholders = new Map<string, string>()
  let nextIndex = 0
  const salt = Date.now()
  const protectedExpr = String(expr || '').replace(
    /(^|[^A-Za-z0-9_])([A-Za-z_][A-Za-z0-9_]*)(?!\s*\()/g,
    (_match: string, prefix: string, identifier: string) => {
      let placeholder = placeholderByIdentifier.get(identifier)
      if (!placeholder) {
        placeholder = `NWSYM${salt}X${nextIndex++}`
        placeholderByIdentifier.set(identifier, placeholder)
        placeholders.set(placeholder, identifier)
      }
      return `${prefix}${placeholder}`
    }
  )
  return { protectedExpr, placeholders }
}

function restoreSymbolsFromNerdamer(expr: string, placeholders: Map<string, string>) {
  let restored = String(expr || '')
  placeholders.forEach((identifier: string, placeholder: string) => {
    restored = restored.split(placeholder).join(identifier)
  })
  return restored
}

function normalizeNerdamerExpr(expr: string) {
  return String(expr || '')
    .replace(/\*/g, '·')
    .replace(/\s+/g, ' ')
    .trim()
}

function simplifySymbolic(expr: string) {
  const input = String(expr || '').trim()
  if (!input || input === '0') return null

  const native = simplifyExpr(input)
  if (native !== input) return native

  try {
    const nerdamerRuntime = requireNerdamer() as unknown as {
      expand(expr: string): { toString(): string }
    }
    const prepared = input.replace(/·/g, '*').replace(/−/g, '-').replace(/--/g, '+')
    const { protectedExpr, placeholders } = protectSymbolsForNerdamer(prepared)
    const expanded = String(nerdamerRuntime.expand(protectedExpr).toString() || '').trim()
    const restored = normalizeNerdamerExpr(restoreSymbolsFromNerdamer(expanded, placeholders))
    if (!restored) return null

    const renormalized = simplifyExpr(restored)
    if (renormalized !== restored) return renormalized

    return restored !== normalizeNerdamerExpr(input) ? restored : null
  } catch (error) {
    traceFallback('simplifySymbolic', error)
    return null
  }
}

function toStringMatrix(matrixRows: StringMatrix): StringMatrix {
  return matrixRows.map((row: string[]) => row.map((cell: string) => String(cell ?? '').trim()))
}

function formatBasisProduct(pivot: string, cofactorText: string) {
  const cofactor = String(cofactorText || '').trim()
  if (cofactor === '0') return '0'
  if (cofactor === '1') return pivot
  if (cofactor === '-1') return `-${pivot}`

  // If the cofactor is a simple number (e.g. "-3" or "5")
  if (/^-?\d+(?:\.\d+)?$/.test(cofactor)) {
    if (cofactor.startsWith('-')) {
      const num = cofactor.slice(1)
      return `-${num === '1' ? '' : num + '·'}${pivot}`
    }
    return `${cofactor === '1' ? '' : cofactor + '·'}${pivot}`
  }

  // Otherwise, return standard pivot · (cofactor)
  const safeCofactor = needsParens(cofactor) ? `(${cofactor})` : cofactor
  return `${pivot}·${safeCofactor}`
}

export function expandDeterminant(matrixRows: StringMatrix, numericMatrix: NumericMatrix | null = null) {
  const rootMatrix = toStringMatrix(matrixRows)
  const numeric: NumericMatrix | null = (Array.isArray(numericMatrix)
    ? numericMatrix
    : (toNumericMatrix(rootMatrix) as NumericMatrix | null))
  const isNumeric = Array.isArray(numeric)
  const size = rootMatrix.length
  const terms: ExpandTerm[] = []
  const contributions: string[] = []

  for (let columnIndex = 0; columnIndex < size; columnIndex += 1) {
    const sign = columnIndex % 2 === 0 ? 1 : -1
    const pivot = rootMatrix[0][columnIndex]
    const minor = getMinor(rootMatrix, 0, columnIndex)

    let minorDet = '0'
    let cofactor = '0'
    let contribution = '0'
    if (isNumeric && numeric) {
      const numericMinor = getMinor(numeric, 0, columnIndex)
      const minorValue = determinantNumeric(numericMinor)
      const cofactorValue = sign * minorValue
      minorDet = formatNumber(minorValue)
      cofactor = formatNumber(cofactorValue)
      contribution = formatNumber(Number(numeric[0][columnIndex]) * cofactorValue)
    } else {
      minorDet = determinantSymbolic(minor)
      cofactor = applySign(sign, minorDet)
      const unsigned = multiplySymbolic(pivot, minorDet)
      contribution = applySign(sign, unsigned)
    }

    const simplifiedMinorDet = isNumeric ? null : simplifySymbolic(minorDet)
    const simplifiedCofactor = isNumeric ? null : simplifySymbolic(cofactor)
    const contributionText = contribution === '0' ? '0' : contribution
    const simplifiedContribution = isNumeric ? null : simplifySymbolic(contributionText)
    terms.push({
      col: columnIndex,
      pivot,
      sign,
      signFactor: sign === 1 ? '1' : '-1',
      exponent: `(-1)^(1+${columnIndex + 1})`,
      minor,
      minorDet,
      simplifiedMinorDet,
      cofactor,
      simplifiedCofactor,
      contribution: contributionText,
      simplifiedContribution,
    })
    if (contributionText !== '0') contributions.push(contributionText)
  }

  const finalExpr = contributions.join(' + ').replace(/\+ -/g, '- ') || '0'

  // Check if the matrix contains unit vectors like \mathbf{i}, \mathbf{j}, \mathbf{k}
  const hasBasisVectors = rootMatrix[0].some((cell: string) => {
    if (typeof cell !== 'string') return false
    const normalized = cell.toLowerCase().trim()
    return /\\(mathbf|vec)\{?[ijk]\}?/.test(normalized) || /^[ijk]$/.test(normalized)
  })

  let simplifiedFinalExpr: string | null = null
  if (!isNumeric) {
    if (hasBasisVectors) {
      // Keep it grouped by basis vectors (do not expand products like i*(u2*v3 - u3*v2))
      const simplifiedContributions = terms.map((term: ExpandTerm) => {
        const simpMinor = simplifySymbolic(term.minorDet) ?? term.minorDet
        const termExpr = formatBasisProduct(term.pivot, simpMinor)
        return applySign(term.sign, termExpr)
      })
      simplifiedFinalExpr = simplifiedContributions.join(' + ').replace(/\+ -/g, '- ') || '0'
    } else {
      simplifiedFinalExpr = simplifySymbolic(finalExpr)
    }
  }

  const numericValue = isNumeric && numeric ? formatNumber(determinantNumeric(numeric)) : null

  return {
    rootMatrix,
    numericMatrix: numeric,
    isNumeric,
    size,
    terms,
    finalExpr,
    simplifiedFinalExpr,
    numericValue,
  }
}

export function buildDeterminantSteps(matrixRows: StringMatrix, numericMatrix: NumericMatrix | null = null) {
  const expansion = expandDeterminant(matrixRows, numericMatrix)
  const steps: Array<Record<string, unknown>> = []

  steps.push({
    kind: 'intro',
    visibleTerms: 0,
    highlightedCol: null,
    title: 'Expansao pela primeira linha',
    message: 'Cada termo passa por tres etapas: menor, cofator e contribuicao.',
  })

  expansion.terms.forEach((term: ExpandTerm, index: number) => {
    const columnNumber = term.col + 1

    steps.push({
      kind: 'minor',
      visibleTerms: index + 1,
      highlightedCol: term.col,
      currentTermIndex: index,
      currentPhase: 'minor',
      title: `Menor da coluna ${columnNumber}`,
      message: `Remova a linha 1 e a coluna ${columnNumber} para montar o menor correspondente.`,
    })

    steps.push({
      kind: 'cofactor',
      visibleTerms: index + 1,
      highlightedCol: term.col,
      currentTermIndex: index,
      currentPhase: 'cofactor',
      title: `Cofator C(1,${columnNumber})`,
      message: `Aplique (-1)^(1+${columnNumber}) ao determinante do menor para obter o cofator.`,
    })

    steps.push({
      kind: 'contribution',
      visibleTerms: index + 1,
      highlightedCol: term.col,
      currentTermIndex: index,
      currentPhase: 'contribution',
      title: `Contribuicao do termo ${index + 1}`,
      message: `Multiplique a entrada a(1,${columnNumber}) pelo cofator para obter a contribuicao desse termo.`,
    })
  })

  steps.push({
    kind: 'result',
    visibleTerms: expansion.terms.length,
    highlightedCol: null,
    title: 'Resultado final',
    message: 'Somando todas as contribuicoes da primeira linha, obtemos o determinante.',
  })

  return {
    expansion,
    steps,
  }
}