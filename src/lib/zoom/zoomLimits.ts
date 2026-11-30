/**
 * Limites de escala, copiados do nuwell-frontend (src/lib/zoom/zoomLimits.ts) para os
 * dois editores se comportarem igual.
 */

/** Menor escala aceita (50%). */
export const ZOOM_MIN = 0.5;

/** Maior escala aceita (500%). */
export const ZOOM_MAX = 5;

/** Passo do controle (10%). */
export const ZOOM_STEP = 0.1;

/** Escala padrão (100%). */
export const ZOOM_DEFAULT = 1;

export interface ZoomRange {
  min?: number;
  max?: number;
  step?: number;
}

/**
 * Limita ao intervalo e arredonda ao passo. O arredondamento evita rótulo como
 * `109.99999%`; depois dele o valor é limitado de novo (4.99 → 5).
 */
export function clampZoom(value: number, range: ZoomRange = {}): number {
  const { min = ZOOM_MIN, max = ZOOM_MAX, step = ZOOM_STEP } = range;
  if (!Number.isFinite(value)) return ZOOM_DEFAULT;
  const bounded = Math.min(max, Math.max(min, value));
  const stepped = step > 0 ? Math.round(bounded / step) * step : bounded;
  return Number(Math.min(max, Math.max(min, stepped)).toFixed(4));
}
