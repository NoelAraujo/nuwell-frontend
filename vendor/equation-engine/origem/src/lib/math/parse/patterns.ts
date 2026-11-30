/**
 * patterns.ts — reconhecimento de padrões estruturais na AST (F3.2b).
 *
 * Primeiro padrão extraído da árvore: a EQUAÇÃO DO CALOR (`u_t = α·u_xx`), em
 * qualquer das notações:
 *   - `\frac{\partial u}{\partial t} = \alpha \frac{\partial^2 u}{\partial x^2}`
 *   - `u_t = \alpha u_{xx}`
 *
 * O detector legado só entendia a forma curta com `*` explícito (regex
 * `^(\w+)_t = ...` sobre a string normalizada). Com a AST, a estrutura está
 * explícita — derivada parcial de ordem 1 no tempo, de ordem 2 no espaço, mesma
 * incógnita — e a multiplicação implícita já foi resolvida pelo parser.
 *
 * Política de coeficiente (para não gerar plot instável):
 *   - número → constante com aquele valor;
 *   - símbolo simples (`\alpha`) → constante 1 na visualização (o solver não
 *     avalia símbolos) e o símbolo fica preservado em `alphaExpr` para o rótulo;
 *   - expressão simbólica composta → NÃO reconhece (mantém o comportamento
 *     anterior, que é recusar).
 */
import { type BinaryOp, type MathNode, unwrapGroup } from './ast'
import type { Span } from './errors'
import { freeVariables } from './features'
import { toMathJsExpression } from './mathjs-printer'
import { parseLatexToAst } from './parser'

export interface HeatEquationCandidate {
  type: 'pde_heat'
  /**
   * A equação inteira como AST (o `BinaryOp` de `=`).
   *
   * O título do overlay imprime ESTE nó em vez de remontar
   * `\frac{\partial u}{\partial t} = …` à mão — era assim que o cabeçalho
   * fixava `t`/`x` e mentia se a equação usasse outras variáveis.
   */
  node: MathNode
  /** Incógnita (u). */
  depVar: string
  /** Coeficiente de difusão como expressão mathjs (para exibição). */
  alphaExpr: string
  /** `true` quando o solver pode tratar o coeficiente como número. */
  isAlphaConstant: boolean
  /** Valor do coeficiente quando constante; null quando não há número. */
  alphaNum: number | null
  _desc: string
}

interface PartialDerivativeShape {
  order: number
  argument: string
  variable: string
}

/** Lê um nó `Derivative` PARCIAL com incógnita e variável nomeadas. */
function partialDerivativeShape(node: MathNode): PartialDerivativeShape | null {
  const inner = unwrapGroup(node)
  if (inner.kind !== 'Derivative' || !inner.partial) return null
  if (inner.argument.kind !== 'Identifier') return null
  if (!inner.variable || inner.variable.kind !== 'Identifier') return null
  return {
    order: inner.order,
    argument: inner.argument.name,
    variable: inner.variable.name,
  }
}

/** `u_xx` ou `α·u_xx` → derivada + coeficiente (null quando é só a derivada). */
function splitCoefficient(node: MathNode): {
  coefficient: MathNode | null
  derivative: PartialDerivativeShape
} | null {
  const direct = partialDerivativeShape(node)
  if (direct) return { coefficient: null, derivative: direct }

  const inner = unwrapGroup(node)
  if (inner.kind !== 'BinaryOp' || inner.op !== '*') return null

  const left = partialDerivativeShape(inner.left)
  if (left) return { coefficient: inner.right, derivative: left }

  const right = partialDerivativeShape(inner.right)
  if (right) return { coefficient: inner.left, derivative: right }

  return null
}

/** Reconhece `u_t = α·u_xx` na AST. */
export function detectHeatEquation(ast: MathNode): HeatEquationCandidate | null {
  const root = unwrapGroup(ast)
  if (root.kind !== 'BinaryOp' || root.op !== '=') return null

  const left = partialDerivativeShape(root.left)
  if (!left || left.order !== 1) return null

  const right = splitCoefficient(root.right)
  if (!right || right.derivative.order !== 2) return null
  if (right.derivative.argument !== left.argument) return null
  if (right.derivative.variable === left.variable) return null

  const coefficient = right.coefficient
  if (!coefficient) {
    return {
      type: 'pde_heat',
      node: root,
      depVar: left.argument,
      alphaExpr: '1',
      isAlphaConstant: true,
      alphaNum: 1,
      _desc: 'EDP — Difusao / Calor',
    }
  }

  const coefficientInner = unwrapGroup(coefficient)

  if (coefficientInner.kind === 'NumberLiteral') {
    const value = Number(coefficientInner.value)
    if (!Number.isFinite(value) || value <= 0) return null
    return {
      type: 'pde_heat',
      node: root,
      depVar: left.argument,
      alphaExpr: coefficientInner.value,
      isAlphaConstant: true,
      alphaNum: value,
      _desc: 'EDP — Difusao / Calor',
    }
  }

  // Símbolo simples: o solver não avalia símbolos, então a visualização usa 1
  // (difusão simples) e o rótulo preserva o símbolo escrito pelo professor.
  if (coefficientInner.kind === 'Identifier') {
    return {
      type: 'pde_heat',
      node: root,
      depVar: left.argument,
      alphaExpr: toMathJsExpression(coefficientInner),
      isAlphaConstant: true,
      alphaNum: 1,
      _desc: 'EDP — Difusao / Calor',
    }
  }

  return null
}

