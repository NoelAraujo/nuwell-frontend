import { EquationTypeBase } from '../equation-type-registry.js';
import { extractExplicitMatrixProduct } from '../../modules/matrix-parser.ts';

function isWithinMatrixProductLimits(leftMatrix, rightMatrix) {
  const leftRows = leftMatrix.length;
  const leftCols = leftMatrix[0]?.length || 0;
  const rightRows = rightMatrix.length;
  const rightCols = rightMatrix[0]?.length || 0;
  const resultCells = leftRows * rightCols;
  return leftRows <= 4 && leftCols <= 4 && rightRows <= 4 && rightCols <= 4 && resultCells <= 16;
}

export class MatrixProductType extends EquationTypeBase {
  get id() { return 'matrix_product'; }
  get family() { return 'matrix'; }
  get priority() { return 89; }

  detect(latex, _ctx) {
    const match = extractExplicitMatrixProduct(latex);
    if (!match?.leftNumeric || !match?.rightNumeric) return { confidence: 0 };

    const leftMatrix = match.leftNumeric;
    const rightMatrix = match.rightNumeric;
    const leftCols = leftMatrix[0]?.length || 0;
    const rightRows = rightMatrix.length;
    if (!leftCols || leftCols !== rightRows) return { confidence: 0 };
    if (!isWithinMatrixProductLimits(leftMatrix, rightMatrix)) return { confidence: 0 };

    return {
      confidence: 0.98,
      params: {
        leftMatrix,
        rightMatrix,
        leftRows: leftMatrix.length,
        leftCols,
        rightRows,
        rightCols: rightMatrix[0]?.length || 0,
      },
    };
  }

  buttonLabel() {
    return 'A×B Produto matricial';
  }

  excludes() {
    return ['matrix_heatmap'];
  }
}