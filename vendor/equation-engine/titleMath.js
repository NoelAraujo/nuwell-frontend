import katex from 'katex';
import { mathjax } from 'mathjax-full/js/mathjax.js';
import { TeX } from 'mathjax-full/js/input/tex.js';
import { SVG } from 'mathjax-full/js/output/svg.js';
import { liteAdaptor } from 'mathjax-full/js/adaptors/liteAdaptor.js';
import { RegisterHTMLHandler } from 'mathjax-full/js/handlers/html.js';
import { AllPackages } from 'mathjax-full/js/input/tex/AllPackages.js';
import { SafeHandler } from 'mathjax-full/js/ui/safe/SafeHandler.js';

const TITLE_CLASS = 'equation-plot-title-math';
const EXPORT_EM = 15;
const EXPORT_EX = EXPORT_EM / 2;
const mathAdaptor = liteAdaptor();
SafeHandler(RegisterHTMLHandler(mathAdaptor));
const mathDocument = mathjax.document('', {
  InputJax: new TeX({ packages: AllPackages }),
  OutputJax: new SVG({ fontCache: 'none' }),
});

/** Render plain text plus the mixed-math delimiters used by the equation studio. */
export function renderTitleMath(title, target) {
  const value = String(title ?? '');
  if (!target) return value;
  target.replaceChildren();
  target.classList.add(TITLE_CLASS);
  target.setAttribute('aria-label', value);
  target.setAttribute('role', 'img');
  for (const segment of splitTitle(value)) {
    if (segment.type === 'text') target.append(document.createTextNode(segment.value));
    else {
      const span = document.createElement('span');
      try {
        // KaTeX escapes ordinary text and does not trust user-provided HTML/URLs by default.
        span.innerHTML = katex.renderToString(segment.value, { displayMode: segment.display, throwOnError: false, trust: false, strict: 'ignore', output: 'html' });
      } catch {
        span.textContent = segment.raw;
      }
      target.append(span);
    }
  }
  return value;
}

export function createTitleLayer(container, initialTitle = '') {
  const node = document.createElement('div');
  node.className = TITLE_CLASS;
  node.style.cssText = 'position:absolute;z-index:2;left:0;right:0;top:6px;text-align:center;color:#162d3a;font:600 15px Arial,sans-serif;pointer-events:none;line-height:1.25';
  if (getComputedStyle(container).position === 'static') container.style.position = 'relative';
  container.append(node);
  const update = (title) => renderTitleMath(title, node);
  update(initialTitle);
  return {
    update,
    setFontScale(scale) { node.style.fontSize = `${15 * scale}px`; },
    dispose() { node.remove(); },
    html() { return node.innerHTML; },
    label() { return node.getAttribute('aria-label') || ''; },
  };
}

/** Add native text and MathJax path SVGs to exports; no foreignObject or external fonts. */
export function addTitleToSvg(svg, titleLayer) {
  if (!titleLayer?.label?.() || typeof svg !== 'string') return svg;
  const match = svg.match(/<svg\b([^>]*)>/i);
  if (!match) return svg;
  const width = Number(svg.match(/\bwidth="([\d.]+)/i)?.[1]) || 640;
  const segments = splitTitle(titleLayer.label()).map((segment) => segment.type === 'math'
    ? { ...segment, svg: renderLatexSvg(segment.value) }
    : segment);
  const textWidth = segments.filter((segment) => segment.type === 'text').reduce((sum, segment) => sum + measureText(segment.value), 0);
  const mathWidth = segments.filter((segment) => segment.type === 'math').reduce((sum, segment) => sum + segment.svg.width, 0);
  const gap = segments.filter((segment) => segment.type === 'math').length * 3;
  let x = (width - textWidth - mathWidth - gap) / 2;
  const content = segments.map((segment) => {
    if (segment.type === 'text') {
      const segmentWidth = measureText(segment.value);
      const markup = `<text x="${x}" y="25" xml:space="preserve" fill="#162d3a" font-family="Arial,sans-serif" font-size="15" font-weight="600">${escapeXml(segment.value)}</text>`;
      x += segmentWidth;
      return markup;
    }
    const { width: mathWidthPx, height, verticalAlign, innerSvg } = segment.svg;
    const markup = `<svg x="${x}" y="${25 - verticalAlign - height}" width="${mathWidthPx}px" height="${height}px" viewBox="${segment.svg.viewBox}" style="color:#162d3a" aria-hidden="true">${innerSvg}</svg>`;
    x += mathWidthPx + 3;
    return markup;
  }).join('');
  const overlay = `<g aria-label="${escapeXml(titleLayer.label())}">${content}</g>`;
  // Place the title above renderer backgrounds, including the canvas export frame.
  return svg.replace(/<\/svg>\s*$/i, `${overlay}</svg>`);
}

export function renderLatexSvg(latex) {
  const node = mathDocument.convert(latex, { display: false, em: EXPORT_EM, ex: EXPORT_EX });
  const markup = mathAdaptor.outerHTML(node);
  const svgMatch = markup.match(/<svg\b([^>]*)>([\s\S]*?)<\/svg>/i);
  if (!svgMatch) return { width: 0, height: 0, verticalAlign: 0, viewBox: '0 0 0 0', innerSvg: '' };
  const attrs = svgMatch[1];
  const toPx = (value) => Number.parseFloat(value || '0') * (String(value).endsWith('ex') ? EXPORT_EX : 1);
  const width = toPx(attrs.match(/\bwidth="([^"]+)/)?.[1]);
  const height = toPx(attrs.match(/\bheight="([^"]+)/)?.[1]);
  const verticalAlign = toPx(attrs.match(/vertical-align:\s*(-?[\d.]+ex)/)?.[1]);
  const viewBox = attrs.match(/\bviewBox="([^"]+)/)?.[1] || '0 0 0 0';
  return { width, height, verticalAlign, viewBox, innerSvg: svgMatch[2] };
}

function measureText(value) {
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    if (context) { context.font = '600 15px Arial,sans-serif'; return context.measureText(value).width; }
  }
  return [...value].length * 8;
}

function splitTitle(source) {
  const segments = [];
  const regex = /(\$\$[\s\S]*?\$\$|\\\[[\s\S]*?\\\]|\\\([\s\S]*?\\\)|\$(?:\\.|[^$\\\n])+\$)/g;
  let last = 0;
  let match;
  while ((match = regex.exec(source)) !== null) {
    if (match.index > last) segments.push({ type: 'text', value: source.slice(last, match.index) });
    const raw = match[0];
    const double = raw.startsWith('$$') || raw.startsWith('\\[') || raw.startsWith('\\(');
    segments.push({ type: 'math', value: raw.slice(double ? 2 : 1, double ? -2 : -1), raw, display: raw.startsWith('$$') || raw.startsWith('\\[') });
    last = match.index + raw.length;
  }
  if (last < source.length) segments.push({ type: 'text', value: source.slice(last) });
  return segments.length ? segments : [{ type: 'text', value: source }];
}

function escapeXml(value) {
  return value.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
}
