/**
 * errors.ts — erros do parser estruturado, com posição no LaTeX original.
 *
 * A vantagem prática do pipeline estruturado sobre a cadeia de regex é poder
 * apontar ONDE a entrada falhou. `LatexParseError` carrega o `span` (offset
 * inicial/fim) e o texto de origem, para que a mensagem didática mostre o
 * trecho exato em vez do erro críptico do avaliador.
 *
 * O parser lança esta exceção sempre que não consegue representar a entrada
 * (comando não suportado, expressão incompleta, grupo desbalanceado). O modo
 * dual (F2.3) captura e delega ao pipeline legado — falhar aqui é rotina, não
 * um bug.
 */

/** Intervalo `[start, end)` no LaTeX de entrada. */
export interface Span {
  start: number
  end: number
}

/** Motivo pelo qual o parser recusou a entrada. */
export type ParseErrorReason =
  | 'unsupported-command'
  | 'unexpected-token'
  | 'unexpected-end'
  | 'unbalanced-group'
  | 'missing-argument'
  | 'unsupported-node'

const REASON_LABEL: Record<ParseErrorReason, string> = {
  'unsupported-command': 'comando não suportado',
  'unexpected-token': 'token inesperado',
  'unexpected-end': 'fim inesperado da expressão',
  'unbalanced-group': 'grupo não balanceado',
  'missing-argument': 'argumento ausente',
  'unsupported-node': 'nó não representável como expressão mathjs',
}

export class LatexParseError extends Error {
  readonly reason: ParseErrorReason
  readonly span: Span
  readonly input: string

  constructor(
    reason: ParseErrorReason,
    input: string,
    span: Span,
    detail?: string,
  ) {
    const excerpt = input.slice(span.start, span.end)
    const where = `${span.start}-${span.end}`
    super(
      `[${REASON_LABEL[reason]}] ${detail ?? 'não foi possível interpretar'} ` +
        `(posição ${where}${excerpt ? `, "${excerpt}"` : ''})`,
    )
    this.name = 'LatexParseError'
    this.reason = reason
    this.span = span
    this.input = input
  }

  /** Trecho do LaTeX que causou o erro (para UI/depuração). */
  get excerpt(): string {
    return this.input.slice(this.span.start, this.span.end)
  }
}

/** `true` quando o erro veio do parser estruturado (e não de outra camada). */
export function isLatexParseError(error: unknown): error is LatexParseError {
  return error instanceof LatexParseError
}
