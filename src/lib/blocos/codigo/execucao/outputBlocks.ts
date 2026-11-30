/**
 * Modelo da saída de uma execução.
 *
 * A saída não é uma string só: um programa pode compilar com aviso, imprimir em
 * stdout e falhar em stderr na mesma rodada. Cada pedaço vira um bloco com seu
 * próprio rótulo, e a UI decide como pintar.
 */

type OutputKind =
  /** saída do programa */
  | 'stdout'
  /** erro do programa em tempo de execução */
  | 'stderr'
  /** erro de compilação, timeout ou recusa (o que impede de rodar) */
  | 'build'
  /** nota nossa, não do programa (ex.: "compilado remotamente") */
  | 'info';

export interface OutputBlock {
  kind: OutputKind;
  /** Cabeçalho curto do bloco. `info` costuma vir sem. */
  label?: string;
  text: string;
}

export interface RunResult {
  blocks: OutputBlock[];
  /** true quando o código não rodou ou terminou com erro. */
  failed: boolean;
  /** Origem/estado da execução, ex.: "Judge0 · Accepted" ou "timeout". */
  meta?: string;
  /** Preenchido quando a execução foi recusada por ler da entrada padrão. */
  refusedLines?: number[];
}
