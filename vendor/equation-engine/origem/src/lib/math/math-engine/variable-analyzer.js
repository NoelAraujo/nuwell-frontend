/**
 * variable-analyzer.js
 *
 * Módulo puro responsável por analisar variáveis, identificadores matemáticos
 * e distinguir variáveis livres de constantes arbitrárias (C, C_1, C_2, etc.).
 *
 * Princípio Clean Code: Funções puras, pequenas, autoexplicativas e testáveis (SRP).
 */

export const IDENTIFIER_REGEX_STR = '[a-zA-Z_][a-zA-Z0-9_]*';
export const IDENTIFIER_REGEX = new RegExp(`^${IDENTIFIER_REGEX_STR}$`);

// Vocabulário de constantes do mathjs: dono único é o `expression-utils.ts`
// (módulo tipado). Havia uma cópia aqui e ela divergiu da de lá — a de lá não
// conhecia `PI`, e `y = \pi x^2` virava superfície 3D.
import { BUILTIN_CONSTANT_NAMES } from './expression-utils.js';

const BUILTIN_MATH_FUNCS = new Set([
  'sin', 'cos', 'tan', 'cot', 'sec', 'csc',
  'asin', 'acos', 'atan', 'arcsin', 'arccos', 'arctan', 'atan2',
  'sinh', 'cosh', 'tanh', 'csch', 'sech', 'coth', 'asinh', 'acosh', 'atanh',
  'ln', 'log', 'log2', 'log10', 'exp', 'sqrt', 'cbrt', 'abs', 'sign', 'sgn',
  'ceil', 'floor', 'round', 'min', 'max',
]);

/**
 * Verifica se um símbolo representa uma constante arbitrária de EDO / física:
 * ex.: C, C_1, C_2, c_1, c_2, A, B, K, M
 * @param {string} symbol
 * @returns {boolean}
 */
export function isArbitraryConstant(symbol) {
  if (!symbol || typeof symbol !== 'string') return false;
  // C, C_1, C_2, C1, C2, c_1, c_2, c1, c2
  if (/^[Cc](?:_[0-9]+|[0-9]+)?$/.test(symbol)) return true;
  // Letras maiúsculas isoladas comuns em física/EDO: A, B, K, M
  if (/^[A-Z](?:_[0-9]+|[0-9]+)?$/.test(symbol)) return true;
  return false;
}

/**
 * Verifica se um símbolo é uma função matemática intrínseca ou constante conhecida.
 * @param {string} symbol
 * @returns {boolean}
 */
export function isBuiltinSymbol(symbol) {
  if (!symbol) return false;
  return BUILTIN_CONSTANT_NAMES.has(symbol) || BUILTIN_MATH_FUNCS.has(symbol.toLowerCase());
}

/**
 * Retorna todos os identificadores de símbolos em uma expressão.
 * @param {string} expr
 * @returns {string[]}
 */
export function extractIdentifiers(expr) {
  if (!expr) return [];
  const matches = expr.match(new RegExp(IDENTIFIER_REGEX_STR, 'g')) || [];
  return [...new Set(matches)];
}

/**
 * Verifica se todos os símbolos de uma expressão são conhecidos ou constantes arbitrárias.
 * @param {string[]} declaredVars
 * @param {string|string[]} exprs
 * @returns {boolean}
 */
export function hasNoFreeForeignParameters(declaredVars, exprs) {
  const declaredSet = new Set(declaredVars || []);
  const expressions = Array.isArray(exprs) ? exprs : [exprs];

  for (const expr of expressions) {
    const symbols = extractIdentifiers(String(expr || ''));
    for (const sym of symbols) {
      if (declaredSet.has(sym)) continue;
      if (isBuiltinSymbol(sym)) continue;
      if (isArbitraryConstant(sym)) continue;
      // Parâmetro livre não identificado
      return false;
    }
  }

  return true;
}

/**
 * Substitui constantes arbitrárias (C, C_1, C_2) por valor padrão (default 1)
 * para viabilizar o cálculo numérico e a plotagem gráfica.
 * @param {string} expr
 * @param {number} [defaultValue=1]
 * @returns {string}
 */
export function substituteArbitraryConstants(expr, defaultValue = 1) {
  if (!expr) return '';
  let s = String(expr);
  const symbols = extractIdentifiers(s);

  for (const sym of symbols) {
    if (isArbitraryConstant(sym)) {
      s = s.replace(new RegExp(`\\b${sym}\\b`, 'g'), String(defaultValue));
    }
  }

  return s;
}

// `inferFreeVariables` e `injectImplicitVars` viviam aqui em DUPLICATA com
// `expression-utils.ts`, e as duas cópias já tinham divergido: a daqui não
// conhecia `ln`, `asin`, `acos` nem `atan` como funções, então um var list com
// `l` ou `n` transformava `ln(x)` em `l*n(x)`. A implementação única é a do
// módulo tipado (`expression-utils.ts`), que é superset.
export { inferFreeVariables, injectImplicitVars } from './expression-utils.js';
