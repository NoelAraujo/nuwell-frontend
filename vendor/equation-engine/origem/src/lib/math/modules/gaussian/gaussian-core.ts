import { MODE_FRACTION, formatNumLatex, latexToDecimalTex, latexToPlain } from '../../shared/format'

export const EPS = 1e-10
export const ROW_HEIGHT = 40
export const ROW_HEIGHT_TALL = 64
export const OLD_CARD_HEIGHT = 28
export const CELL_UNIT_WIDTH = 86
export const RHS_GAP_LEFT = 20

export const STEP_KIND = {
  INVALID: 'invalid',
  INIT: 'init',
  SWAP: 'swap',
  ELIMINATE: 'eliminate',
  INCONSISTENT: 'inconsistent',
  INFINITE: 'infinite',
  BACKSUB_INTRO: 'backsub_intro',
  BACKSUB_SOLVE: 'backsub_solve',
}

type Matrix = number[][]
type Highlight = { row: number; col: number; type: string }
type Step = {
  kind: string
  matrix: Matrix
  description: string
  latexDescription: string
  pivotRow: number
  pivotCol: number
  highlightCells: Highlight[]
  swapRows?: [number, number]
  targetRow?: number
  algebraicLatexDescription?: string
  solvedVarIndex?: number
  solvedValue?: number
}
type StepSource = { matrix?: Matrix } | null | undefined

export function approxZero(value: number) {
  return Math.abs(value) < EPS
}

export function didRowChange(prevStep: StepSource, step: StepSource, rowIdx: number) {
  if (!prevStep || !step || !step.matrix || !prevStep.matrix) return false
  const prevMatrix = prevStep.matrix
  const currentMatrix = step.matrix
  return currentMatrix[rowIdx].some(
    (_: number, columnIndex: number) =>
      Math.abs(prevMatrix[rowIdx][columnIndex] - currentMatrix[rowIdx][columnIndex]) > EPS
  )
}

export function rowHeightFromChange(changed: boolean, isSwap: boolean) {
  return !isSwap && changed ? ROW_HEIGHT_TALL : ROW_HEIGHT
}

function cloneMatrix(matrix: Matrix): Matrix {
  return matrix.map((row: number[]) => [...row])
}

export function parseLatexSystem(latex: string): Matrix | null {
  try {
    const cleaned = latex
      .replace(/\\begin\{.*?\}/g, '')
      .replace(/\\end\{.*?\}/g, '')
      .replace(/\\left/g, '')
      .replace(/\\right/g, '')
      .replace(/\\\\/g, '\n')
      .replace(/&/g, ' ')
      // Chaves e ponto de fechamento sobrando do sistema escrito como
      // `\left\{\begin{array}…\right.`: sem isto a linha vira `\{ x + y = 3`
      // e o coeficiente não é reconhecido.
      .replace(/\\[{}]/g, ' ')
      .replace(/\\,/g, ' ')
      .replace(/\\;/g, ' ')
      .replace(/\\quad/g, ' ')
      .replace(/\\qquad/g, ' ')

    const lines = cleaned
      .split('\n')
      // `\begin{array}{l}` deixa a especificação de coluna (`{l}`, `{ll}`, `{lcr}`)
      // no começo da linha; ela não é matemática.
      .map((line: string) => line.trim().replace(/^\{\s*[lcr|]+\s*\}/, '').trim())
      .filter((line: string) => line.length > 0)

    if (!lines.length) return null

    type Equation = { coeffMap: Map<string, number>; rhs: number }
    const parsed: Equation[] = []
    const allVars = new Set<string>()

    for (const rawLine of lines) {
      // Coeficiente FRACIONÁRIO (`\frac{1}{2}x + y = 1`): a fração numérica vira
      // decimal antes do parser de coeficientes — o mesmo conversor da exibição
      // (`shared/format`), em vez de uma regex nova aqui.
      const line = latexToDecimalTex(rawLine)
      const equation = parseEquation(line)
      if (!equation) return null
      parsed.push(equation)
      for (const variable of equation.coeffMap.keys()) allVars.add(variable)
    }

    if (!allVars.size) return null
    const sortedVars = [...allVars].sort()

    return parsed.map(({ coeffMap, rhs }: Equation) => {
      const row: number[] = sortedVars.map((variable: string) => coeffMap.get(variable) ?? 0)
      row.push(rhs)
      return row
    })
  } catch {
    return null
  }
}

