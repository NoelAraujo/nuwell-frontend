/**
 * parser.ts — parser descendente (precedência por binding power) do LaTeX
 * matemático para a AST (F2.2).
 *
 * Consome a lista de tokens do `tokenizer.ts` e produz um `MathNode`. A
 * gramática cobre o núcleo das equações do produto:
 *
 *   sequência   := binário (',' binário)*
 *   binário     := unário (OPERADOR binário)*        // + - * / = < > <= >= !=
 *   unário      := ('+' | '-') unário | potência
 *   potência    := átomo ('^' expoente | '_' átomo)*
 *   átomo       := número | letra | comando | grupo | |expr| | \frac | \sqrt
 *
 * Multiplicação implícita (`2x`, `\frac{1}{2}x`, `(x+1)(x-1)`) é resolvida como
 * operador `*` com binding power PRÓPRIO (25), entre a aditiva (20) e a
 * multiplicativa explícita (30). Isso reproduz a convenção da esquerda para a
 * direita: `x/2y` → `(x/2)*y`, mas `2x^2` → `2*(x^2)`.
 *
 * Quando a entrada usa um construto que ainda não é suportado (integral,
 * somatório, matriz, `\begin{...}`, comando desconhecido), o parser lança
 * `LatexParseError` com o span exato. O modo dual (F2.3) captura o erro e
 * delega ao pipeline legado — por isso o parser é deliberadamente conservador:
 * é melhor recusar do que interpretar errado.
 *
 * As tabelas sintáticas (precedência, comandos, ambientes) e a detecção da
 * notação de derivada vivem em `parser-syntax.ts` — ensinar um comando novo
 * normalmente é adicionar uma linha lá, sem tocar nesta máquina de parsing.
 */
import {
  type BinaryOperator,
  type Group,
  type MathNode,
  spanBetween,
  unwrapGroup,
} from './ast'
import { LatexParseError, type ParseErrorReason, type Span } from './errors'
import {
  BARE_FUNCTIONS,
  BINOMIAL_COMMANDS,
  canonicalFunctionName,
  BINDING_POWER,
  CASES_ENVIRONMENTS,
  COMMAND_OPERATORS,
  CONSTANT_IDENTIFIERS,
  DELIMITER_KINDS,
  DIGIT_TAIL_FUNCTION_NAMES,
  DOT_DERIVATIVE_COMMANDS,
  FRACTION_COMMANDS,
  FUNCTION_COMMANDS,
  FUNCTION_LETTER_NAMES,
  IMPLICIT_MULTIPLICATION_POWER,
  INTEGRAL_COMMANDS,
  LIMIT_ARROWS,
  MATRIX_ENVIRONMENTS,
  NAME_DECORATION_COMMANDS,
  SYMBOL_COMMANDS,
  TEXT_WRAPPER_COMMANDS,
  isDifferentialRun,
  matchLeibnizDerivative,
} from './parser-syntax'
import { tokenizeLatex } from './tokenizer'
import { type Token, type TokenKind } from './tokens'

type StopPredicate = (token: Token) => boolean

function spanOf(token: Token): Span {
  return { start: token.start, end: token.end }
}

/**
 * Pré-varredura: descobre nomes que a própria equação DECLARA como função, na
 * forma `nome(param1, param2) = …`. Só conta quando todos os parâmetros são
 * identificadores simples:
 *
 *   - `f(x) = x^2`        → `f` é função (aplicação)
 *   - `z(t) = 0.3t`       → `z` é função
 *   - `x(x + 1) = 4`      → NÃO é declaração: o argumento é expressão, então
 *                           segue produto
 *   - `y(0) = 1`          → NÃO: o argumento é número (é `y·0`)
 *
 * `\left`/`\right` são descartados aqui: são só o delimitador, e sem isso
 * `f\left(x\right) = x^2` (como sai de export OMML e do nosso printer) deixava
 * de ser reconhecida como declaração.
 *
 * O mesmo vale para as DECORAÇÕES do nome (`\mathbf{r}(u,v) = …`): elas são
 * transparentes no parse, então precisam ser transparentes aqui também — ver
 * `NAME_DECORATION_COMMANDS`.
 */
function collectDeclaredFunctionNames(tokens: Token[]): Set<string> {
  const names = new Set<string>()
  const skipped = new Set<number>()

  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index]
    if (token.kind === 'command' && (token.value === '\\left' || token.value === '\\right')) {
      skipped.add(index)
      continue
    }
    if (token.kind === 'command' && NAME_DECORATION_COMMANDS.has(token.value)) {
      // Descarta o COMANDO e as CHAVES (o nome interno — `r` em `\mathbf{r}` —
      // continua significativo e fica adjacente ao `(` da lista de parâmetros).
      skipped.add(index)
      if (tokens[index + 1]?.kind === 'lbrace') {
        let cursor = index + 1
        let depth = 0
        do {
          if (tokens[cursor].kind === 'lbrace') {
            depth += 1
            skipped.add(cursor)
          } else if (tokens[cursor].kind === 'rbrace') {
            depth -= 1
            skipped.add(cursor)
          }
          cursor += 1
        } while (cursor < tokens.length && depth > 0)
        index = cursor - 1
      }
    }
  }

  const significant = tokens.filter((_, index) => !skipped.has(index))

  for (let index = 0; index < significant.length - 1; index += 1) {
    const nameToken = significant[index]
    if (nameToken.kind !== 'identifier') continue
    if (significant[index + 1].kind !== 'lparen') continue

    let depth = 0
    let end = -1
    let valid = true
    let parameterCount = 0

    for (let cursor = index + 1; cursor < significant.length; cursor += 1) {
      const token = significant[cursor]

      if (token.kind === 'lparen') {
        depth += 1
        if (depth > 1) valid = false // parêntese aninhado: não é lista de parâmetros
        continue
      }
      if (token.kind === 'rparen') {
        depth -= 1
        if (depth === 0) {
          end = cursor
          break
        }
        continue
      }
      if (depth !== 1) continue

      if (token.kind === 'identifier') {
        parameterCount += 1
        continue
      }
      if (token.kind === 'comma') continue
      if (token.kind === 'command' && SYMBOL_COMMANDS[token.value]) {
        parameterCount += 1
        continue
      }
      valid = false
    }

    if (!valid || end === -1 || parameterCount === 0) continue

    const after = significant[end + 1]
    if (after && after.kind === 'relation' && after.value === '=') {
      names.add(nameToken.value)
    }
  }

  return names
}

