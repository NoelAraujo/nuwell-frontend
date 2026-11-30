/**
 * ast.ts — a árvore sintática (AST) do parser estruturado de equações (F2.2).
 *
 * Diferença central em relação ao pipeline de regex: aqui a estrutura da
 * equação fica EXPLÍCITA. `\frac{a}{b}` não é uma string transformada, é um nó
 * `Fraction` com numerador e denominador; cada nó guarda o `span` no LaTeX de
 * origem. Os consumidores (impressão mathjs, detecção de features, validação)
 * passam a caminhar a árvore em vez de redescobrir estrutura com regex.
 *
 * Convenções:
 *   - `span` é sempre `[start, end)` no LaTeX de entrada;
 *   - nós compostos têm span da união dos filhos;
 *   - `Identifier.source` distingue letra (`x`) de comando (`\alpha`).
 */
import type { Span } from './errors'

export type BinaryOperator =
  | '+'
  | '-'
  | '*'
  | '/'
  | '='
  | '!='
  | '<'
  | '<='
  | '>'
  | '>='
  /** Relação de PERTENCIMENTO (`t \in \mathbb{R}`, `x \in [0,1]`). */
  | 'in'
  /** `±`/`∓`: DUAS expressões de uma vez — o mathjs não tem o operador. */
  | 'pm'
  | 'mp'

export interface NumberLiteral {
  kind: 'NumberLiteral'
  /** Texto cru do número (ex.: `3.14`). */
  value: string
  span: Span
}

export interface Identifier {
  kind: 'Identifier'
  /** Nome normalizado (ex.: `x`, `alpha`, `pi`). */
  name: string
  /** `letter` para `x`; `command` para `\alpha`. */
  source: 'letter' | 'command'
  span: Span
}

export interface UnaryOp {
  kind: 'UnaryOp'
  /** `±`/`∓` aparecem no INÍCIO do lado direito (`z = \pm\sqrt{…}`). */
  op: '+' | '-' | 'pm' | 'mp'
  operand: MathNode
  span: Span
}

export interface BinaryOp {
  kind: 'BinaryOp'
  op: BinaryOperator
  left: MathNode
  right: MathNode
  span: Span
}

/** Agrupamento `{...}` (invisível) ou `(...)`/`[...]` (delimitadores). */
export interface Group {
  kind: 'Group'
  expression: MathNode
  /** Delimitador de abertura no LaTeX (`(`, `[`, `{`, `|`, `\left(`…) ou null. */
  open: string | null
  close: string | null
  span: Span
}

export interface FunctionCall {
  kind: 'FunctionCall'
  /** Nome normalizado sem barra (ex.: `sin`, `ln`, `sqrt`). */
  name: string
  argument: MathNode
  span: Span
}

export interface Fraction {
  kind: 'Fraction'
  numerator: MathNode
  denominator: MathNode
  span: Span
}

export interface Sqrt {
  kind: 'Sqrt'
  /** Índice opcional (`\sqrt[3]{x}` → NumberLiteral '3'). */
  degree: MathNode | null
  body: MathNode
  span: Span
}

export interface Power {
  kind: 'Power'
  base: MathNode
  exponent: MathNode
  span: Span
}

export interface Subscript {
  kind: 'Subscript'
  base: MathNode
  sub: MathNode
  span: Span
}

export interface AbsoluteValue {
  kind: 'AbsoluteValue'
  body: MathNode
  span: Span
}

/** Lista separada por vírgulas no MESMO nível (ex.: `x(t)=..., y(t)=...`). */
export interface Sequence {
  kind: 'Sequence'
  items: MathNode[]
  span: Span
}

/** `\int_0^1 f(x)\,dx` — integranda, variável e limites (opcionais). */
export interface Integral {
  kind: 'Integral'
  integrand: MathNode
  /** Variável de integração (`x` em `dx`); null quando `dx` está ausente. */
  variable: MathNode | null
  lower: MathNode | null
  upper: MathNode | null
  span: Span
}

/** `\sum_{k=1}^{n}` / `\prod_{k=1}^{n}` — corpo, índice e limites. */
export interface Summation {
  kind: 'Summation'
  operator: 'sum' | 'prod'
  body: MathNode
  /** Índice declarado (`k` em `k=1`); null quando só há limites. */
  index: MathNode | null
  lower: MathNode | null
  upper: MathNode | null
  span: Span
}

