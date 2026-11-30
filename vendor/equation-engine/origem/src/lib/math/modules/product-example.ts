/**
 * product-example.ts — expansão de PRODUTÓRIO (`\prod`) para o overlay (F3.4).
 *
 * Este módulo é o RECURSO-EXEMPLO do plano: ele existe para provar que dá para
 * ensinar uma notação nova ao produto **sem tocar no núcleo** (lexer, parser,
 * AST, printers). Tudo o que ele usa já estava pronto:
 *
 *   - o parser já entende `\prod_{k=1}^{n}` e produz um nó `Summation` com
 *     `operator: 'prod'` (a mesma forma do `\sum`, que é o que a notação é);
 *   - `walk` acha o nó em qualquer posição da árvore (mesmo dentro de uma
 *     equação `\prod… = 24`);
 *   - o `latex-printer` escreve o corpo e cada termo;
 *   - o `mathjs-printer` dá a expressão que o mathjs avalia para os valores.
 *
 * O que este módulo NÃO faz (limite consciente): fórmula fechada para limite
 * superior simbólico (`\prod_{k=1}^{n} k` = `n!`). O somatório tem
 * `solveSymbolicClosedForm` para alguns casos; para produto isso é um recurso
 * próprio (fatorial/gama), então aqui o produtório com limite não numérico sai
 * como "não expansível" em vez de inventar resultado.
 */
import type { Identifier, MathNode, NumberLiteral, Summation } from '../parse/ast'
import { unwrapGroup, walk } from '../parse/ast'
import { toMathJsExpression } from '../parse/mathjs-printer'
import { printLatex } from '../parse/latex-printer'
import { tryParseLatexToAst } from '../parse/parser'
import { requireMath } from '../math-engine/runtime.js'
import { formatFraction } from '../shared/format'

/** Mesma forma que o overlay de somatório consome, com o operador explícito. */
export interface BigOperatorExample {
  expandable: boolean
  reason: string
  operator?: 'sum' | 'prod'
  indexVar?: string
  lower?: number
  upper?: string
  isFinite?: boolean
  totalTerms?: number
  terms?: string[]
  termDetails?: Array<{ index: number; expr: string; value: string }>
  originalSum?: string
  expanded?: string
  simplifiedExpanded?: string
  total?: string | null
  isSymbolic?: boolean
  overlayLatex?: string
}

/** Quantos termos a expansão mostra antes do `\cdots`. */
const MAX_VISIBLE_TERMS = 4

/** Teto de termos avaliados (evita travar a UI com `\prod_{k=1}^{10000}`). */
const MAX_TOTAL_TERMS = 500

function notExpandable(reason: string): BigOperatorExample {
  return { expandable: false, reason }
}

/** O primeiro `\prod` da árvore, em qualquer profundidade. */
function findProduct(ast: MathNode): Summation | null {
  let found: Summation | null = null
  walk(ast, (node) => {
    if (found) return false
    if (node.kind === 'Summation' && node.operator === 'prod') {
      found = node
      return false
    }
    return undefined
  })
  return found
}

function identifierName(node: MathNode | null): string | null {
  if (!node) return null
  const inner = unwrapGroup(node)
  return inner.kind === 'Identifier' ? (inner as Identifier).name : null
}

function integerValue(node: MathNode | null): number | null {
  if (!node) return null
  const inner = unwrapGroup(node)
  if (inner.kind !== 'NumberLiteral') return null
  const value = (inner as NumberLiteral).value
  if (!/^-?\d+$/.test(value)) return null
  return Number(value)
}

/**
 * Troca a variável do índice pelo valor em LaTeX já impresso, sem tocar em
 * comando nenhum: `k` vira `2`, mas `\kappa` continua `\kappa`.
 */
function substituteIndex(latex: string, name: string, value: string): string {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return latex.replace(new RegExp(`(?<![a-zA-Z\\\\])${escaped}(?![a-zA-Z])`, 'g'), value)
}

