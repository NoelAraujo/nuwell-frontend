const MATRIX_ENV_REGEX =
  /\\begin\{(bmatrix|pmatrix|matrix|Bmatrix|vmatrix|Vmatrix|array)\}(?:\{([^}]*)\})?([\s\S]*?)\\end\{\1\}/g

function cleanScalarToken(text: unknown) {
  return String(text || '')
    .trim()
    .replace(/[−–—]/g, '-')
    .replace(/\\left|\\right/g, '')
    .replace(/\\,/g, ' ')
    .replace(/\\;/g, ' ')
    .replace(/\\quad/g, ' ')
    .replace(/\\qquad/g, ' ')
    .replace(/\u00a0/g, ' ')
    .replace(/[\u2000-\u200f\u202a-\u202e\u2060-\u2064]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

export function parseLatexNumericCell(text: unknown) {
  const cleaned = cleanScalarToken(text).replace(/\s+/g, '')
  if (!cleaned) return null

  const fractionMatch = cleaned.match(
    /^([+-]?)\\(?:d|t)?frac\{([+-]?\d+(?:\.\d+)?)\}\{([+-]?\d+(?:\.\d+)?)\}$/
  )
  if (fractionMatch) {
    const sign = fractionMatch[1] === '-' ? -1 : 1
    const numerator = Number(fractionMatch[2])
    const denominator = Number(fractionMatch[3])
    if (
      Number.isFinite(numerator) &&
      Number.isFinite(denominator) &&
      Math.abs(denominator) > 1e-12
    ) {
      return sign * (numerator / denominator)
    }
    return null
  }

  const normalized = cleaned.replace(/,/g, '.')
  if (!/^[+-]?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(normalized)) return null
  const value = Number(normalized)
  return Number.isFinite(value) ? value : null
}

export function splitLatexMatrixRows(body: unknown) {
  return String(body || '')
    .split(/\\\\/)
    .map((row) => row.trim())
    .filter(Boolean)
}

export function splitLatexMatrixCells(rowText: unknown) {
  return String(rowText || '')
    .split('&')
    .map((cell) => cleanScalarToken(cell))
}

export function normalizeMatrixLatex(latex: unknown) {
  let out = String(latex || '')
    .replace(
      /\\underbrace\{(\\begin\{(bmatrix|pmatrix|matrix|Bmatrix|vmatrix|Vmatrix|array)\}[\s\S]*?\\end\{\2\})\}_\{[^}]*\}/g,
      '$1'
    )
    .replace(
      /\\overbrace\{(\\begin\{(bmatrix|pmatrix|matrix|Bmatrix|vmatrix|Vmatrix|array)\}[\s\S]*?\\end\{\2\})\}\^\{[^}]*\}/g,
      '$1'
    )

  out = out
    .replace(
      /\\left\[\s*\\begin\{array\}(?:\{[^}]*\})?([\s\S]*?)\\end\{array\}\s*\\right\]/g,
      (_, body) => `\\begin{bmatrix}${body}\\end{bmatrix}`
    )
    .replace(
      /\\left\(\s*\\begin\{array\}(?:\{[^}]*\})?([\s\S]*?)\\end\{array\}\s*\\right\)/g,
      (_, body) => `\\begin{pmatrix}${body}\\end{pmatrix}`
    )
    .replace(
      /\\left\|\s*\\begin\{array\}(?:\{[^}]*\})?([\s\S]*?)\\end\{array\}\s*\\right\|/g,
      (_, body) => `\\begin{vmatrix}${body}\\end{vmatrix}`
    )

  return out
}

export function extractExplicitMatrices(latex: unknown) {
  const normalized = normalizeMatrixLatex(latex)
  const matrices = []
  let match = null

  while ((match = MATRIX_ENV_REGEX.exec(normalized)) !== null) {
    const envName = match[1]
    const arraySpec = match[2] || ''
    const body = match[3] || ''
    const rows = splitLatexMatrixRows(body).map((row) => splitLatexMatrixCells(row))
    matrices.push({
      envName,
      arraySpec,
      raw: match[0],
      body,
      rows,
      startIndex: match.index,
      endIndex: MATRIX_ENV_REGEX.lastIndex,
      normalizedLatex: normalized,
    })
  }

  return matrices
}

export function toNumericMatrix(rows: unknown) {
  if (!Array.isArray(rows) || rows.length === 0) return null
  const matrix = rows.map((row) =>
    Array.isArray(row) ? row.map((cell) => parseLatexNumericCell(cell)) : null
  )
  if (
    matrix.some((row) => {
      if (!Array.isArray(row)) return true
      return row.some((cell) => cell === null)
    })
  )
    return null
  const columnCount = matrix[0]?.length || 0
  if (!columnCount || !matrix.every((row) => Array.isArray(row) && row.length === columnCount))
    return null
  return matrix
}

export function extractDeterminantMatrix(latex: unknown) {
  const normalized = normalizeMatrixLatex(latex)
  const matrices = extractExplicitMatrices(normalized)
  if (!matrices.length) return null

  const explicitVMatrix = matrices.find((matrix) => matrix.envName === 'vmatrix')
  if (explicitVMatrix) {
    return {
      sourceKind: 'vmatrix',
      matrix: explicitVMatrix,
      numericMatrix: toNumericMatrix(explicitVMatrix.rows),
    }
  }

  if (!/\\det\b/.test(normalized)) return null

  const firstMatrix = matrices[0]
  return {
    sourceKind: 'det_call',
    matrix: firstMatrix,
    numericMatrix: toNumericMatrix(firstMatrix.rows),
  }
}

export function extractExplicitMatrixProduct(latex: unknown) {
  const normalized = normalizeMatrixLatex(latex)
  const matrices = extractExplicitMatrices(normalized)
  if (matrices.length < 2) return null

  for (let index = 0; index < matrices.length - 1; index += 1) {
    const left = matrices[index]
    const right = matrices[index + 1]
    const before = normalized.slice(0, left.startIndex).trim()
    const between = normalized.slice(left.endIndex, right.startIndex).trim()
    const after = normalized.slice(right.endIndex).trim()

    if (before) continue
    // Justaposição sem operador (`AB`) fica de fora de propósito: matrizes
    // coladas sem sinal são o gatilho do overlay de heatmap, não de produto
    // (ver slidesMathEnhancementsRuntime.test.ts "opens heatmap ... for
    // juxtaposed matrices" — MatrixProductType exclui o heatmap quando bate).
    if (!/^\\(?:times|cdot|ast)\s*$|^\*\s*$/.test(between)) continue
    if (after && !/^=/.test(after)) continue

    const leftNumeric = toNumericMatrix(left.rows)
    const rightNumeric = toNumericMatrix(right.rows)

    return {
      left,
      right,
      normalizedLatex: normalized,
      leftNumeric,
      rightNumeric,
      trailingLatex: after,
    }
  }

  return null
}