/**
 * Operadores escritos como PALAVRA (não comando).
 *
 * `in` é a forma que a PRÓPRIA UI sugere para intervalo (`x in [0, 1]`, ver as
 * sugestões do `domain-parser`) e a que o texto do legado produzia ao trocar
 * `\in` por ` in `. Sem esta tabela a AST lia `in` como as letras `i*n` e a faixa
 * só existia por regex.
 */
const WORD_OPERATORS: Record<string, BinaryOperator> = { in: 'in' }

class Parser {
  private integralDepth = 0
  private position = 0
  private readonly tokens: Token[]
  private readonly input: string
  /** Nomes que resolvem `nome(...)` como APLICAÇÃO em vez de produto. */
  private readonly functionNames: Set<string>

  constructor(tokens: Token[], input: string) {
    this.tokens = tokens
    this.input = input
    this.functionNames = collectDeclaredFunctionNames(tokens)
    for (const name of FUNCTION_LETTER_NAMES) this.functionNames.add(name)
  }

  parse(): MathNode {
    const node = this.parseSequence()
    const trailing = this.peek()
    if (trailing.kind !== 'eof') {
      throw this.fail('unexpected-token', trailing, `token '${trailing.value}' não consumido`)
    }
    return node
  }

  // ── Níveis de precedência ────────────────────────────────────────────────

  private parseSequence(stop?: StopPredicate): MathNode {
    const first = this.parseBinary(0, stop)
    if (!this.isSeparatorAhead(stop)) return first

    const items: MathNode[] = [first]
    while (this.isSeparatorAhead(stop)) {
      this.consume() // vírgula ou `\\` de fim de linha
      items.push(this.parseBinary(0, stop))
    }
    return {
      kind: 'Sequence',
      items,
      span: spanBetween(first.span, items[items.length - 1].span),
    }
  }

  private parseBinary(minBindingPower: number, stop?: StopPredicate): MathNode {
    let left = this.parseUnary(stop)

    for (;;) {
      const token = this.peek()
      if (stop?.(token)) break

      const info = this.binaryInfo(token)
      if (!info || info.bindingPower < minBindingPower) break
      if (info.explicit) this.consume()

      const right = this.parseBinary(info.bindingPower + 1, stop)

      // `\mathbf{F}(x, y)`: como o `(` segue o grupo de formatação, o nome não
      // passou pelo caso de identificador. Se o nome é função conhecida, o
      // produto implícito é, na verdade, APLICAÇÃO.
      if (
        !info.explicit &&
        left.kind === 'Identifier' &&
        right.kind === 'Group' &&
        this.isFunctionName(left.name)
      ) {
        left = {
          kind: 'FunctionCall',
          name: canonicalFunctionName(left.name),
          argument: right.expression,
          span: spanBetween(left.span, right.span),
        }
        continue
      }

      left = {
        kind: 'BinaryOp',
        op: info.op,
        left,
        right,
        span: spanBetween(left.span, right.span),
      }
    }

    return left
  }

  /**
   * `true` quando o nome seguido de `(` deve ser APLICAÇÃO de função:
   * declarado na própria equação (`f(x) = …`), letra de convenção (`f`,`g`,`h`)
   * ou nome de várias letras (`foo`). Ver §3.3 do plano.
   */
  private isFunctionName(name: string): boolean {
    if (this.functionNames.has(name)) return true
    return (
      name.length > 1 && !CONSTANT_IDENTIFIERS.has(name) && !isDifferentialRun(name)
    )
  }

  private binaryInfo(
    token: Token,
  ): { op: BinaryOperator; bindingPower: number; explicit: boolean } | null {
    if (token.kind === 'operator' || token.kind === 'relation') {
      const bindingPower = BINDING_POWER[token.value]
      if (bindingPower === undefined) return null
      return { op: token.value as BinaryOperator, bindingPower, explicit: true }
    }

    if (token.kind === 'command') {
      const op = COMMAND_OPERATORS[token.value]
      if (op) {
        const bindingPower = BINDING_POWER[op]
        return { op, bindingPower, explicit: true }
      }
      // Não é operador: pode ser um átomo (função/símbolo) e, portanto, iniciar
      // uma multiplicação implícita — o fluxo cai no teste de justaposição.
    }

    // Operador escrito como palavra (`x in [0, 1]`): só vale em posição BINÁRIA
    // (o `in` como primeiro átomo continua sendo lido como identificador).
    if (token.kind === 'identifier') {
      const wordOp = WORD_OPERATORS[token.value]
      if (wordOp) return { op: wordOp, bindingPower: BINDING_POWER[wordOp], explicit: true }
    }

    // Justaposição: `2x`, `(x+1)(x-1)`, `\frac{1}{2}x`, `2\sin(x)`.
    if (this.startsAtom(token)) {
      return { op: '*', bindingPower: IMPLICIT_MULTIPLICATION_POWER, explicit: false }
    }

    return null
  }

