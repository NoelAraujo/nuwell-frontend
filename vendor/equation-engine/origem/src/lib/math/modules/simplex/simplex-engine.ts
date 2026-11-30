import { parseSimplexToIR, compileIRToTableau } from './simplex-ir'

function deepClone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value))
}
export function parseSimplexLatex(latex: string) {
  const ir = parseSimplexToIR(latex)
  if (!ir) return null

  const compiled = compileIRToTableau(ir)
  if (compiled) {
    return {
      ...compiled,
      ir,
    }
  }

  // Sem tableau — restrição quadrática (círculo, elipse, parábola) OU um
  // `>=`/`=` que o tableau primal com folgas não representa — ainda dá para
  // desenhar a região factível a partir do IR cru, que preserva o operador,
  // desde que haja exatamente 2 variáveis de decisão. O player de passos do
  // simplex, que precisa do tableau, não é oferecido nesses casos.
  if (ir.decisionVars.length === 2) {
    return { ir }
  }

  return null
}

export interface SimplexStep {
  kind: 'start' | 'optimal' | 'pivot-column' | 'unbounded' | 'pivot-row' | 'normalize' | 'eliminate'
  matrix: number[][]
  basicVars: string[]
  columnIndex: number
  rowIndex: number
  ratios: (number | null)[]
  message: string
}

export interface SimplexProblemInput {
  matrix: number[][]
  basicVars: string[]
  vars: string[]
  [key: string]: unknown
}

export interface SimplexStepsResult<T = SimplexProblemInput> {
  problem: T
  steps: SimplexStep[]
}

export function buildSimplexSteps<T extends SimplexProblemInput>(problem: T): SimplexStepsResult<T> {
  const matrix = deepClone(problem.matrix)
  const basicVars = deepClone(problem.basicVars)
  const vars = problem.vars
  const steps: SimplexStep[] = []
  const rowCount = matrix.length
  const columnCount = matrix[0]?.length || 0
  const objectiveRowIndex = rowCount - 1

  steps.push({
    kind: 'start',
    matrix: deepClone(matrix),
    basicVars: deepClone(basicVars),
    columnIndex: -1,
    rowIndex: -1,
    ratios: [],
    message: 'Tabela inicial com variaveis de folga.',
  })

  let iteration = 0
  while (iteration < 24) {
    iteration += 1
    let pivotColumn = -1
    let lowestValue = -1e-9
    for (let columnIndex = 0; columnIndex < columnCount - 1; columnIndex += 1) {
      if (matrix[objectiveRowIndex][columnIndex] < lowestValue) {
        lowestValue = matrix[objectiveRowIndex][columnIndex]
        pivotColumn = columnIndex
      }
    }

    if (pivotColumn === -1) {
      steps.push({
        kind: 'optimal',
        matrix: deepClone(matrix),
        basicVars: deepClone(basicVars),
        columnIndex: -1,
        rowIndex: -1,
        ratios: [],
        message: 'Nao ha mais valores negativos na linha Z.',
      })
      break
    }

    steps.push({
      kind: 'pivot-column',
      matrix: deepClone(matrix),
      basicVars: deepClone(basicVars),
      columnIndex: pivotColumn,
      rowIndex: -1,
      ratios: [],
      message: `A variavel ${vars[pivotColumn]} entra na base.`,
    })

    let pivotRow = -1
    let minRatio = Number.POSITIVE_INFINITY
    const ratios: (number | null)[] = new Array(rowCount).fill(null)
    for (let rowIndex = 0; rowIndex < rowCount - 1; rowIndex += 1) {
      if (matrix[rowIndex][pivotColumn] > 1e-9) {
        const ratio = matrix[rowIndex][columnCount - 1] / matrix[rowIndex][pivotColumn]
        ratios[rowIndex] = ratio
        if (ratio < minRatio) {
          minRatio = ratio
          pivotRow = rowIndex
        }
      }
    }

    if (pivotRow === -1) {
      steps.push({
        kind: 'unbounded',
        matrix: deepClone(matrix),
        basicVars: deepClone(basicVars),
        columnIndex: pivotColumn,
        rowIndex: -1,
        ratios,
        message: 'Problema ilimitado no escopo do tableau primal.',
      })
      break
    }

    steps.push({
      kind: 'pivot-row',
      matrix: deepClone(matrix),
      basicVars: deepClone(basicVars),
      columnIndex: pivotColumn,
      rowIndex: pivotRow,
      ratios,
      message: `${basicVars[pivotRow]} sai da base pela menor razao positiva.`,
    })

    const pivotValue = matrix[pivotRow][pivotColumn]
    for (let columnIndex = 0; columnIndex < columnCount; columnIndex += 1) {
      matrix[pivotRow][columnIndex] /= pivotValue
    }
    basicVars[pivotRow] = vars[pivotColumn]

    steps.push({
      kind: 'normalize',
      matrix: deepClone(matrix),
      basicVars: deepClone(basicVars),
      columnIndex: pivotColumn,
      rowIndex: pivotRow,
      ratios,
      message: `A linha pivô foi normalizada por ${pivotValue}.`,
    })

    for (let rowIndex = 0; rowIndex < rowCount; rowIndex += 1) {
      if (rowIndex === pivotRow) continue
      const factor = matrix[rowIndex][pivotColumn]
      for (let columnIndex = 0; columnIndex < columnCount; columnIndex += 1) {
        matrix[rowIndex][columnIndex] -= factor * matrix[pivotRow][columnIndex]
      }
    }

    steps.push({
      kind: 'eliminate',
      matrix: deepClone(matrix),
      basicVars: deepClone(basicVars),
      columnIndex: pivotColumn,
      rowIndex: pivotRow,
      ratios: [],
      message: 'Os demais elementos da coluna pivô foram zerados.',
    })
  }

  return {
    problem,
    steps,
  }
}
