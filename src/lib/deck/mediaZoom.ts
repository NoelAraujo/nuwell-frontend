/** Stable, non-accumulating sizing helpers shared by raster and SVG media. */
export const DEFAULT_SLIDE_WIDTH_PX = 900;

/** Keep an intrinsic-size graphicx image proportional between stage and thumbnail. */
export function scaleMediaSizeToSlide(
  baseWidth: number,
  baseHeight: number,
  slideWidth: number,
  referenceSlideWidth = DEFAULT_SLIDE_WIDTH_PX,
) {
  if (!(baseWidth > 0) || !(baseHeight > 0) || !(slideWidth > 0) || !(referenceSlideWidth > 0)) return null;
  const factor = slideWidth / referenceSlideWidth;
  return { width: baseWidth * factor, height: baseHeight * factor };
}

/** Visible intrinsic media bounds inside an unzoomed CSS box. */
export function fitIntrinsicMediaSize(
  naturalWidth: number,
  naturalHeight: number,
  boxWidth: number,
  boxHeight: number,
  objectFit: string,
) {
  if (!(naturalWidth > 0) || !(naturalHeight > 0) || !(boxWidth > 0) || !(boxHeight > 0)) return null;
  if (objectFit !== 'contain') return { width: boxWidth, height: boxHeight };
  const factor = Math.min(boxWidth / naturalWidth, boxHeight / naturalHeight);
  return { width: naturalWidth * factor, height: naturalHeight * factor };
}

export function normalizeMediaZoom(zoom: number): number {
  return Number.isFinite(zoom) ? Math.max(0.5, zoom) : 1;
}

/**
 * Apply viewer zoom to the original media dimensions and cap only its width.
 * A null cap leaves the requested size untouched. Height always follows the
 * original aspect ratio; callers render raster media with `height:auto`.
 */
export function calculateMediaZoomSize(
  baseWidth: number,
  baseHeight: number,
  zoom: number,
  availableWidth: number | null,
  availableHeight: number | null = null,
) {
  if (!(baseWidth > 0) || !(baseHeight > 0)) return null;
  const desiredWidth = Math.max(1, Math.round(baseWidth * normalizeMediaZoom(zoom)));
  let width =
    availableWidth !== null && availableWidth > 0 ? Math.max(1, Math.min(desiredWidth, availableWidth)) : desiredWidth;
  let height = Math.max(1, Math.round((width * baseHeight) / baseWidth));
  if (availableHeight !== null && availableHeight > 0 && height > availableHeight) {
    height = Math.max(1, Math.min(height, availableHeight));
    width = Math.max(1, Math.round((height * baseWidth) / baseHeight));
  }
  return { width, height };
}

/** Pick intrinsic dimensions first; rendered dimensions are a last-resort fallback. */
export function readMediaBaseSize(input: {
  naturalWidth?: number;
  naturalHeight?: number;
  width?: number;
  height?: number;
  renderedWidth?: number;
  renderedHeight?: number;
}) {
  // The old viewport treated dimensions explicitly declared by the document
  // as authoritative (for example 341x341 over a 1204x804 source image).
  const width = input.width || input.naturalWidth || input.renderedWidth || 0;
  const height = input.height || input.naturalHeight || input.renderedHeight || 0;
  return width > 0 && height > 0 ? { width, height } : null;
}
