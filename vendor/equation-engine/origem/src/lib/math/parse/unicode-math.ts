/**
 * unicode-math.ts — caractere Unicode de matemática → token do COMANDO que o
 * parser já entende.
 *
 * Slides e material colado chegam em Unicode: `y = 2πx`, `r = cos(4θ)`,
 * `x ≤ 2`, `y = x²`. O tokenizer classificava o caractere como `unknown`, o
 * parser recusava e a equação não plotava — e isso NÃO era regressão do F4.5:
 * medido no commit anterior (`b45abab`, com o `parseLatex` vivo), a entrada
 * Unicode já não classificava, porque a normalização vivia no pipeline legado e
 * não foi substituída no caminho estruturado.
 *
 * Quem aplica a tabela é o TOKENIZER, no ponto em que ele emitia `unknown`:
 * assim o span continua sendo o do caractere original — o `domain-parser`
 * remove cláusulas de domínio por span, e uma normalização de texto deslocaria
 * todos eles.
 *
 * Só entram comandos que o parser JÁ conhece (`parser-syntax`): mapear para um
 * comando desconhecido apenas trocaria "caractere estranho" por "comando
 * desconhecido". Ensinar um comando novo é acrescentá-lo aqui E no vocabulário.
 *
 * Sobrescrito/subscrito viram DOIS tokens (`^`/`_` + símbolo) — a mesma forma
 * que `x^2`/`x_1` produz.
 */
import { type Token, type TokenKind, token } from './tokens'

/** `x²` → `x^2`, `x₁` → `x_1`: base do script e o que entra depois dela. */
const SUPERSCRIPTS: Array<[string, string]> = [
  ['⁰', '0'],
  ['¹', '1'],
  ['²', '2'],
  ['³', '3'],
  ['⁴', '4'],
  ['⁵', '5'],
  ['⁶', '6'],
  ['⁷', '7'],
  ['⁸', '8'],
  ['⁹', '9'],
  ['⁺', '+'],
  ['⁻', '-'],
  ['⁼', '='],
  ['⁽', '('],
  ['⁾', ')'],
  ['ⁿ', 'n'],
  ['ⁱ', 'i'],
]

const SUBSCRIPTS: Array<[string, string]> = [
  ['₀', '0'],
  ['₁', '1'],
  ['₂', '2'],
  ['₃', '3'],
  ['₄', '4'],
  ['₅', '5'],
  ['₆', '6'],
  ['₇', '7'],
  ['₈', '8'],
  ['₉', '9'],
  ['₊', '+'],
  ['₋', '-'],
  ['₌', '='],
  ['₍', '('],
  ['₎', ')'],
  ['ₐ', 'a'],
  ['ₑ', 'e'],
  ['ₒ', 'o'],
  ['ₓ', 'x'],
  ['ₕ', 'h'],
  ['ₖ', 'k'],
  ['ₗ', 'l'],
  ['ₘ', 'm'],
  ['ₙ', 'n'],
  ['ₚ', 'p'],
  ['ₛ', 's'],
  ['ₜ', 't'],
]

/** Comandos que o parser conhece hoje (ver `parser-syntax.ts`). */
export const UNICODE_MATH_COMMANDS: Record<string, string> = {
  // Gregas minúsculas
  'α': '\\alpha',
  'β': '\\beta',
  'γ': '\\gamma',
  'δ': '\\delta',
  'ε': '\\varepsilon',
  'ϵ': '\\epsilon',
  'ζ': '\\zeta',
  'η': '\\eta',
  'θ': '\\theta',
  'ϑ': '\\vartheta',
  'ι': '\\iota',
  'κ': '\\kappa',
  'λ': '\\lambda',
  'μ': '\\mu',
  'ν': '\\nu',
  'ξ': '\\xi',
  'π': '\\pi',
  'ρ': '\\rho',
  'σ': '\\sigma',
  'ς': '\\varsigma',
  'τ': '\\tau',
  'υ': '\\upsilon',
  'φ': '\\varphi',
  'ϕ': '\\phi',
  'χ': '\\chi',
  'ψ': '\\psi',
  'ω': '\\omega',
  // Gregas maiúsculas com forma própria (as que renderizam como letra latina
  // não têm comando: `Α` É "A" — quem as trata é o texto, não este mapa).
  'Γ': '\\Gamma',
  'Δ': '\\Delta',
  'Θ': '\\Theta',
  'Λ': '\\Lambda',
  'Ξ': '\\Xi',
  'Π': '\\Pi',
  'Σ': '\\Sigma',
  'Υ': '\\Upsilon',
  'Φ': '\\Phi',
  'Ψ': '\\Psi',
  'Ω': '\\Omega',
  // Operadores e símbolos
  '∞': '\\infty',
  '∂': '\\partial',
  '∇': '\\nabla',
  '∑': '\\sum',
  '∏': '\\prod',
  '∫': '\\int',
  '∬': '\\iint',
  '∭': '\\iiint',
  '∮': '\\oint',
  '√': '\\sqrt',
  '±': '\\pm',
  '∓': '\\mp',
  '×': '\\times',
  '÷': '\\div',
  '·': '\\cdot',
  '⋅': '\\cdot',
  '≤': '\\le',
  '≥': '\\ge',
  '≠': '\\neq',
  '∈': '\\in',
  '∅': '\\emptyset',
  '→': '\\to',
  '∀': '\\forall',
  '∃': '\\exists',
}

