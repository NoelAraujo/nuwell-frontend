/**
 * latex-printer.ts — visitor que imprime a AST como LaTeX (F4.1).
 *
 * É o espelho do `mathjs-printer`: mesma travessia, destino diferente. Existe
 * para que "estrutura → LaTeX" tenha UM dono. Hoje há **51 arquivos** montando
 * LaTeX à mão (concatenação de string espalhada); cada um deles é um lugar onde
 * parêntese, espaço de comando e precedência podem sair errados. Com o printer,
 * o consumidor entrega a árvore e recebe LaTeX correto por construção.
 *
 * Contrato central: **round-trip estrutural**. Para toda árvore que o parser
 * aceita, `parseLatexToAst(printLatex(ast))` devolve uma árvore equivalente
 * (mesma estrutura, ignorando `span` e as camadas de `Group`, que são açúcar
 * sintático). É isso que garante que o printer não "inventa" matemática.
 *
 * Decisões de forma:
 *   - parênteses são decididos por PRECEDÊNCIA, não por heurística de texto;
 *   - `\left(…\right)` é o delimitador padrão (o compactador de exibição,
 *     `latex-format.ts`, encurta para `\cos t` quando é seguro);
 *   - multiplicação explícita sai como `\cdot` (a implícita não existe na AST:
 *     o parser já a converteu em `BinaryOp('*')`);
 *   - `\frac{a}{b}` só para o nó `Fraction`; `BinaryOp('/')` sai como `/`, para
 *     o round-trip não trocar um pelo outro.
 */
import { type BinaryOperator, type MathNode, unwrapGroup } from './ast'
import { commandArgumentSpace, compactLatex } from './latex-format'
import { FUNCTION_COMMANDS, SYMBOL_COMMANDS } from './parser-syntax'

/**
 * Comando LaTeX de cada SÍMBOLO conhecido, derivado da tabela do parser.
 *
 * O `Identifier` guarda o NOME normalizado (`infinity`, `epsilon`), e nem sempre
 * ele é o sufixo do comando: `\infty` → `infinity` e `\varepsilon` → `epsilon`.
 * Sem este mapa o printer escrevia `\infinity`, que não é comando LaTeX — o
 * `\infty` (limite/somatório, uso comum) saía inválido para o KaTeX.
 * Para os nomes com duas grafias (`epsilon`, `theta`, `phi`) vale a PRIMEIRA da
 * tabela; as duas voltam ao mesmo nome no parser, então o round-trip se mantém.
 */
const SYMBOL_LATEX: Record<string, string> = (() => {
  const table: Record<string, string> = {}
  for (const [command, name] of Object.entries(SYMBOL_COMMANDS)) {
    if (!(name in table)) table[name] = command
  }
  return table
})()

/**
 * Comando LaTeX de cada função conhecida, derivado da tabela do parser (`asin`
 * → `\arcsin`). Derivar evita a segunda lista de nomes sair de sincronia.
 */
const FUNCTION_LATEX: Record<string, string> = (() => {
  const table: Record<string, string> = {}
  for (const [command, name] of Object.entries(FUNCTION_COMMANDS)) {
    if (!(name in table)) table[name] = command
  }
  return table
})()

/** Como cada operador binário é escrito em LaTeX. */
const OPERATOR_LATEX: Record<BinaryOperator, string> = {
  '+': '+',
  '-': '-',
  '*': '\\cdot',
  '/': '/',
  '=': '=',
  '!=': '\\neq',
  '<': '<',
  '<=': '\\le',
  '>': '>',
  '>=': '\\ge',
  in: '\\in',
  pm: '\\pm',
  mp: '\\mp',
}

/** Precedência dos operadores explícitos (espelha `BINDING_POWER`). */
const BINARY_PRECEDENCE: Record<BinaryOperator, number> = {
  '=': 10,
  '!=': 10,
  '<': 10,
  '<=': 10,
  '>': 10,
  '>=': 10,
  in: 10,
  pm: 20,
  mp: 20,
  '+': 20,
  '-': 20,
  '*': 30,
  '/': 30,
}

/**
 * `\sum`/`\lim` "engolem" o próximo fator (`parseBinary(21)`), então valem como
 * produto: como filho de um `*`/`/` precisam de parênteses.
 */
