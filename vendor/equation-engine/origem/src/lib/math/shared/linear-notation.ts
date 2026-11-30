/**
 * linear-notation.ts — notação de expressão/restrição LINEAR (dono único).
 *
 * A mesma notação (`2x_1 + x_2 \le 40`) era montada em DOIS lugares, com regras
 * duplicadas de sinal, omissão do coeficiente 1 e vocabulário de variável:
 *
 *   - `overlays/plot/candidateTitle.ts` — o título do "Semiplano / Restrição 2D";
 *   - `math-modules/simplex/feasible-region-engine.ts` — os rótulos das
 *     restrições da região viável (inclusive as duas de não-negatividade).
 *
 * Aqui a notação tem um dono. As duas pontas divergiam também no ESPAÇO
 * (`2x_{1}+x_{2}` × `2x_{1} + x_{2}`) — a versão daqui usa o espaçado, que é o
 * que o KaTeX desenha de qualquer forma (o espaço em torno de operador binário é
 * dele); o que muda é só o texto, não a figura.
 *
 * Cada consumidor mantém a sua formatação NUMÉRICA (o gauss/simplex escolhe
 * casas decimais), por isso `formatCoefficient`/`formatBound` entram por opção —
 * a decisão compartilhada é a ESTRUTURA (sinal, omissão, símbolo da variável).
 */
import { variableSymbol } from '../parse/latex-format'

/** Zera abaixo disto (evita `0.0000001x` virar termo). */
const EPSILON = 1e-9

export interface LinearNotationOptions {
  /** Como escrever o valor ABSOLUTO do coeficiente. Padrão: `String`. */
  formatCoefficient?: (value: number) => string
}

/** `a*x_1 + b*x_2 + …` — termos nulos saem, coeficiente 1 não é escrito. */
export function linearExpressionLatex(
  coefficients: readonly number[],
  variables: readonly string[],
  options: LinearNotationOptions = {},
): string {
  const format = options.formatCoefficient ?? ((value: number) => String(value))
  const terms: string[] = []

  for (let index = 0; index < coefficients.length; index += 1) {
    const coefficient = Number(coefficients[index])
    if (!Number.isFinite(coefficient) || Math.abs(coefficient) < EPSILON) continue

    const magnitude = Math.abs(coefficient)
    const isFirst = terms.length === 0
    // `-x` no primeiro termo, ` - x` depois; `+x` só ganha o `+` depois do primeiro.
    const sign = coefficient < 0 ? (isFirst ? '-' : ' - ') : isFirst ? '' : ' + '
    const magnitudeText = Math.abs(magnitude - 1) < EPSILON ? '' : format(magnitude)
    terms.push(`${sign}${magnitudeText}${variableSymbol(variables[index])}`)
  }

  return terms.length > 0 ? terms.join('') : '0'
}

/** Operadores relacionais aceitos na notação (entrada do produto → LaTeX). */
const OPERATOR_LATEX: Record<string, string> = {
  '<=': '\\le',
  '=<': '\\le',
  '>=': '\\ge',
  '=>': '\\ge',
  '<': '<',
  '>': '>',
  '=': '=',
}

/** Símbolo LaTeX do operador relacional (`<=` → `\\le`, `>=` → `\\ge`, …). */
export function latexRelationSymbol(op?: string): string {
  return OPERATOR_LATEX[String(op ?? '<=')] ?? '\\le'
}

export interface LinearConstraintOptions extends LinearNotationOptions {
  coefficients: readonly number[]
  variables: readonly string[]
  bound: number
  /** `<=`, `>=`, `<`, `>`, `=` (padrão `<=`). */
  op?: string
  /** Como escrever o lado direito. Padrão: o do `formatCoefficient`. */
  formatBound?: (value: number) => string
}

/** `2x_1 + x_2 \le 40` — expressão linear + relação + lado direito. */
export function linearConstraintLatex(options: LinearConstraintOptions): string {
  const format = options.formatCoefficient ?? ((value: number) => String(value))
  const formatBound = options.formatBound ?? format
  const left = linearExpressionLatex(options.coefficients, options.variables, {
    formatCoefficient: format,
  })
  const operator = latexRelationSymbol(options.op)
  return `${left} ${operator} ${formatBound(options.bound)}`
}
