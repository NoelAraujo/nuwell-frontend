/**
 * parser-syntax.ts — tabelas e helpers sintáticos do parser (F2.5).
 *
 * Concentra o conhecimento LÉXICO-SINTÁTICO do LaTeX aceito: precedências,
 * comandos que são operadores/símbolos/funções, ambientes e a detecção da
 * notação de derivada. O `parser.ts` fica só com a máquina de parsing.
 *
 * Manter isso separado tem uma consequência prática: para ensinar um comando
 * novo ao parser, na maioria dos casos basta adicionar uma linha numa tabela
 * daqui — sem tocar na lógica de precedência.
 */
import { type BinaryOperator, type MathNode, unwrapGroup } from './ast'
import { type TokenKind } from './tokens'

/** Precedência dos operadores explícitos (maior = liga mais forte). */
export const BINDING_POWER: Record<string, number> = {
  '=': 10,
  '!=': 10,
  '<': 10,
  '<=': 10,
  '>': 10,
  '>=': 10,
  // Pertencimento (`t \in \mathbb{R}`) é relação, não operador aritmético.
  in: 10,
  // `±`/`∓` ligam como a soma (é um sinal com dois valores).
  pm: 20,
  mp: 20,
  '+': 20,
  '-': 20,
  '*': 30,
  '/': 30,
}

/**
 * Multiplicação por justaposição fica ENTRE a aditiva (20) e a multiplicativa
 * explícita (30): assim `1/2x` é `(1/2)*x` (esquerda→direita) e `2x^2` é
 * `2*(x^2)` (a potência liga mais forte).
 */
export const IMPLICIT_MULTIPLICATION_POWER = 25

/** Comandos que são operadores/relações escritos como comando. */
export const COMMAND_OPERATORS: Record<string, BinaryOperator> = {
  '\\cdot': '*',
  '\\times': '*',
  '\\div': '/',
  '\\neq': '!=',
  '\\ne': '!=',
  '\\leq': '<=',
  '\\le': '<=',
  '\\geq': '>=',
  '\\ge': '>=',
  '\\lt': '<',
  '\\gt': '>',
  // `\in`/`∈`: pertencimento. O mathjs NÃO tem essa relação, então o printer a
  // recusa — ela existe para a AST (detectores) ler a linha inteira, inclusive a
  // cláusula de domínio (`t \in \mathbb{R}`), sem depender de o texto legado
  // tê-la descartado.
  '\\in': 'in',
  // `±`/`∓`: o mathjs não tem operador equivalente (quem lê é o detector de
  // superfície `±`, que espera o texto `+-`).
  '\\pm': 'pm',
  '\\mp': 'mp',
}

/**
 * Comandos de formatação que envolvem o argumento sem mudar a matemática
 * (`\mathbf{F}` é o símbolo `F`; `\vec{F}` idem). São transparentes.
 */
export const TEXT_WRAPPER_COMMANDS = new Set([
  // Acentos/decorações: o símbolo por baixo é o mesmo (`\hat{x}` é `x` com
  // chapéu). Sem isto o parser recusava a equação e o legado escrevia
  // `hat(x)`, que o mathjs não avalia — equação com acento não plotava.
  '\\hat',
  '\\widehat',
  '\\bar',
  '\\overline',
  '\\underline',
  '\\tilde',
  '\\widetilde',
  '\\breve',
  '\\check',
  '\\mathbf',
  '\\mathrm',
  '\\mathit',
  '\\mathsf',
  '\\mathtt',
  '\\mathbb',
  '\\mathcal',
  '\\boldsymbol',
  '\\vec',
  '\\text',
  '\\textbf',
  '\\operatorname',
])

/**
 * Subconjunto de `TEXT_WRAPPER_COMMANDS` que decora o NOME de uma variável ou
 * função (`\mathbf{r}` vale `r`, `\vec{F}` vale `F`).
 *
 * O parser já os trata como transparentes, mas a PRÉ-VARREDURA de declarações
 * (`collectDeclaredFunctionNames`) lê os tokens crus: sem ignorá-los,
 * `\mathbf{r}(u,v) = …` — como sai do export OMML e dos slides — não era
 * reconhecida como declaração e `r(u,v)` virava o PRODUTO `r\cdot(u,v)`.
 *
 * `\text` e `\operatorname` ficam FORA de propósito: o conteúdo deles é TEXTO
 * (nome de função escrito por extenso), não o nome de um símbolo.
 */
