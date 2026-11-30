/**
 * linear-constraint-solver.js
 *
 * Módulo puro responsável pela resolução de restrições e inequações lineares 2D:
 * - Inequações clássicas de PO / Simplex: 2x_1 + x_2 <= 40, x_1 + 3x_2 <= 45, x_1 + x_2 <= 20
 * - Inequações com anotação funcional: pi(x_1, x_2) = 2x_1 + x_2 <= 40
 * - Inequações em x, y: 2x + y <= 40, x + y >= 4
 *
 * Gera a reta de fronteira no plano Cartesiano e a especificação do semiplano viável.
 *
 * Princípio Clean Code: Funções semânticas puras, testabilidade isolada.
 */

import { inferFreeVariables } from '../variable-analyzer.js';

/**
 * Normaliza variáveis indexadas como x_1 ou x_{1} para formato limpo.
 * @param {string} text
 * @returns {string}
 */
export function normalizeIndexedVars(text) {
  if (!text) return '';
  return String(text)
    .replace(/([a-zA-Z])_\{(\d+)\}/g, '$1$2')
    .replace(/([a-zA-Z])_(\d+)/g, '$1$2')
    .replace(/(\d)\s*([a-zA-Z])/g, '$1 * $2');
}

/**
 * Tenta resolver uma restrição/inequação linear em 2 variáveis:
 * 2x_1 + x_2 <= 40  ou  pi(x1, x2) = 2x1 + x2 <= 40
 * @param {string} line
 * @returns {object|null}
 */
export function tryResolveLinearConstraint(line) {
  if (!line || typeof line !== 'string') return null;
  let s = line.trim();

  // Limpar prefixos funcionais como pi(x1, x2) = ou rho(x_1, x_2) =
  s = s.replace(/^[a-zA-Z_][a-zA-Z0-9_]*\s*\([^()]+\)\s*=\s*/, '');

  // Detectar operador de inequação
  const ineqMatch = s.match(/(<=|>=|<|>|\\le|\\ge)/);
  if (!ineqMatch) return null;

  const rawOp = ineqMatch[1];
  const op = (rawOp === '\\le' || rawOp === '<=') ? '<='
    : (rawOp === '\\ge' || rawOp === '>=') ? '>='
    : rawOp;

  const [lhsRaw, rhsRaw] = s.split(rawOp, 2).map((p) => p.trim());
  if (!lhsRaw || !rhsRaw) return null;

  const rhsVal = parseFloat(rhsRaw);
  if (Number.isNaN(rhsVal)) return null;

  const normalizedLhs = normalizeIndexedVars(lhsRaw);
  // Procurar duas variáveis (ex.: x1, x2 ou x, y)
  const freeVars = inferFreeVariables(normalizedLhs);
  if (freeVars.length === 0 || freeVars.length > 2) return null;

  const varX = freeVars[0];
  const varY = freeVars[1] || (varX === 'x' ? 'y' : 'x2');

  // Extrair coeficientes lineares: a*varX + b*varY
  // Tratar termos com sinais: [+-]? \d* var
  let coeffA = 0;
  let coeffB = 0;

  // Regex para capturar termo em varX
  const regexX = new RegExp(`([+-]?\\s*\\d*(?:\\.\\d+)?)\\s*\\*?\\s*\\b${varX}\\b`);
  const matchX = normalizedLhs.match(regexX);
  if (matchX) {
    const rawCoeff = matchX[1].replace(/\s+/g, '');
    coeffA = rawCoeff === '' || rawCoeff === '+' ? 1 : rawCoeff === '-' ? -1 : parseFloat(rawCoeff);
  }

  // Regex para capturar termo em varY
  if (freeVars.length === 2) {
    const regexY = new RegExp(`([+-]?\\s*\\d*(?:\\.\\d+)?)\\s*\\*?\\s*\\b${varY}\\b`);
    const matchY = normalizedLhs.match(regexY);
    if (matchY) {
      const rawCoeff = matchY[1].replace(/\s+/g, '');
      coeffB = rawCoeff === '' || rawCoeff === '+' ? 1 : rawCoeff === '-' ? -1 : parseFloat(rawCoeff);
    }
  }

  if (coeffA === 0 && coeffB === 0) return null;

  // Reta de fronteira: a*x + b*y = c => y = (c - a*x) / b
  let boundaryExpr;
  if (coeffB !== 0) {
    boundaryExpr = `(${rhsVal} - (${coeffA}) * ${varX}) / (${coeffB})`;
  } else {
    // Reta vertical: x = c / a
    boundaryExpr = `${rhsVal} / (${coeffA})`;
  }

  return {
    type: 'linear_constraint',
    coeffA,
    coeffB,
    rhs: rhsVal,
    op,
    vars: [varX, varY],
    boundaryExpr,
    _desc: `Semiplano / Restrição (${coeffA}${varX} + ${coeffB}${varY} ${op} ${rhsVal})`
  };
}
