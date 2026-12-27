import type { CoresDinamico, DadosDinamico } from '../modelo';
/** Canvas lógico 1000 × 600 ou área visível proporcional para o voo estelar. t em segundos; t=0 sempre gera a mesma pose. */
export interface QuadroCientifico {
  constelacoes?: DadosDinamico['constelacoes'];
  voo?: DadosDinamico['voo'];
  idioma?: string;
  largura: number;
  altura: number;
  t: number;
  cores: CoresDinamico;
}
export type DesenharCena = (ctx: CanvasRenderingContext2D, quadro: QuadroCientifico) => void;