function parseEquation(eq: string): { coeffMap: Map<string, number>; rhs: number } | null {
  const parts = eq.split('=')
  if (parts.length !== 2) return null

  const lhs = parts[0].trim()
  const rhs = parts[1].trim()
  const rhsVal = parseFloat(rhs.replace(/[{}\\]/g, ''))
  if (Number.isNaN(rhsVal)) return null

  const coeffs = new Map<string, number>()
  const normalized = lhs.replace(/\s+/g, '').replace(/-/g, '+-')
  const terms = normalized.split('+').filter(Boolean)

  for (const term of terms) {
    const match = term.match(/^([+-]?\d*\.?\d*)\s*\\?\s*([a-zA-Z])(?:_\{?(\d+)\}?)?$/)
    if (!match) {
      const simple = term.match(/^([+-]?)\s*\\?\s*([a-zA-Z])(?:_\{?(\d+)\}?)?$/)
      if (!simple) return null
      const sign = simple[1] === '-' ? -1 : 1
      const name = simple[2] + (simple[3] || '')
      coeffs.set(name, (coeffs.get(name) || 0) + sign)
      continue
    }

    const coeff =
      match[1] === '' || match[1] === '+' ? 1 : match[1] === '-' ? -1 : parseFloat(match[1])
    if (Number.isNaN(coeff)) return null
    const name = match[2] + (match[3] || '')
    coeffs.set(name, (coeffs.get(name) || 0) + coeff)
  }

  return { coeffMap: coeffs, rhs: rhsVal }
}

export function parseMatrixInput(text: string): Matrix | null {
  try {
    const lines = text
      .trim()
      .split('\n')
      .map((line: string) => line.trim())
      .filter(Boolean)
    if (!lines.length) return null

    const matrix: Matrix | null = lines.map((line: string) => {
      const numbers = line
        .split(/[\s,;|]+/)
        .filter(Boolean)
        .map(Number)
      if (numbers.some((value: number) => Number.isNaN(value) || !Number.isFinite(value))) return null
      return numbers
    }).filter((row: number[] | null): row is number[] => row !== null)

    if (!matrix.length) return null
    const cols = matrix[0].length
    if (!matrix.every((row: number[]) => row.length === cols)) return null
    return matrix
  } catch {
    return null
  }
}