  private parseUnary(stop?: StopPredicate): MathNode {
    const token = this.peek()
    if (token.kind === 'operator' && (token.value === '+' || token.value === '-')) {
      this.consume()
      const operand = this.parseUnary(stop)
      return {
        kind: 'UnaryOp',
        op: token.value,
        operand,
        span: { start: token.start, end: operand.span.end },
      }
    }

    // `\pm`/`\mp` no INÍCIO: `z = \pm\sqrt{x^2+y^2}` é a superfície de dois
    // ramos (o classificador lê o texto `+-`). O `±` tem dois usos, como o `-`.
    if (token.kind === 'command') {
      const prefix = COMMAND_OPERATORS[token.value]
      if (prefix === 'pm' || prefix === 'mp') {
        this.consume()
        const operand = this.parseUnary(stop)
        return {
          kind: 'UnaryOp',
          op: prefix,
          operand,
          span: { start: token.start, end: operand.span.end },
        }
      }
    }

    return this.parsePower(stop)
  }

  private parsePower(stop?: StopPredicate): MathNode {
    let node = this.parseAtom(stop)

    for (;;) {
      const token = this.peek()
      if (stop?.(token)) break

      if (token.kind === 'caret') {
        this.consume()
        const exponent = this.parseExponent()
        node = {
          kind: 'Power',
          base: node,
          exponent,
          span: spanBetween(node.span, exponent.span),
        }
        continue
      }

      if (token.kind === 'underscore') {
        this.consume()
        const sub = this.parseAtom()
        node = {
          kind: 'Subscript',
          base: node,
          sub,
          span: spanBetween(node.span, sub.span),
        }
        continue
      }

      // Notação de linha: `y'` (ordem 1), `y''` (ordem 2), …
      if (token.kind === 'prime') {
        let order = 0
        let end = token.start
        while (this.peek().kind === 'prime') {
          end = this.peek().end
          order += 1
          this.consume()
        }
        node = {
          kind: 'Derivative',
          order,
          argument: node,
          variable: null,
          partial: false,
          span: { start: node.span.start, end },
        }
        continue
      }

      break
    }

    return node
  }

  /** Expoente aceita sinal (`x^-1`) e um único átomo (`x^2`, `x^{2n}`). */
  private parseExponent(): MathNode {
    const token = this.peek()
    if (token.kind === 'operator' && (token.value === '+' || token.value === '-')) {
      this.consume()
      const operand = this.parseExponent()
      return {
        kind: 'UnaryOp',
        op: token.value,
        operand,
        span: { start: token.start, end: operand.span.end },
      }
    }
    return this.parseAtom()
  }

  // ── Átomos ───────────────────────────────────────────────────────────────

  private parseAtom(stop?: StopPredicate): MathNode {
    const token = this.peek()

    // Notação de NEWTON (`\dot y`, `\ddot y`, `\dddot y`) — muito comum em
    // física e no OMML exportado. É a mesma coisa que `y'`, `y''`, `y'''`, então
    // vira o MESMO nó `Derivative` (o pipeline legado já fazia essa conversão;
    // o parser estruturado recusava a equação inteira).
    const dotOrder = DOT_DERIVATIVE_COMMANDS[token.value]
    if (token.kind === 'command' && dotOrder) {
      this.consume()
      const argument = this.parsePower(stop)
      return {
        kind: 'Derivative',
        order: dotOrder,
        argument,
        variable: null,
        partial: false,
        span: { start: token.start, end: argument.span.end },
      }
    }

    if (stop?.(token)) {
      throw this.fail('unexpected-token', token, 'expressão esperada')
    }

    switch (token.kind) {
      case 'number':
        this.consume()
        return { kind: 'NumberLiteral', value: token.value, span: spanOf(token) }

      case 'identifier': {
        this.consume()
        const name = token.value
        // Função sem barra (`sin(x)`, comum em export OMML) — inclusive na
        // grafia localizada (`sen(x)`), normalizada para o nome canônico.
        // O argumento tem de estar à frente: em `\operatorname{sen}(x)` o nome
        // está DENTRO do wrapper e o argumento vem fora dos `{}` — sem esta
        // condição o parser tentava ler argumento e batia no `}` do wrapper.
        const canonical = canonicalFunctionName(name)
        if (
          (BARE_FUNCTIONS.has(name) || BARE_FUNCTIONS.has(canonical)) &&
          this.startsAtom(this.peek())
        ) {
          return this.finishFunctionCall(canonical, token)
        }

        // Aplicação de função × produto (regra explícita, ver §3.3 do plano):
        //   - nome DECLARADO como função na equação (`f(x) = …`, `z(t) = …`);
        //   - letra de convenção (`f`, `g`, `h`, `F`, `G`, `H`);
        //   - nome de várias letras (`foo(x)`), que nunca é justaposição;
        // seguidos de `(`. Qualquer outro caso (`x(x+1)`, `y(0)`, `r(r+1)`)
        // continua produto.
        if (this.peek().kind === 'lparen' && this.isFunctionName(name)) {
          return this.finishFunctionCall(name, token)
        }

        // Nome de função conhecido SEM argumento à frente: acontece quando o
        // nome vem embrulhado (`\operatorname{sen}(x)`) e o argumento está FORA
        // dos `{}`. Não pode ser desmembrado em letras — a justaposição seguinte
        // é que fecha a chamada (e é ela que canonicaliza o nome).
        if (BARE_FUNCTIONS.has(name) || BARE_FUNCTIONS.has(canonical)) {
          return {
            kind: 'Identifier',
            name,
            source: 'letter',
            span: spanOf(token),
          }
        }

        // Constante de várias letras (`pi`) ou variável de uma letra.
        if (name.length === 1 || CONSTANT_IDENTIFIERS.has(name)) {
          return {
            kind: 'Identifier',
            name,
            source: 'letter',
            span: spanOf(token),
          }
        }
        // `dx`, `dt`, `dy`: notação de diferencial (ODE/integral), não d·x. O
        // pipeline legado também preserva esses pares; desmembrá-los quebraria
        // a detecção de EDO. Ver §3.1 do plano.
        if (isDifferentialRun(name)) {
          return {
            kind: 'Identifier',
            name,
            source: 'letter',
            span: spanOf(token),
          }
        }
        // Justaposição de letras: `xy` é x·y (a multiplicação implícita é
        // resolvida aqui, não deixada para o consumidor adivinhar).
        return this.splitIdentifierIntoLetters(token)
      }

      case 'command':
        return this.parseCommand()

      case 'lparen':
        return this.parseDelimitedGroup('lparen', 'rparen', '(', ')')

      case 'lbracket':
        return this.parseDelimitedGroup('lbracket', 'rbracket', '[', ']')

      case 'lbrace':
        return this.parseDelimitedGroup('lbrace', 'rbrace', '{', '}')

      case 'pipe':
        if (!this.pipeOpensHere()) {
          throw this.fail('unbalanced-group', token, "'|' de fechamento sem abertura")
        }
        return this.parseAbsoluteValue()

      case 'eof':
        throw this.fail('unexpected-end', token)

      default:
        throw this.fail(
          'unexpected-token',
          token,
          `token '${token.value}' não inicia uma expressão`,
        )
    }
  }

