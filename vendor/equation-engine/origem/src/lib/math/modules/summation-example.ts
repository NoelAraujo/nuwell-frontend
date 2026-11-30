/**
 * summation-example.ts — expansão de SOMATÓRIO (`\sum`) para o overlay.
 *
 * Porte da feição viva que morava no parser legado (F4.5, item
 * 4 da fatura; módulo apagado no W3.4d2): o overlay de somatório era a última
 * coisa de produção presa ao legado além do `toMathJsExpr` de
 * `limit-engine`/`root-finding`.
 *
 * O que mudou em relação ao original, e por quê:
 *
 *   - a ENTRADA agora vem da AST (`tryParseLatexToAst` + `walk`), como no
 *     `product-example.ts` (F3.4). O legado reconhecia o somatório com um regex
 *     ancorado (`^\\sum_\{…\}`) e precisava de um remendo para `\displaystyle`
 *     antes do `\sum`; a AST já tolera os comandos de estilo e acha o nó em
 *     qualquer posição (inclusive dentro de `S = \sum …`), sem regex no corpo;
 *   - a expressão avaliável vem do `mathjs-printer` (`toMathJsExpression`), não
 *     do `toMathJsExpr` legado;
 *   - o `simplifySummationTerms` (limpeza de artefatos: `1k`, `k^{1}`, `+0`)
 *     deixou de existir: ele limpava sujeira que a impressão estruturada não
 *     produz. O valor de cada termo passa a ser "avaliação numérica, senão o
 *     próprio termo substituído" — a mesma saída nos casos em que a avaliação
 *     funciona, sem a maquinaria de regex;
 *   - `formatFraction`/`formatNumLatex` vêm de `shared/format` (dono único).
 *
 * O que foi preservado de propósito (contrato do overlay, coberto por teste):
 * o texto de `terms`/`termDetails[].expr` com `\cdot` na substituição do índice
 * (`2k` → `2\cdot 1`), a fórmula fechada de alguns somatórios com limite
 * simbólico, o total de série geométrica infinita, o caso de Basel (`\pi^2/6`) e
 * o alinhamento `\begin{aligned}` de `overlayLatex`.
 */
import type { BinaryOp, Identifier, MathNode, NumberLiteral, Summation } from '../parse/ast'
import { unwrapGroup, walk } from '../parse/ast'
import { printLatex } from '../parse/latex-printer'
import { toMathJsExpression } from '../parse/mathjs-printer'
import { tryParseLatexToAst } from '../parse/parser'
import { requireMath } from '../math-engine/runtime.js'
import { formatNumLatex } from '../shared/format'

export interface SummationTermDetail {
  index: number
  expr: string
  value: string
}

export interface SummationExample {
  expandable: boolean
  reason: string
  operator?: 'sum'
  indexVar?: string
  lower?: number
  upper?: string
  isFinite?: boolean
  totalTerms?: number
  terms?: string[]
  termDetails?: SummationTermDetail[]
  originalSum?: string
  expanded?: string
  simplifiedExpanded?: string
  isSymbolic?: boolean
  total?: string | null
  overlayLatex?: string
}

interface CompiledExpression {
  evaluate: (scope: Record<string, number>) => unknown
}

/** Quantos termos a expansão mostra antes do `\cdots`. */
const MAX_VISIBLE_TERMS = 4

/** Teto de termos somados (evita travar a UI com `\sum_{k=1}^{10000}`). */
const MAX_TOTAL_TERMS = 500

function notExpandable(reason: string): SummationExample {
  return { expandable: false, reason }
}