export const NAME_DECORATION_COMMANDS = new Set([
  '\\mathbf',
  '\\mathit',
  '\\mathrm',
  '\\mathsf',
  '\\mathtt',
  '\\mathbb',
  '\\mathcal',
  '\\boldsymbol',
  '\\vec',
  '\\hat',
  '\\widehat',
  '\\bar',
  '\\overline',
  '\\underline',
  '\\tilde',
  '\\widetilde',
  '\\breve',
  '\\check',
])

/** Comandos que representam símbolos (não funções). */
export const SYMBOL_COMMANDS: Record<string, string> = {
  '\\alpha': 'alpha',
  '\\beta': 'beta',
  '\\gamma': 'gamma',
  '\\delta': 'delta',
  '\\epsilon': 'epsilon',
  '\\varepsilon': 'epsilon',
  '\\zeta': 'zeta',
  '\\eta': 'eta',
  '\\theta': 'theta',
  '\\vartheta': 'theta',
  '\\iota': 'iota',
  '\\kappa': 'kappa',
  '\\lambda': 'lambda',
  '\\mu': 'mu',
  '\\nu': 'nu',
  '\\xi': 'xi',
  '\\pi': 'pi',
  '\\rho': 'rho',
  '\\sigma': 'sigma',
  '\\tau': 'tau',
  '\\upsilon': 'upsilon',
  '\\phi': 'phi',
  '\\varphi': 'phi',
  '\\chi': 'chi',
  '\\psi': 'psi',
  '\\omega': 'omega',
  '\\Gamma': 'Gamma',
  '\\Delta': 'Delta',
  '\\Theta': 'Theta',
  '\\Lambda': 'Lambda',
  '\\Xi': 'Xi',
  '\\Pi': 'Pi',
  '\\Sigma': 'Sigma',
  '\\Upsilon': 'Upsilon',
  '\\Phi': 'Phi',
  '\\Psi': 'Psi',
  '\\Omega': 'Omega',
  // Uppercase sem forma grega propria no LaTeX/KaTeX: `\Alpha` RENDERIZA "A"
  // (a fonte chama essas de `greekUpper`). Os nomes canonicos sao as LETRAS —
  // inventar um simbolo `Alpha` sairia do vocabulario do mathjs.
  '\\Alpha': 'A',
  '\\Beta': 'B',
  '\\Epsilon': 'E',
  '\\Zeta': 'Z',
  '\\Eta': 'H',
  '\\Iota': 'I',
  '\\Kappa': 'K',
  '\\Mu': 'M',
  '\\Nu': 'N',
  '\\Rho': 'P',
  '\\Tau': 'T',
  '\\Chi': 'X',
  // Variantes: mesma politica de `\varepsilon`/`\varphi` (colapsam no nome
  // canonico; as duas renderizam o mesmo glifo).
  '\\varTheta': 'theta',
  '\\varsigma': 'sigma',
  '\\emptyset': 'emptyset',
  '\\nexists': 'nexists',
  '\\infty': 'infinity',
  '\\partial': 'partial',
  '\\nabla': 'nabla',
  '\\forall': 'forall',
  '\\exists': 'exists',
}

/**
 * Comandos de ACENTO de derivada (notação de Newton): `\dot y` = `y'`,
 * `\ddot y` = `y''`, `\dddot y` = `y'''`. A ordem vem no valor.
 */
export const DOT_DERIVATIVE_COMMANDS: Record<string, number> = {
  '\\dot': 1,
  '\\ddot': 2,
  '\\dddot': 3,
}