  private parseDelimitedGroup(
    openKind: TokenKind,
    closeKind: TokenKind,
    open: string,
    close: string,
  ): Group {
    const openToken = this.peek()
    if (openToken.kind !== openKind) {
      throw this.fail('unbalanced-group', openToken, `esperado '${open}'`)
    }
    this.consume()
    const expression = this.parseSequence()

    // `(0, 1]` / `[0, 1)` — INTERVALO com extremo aberto: aqui o parêntese e o
    // colchete NÃO casam, e recusar custava a faixa inteira (`x \in (0, 1]` não
    // virava AST e o `domain-parser` só a via por regex). O fechamento "trocado"
    // só é aceito quando o conteúdo é uma sequência de DOIS itens — a forma de um
    // intervalo —, então `f(x]` e `(a + b]` continuam erro.
    const swapped =
      expression.kind === 'Sequence' && expression.items.length === 2
        ? this.swappedIntervalClose(open, this.peek())
        : null
    if (swapped) {
      const closeToken = this.consume()
      return {
        kind: 'Group',
        expression,
        open,
        close: swapped,
        span: { start: openToken.start, end: closeToken.end },
      }
    }

    const closeToken = this.expect(closeKind, close)
    return {
      kind: 'Group',
      expression,
      open,
      close,
      span: { start: openToken.start, end: closeToken.end },
    }
  }

  /** Fechamento "trocado" de um intervalo: `(`…`]` ou `[`…`)`. */
  private swappedIntervalClose(open: string, token: Token): string | null {
    if (open === '(' && token.kind === 'rbracket') return ']'
    if (open === '[' && token.kind === 'rparen') return ')'
    return null
  }

  private parseAbsoluteValue(): MathNode {
    const open = this.consume()
    const body = this.parseBinary(0, (token) => this.isClosingPipe(token))
    const close = this.expect('pipe', '|')
    return {
      kind: 'AbsoluteValue',
      body,
      span: { start: open.start, end: close.end },
    }
  }

  /**
   * `|` é ambíguo (`|x| + |y|`): um pipe ABRE quando o token anterior é um
   * operador/abertura/início, e FECHA quando o anterior é um valor (número,
   * letra, `)`…). Mesma heurística usada pelo pipeline legado
   * (`convertAbsoluteBars`), agora explícita e testada.
   */
  private pipeOpensHere(): boolean {
    const previous = this.position > 0 ? this.tokens[this.position - 1] : null
    if (!previous) return true
    switch (previous.kind) {
      case 'operator':
      case 'relation':
      case 'comma':
      case 'semicolon':
      case 'lparen':
      case 'lbracket':
      case 'lbrace':
      case 'caret':
      case 'underscore':
      case 'ampersand':
      case 'rowbreak':
      case 'command':
      case 'pipe':
        return true
      default:
        return false
    }
  }

  private isClosingPipe(token: Token): boolean {
    return token.kind === 'pipe' && !this.pipeOpensHere()
  }

  // ── Comandos ─────────────────────────────────────────────────────────────

  private parseCommand(): MathNode {
    const token = this.peek()
    const command = token.value

    if (command === '\\left') return this.parseLeftRight()
    if (command === '\\langle') return this.parseAngleTuple()
    if (FRACTION_COMMANDS.has(command)) return this.parseFraction()
    if (BINOMIAL_COMMANDS.has(command)) return this.parseBinomial()
    if (command === '\\sqrt') return this.parseSqrt()
    if (command === '\\abs') return this.parseAbsCommand()
    if (command === '\\boxed') return this.parseBoxed()
    if (TEXT_WRAPPER_COMMANDS.has(command)) {
      // Formatação transparente: `\mathbf{F}` vale `F`.
      this.consume()
      return this.parseRequiredArgument(command)
    }
    if (INTEGRAL_COMMANDS.has(command)) return this.parseIntegral()
    if (command === '\\sum' || command === '\\prod') return this.parseBigOperator()
    if (command === '\\lim') return this.parseLimit()
    if (command === '\\begin') return this.parseEnvironment()

    const symbol = SYMBOL_COMMANDS[command]
    if (symbol) {
      this.consume()
      return {
        kind: 'Identifier',
        name: symbol,
        source: 'command',
        span: spanOf(token),
      }
    }

    const fn = FUNCTION_COMMANDS[command]
    if (fn) return this.parseFunctionCall(fn)

    throw this.fail('unsupported-command', token, `'${command}'`)
  }

  /**
   * `\binom{n}{k}` → `combinations(n, k)`.
   *
   * O mathjs não tem o comando, mas tem a FUNÇÃO `combinations` com a mesma
   * semântica — e o backend emite `\binom` para fração OMML `type="noBar"`
   * (§0.3 do plano). Sem isto a equação caía no legado, que não conhece o
   * comando.
   */
  private parseBinomial(): MathNode {
    const command = this.consume()
    const top = this.parseRequiredArgument('\\binom')
    const bottom = this.parseRequiredArgument('\\binom')

    return {
      kind: 'FunctionCall',
      name: 'combinations',
      argument: {
        kind: 'Sequence',
        items: [top, bottom],
        span: { start: top.span.start, end: bottom.span.end },
      },
      span: { start: command.start, end: bottom.span.end },
    }
  }

