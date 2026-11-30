import { EquationTypeBase } from '../equation-type-registry.js';
import { extractDeterminantMatrix } from '../../modules/matrix-parser.ts';

function isSquareMatrix(rows) {
  if (!Array.isArray(rows) || rows.length < 2) return false;
  const size = rows.length;
  return rows.every((row) => Array.isArray(row) && row.length === size);
}

function isSupportedDeterminantSize(size) {
  return size === 2 || size === 3;
}

export class DeterminantType extends EquationTypeBase {
  get id() { return 'determinant'; }
  get family() { return 'matrix'; }
  get priority() { return 91; }

  detect(latex, _ctx) {
    const match = extractDeterminantMatrix(latex);
    if (!match?.matrix?.rows) return { confidence: 0 };

    const matrixRows = match.matrix.rows;
    if (!isSquareMatrix(matrixRows)) return { confidence: 0 };

    const size = matrixRows.length;
    if (!isSupportedDeterminantSize(size)) return { confidence: 0 };

    const isNumeric = Array.isArray(match.numericMatrix);

    return {
      confidence: match.sourceKind === 'vmatrix' ? 1.0 : 0.98,
      params: {
        sourceKind: match.sourceKind,
        matrixRows,
        numericMatrix: isNumeric ? match.numericMatrix : null,
        size,
        numeric: isNumeric,
      },
    };
  }

  buttonLabel() {
    return '|A| Determinante';
  }

  excludes() {
    return ['matrix_heatmap', 'gaussian'];
  }
}