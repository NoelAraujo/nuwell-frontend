type NumericMatrix = number[][]

function cloneMatrix(matrix: NumericMatrix) {
  return matrix.map((row) => [...row])
}

export function multiplyMatrices(leftMatrix: NumericMatrix, rightMatrix: NumericMatrix) {
  if (
    !Array.isArray(leftMatrix) ||
    !Array.isArray(rightMatrix) ||
    !leftMatrix.length ||
    !rightMatrix.length
  ) {
    throw new Error('Matrizes invalidas para multiplicacao.')
  }

  const leftRows = leftMatrix.length
  const leftCols = leftMatrix[0]?.length || 0
  const rightRows = rightMatrix.length
  const rightCols = rightMatrix[0]?.length || 0

  if (!leftCols || !rightCols) throw new Error('As matrizes precisam ter ao menos uma coluna.')
  if (!leftMatrix.every((row) => Array.isArray(row) && row.length === leftCols)) {
    throw new Error('A matriz da esquerda nao e retangular.')
  }
  if (!rightMatrix.every((row) => Array.isArray(row) && row.length === rightCols)) {
    throw new Error('A matriz da direita nao e retangular.')
  }
  if (leftCols !== rightRows) {
    throw new Error('As dimensoes internas das matrizes nao sao compativeis.')
  }

  const result = Array.from({ length: leftRows }, () => Array(rightCols).fill(0))
  const steps = []

  for (let rowIndex = 0; rowIndex < leftRows; rowIndex += 1) {
    for (let columnIndex = 0; columnIndex < rightCols; columnIndex += 1) {
      const terms = []
      let partial = 0
      for (let kIndex = 0; kIndex < leftCols; kIndex += 1) {
        const leftValue = leftMatrix[rowIndex][kIndex]
        const rightValue = rightMatrix[kIndex][columnIndex]
        const product = leftValue * rightValue
        partial += product
        terms.push({
          k: kIndex,
          leftValue,
          rightValue,
          product,
          partial,
        })
        steps.push({
          kind: 'term',
          rowIndex,
          columnIndex,
          kIndex,
          terms: terms.map((term) => ({ ...term })),
          partial,
          finalValue: null,
          resultSoFar: cloneMatrix(result),
          dimensions: {
            leftRows,
            leftCols,
            rightRows,
            rightCols,
          },
        })
      }

      result[rowIndex][columnIndex] = partial
      steps.push({
        kind: 'final',
        rowIndex,
        columnIndex,
        kIndex: leftCols - 1,
        terms: terms.map((term) => ({ ...term })),
        partial,
        finalValue: partial,
        resultSoFar: cloneMatrix(result),
        dimensions: {
          leftRows,
          leftCols,
          rightRows,
          rightCols,
        },
      })
    }
  }

  return {
    leftMatrix,
    rightMatrix,
    result,
    steps,
  }
}
