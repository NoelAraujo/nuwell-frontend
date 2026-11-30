import { ExpressionParser } from './expression-parser.js';
import { validarEntradaLatex } from '../seguranca/limites.js';

function isMatrixLikeExpression(input) {
  const text = String(input || '');
  return /\\begin\{(?:bmatrix|pmatrix|matrix|Bmatrix|vmatrix|Vmatrix|array)\}/.test(text);
}

function isMultiLineEnvironment(input) {
  const text = String(input || '');
  return /\\begin\{(?:align|align\*|aligned|alignat|alignat\*|gather|gather\*|multline|multline\*|split|equation|equation\*|eqnarray|eqnarray\*)\}/.test(text);
}

export function analyzeMathInput(rawInput) {
  const input = String(rawInput || '').trim();
  if (!input) {
    return { plotable: false, candidates: [], rejection: null, error: null };
  }

  try {
    validarEntradaLatex(input);
  } catch (error) {
    // Fronteira pública: entrada gigante/profunda é rejeição tipada, não
    // tentativa de parser. `reason` continua sendo texto humano; `codigo` é
    // a chave estável para o chamador.
    return {
      plotable: false,
      candidates: [],
      primaryCandidate: null,
      rejection: {
        reason: error.message,
        codigo: error.codigo,
        detalhe: error.detalhe,
      },
      error: null,
    };
  }

  if (isMatrixLikeExpression(input)) {
    return {
      plotable: false,
      candidates: [],
      primaryCandidate: null,
      rejection: {
        reason: 'Expressao matricial detectada. Use Heatmap da matriz em vez de Plot 2D.'
      },
      error: null
    };
  }

  if (isMultiLineEnvironment(input)) {
    return {
      plotable: false,
      candidates: [],
      primaryCandidate: null,
      rejection: {
        reason: 'Ambiente multi-linha (align, gather, etc.) não é plottável diretamente.'
      },
      error: null
    };
  }

  try {
    const rejection = ExpressionParser.validateEquation(input);
    if (rejection) {
      return { plotable: false, candidates: [], rejection, error: null };
    }

    const candidates = ExpressionParser.classifyAll(input);
    return {
      plotable: candidates.length > 0,
      candidates,
      primaryCandidate: candidates[0] || null,
      rejection: null,
      error: null
    };
  } catch (error) {
    return {
      plotable: false,
      candidates: [],
      primaryCandidate: null,
      rejection: null,
      error
    };
  }
}