  private parseFraction(): MathNode {
    const command = this.consume()
    const numerator = this.parseRequiredArgument('\\frac')
    const denominator = this.parseRequiredArgument('\\frac')

    // `\frac{dy}{dt}` é DERIVADA, não divisão (ver matchLeibnizDerivative).
    const derivative = matchLeibnizDerivative(numerator, denominator)
    if (derivative) {
      return {
        kind: 'Derivative',
        order: derivative.order,
        argument: derivative.argument,
        variable: derivative.variable,
        partial: derivative.partial,
        span: { start: command.start, end: denominator.span.end },
      }
    }

    return {
      kind: 'Fraction',
      numerator,
      denominator,
      span: { start: command.start, end: denominator.span.end },
    }
  }

  private parseSqrt(): MathNode {
    const command = this.consume()
    let degree: MathNode | null = null

    if (this.peek().kind === 'lbracket') {
      this.consume()
      degree = this.parseSequence()
      this.expect('rbracket', ']')
    }

    const body = this.parseRequiredArgument('\\sqrt')
    return {
      kind: 'Sqrt',
      degree,
      body,
      span: { start: command.start, end: body.span.end },
    }
  }

  private parseAbsCommand(): MathNode {
    const command = this.consume()
    const argument = this.parseRequiredArgument('\\abs')
    return {
      kind: 'FunctionCall',
      name: 'abs',
      argument,
      span: { start: command.start, end: argument.span.end },
    }
  }

  private parseBoxed(): MathNode {
    const command = this.consume()
    const expression = this.parseRequiredArgument('\\boxed')
    return {
      kind: 'Group',
      expression,
      open: null,
      close: null,
      span: { start: command.start, end: expression.span.end },
    }
  }

  // ── Operadores grandes e ambientes (F2.2b) ───────────────────────────────

  private parseIntegral(): MathNode {
    const command = this.consume()
    const { lower, upper } = this.parseOperatorLimits()

    // A integranda vai até o diferencial (`dx`), que delimita o fim do corpo:
    // `\int x^2 + 1\,dx` integra `x^2 + 1`, não só `x^2`.
    this.integralDepth += 1
    const integrand = this.parseBinary(0, () => this.differentialAhead())
    this.integralDepth -= 1
    const variable = this.consumeDifferential()

    return {
      kind: 'Integral',
      integrand,
      variable,
      lower,
      upper,
      span: { start: command.start, end: (variable ?? integrand).span.end },
    }
  }

  private parseBigOperator(): MathNode {
    const command = this.consume()
    const operator: 'sum' | 'prod' = command.value === '\\prod' ? 'prod' : 'sum'
    const { lower: rawLower, upper } = this.parseOperatorLimits()

    // `_{k=1}` traz índice e valor inicial juntos: separa para o nó ficar útil.
    // `_{k \geq 1}` é a mesma informação com outra notação — `n \geq 1` inclui o
    // 1, então o valor inicial é o mesmo de `n=1`.
    let index: MathNode | null = null
    let lower: MathNode | null = rawLower
    const lowered = rawLower ? unwrapGroup(rawLower) : null
    if (lowered && lowered.kind === 'BinaryOp' && (lowered.op === '=' || lowered.op === '>=')) {
      index = lowered.left
      lower = lowered.right
    }

    // O corpo é o próximo fator: em `\sum k^2 + 1`, soma `k^2` e depois soma 1.
    const body = this.parseBinary(21)

    return {
      kind: 'Summation',
      operator,
      body,
      index,
      lower,
      upper,
      span: { start: command.start, end: body.span.end },
    }
  }

  /** Lê `_limite` e `^limite` em qualquer ordem. */
  private parseOperatorLimits(): { lower: MathNode | null; upper: MathNode | null } {
    let lower: MathNode | null = null
    let upper: MathNode | null = null

    for (let step = 0; step < 2; step += 1) {
      const token = this.peek()
      if (token.kind === 'underscore' && lower === null) {
        this.consume()
        lower = unwrapGroup(this.parseAtom())
        continue
      }
      if (token.kind === 'caret' && upper === null) {
        this.consume()
        upper = unwrapGroup(this.parseExponent())
        continue
      }
      break
    }

    return { lower, upper }
  }

  private parseLimit(): MathNode {
    const command = this.consume()
    const subscriptToken = this.peek()
    if (subscriptToken.kind !== 'underscore') {
      throw this.fail('missing-argument', subscriptToken, '\\lim espera o subscrito')
    }
    this.consume()

    const open = this.peek()
    if (open.kind !== 'lbrace') {
      throw this.fail('missing-argument', open, '\\lim espera {…} no subscrito')
    }
    this.consume()

    const variable = this.parseBinary(
      0,
      (token) => token.kind === 'command' && LIMIT_ARROWS.has(token.value),
    )
    const arrow = this.peek()
    if (!(arrow.kind === 'command' && LIMIT_ARROWS.has(arrow.value))) {
      throw this.fail('unexpected-token', arrow, "esperado '\\to' no subscrito do limite")
    }
    this.consume()
    // O alvo para antes do MARCADOR DE LADO: `\lim_{x \to 0^+}` traz o `^+`
    // colado no alvo (`0`), e sem essa parada o `^` era tratado como potência —
    // o expoente ficava vazio e o parser recusava a equação inteira.
    const target = this.parseSequence((token) => this.endsLimitTarget(token))

    // Lado do limite: `\lim_{x \to 0^+}` (o marcador é informação, não ruído).
    const marker = this.limitSideMarkerAhead()
    let side: 'left' | 'right' | null = null
    if (marker) {
      for (let step = 0; step < marker.tokens; step += 1) this.consume()
      side = marker.side
    }

    this.expect('rbrace', '}')

    const body = this.parseBinary(21)

    return {
      kind: 'Limit',
      body,
      variable,
      target,
      side,
      span: { start: command.start, end: body.span.end },
    }
  }

