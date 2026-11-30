/**
 * mathjs-printer.ts — visitor que imprime a AST como expressão mathjs (F3.1).
 *
 * É o primeiro consumidor da AST e o substituto estrutural de `toMathJsExpr`
 * (que trabalhava sobre string). Como caminha a árvore, a precedência e os
 * parênteses são decididos por REGRA, não por regex sobre o texto.
 *
 * Mapeamentos deliberados (espelham o pipeline legado):
 *   - `\pi` → `PI`, `\infty` → `Infinity` (constantes do mathjs);
 *   - `\arcsin` → `asin`, `\ln` → `log` (nomes do mathjs);
 *   - fração → `((num)/(den))`; raiz de grau n → `(body^(1/(n)))`.
 *
 * O que a AST não representa é recusado na entrada pelo parser — este módulo
 * só é chamado com árvores já válidas.
 */
import {
  type BinaryOperator,
  type Integral,
  type Limit,
  type MathNode,
  type Summation,
  unwrapGroup,
} from './ast'
import { LatexParseError } from './errors'

/** Nomes de símbolo que mudam ao virar expressão mathjs. */
const IDENTIFIER_MAP: Record<string, string> = {
  pi: 'PI',
  PI: 'PI',
  infinity: 'Infinity',
  Infinity: 'Infinity',
}

/** Nomes de função que mudam ao virar expressão mathjs. */
const FUNCTION_MAP: Record<string, string> = {
  arcsin: 'asin',
  arccos: 'acos',
  arctan: 'atan',
  ln: 'log',
}

/**
 * Destino da impressão.
 *
 *   - `mathjs` (padrão): expressão que o mathjs COMPILA e AVALIA. O que o mathjs
 *     não tem (`x''`, `\int`, `\sum`, `\lim`, `cases`) é RECUSADO com erro
 *     tipado, para o modo dual delegar.
 *   - `consumer`: a notação que os CONSUMIDORES a jusante (classificador por
 *     regex, extrator de EDO, detecção de integral, sistemas em várias linhas)
 *     ainda leem — a mesma que o pipeline legado produzia
 *     (`x''`, `int(expr, var, a, b)`, `sum_{k=1}^(n)*(…)`, `lim_{x to 0} (…)`,
 *     linhas separadas por `\n`). Serve para a costura parar de precisar do
 *     `parseLatex` LINHA A LINHA; a paridade com o legado é medida em
 *     `__golden__/consumer-notation-parity.test.ts`.
 */
export type MathJsNotation = 'mathjs' | 'consumer'

let currentNotation: MathJsNotation = 'mathjs'

const PRECEDENCE: Record<BinaryOperator, number> = {
  '=': 1,
  '!=': 1,
  '<': 1,
  '<=': 1,
  '>': 1,
  '>=': 1,
  in: 1,
  pm: 2,
  mp: 2,
  '+': 2,
  '-': 2,
  '*': 3,
  '/': 3,
}

const ATOMIC_KINDS = new Set<MathNode['kind']>([
  'NumberLiteral',
  'Identifier',
  'Group',
  'FunctionCall',
  'Fraction',
  'Sqrt',
  'AbsoluteValue',
  'Subscript',
  'Sequence',
  'Matrix',
  'Derivative',
])

function isAtomic(node: MathNode): boolean {
  return ATOMIC_KINDS.has(node.kind)
}

/** `true` quando um nó precisa de parênteses como filho de um operador binário. */
function needsParensAsChild(child: MathNode, parent: BinaryOperator, side: 'left' | 'right'): boolean {
  if (child.kind === 'BinaryOp') {
    const childPrecedence = PRECEDENCE[child.op]
    const parentPrecedence = PRECEDENCE[parent]
    if (childPrecedence < parentPrecedence) return true
    if (childPrecedence === parentPrecedence) {
      // `a - (b - c)` e `a / (b / c)` não podem perder os parênteses.
      if (side === 'right' && (parent === '-' || parent === '/')) return true
      // Relações encadeadas: `a = (b = c)`.
      if (side === 'right' && PRECEDENCE[parent] === 1) return true
    }
    return false
  }
  // `±`/`∓` no lado direito de uma relação saem SEM parênteses no modo
  // consumidor: o detector de superfície `±` lê o texto começando em `+-`
  // (`z = +-\sqrt{…}`), e `(+-…)` não casa o padrão.
  if (
    currentNotation === 'consumer' &&
    child.kind === 'UnaryOp' &&
    (child.op === 'pm' || child.op === 'mp')
  ) {
    return false
  }
  // Unário à direita de binário: `x * (-y)`.
  if (child.kind === 'UnaryOp' && side === 'right') return true
  return false
}