/** Versão tolerante: `null` quando a entrada não é um EDP do calor. */
export function detectHeatEquationFromLatex(latex: string): HeatEquationCandidate | null {
  try {
    return detectHeatEquation(parseLatexToAst(latex))
  } catch {
    return null
  }
}

// ── Reta no espaço em forma vetorial ─────────────────────────────────────────

export interface ParametricVectorLineCandidate {
  type: 'parametric_3d'
  exprX: string
  exprY: string
  exprZ: string
  indepVar: string
  domain: [number, number]
  _desc: string
}

/** Grupo `(a, b, c)` com TODOS os itens numéricos; senão null. */
function numericTuple(node: MathNode): number[] | null {
  const inner = unwrapGroup(node)
  if (inner.kind !== 'Sequence') return null

  const values: number[] = []
  for (const item of inner.items) {
    // `-1` na tupla vem como `UnaryOp('-')` sobre o literal (o parser não funde
    // sinal em número), então o item assinado é avaliado aqui.
    const value = unwrapGroup(item)
    let parsed: number | null = null
    if (value.kind === 'NumberLiteral') {
      parsed = Number(value.value)
    } else if (value.kind === 'UnaryOp' && (value.op === '-' || value.op === '+')) {
      const operand = unwrapGroup(value.operand)
      if (operand.kind === 'NumberLiteral') {
        parsed = Number(operand.value) * (value.op === '-' ? -1 : 1)
      }
    }
    if (parsed === null || !Number.isFinite(parsed)) return null
    values.push(parsed)
  }
  return values.length > 0 ? values : null
}

/** `t*(a,b,c)` ou `(a,b,c)*t` → valores e nome do parâmetro. */
function scaledDirection(node: MathNode): { values: number[]; parameter: string } | null {
  const inner = unwrapGroup(node)
  if (inner.kind !== 'BinaryOp' || inner.op !== '*') return null

  const left = unwrapGroup(inner.left)
  const right = unwrapGroup(inner.right)

  if (left.kind === 'Identifier') {
    const values = numericTuple(inner.right)
    return values ? { values, parameter: left.name } : null
  }
  if (right.kind === 'Identifier') {
    const values = numericTuple(inner.left)
    return values ? { values, parameter: right.name } : null
  }
  return null
}

/**
 * Reconhece `r(t) = (x0,y0,z0) + t(a,b,c)` (e a variante `-`, e a ordem trocada
 * `(a,b,c)*t`) NA AST.
 *
 * A forma é a mesma que `solvers/parametric-line-solver.js` reconhece por regex
 * sobre o texto legado; aqui ela vem da estrutura, o que libera o detector de
 * depender daquele texto (caminho do F4.5). O candidato sai no MESMO formato
 * (`exprX/exprY/exprZ` em mathjs, `domain` fixo como no legado).
 */
export function detectParametricVectorLine(ast: MathNode): ParametricVectorLineCandidate | null {
  const root = unwrapGroup(ast)

  // A linha pode trazer CLÁUSULAS depois da equação (`…, t \in \mathbb{R}`);
  // o parser as devolve como `Sequence` e a relação `=` é um dos itens.
  const relations = root.kind === 'Sequence' ? root.items.map(unwrapGroup) : [root]
  const relation = relations.find(
    (item): item is BinaryOp => item.kind === 'BinaryOp' && item.op === '=',
  )
  if (!relation) return null

  const rhs = unwrapGroup(relation.right)
  if (rhs.kind !== 'BinaryOp' || (rhs.op !== '+' && rhs.op !== '-')) return null

  const point = numericTuple(rhs.left)
  if (!point || point.length !== 3) return null

  const direction = scaledDirection(rhs.right)
  if (!direction || direction.values.length !== 3) return null

  const sign = rhs.op === '-' ? -1 : 1
  const component = (index: number) => `${point[index]} + (${sign * direction.values[index]}) * ${direction.parameter}`

  return {
    type: 'parametric_3d',
    exprX: component(0),
    exprY: component(1),
    exprZ: component(2),
    indepVar: direction.parameter,
    domain: [-10, 10],
    _desc: 'Reta no Espaço (Paramétrica 3D)',
  }
}

/** Versão tolerante: null quando a entrada não é (ou o parser não lê) a forma. */
export function detectParametricVectorLineFromLatex(latex: string): ParametricVectorLineCandidate | null {
  try {
    return detectParametricVectorLine(parseLatexToAst(String(latex || '')))
  } catch {
    return null
  }
}

// ── Superfície paramétrica 3D ────────────────────────────────────────────────

/**
 * Faixa de uma variável como EXPRESSÃO (mathjs), ainda não avaliada.
 *
 * O núcleo do parser não conhece o mathjs (camada pura: só lexer/parser/AST e
 * impressão), então o detector entrega os limites como TEXTO e quem tem a
 * instância do mathjs (`equation-classifier`) avalia — ver
 * `resolveParametricSurfaceBounds`.
 */
export interface ParametricSurfaceBound {
  variable: string
  lowerExpr: string
  upperExpr: string
}

/** Um lado de intervalo lido da linha, antes de virar faixa fechada. */
interface BoundSide {
  variable: string
  lower?: string
  upper?: string
  span: Span
}

