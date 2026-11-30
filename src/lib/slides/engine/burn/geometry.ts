/* =======================================================================
   burn/geometry.ts — a linha de queima, em um lugar só.

   O efeito tem DOIS lados que precisam concordar: a máscara CSS que
   consome o slide e o shader que desenha o fogo. Os dois derivam destas
   constantes e destas duas funções:

     - `maskOffsetY` move a máscara (mask-position) pelo progresso;
     - a frente equivalente, no shader, é `u_prog*T - (AMP+PAD) + rn`.

   Como o shader é GLSL, ele não pode importar daqui: as fórmulas estão
   espelhadas lá e os números vão por uniform (`u_amp`, `u_pad`). Manter a
   derivação num arquivo só é o que permite conferir o espelho.
   ======================================================================= */

/** Irregularidade da linha, em fração da altura do palco. */
export const AMP = 0.2;

/**
 * Folga nas pontas: a linha nasce fora do palco e morre fora dele, para
 * que nada apareça queimado antes da transição começar.
 */
export const PAD = 0.05;

/** Deslocamento total da máscara ao queimar para cima. */
export const TRAVEL_UP = 1 + 2 * AMP + PAD;

/** Idem, para baixo — o vão é maior porque a linha nasce acima da tela. */
export const TRAVEL_DOWN = 1 + 4 * AMP + 2 * PAD;

/**
 * Curva do progresso (smoothstep). Máscara e shader usam ESTA, e não o
 * progresso cru: sem uma curva comum, chama e borda descolam no meio da
 * transição.
 */
export function easeProgress(p: number): number {
  return p * p * (3 - 2 * p);
}

/**
 * Posição Y da máscara, em px, para um progresso já suavizado.
 *
 * Para cima a imagem sobe (offset negativo); para baixo ela começa acima e
 * desce, atravessando o palco. A linha visível fica onde a máscara corta:
 * `lineY = altura - |offset|` no primeiro caso.
 */
export function maskOffsetY(direction: number, eased: number, height: number): number {
  return direction > 0 ? -eased * height * TRAVEL_UP : -(2 * AMP + PAD) * height + eased * height * TRAVEL_DOWN;
}
