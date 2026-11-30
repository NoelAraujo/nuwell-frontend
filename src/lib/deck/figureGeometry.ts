/** Geometry derived from the preserved `includegraphics` option string. */
export interface FigureGeometry {
  wrapperStyle: string;
  imageStyle: string;
  clip: boolean;
  angle: number;
  trim: [string, string, string, string] | null;
  naturalScale: boolean;
}

/** Split commas only at the top level, so `trim={1 2, 3 4}` stays intact. */
export function splitGraphicsOptions(source: string): string[] {
  const parts: string[] = [];
  let part = '';
  let depth = 0;
  for (const char of source) {
    if ('{[('.includes(char)) depth++;
    if ('}])'.includes(char)) depth = Math.max(0, depth - 1);
    if (char === ',' && depth === 0) {
      if (part.trim()) parts.push(part.trim());
      part = '';
    } else part += char;
  }
  if (part.trim()) parts.push(part.trim());
  return parts;
}

/** Split one `key=value` option at its first `=`; the key is case-insensitive. */
function parseGraphicsOption(entry: string): { key: string; value: string; hasValue: boolean } {
  const equals = entry.indexOf('=');
  return equals < 0
    ? { key: entry.trim().toLowerCase(), value: '', hasValue: false }
    : { key: entry.slice(0, equals).trim().toLowerCase(), value: entry.slice(equals + 1).trim(), hasValue: true };
}

/** TeX `trim` values: `{1 2, 3 4}` and `1,2,3,4` mean the same four lengths. */
function graphicsTrimValues(value: string): string[] {
  return value.replace(/^\{/, '').replace(/\}$/, '').replace(/,/g, ' ').trim().split(/\s+/).filter(Boolean);
}

/** Return options that the current figure renderer cannot apply faithfully. */
export function unsupportedGraphicsOptions(source: string): string[] {
  const options = splitGraphicsOptions(source);
  const hasClip = options.some((option) => option.trim().toLowerCase() === 'clip');
  const unsupported: string[] = [];
  for (const entry of options) {
    const { key, value, hasValue } = parseGraphicsOption(entry);
    let supported = false;
    if (key === 'width' || key === 'height') supported = Boolean(normalizeGraphicsLength(value));
    else if (key === 'scale' || key === 'angle') supported = value !== '' && Number.isFinite(Number(value));
    else if (key === 'keepaspectratio' || key === 'clip') supported = !hasValue;
    else if (key === 'trim') {
      const values = graphicsTrimValues(value);
      supported = hasClip && values.length === 4 && values.every((part) => Boolean(normalizeGraphicsLength(part)));
    }
    if (!supported) unsupported.push(entry);
  }
  return unsupported;
}

/** Normalize supported TeX dimensions. Unitless graphicx dimensions are pt. */
export function normalizeGraphicsLength(raw: string): string {
  const value = raw.trim();
  if (/^\\(?:textwidth|linewidth)$/i.test(value)) return '100%';
  const rel = value.match(/^([+-]?(?:\d*\.)?\d+)\\(textwidth|linewidth)$/i);
  if (rel) return `${Math.max(0, Number(rel[1]) * 100)}%`;
  const h = value.match(/^([+-]?(?:\d*\.)?\d+)\\textheight$/i);
  if (h) {
    const factor = Math.max(0, Number(h[1]));
    // The slide's content height in cqw, adjusted for its actual aspect ratio.
    return `calc(49cqw * (1.7777778 / var(--slide-ratio, 1.7777778)) * ${factor})`;
  }
  const unit = value.match(/^([+-]?(?:\d*\.)?\d+)\s*(pt|px|mm|cm|in|em|ex|rem|vh|vw|vmin|vmax|%)?$/i);
  if (!unit || !Number.isFinite(Number(unit[1]))) return '';
  return `${unit[1]}${unit[2] || 'pt'}`;
}

function physicalScale(value: string): string {
  return /^[-+]?\d*\.?\d+(?:pt|mm|cm|in)$/i.test(value) ? `calc(${value} * var(--font-scale, 1))` : value;
}

/**
 * Convert supported includegraphics options to styles on the image inside a
 * fixed figure cell. `trim` values are TeX lengths (bare values mean pt); CSS
 * clips the visible image edges while preserving its layout box.
 */
export function figureGeometry(optionText = ''): FigureGeometry {
  let width = '';
  let height = '';
  let scale: number | undefined;
  let angle = 0;
  let keepAspect = false;
  let clip = false;
  let trim: string[] = [];

  for (const option of splitGraphicsOptions(optionText)) {
    const { key, value } = parseGraphicsOption(option);
    if (key === 'clip') clip = true;
    else if (key === 'keepaspectratio') keepAspect = true;
    else if (key === 'width') width = normalizeGraphicsLength(value);
    else if (key === 'height') height = normalizeGraphicsLength(value);
    else if (key === 'scale' && Number.isFinite(Number(value))) scale = Number(value);
    else if (key === 'angle' && Number.isFinite(Number(value))) angle = Number(value);
    else if (key === 'trim') {
      const values = graphicsTrimValues(value);
      if (values.length === 4) trim = values.map(normalizeGraphicsLength);
    }
  }

  const hasTrim = clip && trim.length === 4 && trim.every(Boolean);
  const naturalImage = optionText.trim() === '';
  // Sem opções graphicx, a imagem usa todo o quadro sem perder conteúdo.
  // Opções explícitas continuam definindo o tamanho físico pedido pelo autor.
  const styles = naturalImage
    ? ['display:block', 'width:100%', 'height:100%', 'max-width:100%', 'max-height:100%', 'object-fit:contain']
    : ['display:block', 'max-width:100%', 'max-height:100%', 'object-fit:cover'];
  if (hasTrim) styles.push('position:absolute', 'max-width:none', 'max-height:none', 'flex:none');
  else if (width) styles.push(`width:${physicalScale(width)}`);
  else if (height && keepAspect) styles.push('width:auto');
  if (!hasTrim && height) styles.push(`height:${physicalScale(height)}`);
  else if (width || keepAspect) styles.push('height:auto');
  if (keepAspect && width && height) styles.push('object-fit:contain');
  const naturalScale = scale !== undefined && !width && !height;
  if (naturalScale) styles.push('width:auto', 'height:auto', 'max-width:none', 'max-height:none', 'flex:none');
  const transforms: string[] = [];
  if (scale !== undefined) transforms.push(`scale(${scale})`);
  if (angle) transforms.push(`rotate(${-angle}deg)`);
  if (transforms.length) {
    styles.push(`transform:${transforms.join(' ')}`, 'transform-origin:center center');
  }
  const wrapperStyle = hasTrim
    ? 'position:relative;display:block;width:100%;height:100%;overflow:hidden'
    : 'display:flex;align-items:center;justify-content:center;width:100%;height:100%;overflow:visible';
  return {
    wrapperStyle,
    imageStyle: styles.join(';'),
    clip: hasTrim,
    angle,
    trim: hasTrim ? (trim as [string, string, string, string]) : null,
    naturalScale,
  };
}