/** Nome de identificador para uma base com subscrito simples, ou null. */
function subscriptIdentifier(base: MathNode, sub: MathNode): string | null {
  const baseNode = unwrapGroup(base)
  if (baseNode.kind !== 'Identifier') {
    if (baseNode.kind === 'Subscript') {
      const prefix = subscriptIdentifier(baseNode.base, baseNode.sub)
      if (prefix === null) return null
      const suffix = subscriptSuffix(sub)
      return suffix === null ? null : `${prefix}_${suffix}`
    }
    return null
  }

  const suffix = subscriptSuffix(sub)
  if (suffix === null) return null
  return `${IDENTIFIER_MAP[baseNode.name] ?? baseNode.name}_${suffix}`
}

function subscriptSuffix(sub: MathNode): string | null {
  const node = unwrapGroup(sub)
  if (node.kind === 'NumberLiteral') return node.value
  if (node.kind === 'Identifier') return IDENTIFIER_MAP[node.name] ?? node.name
  if (node.kind === 'Subscript') return subscriptIdentifier(node.base, node.sub)
  return null
}

function printNode(node: MathNode): string {
  switch (node.kind) {
    case 'NumberLiteral':
      return node.value

    case 'Identifier':
      return IDENTIFIER_MAP[node.name] ?? node.name

    case 'UnaryOp': {
      if (node.op === 'pm' || node.op === 'mp') {
        if (currentNotation === 'consumer') {
          return `${node.op === 'pm' ? '+-' : '-+'}${printNode(node.operand)}`
        }
        throw unsupported(node)
      }
      // Potência/subscrito já ligam mais forte que o sinal; só binário, unário
      // e sequência exigem parênteses (`-(x^2)` vira `-x^2`, que é o mesmo).
      const wraps =
        node.operand.kind === 'BinaryOp' ||
        node.operand.kind === 'UnaryOp' ||
        node.operand.kind === 'Sequence'
      const operand = wraps ? `(${printNode(node.operand)})` : printNode(node.operand)
      return `${node.op}${operand}`
    }

    case 'BinaryOp': {
      // O mathjs não tem relação de pertencimento: `x in [0,1]` ali é conversão
      // de unidade, não o `\in` do LaTeX. Recusar devolve a decisão ao caminho
      // legado; os DETECTORES continuam lendo a estrutura (é para isso que o
      // `\in` existe na AST). Ver `parser-syntax.ts`.
      if (node.op === 'in') {
        throw new LatexParseError(
          'unsupported-node',
          '',
          node.span,
          "a relação '\\in' não tem representação como expressão mathjs",
        )
      }
      // `±`/`∓`: o mathjs não tem o operador. No modo consumidor sai a forma que
      // o detector de superfície `±` lê (`z = +-\sqrt{…}`).
      if (node.op === 'pm' || node.op === 'mp') {
        if (currentNotation === 'consumer') {
          const left = printNode(node.left)
          const right = printNode(node.right)
          const sign = node.op === 'pm' ? '+-' : '-+'
          return `${left}${sign}${right}`
        }
        throw unsupported(node)
      }
      const left = needsParensAsChild(node.left, node.op, 'left')
        ? `(${printNode(node.left)})`
        : printNode(node.left)
      const right = needsParensAsChild(node.right, node.op, 'right')
        ? `(${printNode(node.right)})`
        : printNode(node.right)
      return `${left}${node.op}${right}`
    }

    case 'Group':
      return `(${printNode(node.expression)})`

    case 'FunctionCall':
      return `${FUNCTION_MAP[node.name] ?? node.name}(${printNode(unwrapGroup(node.argument))})`

    case 'Fraction':
      return `((${printNode(node.numerator)})/(${printNode(node.denominator)}))`

    case 'Sqrt':
      if (!node.degree) return `sqrt(${printNode(node.body)})`
      return `((${printNode(node.body)})^(1/(${printNode(node.degree)})))`

    case 'Power': {
      // `e^(...)` vira `exp(...)`, como o pipeline legado normaliza.
      const baseNode = unwrapGroup(node.base)
      if (baseNode.kind === 'Identifier' && baseNode.name === 'e') {
        return `exp(${printNode(unwrapGroup(node.exponent))})`
      }

      const base = isAtomic(node.base) ? printNode(node.base) : `(${printNode(node.base)})`
      const exponent = isAtomic(node.exponent)
        ? printNode(node.exponent)
        : `(${printNode(node.exponent)})`
      return `${base}^${exponent}`
    }

    case 'Subscript': {
      const identifier = subscriptIdentifier(node.base, node.sub)
      if (identifier !== null) return identifier
      // `x_{h(t)}`, `u_{xx}`, `y_{n+1}`: o mathjs não tem subscrito, mas o
      // consumidor lê esta forma (o legado a produzia) — e é ela que faz
      // `x_h(t) = …` ser reconhecida como assinatura de função.
      if (currentNotation === 'consumer') {
        return `${printNode(node.base)}_${printConsumerSubscript(node.sub)}`
      }
      // Sem forma de identificador (`x_{h(t)}`, `y_{n+1}`, `x_{ab}`) o mathjs
      // NÃO tem subscrito: `(base)_(sub)` parseia como CHAMADA da função `_`
      // (`math.parse('(x)_((a*b))').toString()` → `(x) _((a * b))`) e nunca
      // avalia — "Undefined function _". Era a classe "aceita e não plota":
      // o candidato era oferecido com uma expressão que estoura ao desenhar.
      // Recusar devolve a decisão ao caminho legado, que preserva a notação
      // legível (`x_h(t)`, `x_(ab)`).
      throw new LatexParseError(
        'unsupported-node',
        '',
        node.span,
        `subscrito '${printNode(node.sub)}' não tem forma de identificador no mathjs`,
      )
    }

    case 'AbsoluteValue':
      return `abs(${printNode(node.body)})`

    case 'Sequence':
      return node.items.map(printNode).join(',')

    // mathjs representa matriz como array aninhado e sabe avaliar.
    case 'Matrix':
      return `[${node.rows.map((row) => `[${row.map(printNode).join(',')}]`).join(',')}]`

    // `\frac{dy}{dt}` → `diff(y,t,1)`: mathjs não tem operador de derivada, mas
    // `diff` é uma chamada parseável e preserva ordem/variável para o consumidor.
    case 'Derivative': {
      if (!node.variable) {
        // `y''`: a notação de linha não diz a variável independente. O mathjs não
        // tem o operador, mas o consumidor de EDO lê exatamente esta forma.
        if (currentNotation === 'consumer') {
          // `\ddot{x}` traz o argumento em GRUPO; o consumidor precisa do nome
          // colado aos primes (`x''`), senão o extrator de EDO não reconhece.
          const target = unwrapGroup(node.argument)
          const name = target.kind === 'Identifier' ? target.name : printNode(node.argument)
          return `${name}${"'".repeat(node.order)}`
        }
        throw new LatexParseError(
          'unsupported-node',
          '',
          node.span,
          "derivada em notação de linha (') não tem variável explícita",
        )
      }
      return `diff(${printNode(node.argument)},${printNode(node.variable)},${node.order})`
    }

    // Sem representação em mathjs: no modo `mathjs` o sinal é o erro tipado (para
    // o modo dual delegar); no modo `consumer` sai a notação que o pipeline
    // legado produzia e que os consumidores a jusante leem.
    case 'Integral':
      if (currentNotation === 'consumer') return printConsumerIntegral(node)
      throw unsupported(node)
    case 'Summation':
      if (currentNotation === 'consumer') return printConsumerSummation(node)
      throw unsupported(node)
    case 'Limit':
      if (currentNotation === 'consumer') return printConsumerLimit(node)
      throw unsupported(node)
    case 'Cases':
      if (currentNotation === 'consumer') {
        return node.rows
          .map((row) => row.map((cell) => printNode(cell)).join(' & '))
          .join('\n')
      }
      throw unsupported(node)
  }
}

