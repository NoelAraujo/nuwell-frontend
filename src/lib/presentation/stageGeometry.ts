/** Geometria do palco: 100% ocupa o espaço disponível, preservando a proporção.
 * O zoom do quadro não altera a escala tipográfica do conteúdo nem o arquivo. */
export interface StageSize {
  width: number;
  height: number;
}
export const STAGE_TIMER_SPACE_PX = 40;
export const STAGE_ENTROPY_SPACE_PX = 36;

export function normalizeStageZoom(value: number): number {
  return Number.isFinite(value) ? Math.max(60, Math.min(100, Math.round(value))) : 100;
}

export function fitSlideToStage(
  available: StageSize,
  slide: StageSize,
  zoomPercent = 100,
  reservedHeight = 0,
): StageSize {
  const width = Number.isFinite(available.width) ? Math.max(0, available.width) : 0;
  const reserved = Number.isFinite(reservedHeight) ? Math.max(0, reservedHeight) : 0;
  const height = Number.isFinite(available.height) ? Math.max(0, available.height - reserved) : 0;
  const ratio =
    Number.isFinite(slide.width) && slide.width > 0 && Number.isFinite(slide.height) && slide.height > 0
      ? slide.width / slide.height
      : 16 / 9;
  const fittedWidth = Math.min(width, height * ratio);
  const zoom = normalizeStageZoom(zoomPercent) / 100;
  return { width: fittedWidth * zoom, height: (fittedWidth / ratio) * zoom };
}