const BIG_OPERATOR_PRECEDENCE = 25

/** Nó que se delimita sozinho: não precisa de parênteses em nenhum contexto. */
const TIGHT_PRECEDENCE = 40

function precedenceOf(node: MathNode): number {
  switch (node.kind) {
    case 'BinaryOp':
      return BINARY_PRECEDENCE[node.op]
    case 'UnaryOp':
      return 35
    case 'Summation':
    case 'Limit':
      return BIG_OPERATOR_PRECEDENCE
    case 'Group':
      return isDelimitedGroup(node) ? TIGHT_PRECEDENCE : 0
    case 'Sequence':
      return 0
    default:
      return TIGHT_PRECEDENCE
  }
}

/** O `Group` tem delimitador visível (`(`, `[`, `\langle`)? */
function isDelimitedGroup(node: Extract<MathNode, { kind: 'Group' }>): boolean {
  return node.open !== null && node.open !== '{'
}

/** Fecha um nó em `\left(…\right)` quando o contexto exige um bloco único. */
function wrap(text: string, needs: boolean): string {
  return needs ? `\\left(${text}\\right)` : text
}

/** Operador-comando (`\cdot`, `\neq`) precisa de espaço antes do operando. */
function commandOperator(operator: string): string {
  return operator.startsWith('\\') ? `${operator} ` : operator
}

function needsParensAsOperand(
  child: MathNode,
  parent: BinaryOperator,
  side: 'left' | 'right',
): boolean {
  // Integral sem diferencial não tem fim de corpo: o integrando engoliria o
  // que vem depois, então o nó inteiro precisa de parênteses.
  if (child.kind === 'Integral' && child.variable === null) return true

  const childPrecedence = precedenceOf(child)
  const parentPrecedence = BINARY_PRECEDENCE[parent]
  if (childPrecedence !== parentPrecedence) return childPrecedence < parentPrecedence

  // `a-(b-c)` e `a/(b/c)` não podem perder os parênteses; relações encadeadas
  // (`a=(b=c)`) também não.
  if (side === 'right' && (parent === '-' || parent === '/' || parentPrecedence === 10)) {
    return true
  }
  return false
}

/** O argumento de função precisa de `\left(…\right)` próprios? */
function needsArgumentParens(node: MathNode): boolean {
  switch (node.kind) {
    case 'BinaryOp':
    case 'UnaryOp':
    case 'Sequence':
    case 'FunctionCall':
    case 'Summation':
    case 'Limit':
      return true
    case 'Group':
      return !isDelimitedGroup(node)
    default:
      return false
  }
}

/** A base de `^`/`_` precisa de `\left(…\right)` próprios? */
function needsScriptBaseParens(node: MathNode): boolean {
  switch (node.kind) {
    case 'Identifier':
    case 'NumberLiteral':
    case 'Subscript':
      return false
    case 'Group':
      return !isDelimitedGroup(node)
    default:
      return true
  }
}

/** Expoente/índice: sem chaves quando é um único caractere. */
function scriptText(node: MathNode): string {
  const text = printNode(node)
  const simple = (node.kind === 'NumberLiteral' || node.kind === 'Identifier') && text.length === 1
  return simple ? text : `{${text}}`
}

/** Corpo de `\sum`/`\lim`: só o que liga mais forte que o operador fica solto. */
function bigOperatorBody(node: MathNode): string {
  return wrap(printNode(node), precedenceOf(node) < BIG_OPERATOR_PRECEDENCE)
}

/** `\frac{d^{2}u}{dx^{2}}` / `\frac{\partial u}{\partial t}` / `y''`. */
function printDerivative(node: Extract<MathNode, { kind: 'Derivative' }>): string {
  const argument = printNode(node.argument)

  // Notação de linha (`y'`): a variável é implícita.
  if (node.variable === null) return `${argument}${"'".repeat(node.order)}`

  const variable = printNode(node.variable)
  // O `d` do diferencial é LETRA, não comando: `dy` é uma coisa só. Só o
  // `\partial` (comando) precisa do espaço que evita `\partialu`.
  const numerator = node.partial
    ? `\\partial${commandArgumentSpace(argument)}${argument}`
    : `d${argument}`
  const denominator = node.partial
    ? `\\partial${commandArgumentSpace(variable)}${variable}`
    : `d${variable}`

  if (node.order === 1) return `\\frac{${numerator}}{${denominator}}`
  const order = `^{${node.order}}`
  if (node.partial) {
    // `\partial^{2}u / \partial x^{2}`: o `\partial` do denominador precisa do
    // espaço (`\partialx^{2}` seria comando inexistente).
    return `\\frac{\\partial${order}${argument}}{\\partial${commandArgumentSpace(variable)}${variable}${order}}`
  }
  return `\\frac{d${order}${argument}}{d${variable}${order}}`
}