/**
 * Subscrito na forma do legado: letras coladas (`u_{xx}` → `u_xx`), chamada sem
 * chaves (`x_{h(t)}` → `x_h(t)`) e EXPRESSÃO com chaves (`y_{n+1}`), que é como
 * o próprio legado escrevia — sem as chaves, `y_n+1` seria lido como `(y_n)+1`.
 */
function printConsumerSubscript(node: MathNode): string {
  const inner = unwrapGroup(node)
  if (inner.kind === 'Identifier') return inner.name
  if (inner.kind === 'NumberLiteral') return inner.value
  if (inner.kind === 'Subscript') {
    return `${printNode(inner.base)}_${printConsumerSubscript(inner.sub)}`
  }
  if (inner.kind === 'BinaryOp' && inner.op === '*') {
    return `${printConsumerSubscript(inner.left)}${printConsumerSubscript(inner.right)}`
  }
  // chamada vai sem chaves (`x_{h(t)}` → `x_h(t)`, como o legado); expressão com
  // operador precisa delas (`y_{n+1}`)
  if (inner.kind === 'FunctionCall') return printNode(inner)
  return `{${printNode(inner)}}`
}

function unsupported(node: MathNode): LatexParseError {
  return new LatexParseError(
    'unsupported-node',
    '',
    node.span,
    `'${node.kind}' não tem representação como expressão mathjs`,
  )
}