/** `\lim_{x \to 0} f(x)` — corpo, variável e valor alvo. */
export interface Limit {
  kind: 'Limit'
  body: MathNode
  variable: MathNode
  target: MathNode
  /**
   * Lado do limite (`\lim_{x \to 0^+}` → `'right'`); null no limite bilateral.
   * É informação, não ruído: sem este campo o parser RECUSAVA todo limite
   * lateral, que é forma comum em cálculo.
   */
  side: 'left' | 'right' | null
  span: Span
}

/** `\begin{matrix|pmatrix|bmatrix|vmatrix}…` — linhas e colunas de nós. */
export interface Matrix {
  kind: 'Matrix'
  /** Nome do ambiente LaTeX (`matrix`, `pmatrix`, …). */
  environment: string
  rows: MathNode[][]
  span: Span
}

/** `\begin{cases}…` / `\begin{aligned}…` — linhas com uma ou mais células. */
export interface Cases {
  kind: 'Cases'
  environment: string
  rows: MathNode[][]
  span: Span
}

/**
 * Derivada — cobre a notação de linha (`y'`, `y''`) e a de Leibniz
 * (`\frac{dy}{dt}`). Na notação de linha a variável independente é implícita
 * (`variable` é null); nas duas o `order` é explícito.
 */
export interface Derivative {
  kind: 'Derivative'
  /** Ordem da derivada (1 para `y'`, 2 para `y''`). */
  order: number
  /** Função derivada (`y` em `y'`). */
  argument: MathNode
  /** Variável independente (`t` em `dy/dt`); null na notação de linha. */
  variable: MathNode | null
  /** `true` para derivada parcial (`\partial`); `false` para ordinária. */
  partial: boolean
  span: Span
}

export type MathNode =
  | NumberLiteral
  | Identifier
  | UnaryOp
  | BinaryOp
  | Group
  | FunctionCall
  | Fraction
  | Sqrt
  | Power
  | Subscript
  | AbsoluteValue
  | Sequence
  | Integral
  | Summation
  | Limit
  | Matrix
  | Cases
  | Derivative

/** Filhos diretos de um nó, na ordem em que aparecem. */
export function childrenOf(node: MathNode): MathNode[] {
  switch (node.kind) {
    case 'UnaryOp':
      return [node.operand]
    case 'BinaryOp':
      return [node.left, node.right]
    case 'Group':
      return [node.expression]
    case 'FunctionCall':
      return [node.argument]
    case 'Fraction':
      return [node.numerator, node.denominator]
    case 'Sqrt':
      return node.degree ? [node.degree, node.body] : [node.body]
    case 'Power':
      return [node.base, node.exponent]
    case 'Subscript':
      return [node.base, node.sub]
    case 'AbsoluteValue':
      return [node.body]
    case 'Sequence':
      return [...node.items]
    case 'Integral':
      return [
        node.integrand,
        ...(node.variable ? [node.variable] : []),
        ...(node.lower ? [node.lower] : []),
        ...(node.upper ? [node.upper] : []),
      ]
    case 'Summation':
      return [
        node.body,
        ...(node.index ? [node.index] : []),
        ...(node.lower ? [node.lower] : []),
        ...(node.upper ? [node.upper] : []),
      ]
    case 'Limit':
      return [node.body, node.variable, node.target]
    case 'Matrix':
    case 'Cases':
      return node.rows.flat()
    case 'Derivative':
      return node.variable ? [node.argument, node.variable] : [node.argument]
    case 'NumberLiteral':
    case 'Identifier':
      return []
  }
}

/**
 * Percorre a árvore em pré-ordem. `visit` pode parar a travessia retornando
 * `false` (útil para buscas: "existe um nó Fraction nesta equação?").
 */
export function walk(
  node: MathNode,
  visit: (current: MathNode) => void | boolean,
): void {
  if (visit(node) === false) return
  for (const child of childrenOf(node)) walk(child, visit)
}

/** Junta os spans de dois nós (usado pelos nós compostos). */
export function spanBetween(first: Span, last: Span): Span {
  return { start: first.start, end: last.end }
}

/** Remove camadas de `Group` (parênteses/chaves) até chegar ao nó interno. */
export function unwrapGroup(node: MathNode): MathNode {
  return node.kind === 'Group' ? unwrapGroup(node.expression) : node
}
