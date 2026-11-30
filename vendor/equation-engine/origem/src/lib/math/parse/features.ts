/**
 * features.ts — características estruturais da AST (F3.2).
 *
 * É o primeiro consumidor da AST além do printer. A vantagem sobre as
 * heurísticas de regex é que a árvore conhece LIGAÇÃO de variáveis:
 *
 *   - `\int_0^n x^2\,dx` → `x` é ligado pela integral; a única variável LIVRE
 *     é `n`;
 *   - `\sum_{k=1}^{n} k^2` → `k` é o índice (ligado); livre é `n`;
 *   - `\lim_{x \to 0} \frac{\sin x}{x}` → `x` é ligado; nenhuma variável livre.
 *
 * Nenhuma regex consegue responder isso sem reimplementar a estrutura. Este
 * módulo é ADITIVO: não troca nenhum detector existente, apenas dá aos futuros
 * detectores a informação que eles hoje tentam adivinhar.
 */
import { type BinaryOperator, type MathNode, childrenOf, unwrapGroup } from './ast'
import { parseLatexToAst } from './parser'

/** Nomes que o mathjs trata como constante, não como variável. */
const CONSTANT_NAMES = new Set(['pi', 'PI', 'infinity', 'Infinity', 'e', 'E'])

const RELATIONS = new Set<BinaryOperator>(['=', '!=', '<', '<=', '>', '>='])

const EMPTY_BOUND: ReadonlySet<string> = new Set()

export interface DerivativeFeature {
  order: number
  /**
   * Função derivada (`y` em `dy/dt`); null quando o argumento não é um símbolo
   * simples. É o que diz QUAL é a incógnita da EDO — antes o detector tirava
   * isso de regex sobre o texto já convertido.
   */
  argument: string | null
  /** Variável independente; null na notação de linha (`y''`). */
  variable: string | null
  /** `true` para derivada parcial (`\partial`). */
  partial: boolean
}

export interface EquationStructures {
  fraction: boolean
  sqrt: boolean
  absolute: boolean
  integral: boolean
  summation: boolean
  product: boolean
  limit: boolean
  matrix: boolean
  cases: boolean
  functionCall: boolean
}

export interface EquationFeatures {
  /** Relação de topo (`=` em `y = x^2`); null quando é só uma expressão. */
  relation: BinaryOperator | null
  left: MathNode | null
  right: MathNode | null
  /** Itens da sequência de topo (paramétricas); vazio quando não há. */
  items: MathNode[]
  isSequence: boolean
  /** Variáveis LIVRES, ordenadas (exclui ligadas e constantes). */
  variables: string[]
  derivatives: DerivativeFeature[]
  structures: EquationStructures
}

/**
 * Coleta variáveis livres. `bound` carrega os nomes ligados pelo escopo em
 * volta (variável de integração, índice do somatório, variável do limite).
 */
function collectVariables(
  node: MathNode,
  out: Set<string>,
  bound: ReadonlySet<string> = EMPTY_BOUND,
): void {
  switch (node.kind) {
    case 'Identifier':
      if (!CONSTANT_NAMES.has(node.name) && !bound.has(node.name)) out.add(node.name)
      return

    // `y_1`: a variável é `y`; o índice não é variável livre.
    case 'Subscript':
      collectVariables(node.base, out, bound)
      return

    case 'Derivative':
      collectVariables(node.argument, out, bound)
      if (node.variable) collectVariables(node.variable, out, bound)
      return

    case 'Integral': {
      const inner = withBound(bound, node.variable)
      collectVariables(node.integrand, out, inner)
      if (node.lower) collectVariables(node.lower, out, bound)
      if (node.upper) collectVariables(node.upper, out, bound)
      return
    }

    case 'Summation': {
      const inner = withBound(bound, node.index)
      collectVariables(node.body, out, inner)
      if (node.upper) collectVariables(node.upper, out, bound)
      return
    }

    case 'Limit': {
      const inner = withBound(bound, node.variable)
      collectVariables(node.body, out, inner)
      collectVariables(node.target, out, bound)
      return
    }

    case 'Matrix':
    case 'Cases':
      for (const row of node.rows) {
        for (const cell of row) collectVariables(cell, out, bound)
      }
      return

    default:
      for (const child of childrenOf(node)) collectVariables(child, out, bound)
  }
}

