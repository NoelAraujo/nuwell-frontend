import { addTitleToSvg } from './titleMath.js';

const DEFAULT_WIDTH = 640;
const DEFAULT_HEIGHT = 400;
const TRANSPARENT = 'rgba(0,0,0,0)';
const exportQueue = new WeakMap();

/** Export a Plotly figure, keeping the independently rendered title as SVG paths. */
export function exportPlotlyFigure(container, plotly, titleLayer, settings = {}, format = 'svg') {
  const previous = exportQueue.get(container) || Promise.resolve();
  const next = previous.catch(() => {}).then(() => capturePlotlyFigure(container, plotly, titleLayer, settings, format));
  exportQueue.set(container, next);
  return next.finally(() => { if (exportQueue.get(container) === next) exportQueue.delete(container); });
}

async function capturePlotlyFigure(container, plotly, titleLayer, settings = {}, format = 'svg') {
  const { width, height, scale, background } = exportOptions(container, settings, format);
  const target = container.querySelector?.('.js-plotly-plot') || container;
  let restore;
  try {
    restore = await makePlotlyBackground(target, plotly, background);
    const raw = await plotly.toImage(target, { format: 'svg', width, height });
    const svg = withBackground(addTitleToSvg(decodeDataUrl(raw), titleLayer), background, width, height);
    if (format === 'svg') return svgDataUrl(svg);
    if (format === 'png') return await rasterizeSvg(svg, width, height, scale, background);
    throw new TypeError(`Formato de exportação não suportado: ${format}`);
  } finally {
    if (restore) await restore();
  }
}

/** Export stacked renderer canvases. Transparent mode preserves intrinsic alpha only. */
export async function exportCanvasFigure(container, canvases, titleLayer, settings = {}, format = 'svg') {
  const { width, height, scale, background } = exportOptions(container, settings, format);
  const top = titleLayer?.label?.() ? 38 : 0;
  const plotHeight = Math.max(1, height - top);
  const pixelScale = scale;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * pixelScale));
  canvas.height = Math.max(1, Math.round(plotHeight * pixelScale));
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Não foi possível criar o canvas de exportação.');
  if (background === 'white') {
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
  }
  for (const layer of canvases || []) context.drawImage(layer, 0, 0, canvas.width, canvas.height);

  const imageUrl = canvas.toDataURL('image/png');
  const image = `<image x="0" y="${top}" width="${width}" height="${plotHeight}" href="${imageUrl}"/>`;
  const bg = background === 'white' ? `<rect width="100%" height="100%" fill="#fff"/>` : '';
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${bg}${image}</svg>`;
  svg = addTitleToSvg(svg, titleLayer);
  if (format === 'svg') return svgDataUrl(svg);
  if (format === 'png') return await rasterizeSvg(svg, width, height, scale, background);
  throw new TypeError(`Formato de exportação não suportado: ${format}`);
}

function exportOptions(container, settings, format) {
  if (format !== 'svg' && format !== 'png') throw new TypeError(`Formato de exportação não suportado: ${format}`);
  const scaleValue = Number(settings?.exportScale ?? 1);
  const scale = [1, 2, 3].includes(scaleValue) ? scaleValue : 1;
  const background = settings?.exportBackground === 'transparent' ? 'transparent' : 'white';
  return {
    width: positiveDimension(container?.clientWidth, DEFAULT_WIDTH),
    height: positiveDimension(container?.clientHeight, DEFAULT_HEIGHT),
    scale,
    background,
  };
}

function positiveDimension(value, fallback) {
  return Number.isFinite(value) && value > 0 ? Math.round(value) : fallback;
}

async function makePlotlyBackground(target, plotly, background) {
  const layout = target.layout || {};
  const color = background === 'transparent' ? TRANSPARENT : '#ffffff';
  const patch = { paper_bgcolor: color, plot_bgcolor: color };
  if (layout.scene) patch['scene.bgcolor'] = color;
  if (layout.legend) patch['legend.bgcolor'] = color;
  // A white export must stay readable even when the editor uses a dark theme.
  if (background === 'white') {
    patch['font.color'] = '#162d3a';
    if (layout.legend) patch['legend.font.color'] = '#162d3a';
    for (const axis of layout.scene ? ['scene.xaxis', 'scene.yaxis', 'scene.zaxis'] : ['xaxis', 'yaxis']) {
      if (!layout.scene && !layout[axis]) continue;
      patch[`${axis}.tickfont.color`] = '#162d3a';
      patch[`${axis}.title.font.color`] = '#162d3a';
      if (layout.scene) patch[`${axis}.backgroundcolor`] = '#ffffff';
    }
  }
  const previous = Object.fromEntries(Object.keys(patch).map(key => {
    const value = key.split('.').reduce((object, part) => object?.[part], layout);
    return [key, value ?? null];
  }));
  const restore = () => plotly.relayout(target, previous);
  try { await plotly.relayout(target, patch); }
  catch (error) { await restore(); throw error; }
  return restore;
}

function withBackground(svg, background, width, height) {
  if (background === 'transparent') return svg;
  return svg.replace(/(<svg\b[^>]*>)/i, `$1<rect width="${width}" height="${height}" fill="#fff"/>`);
}

async function rasterizeSvg(svg, width, height, scale, background) {
  const image = new Image();
  image.src = svgDataUrl(svg);
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Não foi possível criar o canvas de exportação.');
  if (background === 'white') {
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
  }
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/png');
}

function svgDataUrl(svg) {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function decodeDataUrl(value) {
  if (typeof value !== 'string') throw new TypeError('Plotly não retornou uma imagem válida.');
  const comma = value.indexOf(',');
  if (!value.startsWith('data:') || comma < 0) return value;
  return /;base64/i.test(value.slice(0, comma))
    ? new TextDecoder().decode(Uint8Array.from(atob(value.slice(comma + 1)), char => char.charCodeAt(0)))
    : decodeURIComponent(value.slice(comma + 1));
}
