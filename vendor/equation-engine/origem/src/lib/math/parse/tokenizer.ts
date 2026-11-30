/**
 * tokenizer.ts — lexer do parser estruturado de equações (F2.1).
 *
 * Converte LaTeX cru numa lista de tokens com posição. Não interpreta
 * estrutura nem normaliza símbolos: apenas classifica e delimita.
 *
 * Garantias:
 *   - nunca lança (entrada estranha vira token `unknown`);
 *   - sempre termina com um token `eof`;
 *   - espaços e comandos de espaçamento (`\,` `\;` `\:` `\!` `\ `) são
 *     descartados — são visuais e não têm significado matemático.
 */
import { type Token, type TokenKind, token } from './tokens'
import { readUnicodeMath, readUnicodeScriptRun } from './unicode-math'

const NUMBER_PATTERN = /^[0-9]+(?:\.[0-9]+)?/

/**
 * Lê um número, incluindo as grafias que o pipeline legado normalizava
 * (`normalizeDecimalCommas` do `latex-cleaner`):
 *   - `0{,}3` e `0{.}3` (vírgula decimal entre chaves, export em pt-BR);
 *   - `.5` (sem o zero da frente).
 * Sem isto a linha caía inteira no caminho tolerante e a equação não plotava.
 */
function readNumber(source: string, index: number): { value: string; end: number } | null {
  const match = NUMBER_PATTERN.exec(source.slice(index))
  let value = match ? match[0] : ''
  let end = match ? index + match[0].length : index

  if (!match) {
    // `.5` — ponto colado a dígitos, sem parte inteira
    const leading = /^\.([0-9]+)/.exec(source.slice(index))
    if (!leading) return null
    return { value: `0.${leading[1]}`, end: index + leading[0].length }
  }

  const braced = /^\{\s*[,.]\s*\}([0-9]+)/.exec(source.slice(end))
  if (braced) {
    value += `.${braced[1]}`
    end += braced[0].length
  }
  return { value, end }
}
const LETTERS_PATTERN = /^[a-zA-Z]+/

/**
 * Comandos puramente visuais: espaçamento, delimitadores "só tamanho"
 * (`\bigl`, `\Bigr`, …) e o ponto pendurado (`\.`). São descartados como o
 * espaço em branco — não têm significado matemático. A lista é explícita de
 * propósito (um `\big[a-z]*` genérico engoliria comandos futuros).
 */
const NOISE_COMMANDS = new Set([
  '\\,',
  '\\;',
  '\\:',
  '\\!',
  '\\ ',
  '\\.',
  // Delimitadores de math display/inline (`\[ … \]`, `\( … \)`): são a
  // moldura da equação, não matemática.
  '\\[',
  '\\]',
  '\\(',
  '\\)',
  '\\quad',
  '\\qquad',
  // Posição de limite (`\\sum\\limits_{…}`) e estilo/tamanho de fonte: são
  // visuais. O pipeline legado também os remove (`simplex-ir.ts`), então sem
  // isto o parser estruturado recusava LaTeX que o legado aceitava — ex.:
  // `\\int\\limits_0^1 x^2 dx`.
  '\\limits',
  '\\nolimits',
  '\\displaystyle',
  '\\textstyle',
  '\\scriptstyle',
  '\\scriptscriptstyle',
  '\\tiny',
  '\\scriptsize',
  '\\footnotesize',
  '\\small',
  '\\normalsize',
  '\\large',
  '\\Large',
  '\\LARGE',
  '\\huge',
  '\\Huge',
  '\\mathstrut',
  '\\strut',
  '\\big',
  '\\Big',
  '\\bigg',
  '\\Bigg',
  '\\bigl',
  '\\Bigl',
  '\\biggl',
  '\\Biggl',
  '\\bigr',
  '\\Bigr',
  '\\biggr',
  '\\Biggr',
  '\\bigm',
  '\\Bigm',
  '\\biggm',
  '\\Biggm',
])

/** Caracteres simples cuja classificação é direta. */
const SINGLE_CHAR_KINDS: Record<string, TokenKind> = {
  '+': 'operator',
  '-': 'operator',
  '*': 'operator',
  '/': 'operator',
  '=': 'relation',
  '(': 'lparen',
  ')': 'rparen',
  '{': 'lbrace',
  '}': 'rbrace',
  '[': 'lbracket',
  ']': 'rbracket',
  '|': 'pipe',
  '^': 'caret',
  _: 'underscore',
  "'": 'prime',
  '′': 'prime',
  ',': 'comma',
  ';': 'semicolon',
  '&': 'ampersand',
}

/** Comandos de escape cujo significado é o próprio delimitador literal. */
const ESCAPED_DELIMITERS: Record<string, TokenKind> = {
  '{': 'lbrace',
  '}': 'rbrace',
  '|': 'pipe',
  '&': 'ampersand',
}

const WHITESPACE = new Set([' ', '\t', '\n', '\r', '\f', '\v'])

type BackslashResult =
  | { kind: 'skip'; end: number }
  | { kind: 'emit'; token: Token; end: number }