/** Caracteres que são um token de UM caractere (não um comando). */
const LITERALS: Record<string, { kind: TokenKind; value: string }> = {
  '−': { kind: 'operator', value: '-' },
}

function scriptTokenKind(value: string): TokenKind {
  if (/^[0-9]$/.test(value)) return 'number'
  if (value === '=') return 'relation'
  if (value === '(') return 'lparen'
  if (value === ')') return 'rparen'
  if (value === '+' || value === '-') return 'operator'
  return 'identifier'
}

const SCRIPT_BASES: Record<string, { base: '^' | '_'; value: string }> = {}
for (const [char, value] of SUPERSCRIPTS) SCRIPT_BASES[char] = { base: '^', value }
for (const [char, value] of SUBSCRIPTS) SCRIPT_BASES[char] = { base: '_', value }

/**
 * Traduz UM caractere de comando/operador Unicode nos tokens equivalentes, ou
 * `null` quando ele não está no repertório (o tokenizer emite `unknown`, como
 * antes) — ou quando ele é um sobrescrito/subscrito, que tem leitor próprio
 * (`readUnicodeScriptRun`). Os spans apontam para o caractere original.
 */
export function readUnicodeMath(char: string, start: number): Token[] | null {
  const command = UNICODE_MATH_COMMANDS[char]
  if (command) {
    return [token('command', command, start, start + char.length)]
  }

  const literal = LITERALS[char]
  if (literal) {
    return [token(literal.kind, literal.value, start, start + char.length)]
  }

  return null
}

export interface UnicodeScriptRun {
  base: '^' | '_'
  /** Índice (exclusivo) do fim da sequência de sobrescritos/subscritos. */
  end: number
  /** Tokens DEPOIS da base (`^`/`_`), sem ela. */
  tokens: Token[]
}

/**
 * Lê uma SEQUÊNCIA de sobrescritos/subscritos Unicode a partir de `index`
 * (`x²`, `x⁻¹`, `x²³`) e devolve os tokens do miolo.
 *
 * A sequência fica sob UMA base: `x⁻¹` é `^ - 1` (um único `^`), não `^ - ^ 1`.
 * Dígitos consecutivos viram UM número (`x²³` = `x^{23}`), que é o que a notação
 * significa — ler cada um como expoente separado daria `x^2*3`.
 */
export function readUnicodeScriptRun(source: string, index: number): UnicodeScriptRun | null {
  const first = SCRIPT_BASES[source[index]]
  if (!first) return null

  const tokens: Token[] = []
  let digits = ''
  let digitsStart = index
  let cursor = index

  const flushDigits = () => {
    if (!digits) return
    tokens.push(token('number', digits, digitsStart, cursor))
    digits = ''
  }

  while (cursor < source.length) {
    const char = source[cursor]
    const script = SCRIPT_BASES[char]
    if (!script || script.base !== first.base) break

    if (/^[0-9]$/.test(script.value)) {
      if (!digits) digitsStart = cursor
      digits += script.value
    } else {
      flushDigits()
      tokens.push(token(scriptTokenKind(script.value), script.value, cursor, cursor + char.length))
    }
    cursor += char.length
  }
  flushDigits()

  return { base: first.base, end: cursor, tokens }
}
