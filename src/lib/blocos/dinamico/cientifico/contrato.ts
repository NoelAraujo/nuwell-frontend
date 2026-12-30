import type { CoresDinamico, DadosDinamico } from '../modelo';
/** Canvas lógico 1000 × 600 ou área visível proporcional para as cenas adaptáveis. t em segundos; t=0 sempre gera a mesma pose. */
export interface QuadroCientifico {
  constelacoes?: DadosDinamico['constelacoes'];
  voo?: DadosDinamico['voo'];
  idioma?: string;
  alinhamentoTexto?: DadosDinamico['alinhamento'];
  /** Lado inteiro que a cena apaga, a pedido, para blocos de texto por cima. */
  areaLivre?: DadosDinamico['alinhamento'];
  largura: number;
  altura: number;
  t: number;
  cores: CoresDinamico;
}
export type DesenharCena = (ctx: CanvasRenderingContext2D, quadro: QuadroCientifico) => void;
