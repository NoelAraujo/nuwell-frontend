// Coordena os núcleos puros de nuwell-frontend; cada ferramenta carrega o seu núcleo ao abrir.
export const MAX_SIDE = 1400;
export const clonePixels = (pixels) =>
  new ImageData(
    new Uint8ClampedArray(pixels.data),
    pixels.width,
    pixels.height,
  );
export function canvasFromPixels(pixels) {
  const canvas = document.createElement("canvas");
  canvas.width = pixels.width;
  canvas.height = pixels.height;
  canvas.getContext("2d").putImageData(pixels, 0, 0);
  return canvas;
}
function imageFromUrl(url) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("image-load"));
    image.src = url;
  });
}
export async function rasterize(source) {
  let image = source,
    objectUrl;
  try {
    if (source instanceof SVGElement) {
      const svg = source.cloneNode(true);
      svg.setAttribute("xmlns", "http://www.w3.org/2000/svg");
      const box = source.viewBox?.baseVal;
      svg.setAttribute("width", String(box?.width || 900));
      svg.setAttribute("height", String(box?.height || 520));
      objectUrl = URL.createObjectURL(
        new Blob([new XMLSerializer().serializeToString(svg)], {
          type: "image/svg+xml",
        }),
      );
      image = await imageFromUrl(objectUrl);
    } else if (source instanceof Blob) {
      objectUrl = URL.createObjectURL(source);
      image = await imageFromUrl(objectUrl);
    } else if (source instanceof HTMLImageElement && !source.complete) {
      await source.decode();
    }
    const width = image.naturalWidth || image.width,
      height = image.naturalHeight || image.height;
    if (!width || !height) throw new Error("image-size");
    const scale = Math.min(1, MAX_SIDE / Math.max(width, height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    canvas
      .getContext("2d", { willReadFrequently: true })
      .drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas
      .getContext("2d")
      .getImageData(0, 0, canvas.width, canvas.height);
  } finally {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  }
}
export async function cropPixels(pixels, rectangle) {
  const { sourceRectFromSelectionBox } =
    await import("./motores/cropGeometry.js");
  const rect = sourceRectFromSelectionBox(
    {
      left: rectangle.x,
      top: rectangle.y,
      width: rectangle.w,
      height: rectangle.h,
    },
    1,
    1,
    pixels.width,
    pixels.height,
  );
  const x = Math.max(0, Math.min(pixels.width - 1, rect.x));
  const y = Math.max(0, Math.min(pixels.height - 1, rect.y));
  const width = Math.max(1, Math.min(pixels.width - x, rect.width));
  const height = Math.max(1, Math.min(pixels.height - y, rect.height));
  return canvasFromPixels(pixels)
    .getContext("2d")
    .getImageData(x, y, width, height);
}
export async function perspectivePixels(pixels, normalizedQuad) {
  const core = await import("./motores/perspectiveCore.js");
  const quad = normalizedQuad.map(({ x, y }) => ({
    x: x * (pixels.width - 1),
    y: y * (pixels.height - 1),
  }));
  if (!core.isQuadValid(quad)) throw new Error("invalid-quad");
  const size = core.outputSize(quad, MAX_SIDE),
    homography = core.correctedQuad(quad, size);
  if (!homography) throw new Error("invalid-quad");
  return new ImageData(
    core.warpImageData(pixels, size, homography),
    size.width,
    size.height,
  );
}
export function resolveFigureColor(raw) {
  if (typeof raw !== "string" || !raw.trim()) {
    return (typeof window !== "undefined" && window.NuwellStudioColors?.accent?.()) || "#256779";
  }
  const trimmed = raw.trim();
  const match = /^var\((--harmonia-(?:text|background|annotation)-[0-3])\)$/.exec(trimmed);
  if (match) {
    if (typeof document !== "undefined") {
      const cssVal = getComputedStyle(document.documentElement).getPropertyValue(match[1]).trim();
      if (cssVal) return cssVal;
    }
    if (typeof window !== "undefined" && window.NuwellStudioColors?.resolveToken) {
      return window.NuwellStudioColors.resolveToken(trimmed);
    }
    return "#256779";
  }
  return trimmed;
}

export function drawAnnotation(ctx, item, width, height) {
  const x = item.x * width,
    y = item.y * height,
    w = (item.w || 0) * width,
    h = (item.h || 0) * height,
    x2 = x + w,
    y2 = y + h,
    color = resolveFigureColor(item.color),
    stroke = item.width || 4,
    fontSize = Math.max(12, item.fontSize || 24),
    label = item.text || "";
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = stroke;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if (item.type === "pill") {
    ctx.font = `700 ${fontSize}px sans-serif`;
    const isLeft = x2 < x;
    const textW = Math.max(64, ctx.measureText(label).width);
    const pillH = Math.max(28, fontSize * 1.45);
    const pillW = textW + fontSize * 1.1;
    const pillX = isLeft ? x2 - pillW : x2;
    const pillY = y2 - pillH / 2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.beginPath();
    ctx.roundRect(pillX, pillY, pillW, pillH, pillH / 2);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    ctx.lineWidth = Math.max(2, stroke * 0.65);
    ctx.stroke();
    ctx.fillStyle = "#162d3a";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, pillX + pillW / 2, y2);
    ctx.beginPath();
    ctx.arc(x, y, Math.max(4, stroke * 1.2), 0, Math.PI * 2);
    ctx.fillStyle = "#162d3a";
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.stroke();
    ctx.restore();
    return;
  }
  if (item.type === "glow") {
    const dir = x2 < x ? -1 : 1;
    const bendX = dir === 1 ? Math.min(x2, x + Math.abs(y2 - y)) : Math.max(x2, x - Math.abs(y2 - y));
    ctx.font = `700 ${fontSize}px sans-serif`;
    const textW = Math.max(48, ctx.measureText(label).width);
    const endX = x2 + dir * (textW + 10);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(bendX, y2);
    ctx.lineTo(endX, y2);
    ctx.stroke();
    ctx.textAlign = dir < 0 ? "right" : "left";
    ctx.textBaseline = "bottom";
    ctx.fillText(label, x2 + dir * 4, y2 - 4);
    ctx.restore();
    return;
  }
  if (item.type === "focus") {
    const dir = x2 < x ? -1 : 1;
    const r = Math.max(22, Math.hypot(w, h) * 0.32);
    const isUp = y2 < y;
    const startY = y + (isUp ? -r : r);
    ctx.font = `700 ${fontSize}px sans-serif`;
    const textW = Math.max(70, ctx.measureText(label).width);
    const endX = x2 + dir * (textW + 12);
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.save();
    ctx.globalAlpha = 0.15;
    ctx.fill();
    ctx.restore();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x, startY);
    ctx.lineTo(x, y2);
    ctx.lineTo(endX, y2);
    ctx.stroke();
    ctx.textAlign = dir < 0 ? "right" : "left";
    ctx.textBaseline = "bottom";
    ctx.fillText(label, x2 + dir * 4, y2 - 4);
    if (item.description) {
      ctx.font = `400 ${Math.max(11, Math.round(fontSize * 0.76))}px sans-serif`;
      ctx.fillStyle = "#344a54";
      ctx.textBaseline = "top";
      ctx.fillText(item.description, x2 + dir * 4, y2 + 4);
    }
    ctx.restore();
    return;
  }
  if (item.type === "tooltip") {
    ctx.font = `700 ${fontSize}px sans-serif`;
    const textW = Math.max(64, ctx.measureText(label).width);
    const padX = Math.max(10, fontSize * 0.55);
    const padY = Math.max(7, fontSize * 0.4);
    const bw = textW + padX * 2;
    const bh = fontSize + padY * 2;
    const arrowH = Math.max(8, fontSize * 0.45);
    const bx = x - bw / 2;
    const by = y - bh - arrowH;
    ctx.beginPath();
    ctx.roundRect(bx, by, bw, bh, 6);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(x - 6, by + bh);
    ctx.lineTo(x, y);
    ctx.lineTo(x + 6, by + bh);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, x, by + bh / 2);
    ctx.restore();
    return;
  }
  ctx.beginPath();
  if (item.type === "rect") ctx.rect(x, y, w, h);
  else if (item.type === "ellipse")
    ctx.ellipse(
      x + w / 2,
      y + h / 2,
      Math.abs(w / 2),
      Math.abs(h / 2),
      0,
      0,
      Math.PI * 2,
    );
  else if (item.type === "text") {
    ctx.font = `${fontSize}px sans-serif`;
    ctx.fillText(label, x, y);
    ctx.restore();
    return;
  } else {
    ctx.moveTo(x, y);
    ctx.lineTo(x + w, y + h);
    if (item.type === "arrow") {
      const angle = Math.atan2(h, w),
        head = Math.max(12, ctx.lineWidth * 4);
      ctx.moveTo(
        x + w - head * Math.cos(angle - Math.PI / 6),
        y + h - head * Math.sin(angle - Math.PI / 6),
      );
      ctx.lineTo(x + w, y + h);
      ctx.lineTo(
        x + w - head * Math.cos(angle + Math.PI / 6),
        y + h - head * Math.sin(angle + Math.PI / 6),
      );
    }
  }
  ctx.stroke();
  ctx.restore();
}
export async function compose(pixels, state) {
  const base = canvasFromPixels(pixels),
    filtered = document.createElement("canvas");
  filtered.width = pixels.width;
  filtered.height = pixels.height;
  const ctx = filtered.getContext("2d");
  ctx.filter = `brightness(${state.brightness / 100}) contrast(${state.contrast / 100}) saturate(${state.saturation / 100}) blur(${state.blur}px)`;
  ctx.drawImage(base, 0, 0);
  ctx.filter = "none";
  let output = filtered;
  if (state.pins.length) {
    const { drawLoupeComposite } = await import("./motores/loupeComposite.js");
    output = document.createElement("canvas");
    output.width = pixels.width;
    output.height = pixels.height;
    drawLoupeComposite(
      output.getContext("2d"),
      filtered,
      pixels,
      {
        pins: state.pins,
        darkness: state.darkness,
      },
      { resolveColor: resolveFigureColor },
    );
  }
  const paint = output.getContext("2d");
  for (const annotation of state.annotations)
    drawAnnotation(paint, annotation, output.width, output.height);
  return output;
}
