import type { BlockData } from '../../../types';

/** Muda quando o mapa de calor precisa ser desenhado de novo (expressão ou configuração). */
export function assinaturaMapaCalor(data: BlockData['equacao']): string {
  return JSON.stringify({
    latex: data.latex,
    numerador: data.numerador,
    denominador: data.denominador,
    heatmap: data.heatmap,
  });
}