export function gaussianElimination(augmented: Matrix) {
  if (!augmented || !augmented.length || !augmented[0] || augmented[0].length < 2) {
    const fallbackStep: Step = {
      kind: STEP_KIND.INVALID,
      matrix: [[0, 0]],
      description: 'Entrada inválida',
      latexDescription: '\\text{Entrada inválida}',
      pivotRow: -1,
      pivotCol: -1,
      highlightCells: [],
    }
    return {
      steps: [fallbackStep],
      solution: null,
      solutionSteps: ['Entrada inválida'],
      hasUniqueSolution: false,
    }
  }

  const rowCount = augmented.length
  const colCount = augmented[0].length
  const numVars = colCount - 1
  let matrix: Matrix = cloneMatrix(augmented)
  const steps: Step[] = []
  const solutionSteps: string[] = []

  steps.push({
    kind: STEP_KIND.INIT,
    matrix: cloneMatrix(matrix),
    description: 'Sistema aumentado inicial [A|b]',
    latexDescription: '\\text{Matriz aumentada inicial } [A|b]',
    pivotRow: -1,
    pivotCol: -1,
    highlightCells: [],
  })

  let pivotCol = 0
  for (let row = 0; row < rowCount && pivotCol < colCount - 1; row += 1) {
    let maxRow = row
    let maxVal = Math.abs(matrix[row][pivotCol])
    for (let index = row + 1; index < rowCount; index += 1) {
      const value = Math.abs(matrix[index][pivotCol])
      if (value > maxVal) {
        maxVal = value
        maxRow = index
      }
    }

    if (maxVal < EPS) {
      pivotCol += 1
      row -= 1
      continue
    }

    if (maxRow !== row) {
      ;[matrix[row], matrix[maxRow]] = [matrix[maxRow], matrix[row]]
      const highlights: Highlight[] = []
      for (let columnIndex = 0; columnIndex < colCount; columnIndex += 1) {
        highlights.push({ row, col: columnIndex, type: 'changed' })
        highlights.push({ row: maxRow, col: columnIndex, type: 'changed' })
      }
      steps.push({
        kind: STEP_KIND.SWAP,
        matrix: cloneMatrix(matrix),
        description: `Trocar L${row + 1} ↔ L${maxRow + 1} (pivoteamento parcial)`,
        latexDescription: `L_{${row + 1}} \\leftrightarrow L_{${maxRow + 1}}`,
        pivotRow: row,
        pivotCol,
        swapRows: [row, maxRow],
        highlightCells: highlights,
      })
    }

    for (let index = row + 1; index < rowCount; index += 1) {
      if (Math.abs(matrix[index][pivotCol]) < EPS) continue

      const factor = matrix[index][pivotCol] / matrix[row][pivotCol]
      const highlights: Highlight[] = [
        { row, col: pivotCol, type: 'pivot' },
        { row: index, col: pivotCol, type: 'zero' },
      ]

      for (let columnIndex = pivotCol; columnIndex < colCount; columnIndex += 1) {
        matrix[index][columnIndex] -= factor * matrix[row][columnIndex]
        if (columnIndex !== pivotCol)
          highlights.push({ row: index, col: columnIndex, type: 'changed' })
      }
      matrix[index][pivotCol] = 0

      steps.push({
        kind: STEP_KIND.ELIMINATE,
        matrix: cloneMatrix(matrix),
        description: `L${index + 1} ← L${index + 1} - (${formatNumLatex(factor)}) * L${row + 1}`,
        latexDescription: `L_{${index + 1}} \\leftarrow L_{${index + 1}} - (${formatNumLatex(factor)}) \\cdot L_{${row + 1}}`,
        pivotRow: row,
        pivotCol,
        targetRow: index,
        highlightCells: highlights,
      })
    }

    pivotCol += 1
  }

  for (let index = 0; index < rowCount; index += 1) {
    const allZero = matrix[index].slice(0, colCount - 1).every((value: number) => Math.abs(value) < EPS)
    if (allZero && Math.abs(matrix[index][colCount - 1]) > EPS) {
      steps.push({
        kind: STEP_KIND.INCONSISTENT,
        matrix: cloneMatrix(matrix),
        description: 'Sistema inconsistente! Sem solução.',
        latexDescription: '\\text{Sistema inconsistente! Sem solução.}',
        pivotRow: index,
        pivotCol: colCount - 1,
        highlightCells: matrix[index].map((_: number, columnIndex: number) => ({
          row: index,
          col: columnIndex,
          type: 'zero',
        })),
      })
      return {
        steps,
        solution: null,
        solutionSteps: ['Sistema sem solução'],
        hasUniqueSolution: false,
      }
    }
  }

  let rank = 0
  for (let index = 0; index < rowCount; index += 1) {
    if (matrix[index].slice(0, numVars).some((value: number) => Math.abs(value) > EPS)) rank += 1
  }

  if (rank < numVars) {
    steps.push({
      kind: STEP_KIND.INFINITE,
      matrix: cloneMatrix(matrix),
      description: `Sistema com infinitas soluções (posto = ${rank} < ${numVars} variáveis).`,
      latexDescription: '\\text{Sistema com infinitas soluções}',
      pivotRow: -1,
      pivotCol: -1,
      highlightCells: [],
    })
    return {
      steps,
      solution: null,
      solutionSteps: ['Sistema com infinitas soluções'],
      hasUniqueSolution: false,
    }
  }

  const solution = new Array(numVars).fill(0)

  steps.push({
    kind: STEP_KIND.BACKSUB_INTRO,
    matrix: cloneMatrix(matrix),
    description: 'Forma escalonada obtida. Iniciando substituição regressiva...',
    latexDescription: '\\text{Forma escalonada obtida. Iniciando substituição regressiva...}',
    pivotRow: -1,
    pivotCol: -1,
    highlightCells: [],
  })

  for (let index = Math.min(rowCount, numVars) - 1; index >= 0; index -= 1) {
    let pivotColIndex = -1
    for (let columnIndex = 0; columnIndex < numVars; columnIndex += 1) {
      if (Math.abs(matrix[index][columnIndex]) > EPS) {
        pivotColIndex = columnIndex
        break
      }
    }
    if (pivotColIndex === -1) continue

    let sum = matrix[index][colCount - 1]
    const highlights: Highlight[] = [
      { row: index, col: colCount - 1, type: 'pivot' },
      { row: index, col: pivotColIndex, type: 'pivot' },
    ]

    const latexSubsTerms: string[] = []
    const algTerms: string[] = []
    for (let columnIndex = pivotColIndex + 1; columnIndex < numVars; columnIndex += 1) {
      if (Math.abs(matrix[index][columnIndex]) > EPS) {
        sum -= matrix[index][columnIndex] * solution[columnIndex]
        const coeff = matrix[index][columnIndex]
        const solVal = solution[columnIndex]
        latexSubsTerms.push(
          `\\left(${formatNumLatex(coeff)}\\right)\\left(${formatNumLatex(solVal)}\\right)`
        )
        algTerms.push(`${formatNumLatex(coeff)} \\cdot x_{${columnIndex + 1}}`)
        highlights.push({ row: index, col: columnIndex, type: 'changed' })
      }
    }

    const pivotVal = matrix[index][pivotColIndex]
    const pivotIsOne = Math.abs(pivotVal - 1) < EPS
    const pivotIsNegOne = Math.abs(pivotVal + 1) < EPS

    let latexDesc = `x_{${pivotColIndex + 1}} = `
    if (latexSubsTerms.length) {
      const latexNum = `${formatNumLatex(matrix[index][colCount - 1])} - ${latexSubsTerms.join(' - ')}`
      if (pivotIsOne) latexDesc += `\\left(${latexNum}\\right)`
      else if (pivotIsNegOne) latexDesc += `-\\left(${latexNum}\\right)`
      else latexDesc += `\\dfrac{${latexNum}}{${formatNumLatex(pivotVal)}}`
    } else if (pivotIsOne) {
      latexDesc += `${formatNumLatex(matrix[index][colCount - 1])}`
    } else if (pivotIsNegOne) {
      latexDesc += `-${formatNumLatex(matrix[index][colCount - 1])}`
    } else {
      latexDesc += `\\dfrac{${formatNumLatex(matrix[index][colCount - 1])}}{${formatNumLatex(pivotVal)}}`
    }

    let algDesc = `x_{${pivotColIndex + 1}} = `
    if (algTerms.length) {
      const algNum = `${formatNumLatex(matrix[index][colCount - 1])} - ${algTerms.join(' - ')}`
      if (pivotIsOne) algDesc += algNum
      else if (pivotIsNegOne) algDesc += `-\\left(${algNum}\\right)`
      else algDesc += `\\dfrac{${algNum}}{${formatNumLatex(pivotVal)}}`
    } else if (pivotIsOne) {
      algDesc += `${formatNumLatex(matrix[index][colCount - 1])}`
    } else if (pivotIsNegOne) {
      algDesc += `-${formatNumLatex(matrix[index][colCount - 1])}`
    } else {
      algDesc += `\\dfrac{${formatNumLatex(matrix[index][colCount - 1])}}{${formatNumLatex(pivotVal)}}`
    }

    solution[pivotColIndex] = sum / matrix[index][pivotColIndex]
    latexDesc += ` = ${formatNumLatex(solution[pivotColIndex])}`
    solutionSteps.push(`x_${pivotColIndex + 1} = ${formatNumLatex(solution[pivotColIndex])}`)

    steps.push({
      kind: STEP_KIND.BACKSUB_SOLVE,
      matrix: cloneMatrix(matrix),
      description: latexToPlain(latexDesc, MODE_FRACTION),
      latexDescription: latexDesc,
      algebraicLatexDescription: algDesc,
      solvedVarIndex: pivotColIndex,
      solvedValue: solution[pivotColIndex],
      pivotRow: index,
      pivotCol: pivotColIndex,
      highlightCells: highlights,
    })
  }

  return { steps, solution, solutionSteps, hasUniqueSolution: true }
}