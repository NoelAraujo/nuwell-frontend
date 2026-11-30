import { parseLatexSystem, parseMatrixInput } from '../../modules/gaussian/gaussian-core.ts';

const EPS = 1e-10;
const MATRIX_ENV_REGEX = /\\begin\{(bmatrix|pmatrix|matrix|Bmatrix|vmatrix|Vmatrix|array)\}(?:\{([^}]*)\})?([\s\S]*?)\\end\{\1\}/g;
const INLINE_BAR_TOKEN_REGEX = /^(?:\||\\mid|\\vert|\\vline|\\big\||\\Big\||\\bigg\||\\Bigg\|)$/;
const ALIGNMENT_CHAR_REGEX = /[clrmbp]/i;

function unwrapEnclosingDelimiters(token) {
  let value = String(token || '').trim();
  let changed = true;
  while (changed && value.length >= 2) {
    changed = false;
    if ((value.startsWith('{') && value.endsWith('}')) ||
        (value.startsWith('(') && value.endsWith(')')) ||
        (value.startsWith('[') && value.endsWith(']'))) {
      value = value.slice(1, -1).trim();
      changed = true;
    }
  }
  return value;
}

function normalizeLatexWhitespace(text) {
  return String(text || '')
    .replace(/[−–—]/g, '-')
    .replace(/\\left|\\right/g, '')
    .replace(/\\!/g, '')
    .replace(/\\,/g, ' ')
    .replace(/\\;/g, ' ')
    .replace(/\\quad/g, ' ')
    .replace(/\\qquad/g, ' ')
    .replace(/\u00a0/g, ' ')
    .replace(/[\u2000-\u200f\u202a-\u202e\u2060-\u2064]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseLatexNumber(text) {
  const cleaned = unwrapEnclosingDelimiters(normalizeLatexWhitespace(text).replace(/\s+/g, ''));
  if (!cleaned) return null;

  const fractionMatch = cleaned.match(/^([+-]?)\\(?:d|t)?frac\{([+-]?\d+(?:\.\d+)?)\}\{([+-]?\d+(?:\.\d+)?)\}$/);
  if (fractionMatch) {
    const sign = fractionMatch[1] === '-' ? -1 : 1;
    const numerator = Number(fractionMatch[2]);
    const denominator = Number(fractionMatch[3]);
    if (Number.isFinite(numerator) && Number.isFinite(denominator) && Math.abs(denominator) > EPS) {
      return sign * (numerator / denominator);
    }
    return null;
  }

  const numericToken = cleaned
    .replace(/,/g, '.')
    .match(/^[+-]?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?$/);
  if (!numericToken) return null;
  const value = Number(numericToken[0]);
  return Number.isFinite(value) ? value : null;
}

function splitLatexRows(body) {
  return String(body || '')
    .split(/\\\\/)
    .map((row) => row.trim())
    .filter(Boolean);
}

function splitLatexCells(rowText) {
  return String(rowText || '')
    .split('&')
    .map((cell) => cell.trim())
    .filter((cell) => cell.length > 0);
}

function normalizeMatrixRows(matrix) {
  if (!Array.isArray(matrix) || matrix.length < 2) return null;
  const columnCount = Array.isArray(matrix[0]) ? matrix[0].length : 0;
  if (columnCount < 3) return null;
  if (!matrix.every((row) => Array.isArray(row) && row.length === columnCount)) return null;
  if (!matrix.every((row) => row.every((value) => Number.isFinite(value)))) return null;
  return matrix.map((row) => row.map((value) => (Math.abs(value) < EPS ? 0 : value)));
}

function inferAugmentedColumnIndex(arraySpec, columnCount) {
  const spec = String(arraySpec || '').replace(/@\{[^}]*\}/g, '').replace(/\s+/g, '');
  if (!spec.includes('|')) return -1;
  let columnIndex = 0;
  for (const char of spec) {
    if (ALIGNMENT_CHAR_REGEX.test(char)) {
      columnIndex += 1;
      continue;
    }
    if (char === '|') {
      return columnIndex > 0 && columnCount - columnIndex === 1 ? columnIndex : -1;
    }
  }
  return -1;
}

function extractBarSeparatedCells(rawCells) {
  const cells = [...rawCells];
  const barIndex = cells.findIndex((cell) => INLINE_BAR_TOKEN_REGEX.test(cell));
  if (barIndex <= 0 || barIndex !== cells.length - 2) return null;
  cells.splice(barIndex, 1);
  return {
    augmentedIndex: barIndex,
    cells,
  };
}

function parseNumericMatrixRows(rowTexts, { arraySpec = '' } = {}) {
  if (!Array.isArray(rowTexts) || rowTexts.length < 2) return null;

  let augmentedIndex = -1;
  const parsedRows = [];

  for (const rowText of rowTexts) {
    let rawCells = splitLatexCells(rowText);
    if (!rawCells.length) return null;

    if (augmentedIndex < 0) {
      const inlineBar = extractBarSeparatedCells(rawCells);
      if (inlineBar) {
        augmentedIndex = inlineBar.augmentedIndex;
        rawCells = inlineBar.cells;
      }
    } else {
      const inlineBar = extractBarSeparatedCells(rawCells);
      if (inlineBar) rawCells = inlineBar.cells;
    }

    const row = rawCells.map((cell) => parseLatexNumber(cell));
    if (row.some((value) => value === null)) return null;
    parsedRows.push(row);
  }

  const columnCount = parsedRows[0]?.length || 0;
  if (!parsedRows.every((row) => row.length === columnCount)) return null;
  if (augmentedIndex < 0) {
    augmentedIndex = inferAugmentedColumnIndex(arraySpec, columnCount);
  }
  if (augmentedIndex <= 0 || columnCount - augmentedIndex !== 1) return null;
  return normalizeMatrixRows(parsedRows);
}

function parseSingleEnvironmentMatrix(latexSource) {
  const matches = Array.from(String(latexSource || '').matchAll(MATRIX_ENV_REGEX));
  if (matches.length !== 1) return null;
  const match = matches[0];
  const arraySpec = match[2] || '';
  const body = match[3] || '';
  return parseNumericMatrixRows(splitLatexRows(body), { arraySpec });
}

function parseDualEnvironmentAugmentedMatrix(latexSource) {
  const source = String(latexSource || '');
  const matches = Array.from(source.matchAll(MATRIX_ENV_REGEX));
  if (matches.length !== 2) return null;

  const [leftMatch, rightMatch] = matches;
  const between = source.slice(leftMatch.index + leftMatch[0].length, rightMatch.index).trim();
  if (!/(?:\||\\mid|\\vert|\\vline|\\big\||\\Big\||\\bigg\||\\Bigg\|)/.test(between)) return null;

  const leftRows = splitLatexRows(leftMatch[3] || '');
  const rightRows = splitLatexRows(rightMatch[3] || '');
  const leftMatrix = leftRows.map((rowText) => splitLatexCells(rowText).map((cell) => parseLatexNumber(cell)));
  const rightMatrix = rightRows.map((rowText) => splitLatexCells(rowText).map((cell) => parseLatexNumber(cell)));
  if (leftMatrix.some((row) => row.some((value) => value === null))) return null;
  if (rightMatrix.some((row) => row.some((value) => value === null))) return null;
  if (!leftMatrix.length || leftMatrix.length !== rightMatrix.length) return null;
  if (!rightMatrix.every((row) => row.length === 1)) return null;

  const augmented = leftMatrix.map((row, rowIndex) => [...row, rightMatrix[rowIndex][0]]);
  return normalizeMatrixRows(augmented);
}

function parsePlainAugmentedRows(latexSource) {
  const normalized = String(latexSource || '').trim();
  if (!normalized.includes('|')) return null;
  const rowTexts = normalized.split(/\\\\|\n/).map((row) => row.trim()).filter(Boolean);
  if (rowTexts.length < 2) return null;

  const matrix = rowTexts.map((rowText) => {
    const parts = rowText.split('|').map((part) => part.trim()).filter(Boolean);
    if (parts.length !== 2) return null;
    const left = parts[0]
      .split(/[\s,;]+/)
      .map((token) => token.trim())
      .filter(Boolean)
      .map((token) => parseLatexNumber(token));
    const right = parts[1]
      .split(/[\s,;]+/)
      .map((token) => token.trim())
      .filter(Boolean)
      .map((token) => parseLatexNumber(token));
    if (!left.length || right.length !== 1) return null;
    if (left.some((value) => value === null) || right.some((value) => value === null)) return null;
    return [...left, right[0]];
  });

  if (matrix.some((row) => row === null)) return null;
  return normalizeMatrixRows(matrix);
}

function consumeFractionToken(expr, startIndex) {
  const slice = expr.slice(startIndex);
  const match = slice.match(/^\\(?:d|t)?frac\{([+-]?\d+(?:\.\d+)?)\}\{([+-]?\d+(?:\.\d+)?)\}/);
  if (!match) return null;
  const numerator = Number(match[1]);
  const denominator = Number(match[2]);
  if (!Number.isFinite(numerator) || !Number.isFinite(denominator) || Math.abs(denominator) <= EPS) return null;
  return {
    value: numerator / denominator,
    nextIndex: startIndex + match[0].length,
  };
}

function consumeNumericToken(expr, startIndex) {
  const slice = expr.slice(startIndex);
  const match = slice.match(/^\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/);
  if (!match) return null;
  const value = Number(match[0]);
  if (!Number.isFinite(value)) return null;
  return {
    value,
    nextIndex: startIndex + match[0].length,
  };
}

function consumeVariableToken(expr, startIndex) {
  const slice = expr.slice(startIndex);
  const match = slice.match(/^([a-zA-Z])(?:_\{?(\d+)\}?)?/);
  if (!match) return null;
  return {
    name: `${match[1]}${match[2] || ''}`,
    nextIndex: startIndex + match[0].length,
  };
}

function parseLinearLeftHandSide(lhsSource) {
  const lhs = normalizeLatexWhitespace(lhsSource)
    .replace(/\\cdot/g, '')
    .replace(/\s+/g, '');
  if (!lhs) return null;

  const coefficients = new Map();
  let index = 0;

  while (index < lhs.length) {
    let sign = 1;
    if (lhs[index] === '+') {
      index += 1;
    } else if (lhs[index] === '-') {
      sign = -1;
      index += 1;
    }

    let coeff = null;
    const fraction = consumeFractionToken(lhs, index);
    if (fraction) {
      coeff = fraction.value;
      index = fraction.nextIndex;
    } else {
      const numeric = consumeNumericToken(lhs, index);
      if (numeric) {
        coeff = numeric.value;
        index = numeric.nextIndex;
      }
    }

    const variable = consumeVariableToken(lhs, index);
    if (!variable) return null;
    index = variable.nextIndex;

    const effectiveCoeff = sign * (coeff ?? 1);
    coefficients.set(variable.name, (coefficients.get(variable.name) || 0) + effectiveCoeff);
  }

  return coefficients;
}

function parseLinearSystem(latexSource) {
  const cleaned = String(latexSource || '')
    .replace(/\\begin\{[^}]+\}/g, '')
    .replace(/\\end\{[^}]+\}/g, '')
    .replace(/&/g, '')
    .trim();
  const lines = cleaned.split(/\\\\|\n/).map((line) => normalizeLatexWhitespace(line).replace(/[;,]+$/, '')).filter(Boolean);
  if (lines.length < 2) return null;

  const variableOrder = [];
  const equations = [];

  for (const line of lines) {
    const parts = line.split('=');
    if (parts.length !== 2) return null;
    const lhs = parseLinearLeftHandSide(parts[0]);
    const rhs = parseLatexNumber(parts[1]);
    if (!lhs || rhs === null) return null;
    lhs.forEach((_, variableName) => {
      if (!variableOrder.includes(variableName)) variableOrder.push(variableName);
    });
    equations.push({ lhs, rhs });
  }

  if (variableOrder.length < 2) return null;
  const matrix = equations.map(({ lhs, rhs }) => {
    const row = variableOrder.map((variableName) => lhs.get(variableName) || 0);
    row.push(rhs);
    return row;
  });

  return {
    matrix: normalizeMatrixRows(matrix),
    variableLabels: variableOrder,
  };
}