export interface ParametricSurfaceCandidate {
  type: 'parametric_surface_3d'
  exprX: string
  exprY: string
  exprZ: string
  vars: [string, string]
  domainBounds: ParametricSurfaceBound[]
  _desc: string
}

/** `true` quando o nó é o nome de UMA variável. */
function identifierName(node: MathNode): string | null {
  const inner = unwrapGroup(node)
  return inner.kind === 'Identifier' ? inner.name : null
}

/**
 * Lê uma restrição de intervalo da forma `min <= var`, `var <= max` ou
 * `min <= var <= max` (a forma encadeada chega ANINHADA à esquerda:
 * `<= (<= min var) max`).
 *
 * `<` e `<=` valem o mesmo: é o que o caminho legado faz e o domínio é um par
 * `[min, max]` sem noção de extremo aberto.
 */
function readComparisonBound(node: MathNode): BoundSide | null {
  const inner = unwrapGroup(node)
  if (inner.kind !== 'BinaryOp' || (inner.op !== '<=' && inner.op !== '<')) return null
  const span = inner.span

  // Forma encadeada: `0 <= u <= 2\pi`.
  const chained = unwrapGroup(inner.left)
  if (chained.kind === 'BinaryOp' && (chained.op === '<=' || chained.op === '<')) {
    const variable = identifierName(chained.right)
    if (!variable) return null
    return {
      variable,
      lower: toMathJsExpression(chained.left),
      upper: toMathJsExpression(inner.right),
      span,
    }
  }

  const rightName = identifierName(inner.right)
  if (rightName) {
    return { variable: rightName, lower: toMathJsExpression(inner.left), span }
  }

  const leftName = identifierName(inner.left)
  if (leftName) {
    return { variable: leftName, upper: toMathJsExpression(inner.right), span }
  }

  return null
}

/**
 * Faixa de UMA variável declarada com operador de comparação, já no formato que
 * os consumidores usam, mais os SPANS dos trechos que a declararam (para quem
 * precisa REMOVER a cláusula do texto, como o `domain-parser`).
 */
export interface ComparisonDomain {
  variable: string
  lowerExpr: string
  upperExpr: string
  spans: Span[]
}

/**
 * Faixas declaradas por comparação entre os itens dados — a MESMA leitura serve
 * à superfície paramétrica (`0 <= u,v <= 2\pi` na linha da equação) e ao
 * `domain-parser` (`y = x^2, 0 <= x <= 2`), o que evita duas implementações da
 * mesma notação.
 *
 * Duas formas são aceitas:
 *   - encadeada: `0 <= x <= 2`;
 *   - PAREADA: `0 <= u,v <= 2\pi` — o parser separa a vírgula em duas restrições
 *     (`0 <= u` e `v <= 2\pi`), mas as duas valem a MESMA faixa.
 *
 * Só vira faixa o que fica com os DOIS lados: um lado solto (`0 <= x`) não é
 * domínio e a cláusula deve continuar no texto.
 */
export function detectComparisonDomains(items: MathNode[]): ComparisonDomain[] {
  const pieces: BoundSide[] = []
  for (const item of items) {
    const bound = readComparisonBound(item)
    if (bound) pieces.push(bound)
  }

  const bounds = new Map<string, { lower?: string; upper?: string; spans: Span[] }>()
  const addSide = (variable: string, side: { lower?: string; upper?: string; span: Span }) => {
    const existing = bounds.get(variable) ?? { spans: [] }
    bounds.set(variable, {
      lower: side.lower ?? existing.lower,
      upper: side.upper ?? existing.upper,
      spans: [...existing.spans, side.span],
    })
  }

  for (let index = 0; index < pieces.length; index += 1) {
    const piece = pieces[index]
    const next = pieces[index + 1]

    if (
      piece.lower !== undefined && piece.upper === undefined &&
      next !== undefined && next.upper !== undefined && next.lower === undefined &&
      next.variable !== piece.variable
    ) {
      const shared = { lower: piece.lower, upper: next.upper }
      addSide(piece.variable, { ...shared, span: piece.span })
      addSide(next.variable, { ...shared, span: next.span })
      index += 1
      continue
    }

    addSide(piece.variable, piece)
  }

  const domains: ComparisonDomain[] = []
  for (const [variable, bound] of bounds) {
    if (bound.lower === undefined || bound.upper === undefined) continue
    domains.push({ variable, lowerExpr: bound.lower, upperExpr: bound.upper, spans: bound.spans })
  }
  return domains
}

/**
 * Faixas declaradas na PRÓPRIA linha da equação (`y = x^2, 0 <= x <= 2`).
 *
 * O `parseLatex` do legado DESCARTAVA essas cláusulas: o domínio pedido era
 * silenciosamente trocado pelo range automático, e depois da virada a cláusula
 * colada ainda atrapalhava o `z = x^2+y^2, 0 <= x <= 1, 0 <= y <= 2` (que perdia
 * o candidato). Lendo a estrutura, a faixa é respeitada E os spans permitem
 * remover a cláusula do texto antes da conversão.
 */
export function detectInlineDomains(ast: MathNode): ComparisonDomain[] {
  const root = unwrapGroup(ast)
  const items = root.kind === 'Sequence' ? root.items : [root]
  return detectComparisonDomains(items)
}

/** Versão tolerante: `[]` quando a entrada não é (ou o parser não lê) a forma. */
export function detectInlineDomainsFromLatex(latex: string): ComparisonDomain[] {
  try {
    return detectInlineDomains(parseLatexToAst(String(latex || '')))
  } catch {
    return []
  }
}