  private parseEnvironment(): MathNode {
    const beginToken = this.consume()
    const environment = this.readBraceRawText('\\begin')

    const isMatrix = MATRIX_ENVIRONMENTS.has(environment)
    const isCases = CASES_ENVIRONMENTS.has(environment)
    if (!isMatrix && !isCases) {
      throw this.fail('unsupported-command', beginToken, `ambiente '${environment}'`)
    }

    const { rows, end } = this.parseEnvironmentRows(environment)
    const span: Span = { start: beginToken.start, end }

    return isMatrix
      ? { kind: 'Matrix', environment, rows, span }
      : { kind: 'Cases', environment, rows, span }
  }

  /**
   * O token encerra o alvo de um `\lim`: o `}` do subscrito ou o marcador de
   * lado (`\lim_{x \to 0^+}` — que NÃO é potência).
   */
  private endsLimitTarget(token: Token): boolean {
    return token.kind === 'rbrace' || this.limitSideMarkerAhead() !== null
  }

  /**
   * Marcador de LADO do limite à frente: `^+`, `^-`, `^{+}` ou `^{-}`.
   *
   * As duas grafias aparecem em fontes reais (e o printer emite a com chaves,
   * que é a inequívoca). Devolve o lado e QUANTOS tokens consumir, porque a
   * forma com chaves ocupa dois a mais.
   */
  private limitSideMarkerAhead(): { side: 'left' | 'right'; tokens: number } | null {
    if (this.peek().kind !== 'caret') return null

    // `^+` (2 tokens) ou `^{+}` (4: `^`, `{`, sinal, `}`).
    const braced = this.tokens[this.position + 1]?.kind === 'lbrace'
    const signIndex = this.position + (braced ? 2 : 1)
    const sign = this.tokens[signIndex]
    const close = this.tokens[signIndex + 1]
    if (!sign || sign.kind !== 'operator' || (sign.value !== '+' && sign.value !== '-')) {
      return null
    }
    if (!close || close.kind !== 'rbrace') return null
    return {
      side: sign.value === '+' ? 'right' : 'left',
      tokens: braced ? 4 : 2,
    }
  }

  /**
   * O próximo `&` é o marcador de ALINHAMENTO (seguido de uma relação)?
   * `x &= 1` alinha os `=` e continua a mesma célula.
   */
  private alignmentOperatorAhead(): boolean {
    const next = this.peekNext()
    if (!next) return false
    return next.kind === 'relation' || Boolean(COMMAND_OPERATORS[next.value] && next.kind === 'command')
  }

  /** Células separadas por `&`, linhas por `\\`, fechadas por `\end{nome}`. */
  private parseEnvironmentRows(environment: string): { rows: MathNode[][]; end: number } {
    const rows: MathNode[][] = []
    let row: MathNode[] = []

    for (;;) {
      let cell = this.parseBinary(
        0,
        (token) =>
          token.kind === 'ampersand' ||
          token.kind === 'rowbreak' ||
          (token.kind === 'command' && token.value === '\\end') ||
          token.kind === 'eof',
      )

      // `x &= 1` (alinhamento de `aligned`/`align`): o `&` está ANTES da relação
      // e alinha os `=` — é UMA célula (`x = 1`), não duas. Sem isto a segunda
      // célula começava com `=` e o parser recusava o sistema inteiro; é assim
      // que o OMML/LaTeX exportado escreve sistemas.
      while (this.peek().kind === 'ampersand' && this.alignmentOperatorAhead()) {
        this.consume() // '&'
        const relation = this.consume()
        const op =
          relation.kind === 'relation'
            ? (relation.value as BinaryOperator)
            : COMMAND_OPERATORS[relation.value]
        const right = this.parseBinary(BINDING_POWER[op] + 1, (token) =>
          token.kind === 'ampersand' ||
          token.kind === 'rowbreak' ||
          (token.kind === 'command' && token.value === '\\end') ||
          token.kind === 'eof',
        )
        cell = {
          kind: 'BinaryOp',
          op,
          left: cell,
          right,
          span: spanBetween(cell.span, right.span),
        }
      }

      row.push(cell)

      const token = this.peek()
      if (token.kind === 'ampersand') {
        this.consume()
        continue
      }
      if (token.kind === 'rowbreak') {
        this.consume()
        rows.push(row)
        row = []
        continue
      }
      if (token.kind === 'command' && token.value === '\\end') {
        rows.push(row)
        break
      }
      throw this.fail(
        'unbalanced-group',
        token,
        `esperado '&', '\\\\' ou '\\end' em {${environment}}`,
      )
    }

    const endToken = this.consume() // \end
    const endName = this.readBraceRawText('\\end')
    if (endName !== environment) {
      throw this.fail(
        'unbalanced-group',
        endToken,
        `\\begin{${environment}} fechado por \\end{${endName}}`,
      )
    }

    return { rows, end: this.previousEnd() }
  }

  /**
   * Lê o texto cru de `{...}` (nome de ambiente). NÃO interpreta como expressão:
   * `{matrix}` viraria `m*a*t*r*i*x` se passasse pelo parser de átomos.
   */
  private readBraceRawText(context: string): string {
    const open = this.peek()
    if (open.kind !== 'lbrace') {
      throw this.fail('missing-argument', open, `${context} espera '{'`)
    }
    this.consume()

    let text = ''
    for (;;) {
      const token = this.peek()
      if (token.kind === 'rbrace') {
        this.consume()
        return text
      }
      if (token.kind === 'eof') {
        throw this.fail('unbalanced-group', token, "esperado '}'")
      }
      text += token.value
      this.consume()
    }
  }