/**
 * Expande `\prod` com limites NUMÉRICOS: termos, valores e total.
 *
 * Devolve `{ expandable: false, reason }` quando a entrada não é um produtório
 * expansível — o detector usa isso para não oferecer o overlay.
 */
export function buildProductExample(latex: string): BigOperatorExample {
  const ast = tryParseLatexToAst(String(latex || ''))
  if (!ast) return notExpandable('nao_reconhecido')

  const product = findProduct(ast)
  if (!product) return notExpandable('sem_produtorio')

  const indexVar = identifierName(product.index)
  if (!indexVar) return notExpandable('produtorio_sem_indice')

  const lower = integerValue(product.lower)
  if (lower === null) return notExpandable('indice_inicial_nao_numerico')

  const upper = integerValue(product.upper)
  if (upper === null) return notExpandable('produtorio_nao_numerico')

  const totalTerms = Math.max(0, upper - lower + 1)
  if (totalTerms === 0) return notExpandable('produtorio_vazio')
  if (totalTerms > MAX_TOTAL_TERMS) return notExpandable('produtorio_grande')

  const bodyLatex = printLatex(product.body)
  const compiled = compileBody(product.body)

  const visibleCount = Math.min(MAX_VISIBLE_TERMS, totalTerms)
  const terms: string[] = []
  const termDetails: BigOperatorExample['termDetails'] = []
  const visibleValues: string[] = []
  let runningTotal = 1
  let totalOk = compiled !== null

  for (let index = 0; index < totalTerms; index += 1) {
    const k = lower + index
    const substituted = substituteIndex(bodyLatex, indexVar, String(k))

    const value = compiled ? evaluateAt(compiled, indexVar, k) : null
    if (value === null) totalOk = false
    else runningTotal *= value

    if (index < visibleCount) {
      terms.push(substituted)
      visibleValues.push(value === null ? substituted : formatFraction(value))
      termDetails.push({
        index: k,
        expr: substituted,
        value: value === null ? substituted : formatFraction(value),
      })
    }
  }

  const total = totalOk ? formatFraction(runningTotal) : null
  const suffix = totalTerms > visibleCount ? ' \\cdots' : ''
  const expanded = `${terms.join(' \\cdot ')}${suffix}`
  const simplifiedExpanded = `${visibleValues.join(' \\cdot ')}${suffix}`
  const originalSum = printLatex(product)

  return {
    expandable: true,
    reason: 'sucesso',
    operator: 'prod',
    indexVar,
    lower,
    upper: String(upper),
    isFinite: total !== null,
    totalTerms,
    terms,
    termDetails,
    originalSum,
    expanded,
    simplifiedExpanded,
    total,
    isSymbolic: false,
    // Uma linha quando a substituição e os valores coincidem (o caso comum de
    // `\prod k`): repetir a mesma linha duas vezes só polui o overlay.
    overlayLatex:
      expanded === simplifiedExpanded
        ? `${originalSum} = ${expanded}`
        : `\\begin{aligned} ${originalSum} &= ${expanded} \\\\ &= ${simplifiedExpanded} \\end{aligned}`,
  }
}

function compileBody(body: MathNode): { evaluate: (scope: Record<string, number>) => unknown } | null {
  try {
    const math = requireMath() as unknown as {
      parse: (expr: string) => { compile: () => { evaluate: (scope: Record<string, number>) => unknown } }
    }
    return math.parse(toMathJsExpression(body)).compile()
  } catch {
    return null
  }
}

function evaluateAt(
  compiled: { evaluate: (scope: Record<string, number>) => unknown },
  indexVar: string,
  value: number,
): number | null {
  try {
    const result = compiled.evaluate({ [indexVar]: value })
    return typeof result === 'number' && Number.isFinite(result) ? result : null
  } catch {
    return null
  }
}