/**
 * Intervalo declarado com `\in` — `x \in [0, 1]`, `t \in (0, 2\pi]`.
 *
 * Era reconhecido por REGEX sobre o texto normalizado (`var in [`), com a
 * leitura do miolo por contagem de parênteses. Lendo a AST, a variável, os dois
 * limites, os delimitadores e o SPAN da cláusula (para removê-la da linha) vêm
 * todos da estrutura — sem re-descoberta.
 *
 * Os limites saem na notação de CONSUMIDOR (a que o `domain-parser` avalia),
 * então o `\pi` da fonte vira `pi` e o `(0, 2\pi]` mantém o extremo aberto.
 */
export interface IntervalDomain {
  variable: string
  openChar: string
  closeChar: string
  lowerExpr: string
  upperExpr: string
  /** Trecho `var \in [a, b]` inteiro (o `domain-parser` remove isto da linha). */
  span: Span
}

function isIntervalDelimiter(open: string | null, close: string | null): boolean {
  if (open !== '(' && open !== '[') return false
  return close === ')' || close === ']'
}

/**
 * Tira só o agrupamento INVISÍVEL (`{…}`), preservando o grupo COM delimitador —
 * `unwrapGroup` apagaria o próprio `[0, 1]` que este detector precisa inspecionar.
 */
function unwrapInvisibleGroup(node: MathNode): MathNode {
  if (node.kind !== 'Group' || (node.open !== '{' && node.open !== null)) return node
  return unwrapInvisibleGroup(node.expression)
}

/**
 * Nome da variável do intervalo: identificador simples (`x`, `\theta`) ou
 * SUBSCRITO (`x_1`), que a leitura por regex aceitava. `x + y in [0, 1]` (uma
 * soma) e `2x in [..]` NÃO são variável — o nome tem de ser um identificador só.
 */
function intervalVariableName(node: MathNode): string | null {
  const inner = unwrapGroup(node)
  if (inner.kind === 'Identifier') return inner.name
  if (inner.kind !== 'Subscript') return null
  try {
    const printed = toMathJsExpression(inner, 'consumer')
    return /^[a-zA-Z_][a-zA-Z0-9_]*$/.test(printed) ? printed : null
  } catch {
    return null
  }
}

export function detectIntervalDomains(items: MathNode[]): IntervalDomain[] {
  const domains: IntervalDomain[] = []

  for (const item of items) {
    const inner = unwrapGroup(item)
    if (inner.kind !== 'BinaryOp' || inner.op !== 'in') continue

    const variableName = intervalVariableName(inner.left)
    if (!variableName) continue

    const bounds = unwrapInvisibleGroup(inner.right)
    if (bounds.kind !== 'Group' || !isIntervalDelimiter(bounds.open, bounds.close)) continue

    const innerBounds = unwrapGroup(bounds.expression)
    if (innerBounds.kind !== 'Sequence' || innerBounds.items.length !== 2) continue

    domains.push({
      variable: variableName,
      openChar: bounds.open as string,
      closeChar: bounds.close as string,
      lowerExpr: toMathJsExpression(innerBounds.items[0], 'consumer'),
      upperExpr: toMathJsExpression(innerBounds.items[1], 'consumer'),
      span: inner.span,
    })
  }

  return domains
}

/**
 * Trechos de PERTENCIMENTO SEM FAIXA — `t \in \mathbb{R}`, `x \in S`.
 *
 * Não dão limite nenhum, mas precisam SAIR da linha: o printer recusa `\in` como
 * expressão mathjs (`unsupported-node`), então a linha inteira caía no fallback
 * com o comando cru e o validador recusava por "assinatura de função inválida"
 * (`\mathbf{r}(t)=…, t \in \mathbb{R}` era uma reta 3D que deixava de plotar).
 */
export function detectUnboundedMemberships(items: MathNode[]): Span[] {
  const spans: Span[] = []

  for (const item of items) {
    const inner = unwrapGroup(item)
    if (inner.kind !== 'BinaryOp' || inner.op !== 'in') continue

    const bounds = unwrapInvisibleGroup(inner.right)
    if (bounds.kind === 'Group' && isIntervalDelimiter(bounds.open, bounds.close)) continue
    spans.push(inner.span)
  }

  return spans
}

export function detectUnboundedMembershipsFromLatex(latex: string): Span[] {
  try {
    const ast = parseLatexToAst(String(latex || ''))
    const root = unwrapGroup(ast)
    return detectUnboundedMemberships(root.kind === 'Sequence' ? root.items : [root])
  } catch {
    return []
  }
}

/** Versão tolerante: `[]` quando a entrada não é (ou o parser não lê) a forma. */
export function detectIntervalDomainsFromLatex(latex: string): IntervalDomain[] {
  try {
    const ast = parseLatexToAst(String(latex || ''))
    const root = unwrapGroup(ast)
    return detectIntervalDomains(root.kind === 'Sequence' ? root.items : [root])
  } catch {
    return []
  }
}