  /** Há um diferencial (`dx`, `d\theta`) imediatamente à frente? */
  private differentialAhead(): boolean {
    const token = this.peek()
    if (token.kind === 'identifier' && isDifferentialRun(token.value)) return true
    if (token.kind === 'identifier' && token.value === 'd') {
      const next = this.peekNext()
      return Boolean(next && next.kind === 'command' && SYMBOL_COMMANDS[next.value])
    }
    return false
  }

  /** Consome `dx` / `d\theta` e devolve a variável de integração. */
  private consumeDifferential(): MathNode | null {
    const token = this.peek()
    if (token.kind === 'identifier' && isDifferentialRun(token.value)) {
      this.consume()
      return {
        kind: 'Identifier',
        name: token.value.slice(1),
        source: 'letter',
        span: { start: token.start + 1, end: token.end },
      }
    }

    if (token.kind === 'identifier' && token.value === 'd') {
      const next = this.peekNext()
      if (next && next.kind === 'command' && SYMBOL_COMMANDS[next.value]) {
        this.consume() // d
        this.consume() // \theta
        return {
          kind: 'Identifier',
          name: SYMBOL_COMMANDS[next.value],
          source: 'command',
          span: spanOf(next),
        }
      }
    }

    return null
  }

  private previousEnd(): number {
    const previous = this.tokens[this.position - 1]
    return previous ? previous.end : this.input.length
  }

  private peekNext(): Token | null {
    return this.tokens[this.position + 1] ?? null
  }

  /** `\langle … \rangle` — a notação vetorial de uma curva paramétrica. */
  private parseAngleTuple(): MathNode {
    const open = this.consume()
    const body = this.parseSequence(
      (token) => token.kind === 'command' && token.value === '\\rangle',
    )
    const close = this.peek()
    if (!(close.kind === 'command' && close.value === '\\rangle')) {
      throw this.fail('unbalanced-group', close, "esperado '\\rangle'")
    }
    this.consume()
    return {
      kind: 'Group',
      expression: body,
      open: '\\langle',
      close: '\\rangle',
      span: { start: open.start, end: close.end },
    }
  }

  private parseLeftRight(): MathNode {
    const leftCommand = this.consume()
    const open = this.consumeDelimiter('\\left')
    // `parseSequence` (e não `parseBinary`): `\left(x, y\right)` é uma LISTA,
    // igual a `(x, y)`. Sem isso o `,` fazia o parser exigir `\right` ali.
    const body = this.parseSequence(
      (token) => token.kind === 'command' && token.value === '\\right',
    )

    const rightCommand = this.peek()
    if (!(rightCommand.kind === 'command' && rightCommand.value === '\\right')) {
      throw this.fail('unbalanced-group', rightCommand, "esperado '\\right'")
    }
    this.consume()
    const close = this.consumeDelimiter('\\right')

    // `\left| ... \right|` é valor absoluto, não um agrupamento qualquer.
    if (open.value === '|' && close.value === '|') {
      return {
        kind: 'AbsoluteValue',
        body,
        span: { start: leftCommand.start, end: close.end },
      }
    }

    return {
      kind: 'Group',
      expression: body,
      open: open.value === '.' ? null : open.value,
      close: close.value === '.' ? null : close.value,
      span: { start: leftCommand.start, end: close.end },
    }
  }

  private parseFunctionCall(name: string): MathNode {
    return this.finishFunctionCall(name, this.consume())
  }

  /** Constrói a chamada (e a potência, se houver) a partir do token do nome. */
  private finishFunctionCall(name: string, nameToken: Token): MathNode {
    let exponent: MathNode | null = null

    // `\sin^2(x)` — a potência pertence à FUNÇÃO, não ao argumento.
    if (this.peek().kind === 'caret') {
      this.consume()
      exponent = this.parseExponent()
    }

    // `\log_{10}(x)`: o subscrito vem ANTES do argumento e é a BASE do
    // logaritmo; a convenção do mathjs é `log(x, base)`. Sem isto o parser
    // recusava a notação (o `_` não inicia expressão) e a equação caía no
    // legado, que já convertia errado (`log((x), 10)`).
    let base: MathNode | null = null
    if (name === 'log' && this.peek().kind === 'underscore') {
      this.consume()
      base = unwrapGroup(this.parseAtom())
    }

    let argument = this.parseFunctionArgument(name)

    if (base) {
      const items =
        argument.kind === 'Sequence' ? [...argument.items, base] : [argument, base]
      argument = {
        kind: 'Sequence',
        items,
        span: { start: argument.span.start, end: base.span.end },
      }
    }

    const call: MathNode = {
      kind: 'FunctionCall',
      name,
      argument,
      span: { start: nameToken.start, end: argument.span.end },
    }

    if (!exponent) return call
    return {
      kind: 'Power',
      base: call,
      exponent,
      span: { start: nameToken.start, end: exponent.span.end },
    }
  }

  /** `xy` → `x * y` (cada letra herda sua fatia do span do token). */
  private splitIdentifierIntoLetters(token: Token): MathNode {
    let node: MathNode | null = null

    for (let offset = 0; offset < token.value.length; offset += 1) {
      const letter: MathNode = {
        kind: 'Identifier',
        name: token.value[offset],
        source: 'letter',
        span: { start: token.start + offset, end: token.start + offset + 1 },
      }
      node =
        node === null
          ? letter
          : {
              kind: 'BinaryOp',
              op: '*',
              left: node,
              right: letter,
              span: spanBetween(node.span, letter.span),
            }
    }

    // O tokenizer só emite identificadores com ao menos uma letra.
    return node as MathNode
  }