/** Comandos que representam funções de um argumento. */
export const FUNCTION_COMMANDS: Record<string, string> = {
  '\\sin': 'sin',
  '\\cos': 'cos',
  '\\tan': 'tan',
  '\\cot': 'cot',
  '\\sec': 'sec',
  '\\csc': 'csc',
  '\\arcsin': 'arcsin',
  '\\arccos': 'arccos',
  '\\arctan': 'arctan',
  '\\asin': 'asin',
  '\\acos': 'acos',
  '\\atan': 'atan',
  '\\sinh': 'sinh',
  '\\cosh': 'cosh',
  '\\tanh': 'tanh',
  '\\log': 'log',
  '\\ln': 'ln',
  '\\exp': 'exp',
  '\\det': 'det',
  '\\max': 'max',
  '\\min': 'min',
  '\\gcd': 'gcd',
  // Operadores de álgebra linear/ordem que o OMML do backend já sabe escrever
  // (`postProcessLatex` converte `ker` → `\ker`, …). Sem estas linhas, a equação
  // do slide morria em "comando não suportado" — o teste de contrato
  // `__contract__/backend-vocabulary.contract.test.ts` trava a divergência.
  '\\ker': 'ker',
  '\\dim': 'dim',
  '\\sup': 'sup',
  '\\inf': 'inf',
}

/**
 * Grafias LOCALIZADAS de função (pt-BR/es) que viram o nome canônico.
 *
 * `\operatorname{sen}` é a grafia padrão em documento em português; sem esta
 * tabela a equação era ACEITA e não plotava (`sen` não é nome do mathjs). A
 * normalização acontece no PARSER, então a AST guarda o nome canônico e todos os
 * consumidores (printers, features, detectores) ficam consistentes.
 *
 * Reverter = apagar este bloco e o espelho no conversor legado.
 */
export const LOCALIZED_FUNCTION_ALIASES: Record<string, string> = {
  sen: 'sin',
  senh: 'sinh',
  tg: 'tan',
  tgh: 'tanh',
  cotg: 'cot',
  cotanh: 'coth',
  cossec: 'csc',
  arcsen: 'arcsin',
  arctg: 'arctan',
}

/** Nome canônico de uma função (resolve a grafia localizada). */
export function canonicalFunctionName(name: string): string {
  return LOCALIZED_FUNCTION_ALIASES[name] ?? name
}

export const FRACTION_COMMANDS = new Set(['\\frac', '\\dfrac', '\\tfrac'])

/**
 * Coeficiente binomial `\binom{n}{k}` — o mathjs chama isso de `combinations`.
 * O backend emite `\binom` para fração OMML `type="noBar"` (§0.3 do plano).
 */
export const BINOMIAL_COMMANDS = new Set(['\\binom', '\\dbinom', '\\tbinom'])

/** Comandos de integral reconhecidos (todos viram o mesmo nó `Integral`). */
export const INTEGRAL_COMMANDS = new Set(['\\int', '\\iint', '\\iiint', '\\oint'])

/** Limites válidos do subscrito de `\lim`. */
export const LIMIT_ARROWS = new Set(['\\to', '\\rightarrow'])

/** Ambientes que viram nó `Matrix`. */
export const MATRIX_ENVIRONMENTS = new Set([
  'matrix',
  // `smallmatrix` é a mesma matriz em corpo menor (comum em linhas de texto).
  'smallmatrix',
  'pmatrix',
  'bmatrix',
  'Bmatrix',
  'vmatrix',
  'Vmatrix',
])

/** Ambientes que viram nó `Cases`. */
export const CASES_ENVIRONMENTS = new Set([
  'cases',
  'aligned',
  'align',
  'gathered',
  'array',
])

/**
 * Nomes de função que podem aparecer SEM barra invertida (vêm assim de alguns
 * exports OMML). São reconhecidos como chamada de função.
 */
export const BARE_FUNCTIONS = new Set([  'sin',
  'cos',
  'tan',
  'cot',
  'sec',
  'csc',
  'arcsin',
  'arccos',
  'arctan',
  'asin',
  'acos',
  'atan',
  'sinh',
  'cosh',
  'tanh',
  'log',
  'ln',
  'exp',
  'abs',
  'max',
  'min',
])