/**
 * Reconhece a superfície paramétrica NA AST:
 *
 *   `r(u,v) = (X(u,v), Y(u,v), Z(u,v))`, com ou sem o domínio na mesma linha
 *   (`0 <= u,v <= 2\pi`, `0 <= u <= 2\pi, 0 <= v <= \pi`).
 *
 * O caminho legado (`solvers/parametric-surface-solver.js`) reconhece a mesma
 * forma por regex sobre o TEXTO, que neste caso já não contém o domínio: o
 * `parseLatex` descarta o trecho `0 <= u,v <= 2\pi` antes de o solver vê-lo, e
 * o domínio pedido era SILENCIOSAMENTE trocado pelo padrão (ver F4.5 no plano).
 * Aqui os dois vêm da estrutura, então a faixa informada é respeitada.
 *
 * Nomes de CAMPO VETORIAL (`F`, `f`, `\nabla`) ficam de fora, como no legado:
 * `F(x,y) = (P, Q, R)` é campo, não superfície.
 */
export function detectParametricSurface(ast: MathNode): ParametricSurfaceCandidate | null {
  const root = unwrapGroup(ast)

  const relations: BinaryOp[] = []
  const constraints: MathNode[] = []
  if (root.kind === 'Sequence') {
    for (const item of root.items) {
      const inner = unwrapGroup(item)
      if (inner.kind === 'BinaryOp' && inner.op === '=') relations.push(inner)
      else constraints.push(inner)
    }
  } else if (root.kind === 'BinaryOp' && root.op === '=') {
    relations.push(root)
  }

  if (relations.length !== 1) return null
  const relation = relations[0]

  const signature = unwrapGroup(relation.left)
  if (signature.kind !== 'FunctionCall') return null
  if (/^[Ff]$/.test(signature.name)) return null
  const params = unwrapGroup(signature.argument)
  if (params.kind !== 'Sequence' || params.items.length !== 2) return null

  const var1 = identifierName(params.items[0])
  const var2 = identifierName(params.items[1])
  if (!var1 || !var2 || var1 === var2) return null

  const tuple = unwrapGroup(relation.right)
  if (tuple.kind !== 'Sequence' || tuple.items.length !== 3) return null

  const variables = [var1, var2]
  const domainBounds: ParametricSurfaceBound[] = detectComparisonDomains(constraints)
    .filter((domain) => variables.includes(domain.variable))
    .map(({ variable, lowerExpr, upperExpr }) => ({ variable, lowerExpr, upperExpr }))

  return {
    type: 'parametric_surface_3d',
    exprX: toMathJsExpression(tuple.items[0]),
    exprY: toMathJsExpression(tuple.items[1]),
    exprZ: toMathJsExpression(tuple.items[2]),
    vars: [var1, var2],
    domainBounds,
    _desc: 'Superfície Paramétrica 3D',
  }
}

/** Versão tolerante: null quando a entrada não é (ou o parser não lê) a forma. */
export function detectParametricSurfaceFromLatex(latex: string): ParametricSurfaceCandidate | null {
  try {
    return detectParametricSurface(parseLatexToAst(String(latex || '')))
  } catch {
    return null
  }
}

// ── Restrição / inequação linear em 2 variáveis ──────────────────────────────

export interface LinearConstraintCandidate {
  type: 'linear_constraint'
  coeffA: number
  coeffB: number
  rhs: number
  op: '<=' | '>=' | '<' | '>'
  vars: [string, string]
  boundaryExpr: string
  _desc: string
}

const INEQUALITY_OPERATORS = new Set(['<=', '>=', '<', '>'])

/**
 * Acumulador de uma forma linear: coeficiente por variável (na ordem em que
 * aparecem, como `inferFreeVariables` fazia) e a soma dos termos constantes.
 */
interface LinearForm {
  coefficients: Map<string, number>
  constant: number
}

/** Nome da variável do nó: `x` → `x`; `x_{1}` → `x1` (como `normalizeIndexedVars`). */
function linearVariableName(node: MathNode): string | null {
  const inner = unwrapGroup(node)
  if (inner.kind === 'Identifier') return inner.name
  if (inner.kind === 'Subscript') {
    const base = unwrapGroup(inner.base)
    const sub = unwrapGroup(inner.sub)
    if (base.kind !== 'Identifier' || sub.kind !== 'NumberLiteral') return null
    return `${base.name}${sub.value}`
  }
  return null
}

/** Número literal, com sinal opcional (`-1` chega como `UnaryOp`). */
function literalNumber(node: MathNode): number | null {
  const inner = unwrapGroup(node)
  if (inner.kind === 'NumberLiteral') {
    const value = Number(inner.value)
    return Number.isFinite(value) ? value : null
  }
  if (inner.kind === 'UnaryOp' && (inner.op === '-' || inner.op === '+')) {
    const operand = literalNumber(inner.operand)
    if (operand === null) return null
    return inner.op === '-' ? -operand : operand
  }
  return null
}

/**
 * Lê `a·var + b·var ± c` somando em `form`. Devolve `false` quando aparece algo
 * que não é soma de termos lineares (potência, divisão, produto de variáveis) —
 * nesse caso o detector desiste e o caminho legado decide, como antes.
 */