/** O primeiro `\sum` da árvore, em qualquer profundidade. */
function findSummation(ast: MathNode): Summation | null {
  let found: Summation | null = null
  walk(ast, (node) => {
    if (found) return false
    if (node.kind === 'Summation' && node.operator === 'sum') {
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

/**
 * Valor inteiro de um nó, aceitando o SINAL como `UnaryOp`.
 *
 * O parser não funde o sinal no literal: `-2` é `UnaryOp('-')` sobre `2`. Sem
 * isto, `\sum_{k=-2}^{5} k` deixava de ser expandível — regressão medida contra o
 * regex do legado, que lia `-?\d+` no texto cru.
 */
function integerValue(node: MathNode | null): number | null {
  if (!node) return null
  const inner = unwrapGroup(node)
  if (inner.kind === 'UnaryOp') {
    if (inner.op !== '-' && inner.op !== '+') return null
    const magnitude = integerValue(inner.operand)
    if (magnitude === null) return null
    return inner.op === '-' ? -magnitude : magnitude
  }
  if (inner.kind !== 'NumberLiteral') return null
  const value = (inner as NumberLiteral).value
  if (!/^-?\d+$/.test(value)) return null
  return Number(value)
}

/**
 * `\infty` como limite superior — com ou sem barra, com ou sem sinal POSITIVO.
 * O unicode `∞` nem chega aqui: o tokenizer ainda não o conhece (como não conhece
 * `≤`/`π`), então a linha inteira é recusada antes.
 */
function isInfinityLatex(latex: string): boolean {
  return /^\+?\\?infty$/.test(latex.replace(/\s+/g, ''))
}

/** Limite superior `-\infty`: intervalo vazio — não há o que expandir. */
function isNegativeInfinityLatex(latex: string): boolean {
  return /^-\\?infty$/.test(latex.replace(/\s+/g, ''))
}

/**
 * Troca a variável do índice pelo valor dentro do LaTeX já impresso.
 *
 * Não usa `\b` (o `\b` do JS trata `\` como fronteira e casaria dentro de
 * `\kappa`); a fronteira é "não-letra dos dois lados". Quando o símbolo vem
 * depois de dígito/`)`/`}`, entra um `\cdot` para não colar (`2k` → `2\cdot 1`,
 * nunca `21`).
 */
export function replaceStandaloneSymbol(text: string, symbol: string, value: string): string {
  const escaped = symbol.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const re = new RegExp(`(^|[^A-Za-z\\\\])${escaped}(?=[^A-Za-z]|$)`, 'g')
  return text.replace(re, (_, prefix: string) => {
    if (/[0-9){}]$/.test(prefix)) {
      return `${prefix}\\cdot ${value}`
    }
    return `${prefix}${value}`
  })
}

/**
 * Expressão avaliável do corpo, via impressão estruturada + mathjs.
 * Devolve `null` quando o mathjs não dá conta — o chamador cai no termo textual.
 */
function compileBody(body: MathNode): CompiledExpression | null {
  try {
    const math = requireMath() as unknown as {
      parse: (expr: string) => { compile: () => CompiledExpression }
    }
    return math.parse(toMathJsExpression(body)).compile()
  } catch {
    return null
  }
}

function evaluateAt(compiled: CompiledExpression, indexVar: string, value: number): number | null {
  try {
    const result = compiled.evaluate({ [indexVar]: value })
    return typeof result === 'number' && Number.isFinite(result) ? result : null
  } catch {
    return null
  }
}

/**
 * Total de série geométrica infinita, reconhecida pelos três primeiros quocientes.
 * Devolve `null` se não for geométrica convergente.
 */
function geometricTotal(compiled: CompiledExpression, indexVar: string, lower: number): string | null {
  try {
    const t0 = evaluateAt(compiled, indexVar, lower)
    const t1 = evaluateAt(compiled, indexVar, lower + 1)
    const t2 = evaluateAt(compiled, indexVar, lower + 2)
    const t3 = evaluateAt(compiled, indexVar, lower + 3)
    if (t0 === null || t1 === null || t2 === null || t3 === null || t0 === 0) return null
    const r1 = t1 / t0
    const r2 = t2 / t1
    const r3 = t3 / t2
    if (Math.abs(r1 - r2) > 1e-6 || Math.abs(r2 - r3) > 1e-6 || Math.abs(r1) >= 1) return null
    return formatNumLatex(t0 / (1 - r1))
  } catch {
    return null
  }
}

/**
 * Fórmula fechada dos somatórios simbólicos que o overlay conhece.
 * `bodyLatex` chega normalizado (sem espaço, sem `\left`/`\right`).
 */
function solveSymbolicClosedForm(
  bodyLatex: string,
  indexVar: string,
  lower: number,
  upperVar: string,
): string | null {
  const v = indexVar
  const N = upperVar
  const isGaussStart = lower === 1 || lower === 0

  if (bodyLatex === v && isGaussStart) {
    return String.raw`\frac{${N}(${N} + 1)}{2}`
  }
  if ((bodyLatex === `${v}^2` || bodyLatex === `${v}^{2}`) && isGaussStart) {
    return String.raw`\frac{${N}(${N} + 1)(2${N} + 1)}{6}`
  }
  if ((bodyLatex === `${v}^3` || bodyLatex === `${v}^{3}`) && isGaussStart) {
    return String.raw`\left(\frac{${N}(${N} + 1)}{2}\right)^2`
  }
  if (
    (bodyLatex === `(2${v}-1)` || bodyLatex === `2${v}-1` || bodyLatex === `(2\\cdot${v}-1)` || bodyLatex === `2\\cdot${v}-1`) &&
    lower === 1
  ) {
    return String.raw`${N}^2`
  }
  if (bodyLatex === `(2${v}+1)` || bodyLatex === `2${v}+1` || bodyLatex === `(2\\cdot${v}+1)` || bodyLatex === `2\\cdot${v}+1`) {
    if (lower === 0) return String.raw`(${N} + 1)^2`
    if (lower === 1) return String.raw`${N}(${N} + 2)`
  }
  if (bodyLatex === `2^${v}` || bodyLatex === `2^{${v}}`) {
    if (lower === 0) return String.raw`2^{${N} + 1} - 1`
    if (lower === 1) return String.raw`2^{${N} + 1} - 2`
  }
  // Faulhaber p=4: mesma família dos p=1..3 acima, só a fórmula é maior.
  if ((bodyLatex === `${v}^4` || bodyLatex === `${v}^{4}`) && isGaussStart) {
    return String.raw`\frac{${N}(${N} + 1)(2${N} + 1)(3${N}^2 + 3${N} - 1)}{30}`
  }
  // Telescópica \frac{1}{n(n+1)} = \frac{1}{n} - \frac{1}{n+1}: soma até N colapsa
  // em N/(N+1) (o caso infinito, mesmo corpo, mora em `solveInfiniteClosedForm`).
  if (bodyLatex === String.raw`\frac{1}{${v}\cdot(${v}+1)}` && lower === 1) {
    return String.raw`\frac{${N}}{${N} + 1}`
  }
  // Binômio de Newton: \sum_{k=0}^{n}\binom{n}{k} = 2^n. `\binom` chega impresso
  // como `\operatorname{combinations}(N, k)` (nome do FunctionCall na AST).
  if (bodyLatex === `\\operatorname{combinations}(${N},${v})` && lower === 0) {
    return String.raw`2^{${N}}`
  }
  return null
}

/** ζ(p) fechado em π — só os expoentes pares que têm forma conhecida (ímpares não têm). */
const ZETA_EVEN_CLOSED_FORM: Record<number, string> = {
  2: String.raw`\frac{\pi^2}{6}`,
  4: String.raw`\frac{\pi^4}{90}`,
  6: String.raw`\frac{\pi^6}{945}`,
  8: String.raw`\frac{\pi^8}{9450}`,
}

function escapeRegExpSource(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * Somas infinitas famosas com forma fechada conhecida, reconhecidas pelo
 * `bodyLatex` normalizado (igual a `solveSymbolicClosedForm`). Só entram aqui
 * séries com UM símbolo livre (o índice) — o mesmo limite da fórmula
 * simbólica acima.
 */
function solveInfiniteClosedForm(bodyLatex: string, indexVar: string, lower: number): string | null {
  const v = escapeRegExpSource(indexVar)

  if (lower === 1) {
    const zetaMatch = bodyLatex.match(new RegExp(`^\\\\frac\\{1\\}\\{${v}\\^\\{?(\\d+)\\}?\\}$`))
    if (zetaMatch) {
      const power = Number(zetaMatch[1])
      const closedForm = ZETA_EVEN_CLOSED_FORM[power]
      if (closedForm) return closedForm
    }

    // Telescópica \frac{1}{n(n+1)}: colapsa para 1 (limite de N/(N+1) quando N→∞).
    if (bodyLatex === String.raw`\frac{1}{${indexVar}\cdot(${indexVar}+1)}`) {
      return '1'
    }

    // Série harmônica alternada: \sum (-1)^{n+1}/n = ln 2.
    if (new RegExp(`^\\\\frac\\{\\(-1\\)\\^\\{?${v}\\+1\\}?\\}\\{${v}\\}$`).test(bodyLatex)) {
      return String.raw`\ln 2`
    }
  }

  // Gregory–Leibniz: \sum_{n=0}^{\infty} (-1)^n/(2n+1) = π/4.
  if (lower === 0 && new RegExp(`^\\\\frac\\{\\(-1\\)\\^${v}\\}\\{2\\\\cdot${v}\\+1\\}$`).test(bodyLatex)) {
    return String.raw`\frac{\pi}{4}`
  }

  return null
}

/** `true` quando `target` está na subárvore de `node` (identidade). */
function containsNode(node: MathNode, target: MathNode): boolean {
  let found = false
  walk(node, (child) => {
    if (found) return false
    if (child === target) {
      found = true
      return false
    }
    return undefined
  })
  return found
}

/**
 * O lado da equação que NÃO tem o somatório (é ele que encabeça o
 * `\begin{aligned}`), ou `null` quando não há `=`.
 *
 * No AST a relação é um `BinaryOp` de op `=` (não existe nó `Equation`),
 * e o `=` mais externo que contém o somatório é o que interessa — por isso a
 * busca é em pré-ordem, não a raiz crua.
 */
function otherEquationSide(ast: MathNode, summation: Summation): string | null {
  let equation: BinaryOp | null = null
  walk(ast, (node) => {
    if (equation) return false
    if (
      node.kind === 'BinaryOp' &&
      node.op === '=' &&
      (containsNode(node.left, summation) || containsNode(node.right, summation))
    ) {
      equation = node
      return false
    }
    return undefined
  })
  if (!equation) return null

  const leftHasSum = containsNode((equation as BinaryOp).left, summation)
  return printLatex(leftHasSum ? (equation as BinaryOp).right : (equation as BinaryOp).left)
}

/**
 * Expande `\sum` com limites numéricos, simbólicos ou infinitos.
 *
 * Devolve `{ expandable: false, reason }` quando a entrada não é um somatório
 * expansível — o detector usa isso para não oferecer o overlay.
 */
export function buildSummationExample(latex: string): SummationExample {
  const ast = tryParseLatexToAst(String(latex || ''))
  if (!ast) return notExpandable('nao_reconhecido')

  const summation = findSummation(ast)
  if (!summation) return notExpandable('sem_somatorio')

  const indexVar = identifierName(summation.index)
  if (!indexVar) return notExpandable('somatorio_sem_indice')

  const lower = integerValue(summation.lower)
  if (lower === null) return notExpandable('indice_inicial_nao_numerico')

  if (!summation.upper) return notExpandable('somatorio_sem_limite')
  const upperNode = unwrapGroup(summation.upper)
  const upperRaw = upperNode.kind === 'NumberLiteral' ? (upperNode as NumberLiteral).value : printLatex(summation.upper)
  if (isNegativeInfinityLatex(upperRaw)) return notExpandable('limite_superior_invalido')
  const isInfinite = isInfinityLatex(upperRaw)
  const upper = isInfinite ? null : integerValue(summation.upper)
  const hasNumericUpper = upper !== null
  const totalTerms = hasNumericUpper ? Math.max(0, upper - lower + 1) : 5
  const visibleCount = Math.min(MAX_VISIBLE_TERMS, totalTerms)
  if (visibleCount <= 0) return notExpandable('somatorio_vazio')

  const bodyLatex = printLatex(summation.body)
  const compiled = compileBody(summation.body)

  const terms: string[] = []
  const termDetails: SummationTermDetail[] = []
  const visibleValues: string[] = []
  for (let offset = 0; offset < visibleCount; offset += 1) {
    const k = lower + offset
    const substituted = replaceStandaloneSymbol(bodyLatex, indexVar, String(k))
    const value = compiled ? evaluateAt(compiled, indexVar, k) : null
    terms.push(substituted)
    visibleValues.push(value === null ? substituted : formatNumLatex(value))
    termDetails.push({
      index: k,
      expr: substituted,
      value: value === null ? substituted : formatNumLatex(value),
    })
  }

  let total: string | null = null
  let isSymbolic = false
  if (hasNumericUpper && compiled && totalTerms <= MAX_TOTAL_TERMS) {
    let sum = 0
    let ok = true
    for (let k = lower; k <= (upper as number); k += 1) {
      const value = evaluateAt(compiled, indexVar, k)
      if (value === null) {
        ok = false
        break
      }
      sum += value
    }
    if (ok) total = formatNumLatex(sum)
  } else if (isInfinite && compiled) {
    total = geometricTotal(compiled, indexVar, lower)
    if (total === null) {
      total = solveInfiniteClosedForm(
        bodyLatex.replace(/\s+/g, '').replace(/\\left|\\right/g, ''),
        indexVar,
        lower,
      )
    }
  } else if (!hasNumericUpper && upperRaw) {
    const closedForm = solveSymbolicClosedForm(
      bodyLatex.replace(/\s+/g, '').replace(/\\left|\\right/g, ''),
      indexVar,
      lower,
      upperRaw,
    )
    if (closedForm) {
      total = closedForm
      isSymbolic = true
    }
  }

  let expandedSuffix = ''
  if (!hasNumericUpper) {
    expandedSuffix = isInfinite
      ? ' + \\cdots'
      : ` + \\cdots + ${replaceStandaloneSymbol(bodyLatex, indexVar, upperRaw)}`
  } else if (totalTerms > visibleCount) {
    expandedSuffix = ' + \\cdots'
  }

  const expanded = `${terms.join(' + ')}${expandedSuffix}`
  const simplifiedExpanded = `${visibleValues.join(' + ')}${expandedSuffix}`
  const otherSide = otherEquationSide(ast, summation)

  let overlayLatex = expanded
  if (otherSide !== null) {
    overlayLatex =
      expanded === simplifiedExpanded
        ? `${otherSide}=${expanded}`
        : `\\begin{aligned} ${otherSide} &= ${expanded} \\\\ &= ${simplifiedExpanded} \\end{aligned}`
  } else if (expanded !== simplifiedExpanded) {
    overlayLatex = `\\begin{aligned} & ${expanded} \\\\ &= ${simplifiedExpanded} \\end{aligned}`
  }

  return {
    expandable: true,
    reason: 'sucesso',
    operator: 'sum',
    indexVar,
    lower,
    upper: upperRaw,
    isFinite: hasNumericUpper,
    totalTerms,
    terms,
    termDetails,
    originalSum: printLatex(summation),
    expanded,
    simplifiedExpanded,
    isSymbolic,
    total,
    overlayLatex,
  }
}