  private parseFunctionArgument(name: string): MathNode {
    const token = this.peek()

    if (token.kind === 'lparen') {
      return this.parseDelimitedGroup('lparen', 'rparen', '(', ')').expression
    }
    if (token.kind === 'lbrace') {
      return this.parseRequiredArgument(`\\${name}`)
    }

    // `\sin x` sem parênteses: aplica ao próximo fator. Inclui potência, então
    // `\sin x^2` é `sin(x^2)`.
    let argument = this.parsePower()

    // ...e ao PRODUTO justaposto que vem logo depois, que é a convenção da
    // notação: `\cos 2t` é `cos(2t)`, não `cos(2)·t` (era o que o legado lia e o
    // que `5\cos 2t` do slide espera). A coleta PARA em outra função
    // (`\sin x\cos x` são dois fatores) e em grupos/frações — só números e
    // símbolos colados entram.
    for (;;) {
      const next = this.peek()
      const isJuxtaposedNumber = next.kind === 'number'
      const isJuxtaposedSymbol =
        next.kind === 'identifier'
          ? !this.isFunctionName(next.value) && !BARE_FUNCTIONS.has(canonicalFunctionName(next.value))
          : next.kind === 'command' && Boolean(SYMBOL_COMMANDS[next.value])
      if (!isJuxtaposedNumber && !isJuxtaposedSymbol) break
      // Dentro de uma integral, `dx`/`d\theta` fecha a integranda: `\sin x\,dx`
      // não é o seno de `x·dx`.
      if (this.integralDepth > 0 && this.differentialAhead()) break
      if (next.kind === 'command' && (FUNCTION_COMMANDS[next.value] || next.value === '\\left')) break

      const factor = this.parsePower()
      argument = {
        kind: 'BinaryOp',
        op: '*',
        left: argument,
        right: factor,
        span: spanBetween(argument.span, factor.span),
      }
    }

    return argument
  }

  /** Argumento obrigatório: `{...}` ou um único átomo (LaTeX permite `\frac a b`). */
  private parseRequiredArgument(context: string): MathNode {
    const token = this.peek()

    if (token.kind === 'lbrace') {
      const open = this.consume()
      const expression = this.parseSequence()
      const close = this.expect('rbrace', '}')
      // Os braces são sintaxe do argumento, não delimitador visual: devolve a
      // expressão interna, mas mantém o span cobrindo o grupo.
      return { ...expression, span: { start: open.start, end: close.end } }
    }

    if (token.kind === 'eof' || token.kind === 'rbrace') {
      throw this.fail('missing-argument', token, `${context} espera um argumento`)
    }

    return this.parseAtom()
  }

  // ── Utilidades ───────────────────────────────────────────────────────────

  private consumeDelimiter(context: string): Token {
    const token = this.peek()
    if (DELIMITER_KINDS.includes(token.kind)) {
      this.consume()
      return token
    }
    // `\left.` / `\right.` = delimitador invisível.
    if (token.kind === 'unknown' && token.value === '.') {
      this.consume()
      return token
    }
    throw this.fail('unexpected-token', token, `${context} espera um delimitador`)
  }

  private expect(kind: TokenKind, label: string): Token {
    const token = this.peek()
    if (token.kind !== kind) {
      throw this.fail('unbalanced-group', token, `esperado '${label}'`)
    }
    this.consume()
    return token
  }

  /**
   * Separador de expressões no mesmo nível: vírgula (paramétricas, listas) ou
   * `\\` (equações em linhas, comuns em export de slides).
   */
  private isSeparatorAhead(stop?: StopPredicate): boolean {
    const token = this.peek()
    if (stop?.(token)) return false
    return token.kind === 'comma' || token.kind === 'rowbreak'
  }

  private startsAtom(token: Token): boolean {
    switch (token.kind) {
      case 'number':
      case 'identifier':
      case 'command':
      case 'lparen':
      case 'lbracket':
      case 'lbrace':
      case 'pipe':
        return true
      default:
        return false
    }
  }

  private peek(): Token {
    const token = this.tokens[this.position]
    // O tokenizer sempre termina em `eof`; a guarda cobre tokens vazios.
    return token ?? { kind: 'eof', value: '', start: this.input.length, end: this.input.length }
  }

  private consume(): Token {
    const token = this.peek()
    this.position += 1
    return token
  }

  private fail(reason: ParseErrorReason, token: Token, detail?: string): LatexParseError {
    return new LatexParseError(reason, this.input, spanOf(token), detail)
  }
}

/**
 * Funde `identificador` + `número` COLADOS quando o conjunto é um nome de função
 * que termina em dígito (`atan2`, `log2`, `log10`).
 *
 * O tokenizer para o run de letras no dígito (`atan2` → `atan` + `2`) — correto
 * em LaTeX (`x2` é `x·2`) — mas nesses nomes o dígito FAZ PARTE do nome. Sem a
 * fusão, `atan2(x, 1)` era lido como `atan(2)·(x, 1)`.
 */
function mergeDigitTailFunctionNames(tokens: Token[]): Token[] {
  const merged: Token[] = []

  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index]
    const next = tokens[index + 1]
    const isDigitTail =
      token.kind === 'identifier' &&
      next?.kind === 'number' &&
      next.start === token.end &&
      DIGIT_TAIL_FUNCTION_NAMES.has(`${token.value}${next.value}`)

    if (isDigitTail) {
      merged.push({ ...token, value: `${token.value}${next.value}`, end: next.end })
      index += 1
      continue
    }

    merged.push(token)
  }

  return merged
}

/** Converte LaTeX em AST. Lança `LatexParseError` quando não consegue. */
export function parseLatexToAst(latex: string): MathNode {
  const source = String(latex ?? '')
  return new Parser(mergeDigitTailFunctionNames(tokenizeLatex(source)), source).parse()
}

/**
 * Versão tolerante: devolve `null` em vez de lançar. É a forma usada pelo modo
 * dual (F2.3) para decidir se vale a pena seguir com o parser estruturado.
 */
export function tryParseLatexToAst(latex: string): MathNode | null {
  try {
    return parseLatexToAst(latex)
  } catch (error) {
    if (error instanceof LatexParseError) return null
    throw error
  }
}