function accumulateLinearForm(node: MathNode, form: LinearForm, sign: number): boolean {
  const inner = unwrapGroup(node)

  const literal = literalNumber(inner)
  if (literal !== null) {
    form.constant += sign * literal
    return true
  }

  const name = linearVariableName(inner)
  if (name) {
    form.coefficients.set(name, (form.coefficients.get(name) ?? 0) + sign)
    return true
  }

  if (inner.kind === 'UnaryOp' && (inner.op === '-' || inner.op === '+')) {
    return accumulateLinearForm(inner.operand, form, inner.op === '-' ? -sign : sign)
  }

  if (inner.kind === 'BinaryOp') {
    if (inner.op === '+' || inner.op === '-') {
      return (
        accumulateLinearForm(inner.left, form, sign) &&
        accumulateLinearForm(inner.right, form, inner.op === '-' ? -sign : sign)
      )
    }

    if (inner.op === '*') {
      // Coeficiente × variável (a multiplicação implícita já vem resolvida como
      // `*`): um lado precisa ser NÚMERO e o outro um único termo de variável.
      const leftNumber = literalNumber(inner.left)
      const rightNumber = literalNumber(inner.right)
      if (leftNumber !== null) {
        return accumulateScaledTerm(inner.right, form, sign * leftNumber)
      }
      if (rightNumber !== null) {
        return accumulateScaledTerm(inner.left, form, sign * rightNumber)
      }
    }
  }

  return false
}

/** Termo `coeficiente·variável` com o coeficiente já resolvido. */
function accumulateScaledTerm(node: MathNode, form: LinearForm, coefficient: number): boolean {
  const name = linearVariableName(node)
  if (!name) return false
  form.coefficients.set(name, (form.coefficients.get(name) ?? 0) + coefficient)
  return true
}

/**
 * Reconhece uma RESTRIÇÃO LINEAR em até duas variáveis NA AST:
 *
 *   `2x_1 + x_2 <= 40`                    →  inequação direta;
 *   `\pi(x_1, x_2) = 2x_1 + x_2 \le 40`   → com o prefixo funcional.
 *
 * A forma é a mesma que `solvers/linear-constraint-solver.js` reconhece por
 * regex sobre o TEXTO legado; aqui ela vem da estrutura, o que libera o
 * detector daquele texto (F4.5). O candidato sai no MESMO formato.
 *
 * Diferença deliberada: o termo CONSTANTE do lado esquerdo é somado ao lado
 * direito. O caminho legado lia só o coeficiente de cada variável e DESCARTAVA
 * a constante (`2x + y + 5 <= 40` desenhava a reta de `2x + y = 40`); o
 * candidato da AST mantém a fronteira correta do semiplano.
 *
 * O lado direito precisa ser NÚMERO e o prefixo funcional (quando existe) ter a
 * forma `nome(...)`: qualquer outra coisa devolve `null` e o legado decide —
 * é o que preserva o comportamento atual nos casos fora desta forma.
 */
export function detectLinearConstraint(ast: MathNode): LinearConstraintCandidate | null {
  const root = unwrapGroup(ast)
  if (root.kind !== 'BinaryOp' || !INEQUALITY_OPERATORS.has(root.op)) return null

  const rhsValue = literalNumber(root.right)
  if (rhsValue === null) return null

  let expression: MathNode = unwrapGroup(root.left)
  if (expression.kind === 'BinaryOp' && expression.op === '=') {
    // Prefixo funcional `pi(x_1, x_2) =`: só vale a forma de chamada/produto com
    // um nome seguido de um grupo de argumentos (a mesma que a regex legada
    // aceitava). `pi` é constante para o parser, então `pi(x_1, x_2)` chega como
    // produto; nomes de função chegam como `FunctionCall`.
    const prefix = unwrapGroup(expression.left)
    const isFunctionalPrefix =
      prefix.kind === 'FunctionCall' ||
      prefix.kind === 'Identifier' ||
      (prefix.kind === 'BinaryOp' &&
        prefix.op === '*' &&
        unwrapGroup(prefix.left).kind === 'Identifier' &&
        prefix.right.kind === 'Group')
    if (!isFunctionalPrefix) return null
    expression = unwrapGroup(expression.right)
  }

  const form: LinearForm = { coefficients: new Map(), constant: 0 }
  if (!accumulateLinearForm(expression, form, 1)) return null

  const vars = [...form.coefficients.keys()].filter(
    (name) => (form.coefficients.get(name) ?? 0) !== 0,
  )
  if (vars.length === 0 || vars.length > 2) return null

  const varX = vars[0]
  const varY = vars[1] ?? (varX === 'x' ? 'y' : 'x2')
  const coeffA = form.coefficients.get(varX) ?? 0
  const coeffB = vars[1] ? form.coefficients.get(varY) ?? 0 : 0
  if (coeffA === 0 && coeffB === 0) return null

  const rhs = rhsValue - form.constant
  const boundaryExpr =
    coeffB !== 0
      ? `(${rhs} - (${coeffA}) * ${varX}) / (${coeffB})`
      : `${rhs} / (${coeffA})`

  return {
    type: 'linear_constraint',
    coeffA,
    coeffB,
    rhs,
    op: root.op as LinearConstraintCandidate['op'],
    vars: [varX, varY],
    boundaryExpr,
    _desc: `Semiplano / Restrição (${coeffA}${varX} + ${coeffB}${varY} ${root.op} ${rhs})`,
  }
}

/** Versão tolerante: null quando a entrada não é (ou o parser não lê) a forma. */
export function detectLinearConstraintFromLatex(
  latex: string,
): LinearConstraintCandidate | null {
  try {
    return detectLinearConstraint(parseLatexToAst(String(latex || '')))
  } catch {
    return null
  }
}

// ── Curva paramétrica (vírgulas, `x(t)=` e `cases`) ──────────────────────────