function printFunctionCall(node: Extract<MathNode, { kind: 'FunctionCall' }>): string {
  const command = functionCommand(node.name)
  const argument = printNode(node.argument)
  // Nome sem barra (`f`, `foo`) não tem sintaxe de aplicação em LaTeX: precisa
  // dos parênteses, senão `f(x)` volta como produto `f*x`.
  const delimit = !command.startsWith('\\') || needsArgumentParens(node.argument)
  if (delimit) return `${command}\\left(${argument}\\right)`
  return `${command}${commandArgumentSpace(argument)}${argument}`
}

/** `\sin` para função conhecida; `f`/`\operatorname{foo}` para o resto. */
function functionCommand(name: string): string {
  if (FUNCTION_LATEX[name]) return FUNCTION_LATEX[name]
  return name.length === 1 ? name : `\\operatorname{${name}}`
}

/** `\sin^{2}x` — potência da FUNÇÃO, não do argumento (nó `Power`). */
function printFunctionPower(
  node: Extract<MathNode, { kind: 'FunctionCall' }>,
  exponent: string,
): string {
  const command = functionCommand(node.name)
  const argument = printNode(node.argument)
  if (needsArgumentParens(node.argument)) {
    return `${command}^{${exponent}}\\left(${argument}\\right)`
  }
  return `${command}^{${exponent}}${commandArgumentSpace(argument)}${argument}`
}

function printRows(rows: MathNode[][]): string {
  return rows
    .map((row) => row.map((cell) => printNode(cell)).join(' & '))
    .join(' \\\\ ')
}

/** `\int_a^b f\,dx` — o diferencial delimita o corpo, o `\int` não precisa de parênteses. */
function printIntegral(node: Extract<MathNode, { kind: 'Integral' }>): string {
  const lower = node.lower ? `_{${printNode(node.lower)}}` : ''
  const upper = node.upper ? `^{${printNode(node.upper)}}` : ''
  const integrand = printNode(node.integrand)
  // Sem limites, `\int` + letra viraria o comando inexistente `\intx`.
  const space = lower || upper ? '' : commandArgumentSpace(integrand)
  const differential = node.variable ? `\\,d${printNode(node.variable)}` : ''
  return `\\int${lower}${upper}${space}${integrand}${differential}`
}

function printSummation(node: Extract<MathNode, { kind: 'Summation' }>): string {
  const command = node.operator === 'prod' ? '\\prod' : '\\sum'
  let limits = ''
  if (node.index && node.lower) {
    limits = `_{${printNode(node.index)}=${printNode(node.lower)}}`
  } else if (node.index) {
    limits = `_{${printNode(node.index)}}`
  } else if (node.lower) {
    limits = `_{${printNode(node.lower)}}`
  }
  if (node.upper) limits += `^{${printNode(node.upper)}}`

  const body = bigOperatorBody(node.body)
  // Sem limites, `\sum` + letra viraria o comando inexistente `\sumk`.
  const space = limits ? '' : commandArgumentSpace(body)
  return `${command}${limits}${space}${body}`
}

function printLimit(node: Extract<MathNode, { kind: 'Limit' }>): string {
  const variable = printNode(node.variable)
  const target = printNode(node.target)
  // `^{+}`/`^{-}`: sem as chaves o `+` seria lido como sinal do próximo fator.
  const side = node.side === 'right' ? '^{+}' : node.side === 'left' ? '^{-}' : ''
  return `\\lim_{${variable}\\to ${target}${side}}${bigOperatorBody(node.body)}`
}