/**
 * Notação do CONSUMIDOR para o que o mathjs não tem — copiada do que o
 * `parseLatex` produzia, porque é isso que o classificador lê hoje. Cada forma
 * tem teste de paridade contra o legado.
 */
function printConsumerIntegral(node: Integral): string {
  const parts = [printNode(node.integrand)]
  if (node.variable) parts.push(printNode(node.variable))
  if (node.lower) parts.push(printNode(node.lower))
  if (node.upper) parts.push(printNode(node.upper))
  return `int(${parts.join(',')})`
}

/** `sum_{k=1}^(n)*(termo)` — a forma que o legado emitia (e que ninguém lê hoje;
 *  reproduzida byte a byte para a virada não mudar comportamento). */
function printConsumerSummation(node: Summation): string {
  const index = node.index ? `${printNode(node.index)}=` : ''
  const lower = node.lower ? printNode(node.lower) : ''
  const upper = node.upper ? printNode(node.upper) : ''
  const bodyNode = unwrapGroup(node.body)
  const body = printNode(bodyNode)
  // o legado só punha parênteses quando o corpo era soma/diferença (`*(2*k + 1)`)
  const wrapped =
    bodyNode.kind === 'BinaryOp' && (bodyNode.op === '+' || bodyNode.op === '-')
      ? `(${body})`
      : body
  return `${node.operator}_{${index}${lower}}^(${upper})*${wrapped}`
}

/** `lim_{x to 0} (corpo)` — com o lado (`0^+`) quando o limite é lateral. */
function printConsumerLimit(node: Limit): string {
  const target = node.target ? printNode(node.target) : ''
  const side = node.side === 'right' ? '^+' : node.side === 'left' ? '^-' : ''
  return `lim_{${printNode(node.variable)} to ${target}${side}} ${printNode(node.body)}`
}

/**
 * Imprime a AST como expressão mathjs.
 *
 * O subscrito só vira identificador quando o nome INTEIRO é um símbolo válido do
 * mathjs (`y_1`, `x_n`, `x_ab` via `\operatorname`). O que não tem essa forma
 * (`x_{h(t)}`, `y_{n+1}`, `x_{ab}` com `ab` desmembrado em `a*b`) é RECUSADO:
 * o mathjs não tem operador de subscrito, e a forma antiga `(base)_(sub)`
 * parseia como chamada da função `_`, que nunca avalia. Quem consome a string
 * cai no caminho legado, que mantém a notação legível. Ver §3.1 do plano.
 */
export function toMathJsExpression(
  node: MathNode,
  notation: MathJsNotation = 'mathjs',
): string {
  const previous = currentNotation
  currentNotation = notation
  try {
    return printNode(node)
  } finally {
    currentNotation = previous
  }
}
