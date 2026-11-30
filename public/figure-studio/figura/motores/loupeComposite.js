// Adaptado de nuwell-frontend/src/lib/image-loupe/loupeComposite.ts (núcleo puro existente).
// Transpilação para o laboratório estático; sem alteração da matemática.
const SUPER_RESOLUTION_FALLBACK_FILTER =
  "contrast(1.15) brightness(1.02) saturate(1.1)";
/**
 * Portion of the natural image sampled inside a pin's magnified circle, in
 * natural image pixels. Shared by the live snapshot capture
 * (imageLoupeRuntime.ts) and the export composite below, so the two can't
 * drift apart the way tela/exportação did in feature 003.
 */
export function resolveMagnifiedSampleRect(imageWidth, imageHeight, pin) {
  const zoom = pin.zoom > 0 ? pin.zoom : 1;
  const sw = ((pin.radiusFraction * 2) / zoom) * imageWidth;
  const sh = sw;
  return {
    sx: pin.x * imageWidth - sw / 2,
    sy: pin.y * imageHeight - sh / 2,
    sw,
    sh,
  };
}
function normalizeCompositeFilter(filter) {
  if (!filter || filter === "none") return "none";
  if (filter === "super-resolution") return SUPER_RESOLUTION_FALLBACK_FILTER;
  return filter;
}
function pinBounds(outWidth, outHeight, pin) {
  const cx = pin.x * outWidth;
  const cy = pin.y * outHeight;
  const radius = pin.radiusFraction * outWidth;
  // Border stroke extends half its width past the radius.
  const stroke = radius > 0 ? Math.max(2, radius * 0.05) / 2 : 0;
  // Label dot sits above the circle center (at cy - radius) and can poke past
  // the top edge even when the circle itself is fully inside.
  const labelRadius = radius > 0 ? Math.max(10, radius * 0.13) : 0;
  const circleTop = cy - radius - stroke;
  const circleBottom = cy + radius + stroke;
  const labelTop = cy - radius - labelRadius;
  return {
    left: Math.max(0, radius + stroke - cx),
    top: Math.max(0, -Math.min(circleTop, labelTop)),
    // Label sits above the circle, never below, so bottom overflow is circle-only.
    bottom: Math.max(0, circleBottom - outHeight),
    right: Math.max(0, cx + radius + stroke - outWidth),
  };
}
/**
 * Grows the export canvas so every pin's magnified circle (border and label
 * dot included) fits in full, even when a pin sits near — or pokes past — the
 * image edge. Returns `null` when no pin overflows, i.e. the image itself is
 * already enough (keeps the old export dimensions in the common case).
 */
export function computeLoupeCompositeLayout(size, pins) {
  let padLeft = 0;
  let padTop = 0;
  let padRight = 0;
  let padBottom = 0;
  for (const pin of pins) {
    const bounds = pinBounds(size.width, size.height, pin);
    padLeft = Math.max(padLeft, Math.ceil(bounds.left));
    padTop = Math.max(padTop, Math.ceil(bounds.top));
    padRight = Math.max(padRight, Math.ceil(bounds.right));
    padBottom = Math.max(padBottom, Math.ceil(bounds.bottom));
  }
  const totalPad = padLeft + padRight + padTop + padBottom;
  if (totalPad <= 0) return null;
  return {
    width: size.width + padLeft + padRight,
    height: size.height + padTop + padBottom,
    drawOffset: { x: padLeft, y: padTop },
    imageSize: { width: size.width, height: size.height },
  };
}
function drawCompositePin(
  ctx,
  image,
  outWidth,
  outHeight,
  sourceWidth,
  sourceHeight,
  pin,
  resolvedColor,
  offsetX,
  offsetY,
) {
  const cx = offsetX + pin.x * outWidth;
  const cy = offsetY + pin.y * outHeight;
  const radius = pin.radiusFraction * outWidth;
  if (!(radius > 0)) return;
  const sample = resolveMagnifiedSampleRect(sourceWidth, sourceHeight, pin);
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.clip();
  const filter = normalizeCompositeFilter(pin.filter);
  if (filter !== "none") {
    ctx.filter = filter;
  }
  ctx.drawImage(
    image,
    sample.sx,
    sample.sy,
    sample.sw,
    sample.sh,
    cx - radius,
    cy - radius,
    radius * 2,
    radius * 2,
  );
  ctx.filter = "none";
  ctx.restore();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.strokeStyle = resolvedColor;
  ctx.lineWidth = Math.max(2, radius * 0.05);
  ctx.stroke();
  const labelRadius = Math.max(10, radius * 0.13);
  ctx.beginPath();
  ctx.arc(cx, cy - radius, labelRadius, 0, Math.PI * 2);
  ctx.fillStyle = resolvedColor;
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.font = `bold ${Math.max(10, Math.round(labelRadius))}px sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(String(pin.id), cx, cy - radius);
}
/**
 * Draws the image, the darkening (cut out around every marker), and every
 * marker — magnified circle, border and label — in coordinates of the
 * IMAGE (0,0 to size.width,size.height). No crosshair, radius preview or
 * cursor-following loupe: those are screen-only interaction chrome and stay
 * out of this function so they never end up in the saved figure.
 *
 * When `options.drawOffset` is given the base image is painted at that offset
 * inside a larger canvas, so markers that bleed past the image edge are not
 * clipped — see `computeLoupeCompositeLayout`.
 */
export function drawLoupeComposite(ctx, image, size, state, options = {}) {
  const resolveColor = options.resolveColor ?? ((color) => color);
  const { width, height } = size;
  const imageSize = options.imageSize ?? size;
  const offX = options.drawOffset?.x ?? 0;
  const offY = options.drawOffset?.y ?? 0;
  const sourceWidth = options.sourceSize?.width || width;
  const sourceHeight = options.sourceSize?.height || height;
  const pins = state.pins;
  ctx.clearRect(0, 0, width, height);
  ctx.drawImage(image, offX, offY, imageSize.width, imageSize.height);
  const darkness = Math.max(0, Math.min(95, state.darkness));
  if (darkness > 0) {
    ctx.save();
    // Clip to the image bounds first. Without this, the `evenodd` fill also
    // paints the slice of a marker circle that lies *outside* the image rect
    // (that slice crosses the circle subpath once and the rect zero times, so
    // it reads as "inside"). Since the magnified sample is transparent wherever
    // it reaches past the image, that dark slice used to show through as a grey
    // blob inside the saved pin. The image rect is the mask.
    ctx.beginPath();
    ctx.rect(offX, offY, imageSize.width, imageSize.height);
    ctx.clip();
    ctx.beginPath();
    ctx.rect(offX, offY, imageSize.width, imageSize.height);
    for (const pin of pins) {
      const cx = offX + pin.x * imageSize.width;
      const cy = offY + pin.y * imageSize.height;
      const radius = pin.radiusFraction * imageSize.width;
      if (!(radius > 0)) continue;
      ctx.moveTo(cx + radius, cy);
      ctx.arc(cx, cy, radius, 0, Math.PI * 2, true);
    }
    ctx.fillStyle = `rgba(0, 0, 0, ${darkness / 100})`;
    ctx.fill("evenodd");
    ctx.restore();
  }
  for (const pin of pins) {
    drawCompositePin(
      ctx,
      image,
      imageSize.width,
      imageSize.height,
      sourceWidth,
      sourceHeight,
      pin,
      resolveColor(pin.color),
      offX,
      offY,
    );
  }
}