/** Candidato no MESMO formato que o classificador legado emite. */
export interface ParametricCandidate {
  type: 'parametric_2d' | 'parametric_3d'
  exprX: string
  exprY: string
  exprZ?: string
  indepVar: string
  _desc: string
}

/**
 * Itens de uma paramétrica: sequência por vírgulas OU ambiente `cases` com uma
 * célula por linha (as duas formas que os slides usam).
 */
function parametricItems(node: MathNode): MathNode[] | null {
  const root = unwrapGroup(node)

  if (root.kind === 'Sequence') {
    return root.items.length >= 2 && root.items.length <= 3 ? [...root.items] : null
  }

  if (root.kind === 'Cases') {
    if (root.rows.length < 2 || root.rows.length > 3) return null
    const items: MathNode[] = []
    for (const row of root.rows) {
      if (row.length !== 1) return null
      items.push(row[0])
    }
    return items
  }

  return null
}

/**
 * Nome da variável dependente e, na forma `x(t) = …`, o parâmetro declarado.
 * As duas notações são aceitas:
 *   - `x = \cos(t)`   → dependente `x`, parâmetro não declarado;
 *   - `x(t) = \cos(t)` → dependente `x`, parâmetro declarado `t`.
 */
function dependentName(node: MathNode): { name: string; parameter: string | null } | null {
  const inner = unwrapGroup(node)

  if (inner.kind === 'Identifier') {
    return { name: inner.name, parameter: null }
  }

  if (inner.kind === 'FunctionCall') {
    const argument = unwrapGroup(inner.argument)
    if (argument.kind !== 'Identifier') return null
    return { name: inner.name, parameter: argument.name }
  }

  return null
}

/**
 * Componentes da forma VETORIAL `r(t) = (f(t), g(t))` — o parser entrega
 * `(a, b)` (e `\langle a, b \rangle`) como `Sequence` dentro de um grupo.
 *
 * A forma vetorial só é aceita com o PARÂMETRO DECLARADO (`r(t) = …`): sem isso
 * `y = (x, x^2)` (provável erro de digitação) viraria curva paramétrica.
 */
function tupleComponents(node: MathNode): MathNode[] | null {
  const inner = unwrapGroup(node)
  if (inner.kind !== 'Sequence') return null
  if (inner.items.length < 2 || inner.items.length > 3) return null
  return [...inner.items]
}

/**
 * Monta o candidato a partir das expressões dos componentes, aplicando as
 * regras comuns às duas formas (vetorial e por relação):
 *   - 2 ou 3 componentes;
 *   - cada componente tem EXATAMENTE uma variável livre;
 *   - a variável livre é a MESMA em todas (o parâmetro);
 *   - ela não é uma das dependentes e, quando declarada, coincide.
 */
function finalizeParametricCandidate(
  expressions: MathNode[],
  declaredParameter: string | null,
  dependents: string[],
): ParametricCandidate | null {
  if (expressions.length !== 2 && expressions.length !== 3) return null

  let indepVar: string | null = null
  const printed: string[] = []

  for (const expression of expressions) {
    const free = freeVariables(expression)
    if (free.length !== 1) return null
    const parameter = free[0]
    if (dependents.includes(parameter)) return null
    if (declaredParameter !== null && declaredParameter !== parameter) return null
    if (indepVar === null) indepVar = parameter
    else if (indepVar !== parameter) return null
    printed.push(toMathJsExpression(expression))
  }

  if (!indepVar) return null

  if (printed.length === 2) {
    return {
      type: 'parametric_2d',
      exprX: printed[0],
      exprY: printed[1],
      indepVar,
      _desc: 'Curva Parametrica 2D',
    }
  }

  return {
    type: 'parametric_3d',
    exprX: printed[0],
    exprY: printed[1],
    exprZ: printed[2],
    indepVar,
    _desc: 'Curva Parametrica 3D',
  }
}

/**
 * Reconhece a paramétrica na AST, cobrindo as QUATRO notações dos slides:
 *
 *   `r(t) = (f(t), g(t))`                                   → vetorial
 *   `r(t) = \langle f(t), g(t) \rangle`                     → vetorial
 *   `x = f(t), y = g(t)` / `x(t) = f(t), y(t) = g(t)`        → por relação
 *   `\begin{cases} x(t) = f(t) \\ y(t) = g(t) \end{cases}`   → por relação
 *
 * A forma vetorial exige o parâmetro declarado (`r(t) = …`); a forma por relação
 * aceita `x = …` e `x(t) = …`.
 *
 * Por que a AST: o caminho legado converte `\cos^3(t)` em `cos^3*(t)` e
 * `\cos^3 t` em `cos^3*t` (cos³ VEZES t), então a curva abre com expressão
 * inválida. A AST produz `cos(t)^3` em todas as notações. Ver §0.7.
 */
