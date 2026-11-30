/**
 * tokens.ts — tipos do lexer do parser estruturado de equações (F2.1).
 *
 * O lexer é a primeira etapa do pipeline descrito em
 * `REFACTORING.md` (Fase 7, parser-refactor — fechado). Transforma o LaTeX cru numa lista plana de
 * tokens com posição (`start`/`end`), sem tentar entender estrutura. Toda a
 * estrutura (grupos, frações, expoentes) é responsabilidade do parser (F2.2).
 *
 * Duas regras de projeto:
 *   1. o lexer NUNCA lança — caractere desconhecido vira `unknown`, para que o
 *      parser possa recusar a entrada e o pipeline cair no caminho legado;
 *   2. toda decisão ambígua fica para o parser (ex.: `sin`/`xy` são
 *      identificadores; quem sabe que `sin` é função é o parser).
 */

export type TokenKind =
  | 'number'
  | 'identifier'
  | 'command'
  | 'operator'
  | 'relation'
  | 'lparen'
  | 'rparen'
  | 'lbrace'
  | 'rbrace'
  | 'lbracket'
  | 'rbracket'
  | 'pipe'
  | 'caret'
  | 'underscore'
  | 'prime'
  | 'comma'
  | 'semicolon'
  | 'ampersand'
  | 'rowbreak'
  | 'unknown'
  | 'eof'

export interface Token {
  kind: TokenKind
  /** Texto cru do token, sem normalização (ex.: `\frac`, `12`, `+`). */
  value: string
  /** Índice do primeiro caractere no LaTeX de entrada. */
  start: number
  /** Índice exclusivo do fim do token no LaTeX de entrada. */
  end: number
}

/** Constrói um token (evita repetição nos pontos de emissão do lexer). */
export function token(
  kind: TokenKind,
  value: string,
  start: number,
  end: number,
): Token {
  return { kind, value, start, end }
}

/** Um símbolo é um token que pode carregar valor matemático (número/letra). */
export function isValueToken(t: Token): boolean {
  return t.kind === 'number' || t.kind === 'identifier' || t.kind === 'command'
}