function readBackslash(source: string, index: number): BackslashResult | null {
  const next = source[index + 1]
  if (next === undefined) return null

  // `\\` separa linhas (matrizes/aligned).
  if (next === '\\') {
    return { kind: 'emit', token: token('rowbreak', '\\\\', index, index + 2), end: index + 2 }
  }

  // `\frac`, `\sin`, `\alpha`, … — nome de comando.
  if (/[a-zA-Z]/.test(next)) {
    const match = LETTERS_PATTERN.exec(source.slice(index + 1))
    const name = match ? match[0] : next
    const end = index + 1 + name.length
    if (NOISE_COMMANDS.has(`\\${name}`)) return { kind: 'skip', end }
    return { kind: 'emit', token: token('command', `\\${name}`, index, end), end }
  }

  const value = `\\${next}`
  if (NOISE_COMMANDS.has(value)) return { kind: 'skip', end: index + 2 }

  const delimiterKind = ESCAPED_DELIMITERS[next]
  return {
    kind: 'emit',
    token: token(delimiterKind ?? 'unknown', value, index, index + 2),
    end: index + 2,
  }
}

/** Reconhece `<`, `>`, `<=`, `>=`, `!=` como relação. */
function readRelation(source: string, index: number): { value: string; end: number } | null {
  const ch = source[index]
  if (ch === '<' || ch === '>') {
    const next = source[index + 1]
    if (next === '=') return { value: `${ch}=`, end: index + 2 }
    return { value: ch, end: index + 1 }
  }
  if (ch === '!') {
    return source[index + 1] === '=' ? { value: '!=', end: index + 2 } : null
  }
  return null
}

export function tokenizeLatex(input: string): Token[] {
  const source = String(input ?? '')
  const tokens: Token[] = []
  let index = 0
  // Base de script ABERTA pela última sequência Unicode (`^`/`_`): `x⁻¹` não
  // reabre o `^` no meio. Qualquer outro token fecha a sequência.
  let openScriptBase: '^' | '_' | null = null

  while (index < source.length) {
    const ch = source[index]

    if (WHITESPACE.has(ch)) {
      index += 1
      continue
    }

    if (ch === '\\') {
      const result = readBackslash(source, index)
      if (result === null) {
        tokens.push(token('unknown', '\\', index, index + 1))
        index += 1
        continue
      }
      if (result.kind === 'emit') tokens.push(result.token)
      index = result.end
      continue
    }

    const number = readNumber(source, index)
    if (number) {
      tokens.push(token('number', number.value, index, number.end))
      index = number.end
      continue
    }

    // `~` é espaço não separável do LaTeX; `;` é separador de itens (o legado
    // trocava por vírgula) — e um `;` sobrando no fim não é item nenhum.
    if (ch === '~') {
      index += 1
      continue
    }
    if (ch === ';') {
      const next = source[index + 1]
      if (next === undefined || /[)\]}\n]/.test(next)) {
        index += 1
        continue
      }
      tokens.push(token('comma', ',', index, index + 1))
      index += 1
      continue
    }

    // Ponto solto (`.`) que não é decimal: pontuação de frase do slide
    // (`y = 0.5x. + 3`), que o legado removia.
    if (ch === '.') {
      index += 1
      continue
    }

    const relation = readRelation(source, index)
    if (relation) {
      tokens.push(token('relation', relation.value, index, relation.end))
      index = relation.end
      continue
    }

    const simpleKind = SINGLE_CHAR_KINDS[ch]
    if (simpleKind) {
      tokens.push(token(simpleKind, ch, index, index + 1))
      index += 1
      continue
    }

    if (/[a-zA-Z]/.test(ch)) {
      const letters = LETTERS_PATTERN.exec(source.slice(index))
      const name = letters ? letters[0] : ch
      tokens.push(token('identifier', name, index, index + name.length))
      index += name.length
      continue
    }

    // Caractere fora do repertório: consome o code point inteiro (emoji é um
    // par surrogado em UTF-16 — fatiar por code unit geraria dois tokens).
    const codePoint = source.codePointAt(index)
    const char = codePoint === undefined ? ch : String.fromCodePoint(codePoint)

    // Unicode de MATEMÁTICA (`π`, `θ`, `≤`) vira o comando que o parser entende,
    // e sobrescrito/subscrito (`x²`, `x⁻¹`) vira `^`/`_` + miolo — sempre com o
    // span do caractere ORIGINAL (o `domain-parser` remove cláusulas por span:
    // normalizar o texto deslocaria todos). A sequência de scripts fica sob UMA
    // base, então `x⁻¹` é `^ - 1`, não `^ - ^ 1`.
    const scriptRun = readUnicodeScriptRun(source, index)
    if (scriptRun) {
      if (scriptRun.base !== openScriptBase) {
        tokens.push(
          token(
            scriptRun.base === '^' ? 'caret' : 'underscore',
            scriptRun.base,
            index,
            index + char.length,
          ),
        )
      }
      tokens.push(...scriptRun.tokens)
      openScriptBase = scriptRun.base
      index = scriptRun.end
      continue
    }
    openScriptBase = null

    const unicodeTokens = readUnicodeMath(char, index)
    if (unicodeTokens) {
      tokens.push(...unicodeTokens)
      index += char.length
      continue
    }

    tokens.push(token('unknown', char, index, index + char.length))
    index += char.length
  }

  tokens.push(token('eof', '', source.length, source.length))
  return tokens
}