/**
 * Funções cujo NOME TERMINA EM DÍGITO (`atan2`, `log10`, `log2`).
 *
 * O tokenizer lê um run de letras e para no dígito (`atan2` → `atan` + `2`), o
 * que em LaTeX está certo: `x2` é `x·2`. Para estes nomes, porém, o dígito faz
 * parte do nome — sem a fusão, `atan2(x, 1)` virava `atan(2)·(x, 1)` (o `atan`
 * aplicado ao `2` como função sem barra) e a expressão chegava errada ao plot.
 * Os dois conversores legados já conheciam esses nomes (F2.10); isto alinha o
 * parser.
 */
export const DIGIT_TAIL_FUNCTION_NAMES = new Set(['atan2', 'log2', 'log10'])

/**
 * Identificadores de várias letras que são um ÚNICO símbolo (constante), não
 * uma justaposição. Sem esta lista, `pi` viraria `p*i`.
 */
export const CONSTANT_IDENTIFIERS = new Set(['pi', 'PI', 'infinity', 'Infinity'])

/**
 * Letras convencionalmente usadas para FUNÇÃO na matemática. Seguidas de `(`
 * viram aplicação (`y = f(x)`, `h(t)`), enquanto as demais letras seguidas de
 * `(` são produto (`x(x+1)`, `r(r+1)`).
 *
 * Ver REFACTORING.md (Fase 7, parser-refactor — fechado; decisão de produto).
 */
export const FUNCTION_LETTER_NAMES = new Set(['f', 'g', 'h', 'F', 'G', 'H'])

/** Delimitadores aceitos por `\left`/`\right`. */
export const DELIMITER_KINDS: TokenKind[] = [
  'lparen',
  'rparen',
  'lbracket',
  'rbracket',
  'lbrace',
  'rbrace',
  'pipe',
]

/** `dx`, `dt`, `dy`… são par diferencial (d + uma letra), não produto. */
export function isDifferentialRun(name: string): boolean {
  return name.length === 2 && name[0] === 'd' && /[a-zA-Z]/.test(name[1])
}

/** Nome da variável se o nó for um diferencial (`dx` → `x`); senão null. */
function differentialVariableName(node: MathNode): string | null {
  const inner = unwrapGroup(node)
  if (inner.kind === 'Identifier' && isDifferentialRun(inner.name)) {
    return inner.name.slice(1)
  }
  return null
}

/** Cria um `Identifier` reaproveitando o span do nó de origem. */
function identifierAt(name: string, source: MathNode): MathNode {
  return { kind: 'Identifier', name, source: 'letter', span: source.span }
}

/**
 * Reconhece a notação de Leibniz dentro de `\frac`:
 *   - `\frac{dy}{dt}`        → Derivative(1, y, t, parcial=false)
 *   - `\frac{d^2y}{dt^2}`    → Derivative(2, y, t, parcial=false)
 *   - `\frac{\partial u}{\partial t}`       → Derivative(1, u, t, parcial=true)
 *   - `\frac{\partial^2 u}{\partial x^2}`   → Derivative(2, u, x, parcial=true)
 * Qualquer outra fração (inclusive `\frac{dx}{f(x)}`) continua `Fraction`.
 */
export interface LeibnizDerivative {
  order: number
  argument: MathNode
  variable: MathNode
  partial: boolean
}

const PARTIAL_SYMBOL = 'partial'

/** Nó é o identificador de comando `\partial`? */
function isPartialOperator(node: MathNode): boolean {
  const inner = unwrapGroup(node)
  return inner.kind === 'Identifier' && inner.name === PARTIAL_SYMBOL
}

/** Lê o argumento de `\partial X` (produto da notação parcial). */
function partialOperand(node: MathNode): MathNode | null {
  const inner = unwrapGroup(node)
  if (inner.kind !== 'BinaryOp' || inner.op !== '*') return null
  if (!isPartialOperator(inner.left)) return null
  return inner.right
}