function buildEligibleAnalysis(inputKind, matrix, variableLabels = []) {
  return {
    eligible: true,
    inputKind,
    matrix,
    variableLabels,
  };
}

export function analyzeGaussianInput(rawInput) {
  const source = String(rawInput || '').trim();
  if (!source) return { eligible: false, reason: 'empty' };

  const matrixFromSingleEnvironment = parseSingleEnvironmentMatrix(source);
  if (matrixFromSingleEnvironment) {
    return buildEligibleAnalysis('augmented-matrix', matrixFromSingleEnvironment);
  }

  const matrixFromDualEnvironment = parseDualEnvironmentAugmentedMatrix(source);
  if (matrixFromDualEnvironment) {
    return buildEligibleAnalysis('augmented-matrix', matrixFromDualEnvironment);
  }

  const matrixFromPlainRows = parsePlainAugmentedRows(source);
  if (matrixFromPlainRows) {
    return buildEligibleAnalysis('augmented-matrix', matrixFromPlainRows);
  }

  const parsedSystem = parseLinearSystem(source);
  if (parsedSystem?.matrix) {
    return buildEligibleAnalysis('system', parsedSystem.matrix, parsedSystem.variableLabels || []);
  }

  const standaloneSystem = normalizeMatrixRows(parseLatexSystem(source));
  if (standaloneSystem) {
    return buildEligibleAnalysis('system', standaloneSystem);
  }

  const normalizedPlainText = source.replace(/\\\\/g, '\n');
  if (normalizedPlainText.includes('|')) {
    const plainMatrix = normalizeMatrixRows(parseMatrixInput(normalizedPlainText));
    if (plainMatrix) {
      return buildEligibleAnalysis('augmented-matrix', plainMatrix);
    }
  }

  return {
    eligible: false,
    reason: 'unsupported',
  };
}

export function canGenerateGaussian(rawInput) {
  return !!analyzeGaussianInput(rawInput)?.eligible;
}