/** Estende o conjunto de ligados quando o nó é um identificador. */
function withBound(bound: ReadonlySet<string>, node: MathNode | null): ReadonlySet<string> {
  if (!node || node.kind !== 'Identifier') return bound
  const next = new Set(bound)
  next.add(node.name)
  return next
}

function collectDerivatives(node: MathNode, out: DerivativeFeature[]): void {
  if (node.kind === 'Derivative') {
    // `\dot{y}` chega com o argumento embrulhado em `Group` (as chaves do
    // acento) e `\frac{dy}{dt}` com identificador direto: a incógnita é a mesma,
    // então o grupo é desembrulhado antes de ler o nome.
    const argument = unwrapGroup(node.argument)
    const variable = node.variable ? unwrapGroup(node.variable) : null
    out.push({
      order: node.order,
      argument: argument.kind === 'Identifier' ? argument.name : null,
      variable: variable && variable.kind === 'Identifier' ? variable.name : null,
      partial: node.partial,
    })
  }
  for (const child of childrenOf(node)) collectDerivatives(child, out)
}

function emptyStructures(): EquationStructures {
  return {
    fraction: false,
    sqrt: false,
    absolute: false,
    integral: false,
    summation: false,
    product: false,
    limit: false,
    matrix: false,
    cases: false,
    functionCall: false,
  }
}

function collectStructures(node: MathNode, structures: EquationStructures): void {
  switch (node.kind) {
    case 'Fraction':
      structures.fraction = true
      break
    case 'Sqrt':
      structures.sqrt = true
      break
    case 'AbsoluteValue':
      structures.absolute = true
      break
    case 'Integral':
      structures.integral = true
      break
    case 'Summation':
      if (node.operator === 'prod') structures.product = true
      else structures.summation = true
      break
    case 'Limit':
      structures.limit = true
      break
    case 'Matrix':
      structures.matrix = true
      break
    case 'Cases':
      structures.cases = true
      break
    case 'FunctionCall':
      structures.functionCall = true
      break
    default:
      break
  }
  for (const child of childrenOf(node)) collectStructures(child, structures)
}

/** Extrai as características estruturais de uma árvore já parseada. */
export function extractFeatures(root: MathNode): EquationFeatures {
  let relation: BinaryOperator | null = null
  let left: MathNode | null = null
  let right: MathNode | null = null

  if (root.kind === 'BinaryOp' && RELATIONS.has(root.op)) {
    relation = root.op
    left = root.left
    right = root.right
  }

  const variables = new Set<string>()
  collectVariables(root, variables)

  const derivatives: DerivativeFeature[] = []
  collectDerivatives(root, derivatives)

  const structures = emptyStructures()
  collectStructures(root, structures)

  return {
    relation,
    left,
    right,
    items: root.kind === 'Sequence' ? [...root.items] : [],
    isSequence: root.kind === 'Sequence',
    variables: [...variables].sort(),
    derivatives,
    structures,
  }
}

/**
 * Extrai features direto do LaTeX. Devolve `null` quando o parser recusa a
 * entrada — o chamador decide se cai no caminho legado.
 */
export function featuresFromLatex(latex: string): EquationFeatures | null {
  try {
    return extractFeatures(parseLatexToAst(latex))
  } catch {
    return null
  }
}

/**
 * Variáveis LIVRES de um nó, com a mesma regra de ligação de `extractFeatures`
 * (integral, somatório e limite ligam a própria variável).
 */
export function freeVariables(node: MathNode): string[] {
  const out = new Set<string>()
  collectVariables(node, out)
  return [...out].sort()
}