function printPower(node: Extract<MathNode, { kind: 'Power' }>): string {
  const base = unwrapGroup(node.base)
  const exponent = printNode(node.exponent)

  // `\sin^{2}(x)`: o parser lê a potência como sendo da função (só para função
  // COM comando LaTeX — nome sem barra não tem essa sintaxe).
  if (base.kind === 'FunctionCall' && FUNCTION_LATEX[base.name]) {
    return printFunctionPower(base, exponent)
  }

  const baseText = printNode(node.base)
  return `${wrap(baseText, needsScriptBaseParens(node.base))}^${scriptText(node.exponent)}`
}

function printGroup(node: Extract<MathNode, { kind: 'Group' }>): string {
  const inner = printNode(node.expression)
  switch (node.open) {
    case '(':
    case '[': {
      // O fechamento vem do próprio nó: em INTERVALO ele pode não casar com a
      // abertura (`(0, 1]` / `[0, 1)`), e fixar o par perdia o extremo aberto.
      const right = node.close === ']' ? '\\right]' : '\\right)'
      return `\\left${node.open}${inner}${right}`
    }
    case '\\langle':
      return `\\langle ${inner} \\rangle`
    default:
      // `{…}` e `\boxed` são agrupamento INVISÍVEL: imprimem só o conteúdo (o
      // chamador põe parênteses quando o contexto exigir um bloco único).
      return inner
  }
}

function printNode(node: MathNode): string {
  switch (node.kind) {
    case 'NumberLiteral':
      return node.value

    case 'Identifier':
      if (node.source !== 'command') return node.name
      // Nome cujo comando difere do sufixo (`infinity` → `\infty`).
      return SYMBOL_LATEX[node.name] ?? `\\${node.name}`

    case 'UnaryOp': {
      const operand = node.operand
      const wraps =
        operand.kind === 'BinaryOp' || operand.kind === 'UnaryOp' || operand.kind === 'Sequence'
      const op = node.op === 'pm' ? '\\pm' : node.op === 'mp' ? '\\mp' : node.op
      return `${op}${wrap(printNode(operand), wraps)}`
    }

    case 'BinaryOp': {
      // Operador escrito como comando (`\cdot`, `\neq`) leva espaço depois: sem
      // ele `\cdotx` seria um comando inexistente.
      const operator = commandOperator(OPERATOR_LATEX[node.op])
      const left = wrap(printNode(node.left), needsParensAsOperand(node.left, node.op, 'left'))
      const right = wrap(
        printNode(node.right),
        needsParensAsOperand(node.right, node.op, 'right') || node.right.kind === 'UnaryOp',
      )
      return `${left}${operator}${right}`
    }

    case 'Group':
      return printGroup(node)

    case 'FunctionCall':
      return printFunctionCall(node)

    case 'Fraction':
      return `\\frac{${printNode(node.numerator)}}{${printNode(node.denominator)}}`

    case 'Sqrt': {
      const degree = node.degree ? `[${printNode(node.degree)}]` : ''
      return `\\sqrt${degree}{${printNode(node.body)}}`
    }

    case 'Power':
      return printPower(node)

    case 'Subscript': {
      const base = wrap(printNode(node.base), needsScriptBaseParens(node.base))
      return `${base}_${scriptText(node.sub)}`
    }

    case 'AbsoluteValue':
      return `\\left|${printNode(node.body)}\\right|`

    case 'Sequence':
      return node.items.map((item) => printNode(item)).join(', ')

    case 'Integral':
      return printIntegral(node)

    case 'Summation':
      return printSummation(node)

    case 'Limit':
      return printLimit(node)

    case 'Matrix':
      return `\\begin{${node.environment}}${printRows(node.rows)}\\end{${node.environment}}`

    case 'Cases':
      return `\\begin{${node.environment}}${printRows(node.rows)}\\end{${node.environment}}`

    case 'Derivative':
      return printDerivative(node)
  }
}

/**
 * Imprime a árvore como LaTeX válido e re-parseável.
 *
 * A saída é **canônica** (`\left(…\right)` em todo agrupamento); para exibição
 * curta, use `printCompactLatex`, que aplica as regras de `latex-format.ts`.
 */
export function printLatex(node: MathNode): string {
  return printNode(node)
}

/** Versão de EXIBIÇÃO: `printLatex` + as regras cosméticas compartilhadas. */
export function printCompactLatex(node: MathNode): string {
  return compactLatex(printLatex(node))
}
