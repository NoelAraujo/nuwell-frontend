import { requireMath } from './runtime'

export function normalizeInputLine(line: unknown) {
  return String(line || '')
    .trim()
    .replace(/^(?:[-*\u2022]\s+|\d+[.)]\s+)/, '')
}

export function injectImplicitVars(expr: string, varsList: string[]) {
  if (!varsList || varsList.length === 0) return expr
  const safeWords = [
    'arcsin',
    'arccos',
    'arctan',
    'asin',
    'acos',
    'atan',
    'sinh',
    'cosh',
    'tanh',
    'coth',
    'sech',
    'csch',
    'sin',
    'cos',
    'tan',
    'cot',
    'sec',
    'csc',
    'log',
    'ln',
    'exp',
    'sqrt',
    'abs',
    'max',
    'min',
    'det',
    'gcd',
    'sign',
    'pi',
    'e',
  ]
  let hiddenExpr = expr

  const scalarFuncs = [
    'arcsin',
    'arccos',
    'arctan',
    'asin',
    'acos',
    'atan',
    'sinh',
    'cosh',
    'tanh',
    'coth',
    'sech',
    'csch',
    'sin',
    'cos',
    'tan',
    'cot',
    'sec',
    'csc',
    'log',
    'ln',
    'exp',
    'sqrt',
    'abs',
    'max',
    'min',
    'det',
    'gcd',
    'sign',
  ]
  const sortedVarsForFunc = [...varsList].sort((left, right) => right.length - left.length)
  for (const variable of sortedVarsForFunc) {
    const escaped = variable.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    hiddenExpr = hiddenExpr.replace(
      new RegExp(`(${escaped})\\s*(?=(${scalarFuncs.join('|')})\\s*\\()`, 'g'),
      '$1*'
    )
  }

  safeWords.forEach((word, index) => {
    hiddenExpr = hiddenExpr.replace(new RegExp(`\\b${word}\\b`, 'g'), `__SAFE${index}__`)
  })

  const sortedVars = [...varsList].sort((left, right) => right.length - left.length)
  const varPattern = sortedVars
    .map((value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('|')

  const regexVV = new RegExp(`(${varPattern})\\s*(?=${varPattern})`, 'g')
  let previous
  do {
    previous = hiddenExpr
    hiddenExpr = hiddenExpr.replace(regexVV, '$1*')
  } while (hiddenExpr !== previous)

  const regexVF = new RegExp(`(${varPattern})\\s*(?=__SAFE)`, 'g')
  hiddenExpr = hiddenExpr.replace(regexVF, '$1*')

  const regexVP = new RegExp(`(${varPattern})\\s*(?=\\()`, 'g')
  hiddenExpr = hiddenExpr.replace(regexVP, '$1*')

  const regexNV = new RegExp(`([0-9])\\s*(${varPattern})`, 'g')
  do {
    previous = hiddenExpr
    hiddenExpr = hiddenExpr.replace(regexNV, '$1*$2')
  } while (hiddenExpr !== previous)

  safeWords.forEach((word, index) => {
    hiddenExpr = hiddenExpr.replace(new RegExp(`__SAFE${index}__`, 'g'), word)
  })
  return hiddenExpr
}

/**
 * Constantes do mathjs — NUNCA variáveis livres — nas formas que os NOSSOS
 * conversores emitem: `\pi` → `PI`, `\infty` → `Infinity` (ver o
 * `IDENTIFIER_MAP` do `mathjs-printer`).
 *
 * Vocabulário ÚNICO (o `variable-analyzer` usa o mesmo conjunto para
 * `isBuiltinSymbol`): as duas listas tinham divergido e a de cá não conhecia
 * `PI`, então `y = \pi x^2` (área do círculo) era lido como superfície 3D de
 * variáveis `['PI','x']` — e `r = 2\pi` não classificava nada.
 */
export const BUILTIN_CONSTANT_NAMES = new Set([
  'pi',
  'PI',
  'e',
  'E',
  'i',
  'Infinity',
  'NaN',
])

export function inferFreeVariables(expr: string) {
  const math = requireMath()
  try {
    const node = math.parse(expr)
    const mathMembers = math as unknown as Record<string, unknown>

    // O NOME de uma função CHAMADA não é variável livre: `arcsin(x)` tem uma
    // variável (`x`), não duas. Sem esta exclusão o mathjs conta `arcsin` como
    // símbolo (ele só conhece `asin`) e o classificador lia
    // `y = \arcsin(x)` como superfície 3D de duas variáveis, com a expressão
    // quebrada `arcsin*(x)` — nada plotava.
    const calledNames = new Set(
      node
        .filter((item: any) => item.isFunctionNode)
        .map((item: any) => item.fn?.name)
        .filter(Boolean)
    )

    const symbols = node.filter(
      (item: any) =>
        item.isSymbolNode &&
        !calledNames.has(item.name) &&
        typeof mathMembers[item.name] !== 'function' &&
        !BUILTIN_CONSTANT_NAMES.has(item.name)
    )
    return [...new Set(symbols.map((item: any) => item.name))]
  } catch {
    return []
  }
}