export function detectParametricEquation(ast: MathNode): ParametricCandidate | null {
  const root = unwrapGroup(ast)

  // ── Forma vetorial: `r(t) = (f(t), g(t))` ──
  if (root.kind === 'BinaryOp' && root.op === '=') {
    const dependent = dependentName(root.left)
    const components = tupleComponents(root.right)
    if (dependent && dependent.parameter !== null && components) {
      return finalizeParametricCandidate(components, dependent.parameter, [dependent.name])
    }
  }

  // ── Formas por relação: vírgulas, `x(t) = …` e `cases` ──
  const items = parametricItems(root)
  if (!items) return null

  const dependents: string[] = []
  const declaredParameters: Array<string | null> = []
  const expressions: MathNode[] = []

  for (const item of items) {
    const relation = unwrapGroup(item)
    if (relation.kind !== 'BinaryOp' || relation.op !== '=') return null
    const dependent = dependentName(relation.left)
    if (!dependent) return null
    dependents.push(dependent.name)
    declaredParameters.push(dependent.parameter)
    expressions.push(relation.right)
  }

  if (new Set(dependents).size !== dependents.length) return null

  const declaredValues = declaredParameters.filter((value): value is string => value !== null)
  if (new Set(declaredValues).size > 1) return null
  const declared = declaredValues[0] ?? null

  return finalizeParametricCandidate(expressions, declared, dependents)
}

/** Versão tolerante: `null` quando não é uma paramétrica por vírgulas. */
export function detectParametricFromLatex(latex: string): ParametricCandidate | null {
  try {
    return detectParametricEquation(parseLatexToAst(latex))
  } catch {
    return null
  }
}

// ── Condições iniciais (PVI) ─────────────────────────────────────────────────

/**
 * Notação de condição inicial lida da AST, com os valores ainda como EXPRESSÃO
 * mathjs (o núcleo do parser não avalia — quem tem o mathjs, o `ode-pattern-matcher`,
 * resolve; mesma divisão de responsabilidade da superfície paramétrica).
 *
 * `y0` é `y(t0) = …` (ordem 0) e `dy0` é `y'(t0) = …` (ordem 1) — as MESMAS duas
 * que o extrator legado lia. Ordem ≥ 2 (`y''(0) = …`) é ignorada, como no legado.
 */
export interface InitialConditionShape {
  y0Expr: string | null
  y0ArgumentExpr: string | null
  dy0Expr: string | null
  dy0ArgumentExpr: string | null
}

/** Referência à incógnita: `y(...)` (chamada) ou `y`/`y'` (fator esquerdo). */
function initialConditionReference(
  node: MathNode,
  depVar: string,
): { order: number; argument: MathNode | null } | null {
  const inner = unwrapGroup(node)

  if (inner.kind === 'FunctionCall') {
    return inner.name === depVar ? { order: 0, argument: inner.argument } : null
  }

  if (inner.kind === 'Identifier') {
    return inner.name === depVar ? { order: 0, argument: null } : null
  }

  if (inner.kind === 'Derivative') {
    const argument = unwrapGroup(inner.argument)
    if (argument.kind !== 'Identifier' || argument.name !== depVar) return null
    return { order: inner.order, argument: null }
  }

  return null
}

/**
 * Reconhece a NOTAÇÃO `y(t0) = y0` / `y'(t0) = dy0` NA AST.
 *
 * Por que a AST: os extratores liam essas condições por regex sobre o TEXTO, e a
 * mesma notação aparece em duas formas conforme o caminho da conversão —
 * `y(0) = 1` (legado) e `y*(0) = 1` (a conversão estruturada interpreta
 * `y(0)` como PRODUTO, que é o significado correto em mathjs). Na árvore as
 * duas são o MESMO nó (`= (* y (0)) 1`), então a extração deixa de depender da
 * forma do texto — e também de as condições virem em LINHAS separadas.
 */
export function detectInitialCondition(ast: MathNode, depVar: string): InitialConditionShape | null {
  if (!depVar) return null

  const root = unwrapGroup(ast)
  const relations = root.kind === 'Sequence' ? root.items : [root]
  const shape: InitialConditionShape = {
    y0Expr: null,
    y0ArgumentExpr: null,
    dy0Expr: null,
    dy0ArgumentExpr: null,
  }

  for (const item of relations) {
    const relation = unwrapGroup(item)
    if (relation.kind !== 'BinaryOp' || relation.op !== '=') continue

    const left = unwrapGroup(relation.left)
    let reference = initialConditionReference(left, depVar)
    let argument = reference?.argument ?? null

    // `y'(0) = 4` e `y(0) = 1` chegam como PRODUTO com o argumento em grupo.
    if (!reference && left.kind === 'BinaryOp' && left.op === '*') {
      const leftReference = initialConditionReference(left.left, depVar)
      const rightReference = initialConditionReference(left.right, depVar)
      if (leftReference && leftReference.argument === null) {
        reference = leftReference
        argument = left.right
      } else if (rightReference && rightReference.argument === null) {
        reference = rightReference
        argument = left.left
      }
    }

    if (!reference || reference.argument === null && argument === null) continue
    if (reference.order !== 0 && reference.order !== 1) continue

    const argumentExpr = toMathJsExpression(unwrapGroup(argument as MathNode))
    const valueExpr = toMathJsExpression(relation.right)

    // Última ocorrência vence, como no extrator legado (o laço sobrescrevia).
    if (reference.order === 0) {
      shape.y0ArgumentExpr = argumentExpr
      shape.y0Expr = valueExpr
    } else {
      shape.dy0ArgumentExpr = argumentExpr
      shape.dy0Expr = valueExpr
    }
  }

  return shape.y0Expr !== null || shape.dy0Expr !== null ? shape : null
}

/** Versão tolerante: `null` quando a entrada não é (ou o parser não lê) a forma. */
export function detectInitialConditionFromLatex(
  latex: string,
  depVar: string,
): InitialConditionShape | null {
  try {
    return detectInitialCondition(parseLatexToAst(String(latex || '')), depVar)
  } catch {
    return null
  }
}
