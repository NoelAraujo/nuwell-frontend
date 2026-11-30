import { calculateMediaZoomSize, normalizeMediaZoom } from '../deck/mediaZoom.ts';

const CSS_PIXELS_PER_UNIT: Record<string, number> = {
  px: 1,
  pt: 96 / 72,
  pc: 16,
  in: 96,
  cm: 96 / 2.54,
  mm: 96 / 25.4,
  q: 96 / 101.6,
};

function physicalPixels(value: string | null): number | null {
  if (!value) return null;
  const match = value.trim().match(/^([+]?(?:\d*\.)?\d+)(px|pt|pc|in|cm|mm|q)?$/i);
  if (!match) return null;
  const number = Number(match[1]);
  const unit = (match[2] || 'px').toLowerCase();
  return number > 0 ? number * CSS_PIXELS_PER_UNIT[unit]! : null;
}

/** Read stable CSS-pixel geometry from the SVG's original dimensions. */
export function readTikzBaseSize(svg: Pick<SVGSVGElement, 'getAttribute'>): { width: number; height: number } | null {
  const viewBox = svg
    .getAttribute('viewBox')
    ?.trim()
    .split(/[\s,]+/)
    .map(Number);
  const viewBoxSize =
    viewBox?.length === 4 && viewBox[2]! > 0 && viewBox[3]! > 0 ? { width: viewBox[2]!, height: viewBox[3]! } : null;
  const width = physicalPixels(svg.getAttribute('width'));
  const height = physicalPixels(svg.getAttribute('height'));
  if (width && height) return { width, height };
  if (viewBoxSize) return viewBoxSize;
  return null;
}

/** Size an SVG from its immutable 1× compilation geometry. */
export function calculateTikzZoomSize(
  base: { width: number; height: number },
  zoom: number,
  availableWidth: number | null,
  availableHeight: number | null,
  allowGrow: boolean,
) {
  const requested = calculateMediaZoomSize(base.width, base.height, normalizeMediaZoom(zoom), availableWidth);
  if (!requested || allowGrow || !availableHeight || availableHeight <= 0 || requested.height <= availableHeight)
    return requested;
  const width = Math.max(1, Math.min(requested.width, Math.round((availableHeight * base.width) / base.height)));
  return { width, height: Math.max(1, Math.round((width * base.height) / base.width)) };
}
