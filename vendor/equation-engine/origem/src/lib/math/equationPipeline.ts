/**
 * equationPipeline.ts — costura de migração entre o pipeline legado e o parser
 * estruturado (F2.3).
 *
 * O parser estruturado (`src/lib/math/parse/`) é deliberadamente conservador:
 * RECUSA o que não entende (`LatexParseError`) e o printer FALHA com erro
 * tipado (`unsupported-node`) no que ainda não tem forma mathjs. Esta camada
 * transforma as duas situações no mesmo sinal — "caiu no fallback" — para que um
 * consumidor possa migrar sem risco: quando o estruturado não cobre, o resultado
 * é o fallback que ELE declarou (ou a linha crua, quando não declarou nenhum).
 *
 * Quando o estruturado cobre, o resultado PODE divergir do legado (as classes
 * estão medidas no plano parser-refactor, concluído — ver `REFACTORING.md` Fase 7); por isso a virada foi
 * por consumidor, um a um, e cada um DECLARA o próprio fallback (`options.legacy`).
 *
 * O padrão mudou no fecho da fatura do F4.5: quem não declara preferência usa o
 * ESTRUTURADO, e quem não declara fallback recebe a **linha crua** — a tolerância
 * medida para as duas classes que ainda caem aqui (texto não matemático e LaTeX
 * incompleto: mesmo desfecho de antes, nenhum candidato). Antes o padrão era
 * `toMathJsExpr(parseLatex(raw))`; com isso `parseLatex` perdeu o último caminho
 * alcançável da PRODUÇÃO (só testes/goldens ainda o usam como referência).
 */
import { isLatexParseError } from './parse/errors'
import { toMathJsExpression } from './parse/mathjs-printer'
import { parseLatexToAst } from './parse/parser'

/**
 * De onde veio a expressão:
 *   - `structured`: o printer do mathjs (compila e avalia);
 *   - `consumer`: a notação que os CONSUMIDORES leem, para o que o mathjs não tem
 *     (`x''`, `int(…)`, `sum_{…}^(…)`, `lim_{…}`, linhas de `cases`, subscrito
 *     que não fecha identificador) — ver `MathJsNotation` no printer;
 *   - `legacy`: o pipeline antigo (último recurso).
 */
export type EquationMode = 'legacy' | 'structured' | 'consumer'

export interface EquationExpression {
  /** Expressão mathjs final, sempre pronta para uso. */
  expression: string
  /** De onde veio: pipeline legado ou parser estruturado. */
  mode: EquationMode
  /** Motivo do fallback (null quando não houve fallback). */
  fallbackReason: string | null
}

export interface EquationPipelineOptions {
  /**
   * `structured` (padrão) usa o parser novo, com fallback automático;
   * `legacy` força a conversão legada pelo fallback declarado.
   */
  prefer?: EquationMode
  /**
   * Fallback do PRÓPRIO consumidor, para o que o estruturado não cobre.
   * Consumidores que convertem FRAGMENTOS já extraídos (ex.: só o lado esquerdo
   * de uma equação) passam o próprio `toMathJsExpr` para preservar o
   * comportamento que já tinham — foi o que a migração por partes revelou.
   * Sem ele, a linha crua volta (tolerância medida, ver `rawLineFallback`).
   */
  legacy?: (rawLatex: string) => string
}

/**
 * Fallback padrão: devolve a **linha crua**.
 *
 * É a decisão de tolerância do F4.5, medida para as 2 classes que ainda chegam
 * aqui (texto sem matemática e LaTeX incompleto): o consumidor não ganha
 * candidato com nem sem conversão, e a validação continua dando a mensagem dela.
 * Não usa `parseLatex` de propósito.
 */
function rawLineFallback(rawLatex: string): string {
  return String(rawLatex ?? '')
}

/**
 * Converte LaTeX em expressão mathjs, preferindo o parser estruturado quando
 * pedido e caindo no legado sempre que o novo não cobrir a entrada.
 */
export function toMathJsExpressionMigrating(
  rawLatex: string,
  options: EquationPipelineOptions = {},
): EquationExpression {
  const prefer = options.prefer ?? 'structured'
  const legacy = options.legacy ?? rawLineFallback

  if (prefer === 'legacy') {
    return { expression: legacy(rawLatex), mode: 'legacy', fallbackReason: null }
  }

  try {
    const ast = parseLatexToAst(rawLatex)
    try {
      return {
        expression: toMathJsExpression(ast),
        mode: 'structured',
        fallbackReason: null,
      }
    } catch (error) {
      // O parser ENTENDEU a linha, mas o mathjs não tem o construto. Antes disso
      // isso significava o legado inteiro; agora vale a notação de consumidor
      // (a mesma que o pipeline legado produzia), medida em
      // `__golden__/consumer-notation-parity.test.ts`.
      if (!isLatexParseError(error)) throw error
      return {
        expression: toMathJsExpression(ast, 'consumer'),
        mode: 'consumer',
        fallbackReason: null,
      }
    }
  } catch (error) {
    // Recusa do parser e falha de representação do printer chegam aqui pelo
    // mesmo caminho; ambas significam "o legado resolve".
    return {
      expression: legacy(rawLatex),
      mode: 'legacy',
      fallbackReason: isLatexParseError(error)
        ? `${error.reason}: ${error.message}`
        : `erro inesperado: ${String(error)}`,
    }
  }
}