/** Ordem 1: `dy/dt` (total) ou `\partial u/\partial t` (parcial). */
function matchFirstOrder(
  numerator: MathNode,
  denominator: MathNode,
): LeibnizDerivative | null {
  const numeratorVariable = differentialVariableName(numerator)
  const denominatorVariable = differentialVariableName(denominator)
  if (numeratorVariable && denominatorVariable) {
    return {
      order: 1,
      argument: identifierAt(numeratorVariable, numerator),
      variable: identifierAt(denominatorVariable, denominator),
      partial: false,
    }
  }

  const numeratorArgument = partialOperand(numerator)
  const denominatorArgument = partialOperand(denominator)
  const denominatorInner = denominatorArgument ? unwrapGroup(denominatorArgument) : null
  if (numeratorArgument && denominatorInner && denominatorInner.kind === 'Identifier') {
    return {
      order: 1,
      argument: numeratorArgument,
      variable: identifierAt(denominatorInner.name, denominatorInner),
      partial: true,
    }
  }

  return null
}

/**
 * Ordem n: `d^n f / dt^n` (total) ou `\partial^n f / \partial var^n` (parcial).
 * A forma do denominador difere entre as duas: no total é uma potência
 * (`dt^2`); no parcial é um produto (`\partial x^2`).
 */
function matchHigherOrder(
  numerator: MathNode,
  denominator: MathNode,
  operator: 'total' | 'partial',
): LeibnizDerivative | null {
  const numeratorInner = unwrapGroup(numerator)
  if (numeratorInner.kind !== 'BinaryOp' || numeratorInner.op !== '*') return null

  const numeratorPower = unwrapGroup(numeratorInner.left)
  if (numeratorPower.kind !== 'Power') return null

  const numeratorBase = unwrapGroup(numeratorPower.base)
  const numeratorExponent = unwrapGroup(numeratorPower.exponent)
  if (numeratorBase.kind !== 'Identifier' || numeratorExponent.kind !== 'NumberLiteral') {
    return null
  }

  const order = Number(numeratorExponent.value)
  if (!Number.isInteger(order) || order < 1) return null

  if (operator === 'total') {
    if (numeratorBase.name !== 'd') return null
    const denominatorInner = unwrapGroup(denominator)
    if (denominatorInner.kind !== 'Power') return null
    const denominatorBase = unwrapGroup(denominatorInner.base)
    const denominatorExponent = unwrapGroup(denominatorInner.exponent)
    if (denominatorBase.kind !== 'Identifier' || !isDifferentialRun(denominatorBase.name)) {
      return null
    }
    if (
      denominatorExponent.kind !== 'NumberLiteral' ||
      Number(denominatorExponent.value) !== order
    ) {
      return null
    }
    return {
      order,
      argument: numeratorInner.right,
      variable: identifierAt(denominatorBase.name.slice(1), denominatorBase),
      partial: false,
    }
  }

  if (numeratorBase.name !== PARTIAL_SYMBOL) return null
  const denominatorInner = unwrapGroup(denominator)
  if (denominatorInner.kind !== 'BinaryOp' || denominatorInner.op !== '*') return null
  if (!isPartialOperator(denominatorInner.left)) return null

  const denominatorPower = unwrapGroup(denominatorInner.right)
  if (denominatorPower.kind !== 'Power') return null
  const denominatorBase = unwrapGroup(denominatorPower.base)
  const denominatorExponent = unwrapGroup(denominatorPower.exponent)
  if (denominatorBase.kind !== 'Identifier') return null
  if (
    denominatorExponent.kind !== 'NumberLiteral' ||
    Number(denominatorExponent.value) !== order
  ) {
    return null
  }

  return {
    order,
    argument: numeratorInner.right,
    variable: identifierAt(denominatorBase.name, denominatorBase),
    partial: true,
  }
}

export function matchLeibnizDerivative(
  numerator: MathNode,
  denominator: MathNode,
): LeibnizDerivative | null {
  return (
    matchFirstOrder(numerator, denominator) ??
    matchHigherOrder(numerator, denominator, 'total') ??
    matchHigherOrder(numerator, denominator, 'partial')
  )
}
