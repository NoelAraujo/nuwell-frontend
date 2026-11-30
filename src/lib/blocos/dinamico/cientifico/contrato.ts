import type { CoresDinamico } from '../modelo';
/** Canvas lógico 1000 × 600. t em segundos; t=0 sempre gera a mesma pose. */
export interface QuadroCientifico {
  largura: number;
  altura: number;
  t: number;
  cores: CoresDinamico;
}
export type DesenharCena = (ctx: CanvasRenderingContext2D, quadro: QuadroCientifico) => void;
