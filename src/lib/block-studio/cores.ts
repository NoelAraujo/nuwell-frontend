import { lerCorHarmonica, referenciaCorHarmonica, TIPOS_PALETA_HARMONICA } from '../coresHarmonicas.ts';
import { tonsDaRoda } from './rodaDeCores.ts';
/** Paletas derivadas do acento ativo e linha única de cor dos estúdios. */

const FALLBACK_ACCENT = '#256779';
export const INK_ESCURO = '#111c22';
export const INK_CLARO = '#ffffff';

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

export function parseColorWithAlpha(
  value: string | null | undefined,
): { r: number; g: number; b: number; a: number } | null {
  if (typeof value !== 'string') return null;
  const vinculo = lerCorHarmonica(value);
  if (vinculo) return parseColorWithAlpha(palette(vinculo.tipo)[vinculo.indice]!.color);
  const input = value.trim();
  const hex = input.match(/^#([\da-f]{3}|[\da-f]{4}|[\da-f]{6}|[\da-f]{8})$/i);
  if (hex) {
    let digits = hex[1]!;
    if (digits.length === 3 || digits.length === 4) digits = [...digits].map((d) => d + d).join('');
    const r = Number.parseInt(digits.slice(0, 2), 16);
    const g = Number.parseInt(digits.slice(2, 4), 16);
    const b = Number.parseInt(digits.slice(4, 6), 16);
    const a = digits.length === 8 ? Math.round((Number.parseInt(digits.slice(6, 8), 16) / 255) * 100) : 100;
    return { r, g, b, a };
  }
  const rgb = input.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+%?))?\s*\)$/i);
  if (rgb) {
    const [r, g, b] = rgb.slice(1, 4).map(Number);
    if ([r, g, b].some((c) => !Number.isFinite(c) || c < 0 || c > 255)) return null;
    let a = 100;
    if (rgb[4] !== undefined) a = rgb[4].endsWith('%') ? Number(rgb[4].slice(0, -1)) : Number(rgb[4]) * 100;
    return { r: Math.round(r), g: Math.round(g), b: Math.round(b), a: clamp(Math.round(a), 0, 100) };
  }
  const hsl = input.match(
    /^hsla?\(\s*(\d*\.?\d+)\s*(?:,\s*|\s+)(\d*\.?\d+)%\s*(?:,\s*|\s+)(\d*\.?\d+)%(?:\s*(?:,|\/|\s)\s*(\d*\.?\d+%?))?\s*\)$/i,
  );
  if (hsl) {
    const h = (((Number(hsl[1]) % 360) + 360) % 360) / 360;
    const s = clamp(Number(hsl[2]), 0, 100) / 100;
    const l = clamp(Number(hsl[3]), 0, 100) / 100;
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    const canal = (t: number) => {
      const u = ((t % 1) + 1) % 1;
      if (u < 1 / 6) return p + (q - p) * 6 * u;
      if (u < 1 / 2) return q;
      if (u < 2 / 3) return p + (q - p) * (2 / 3 - u) * 6;
      return p;
    };
    let a = 100;
    if (hsl[4] !== undefined) a = hsl[4].endsWith('%') ? Number(hsl[4].slice(0, -1)) : Number(hsl[4]) * 100;
    return {
      r: Math.round(canal(h + 1 / 3) * 255 + 1e-9),
      g: Math.round(canal(h) * 255 + 1e-9),
      b: Math.round(canal(h - 1 / 3) * 255 + 1e-9),
      a: clamp(Math.round(a), 0, 100),
    };
  }
  return null;
}

export function parseColor(value: string | null | undefined): [number, number, number] | null {
  const parsed = parseColorWithAlpha(value);
  return parsed ? [parsed.r, parsed.g, parsed.b] : null;
}

export function toHex(channels: readonly number[]): string {
  return `#${channels
    .slice(0, 3)
    .map((c) => clamp(Math.round(c), 0, 255).toString(16).padStart(2, '0'))
    .join('')}`;
}

export function formatHex({ r, g, b, a = 100 }: { r: number; g: number; b: number; a?: number }): string {
  const base = toHex([r, g, b]);
  if (a >= 100) return base;
  const alphaHex = clamp(Math.round((a / 100) * 255), 0, 255)
    .toString(16)
    .padStart(2, '0');
  return `${base}${alphaHex}`;
}

export function mix(color: string, destination: string, amount: number): string {
  const source = parseColor(color);
  const target = parseColor(destination);
  if (!source || !target) return color;
  return toHex(source.map((channel, index) => channel * (1 - amount) + target[index]! * amount));
}

export function accent(): string {
  try {
    const value = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim();
    const channels = parseColor(value);
    if (channels) return toHex(channels);
  } catch {
    /* token ainda indisponível */
  }
  return FALLBACK_ACCENT;
}

function luminance(channels: readonly number[]): number {
  const [red, green, blue] = channels.map((channel) => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

export function contrastText(color: string): string {
  const channels = parseColor(color) || parseColor(accent())!;
  const light = luminance(channels);
  const blackRatio = (light + 0.05) / 0.05;
  const whiteRatio = 1.05 / (light + 0.05);
  return blackRatio >= whiteRatio ? '#000000' : '#ffffff';
}

/** Compõe uma cor (com alpha opcional) sobre uma cor de fundo opaca. */
export function compositeOver(foreground: string, background = '#ffffff'): string {
  const fg = parseColorWithAlpha(foreground);
  if (!fg) return background;
  if (fg.a >= 100) return toHex([fg.r, fg.g, fg.b]);
  const bg = parseColor(background) ?? [255, 255, 255];
  const alpha = fg.a / 100;
  return toHex([
    fg.r * alpha + bg[0]! * (1 - alpha),
    fg.g * alpha + bg[1]! * (1 - alpha),
    fg.b * alpha + bg[2]! * (1 - alpha),
  ]);
}

/** Razão de contraste WCAG 2.1 entre duas cores (1 a 21). */
export function contrastRatio(foreground: string, background: string): number {
  const bgChannels = parseColor(background) ?? [255, 255, 255];
  const fgChannels = parseColor(compositeOver(foreground, toHex(bgChannels))) ?? [0, 0, 0];
  const l1 = luminance(fgChannels);
  const l2 = luminance(bgChannels);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * Escolhe o tom de superfície ('dark' → texto claro, 'light' → texto escuro)
 * maximizando o contraste WCAG após compor a transparência sobre o fundo base.
 */
export function melhorTomContraste(surface: string, backdrop = '#ffffff'): 'dark' | 'light' {
  const effective = compositeOver(surface, backdrop);
  const lightTextRatio = contrastRatio(INK_CLARO, effective);
  const darkTextRatio = contrastRatio(INK_ESCURO, effective);
  return lightTextRatio >= darkTextRatio ? 'dark' : 'light';
}

export interface SuperficieHarmonica {
  id: 'suave' | 'claro' | 'medio' | 'destaque' | 'profundo' | 'noite';
  labelPt: string;
  labelEn: string;
  color: string;
  value: string;
  tone: 'dark' | 'light';
  ink: string;
}

/**
 * Superfícies harmônicas padrão calibradas para legibilidade (WCAG AAA no texto
 * principal e AA+ no texto secundário em todos os acentos do editor).
 */
export function superficiesHarmonicas(base = accent()): SuperficieHarmonica[] {
  const bg = palette('background', base);
  const txt = palette('text', base);
  const defs: Array<{ id: SuperficieHarmonica['id']; labelPt: string; labelEn: string; color: string; value: string }> =
    [
      {
        id: 'suave',
        labelPt: 'Suave',
        labelEn: 'Soft',
        color: bg[0]!.color,
        value: referenciaCorHarmonica('background', 0),
      },
      {
        id: 'claro',
        labelPt: 'Claro',
        labelEn: 'Tint',
        color: bg[1]!.color,
        value: referenciaCorHarmonica('background', 1),
      },
      {
        id: 'medio',
        labelPt: 'Médio',
        labelEn: 'Medium',
        color: bg[2]!.color,
        value: referenciaCorHarmonica('background', 2),
      },
      {
        id: 'destaque',
        labelPt: 'Destaque',
        labelEn: 'Accent',
        color: txt[1]!.color,
        value: referenciaCorHarmonica('text', 1),
      },
      {
        id: 'profundo',
        labelPt: 'Profundo',
        labelEn: 'Deep',
        color: txt[2]!.color,
        value: referenciaCorHarmonica('text', 2),
      },
      {
        id: 'noite',
        labelPt: 'Noite',
        labelEn: 'Night',
        color: txt[3]!.color,
        value: referenciaCorHarmonica('text', 3),
      },
    ];
  return defs.map((item) => {
    const tone = melhorTomContraste(item.color);
    return { ...item, tone, ink: tone === 'dark' ? INK_CLARO : INK_ESCURO };
  });
}

export type PaletteKind = 'text' | 'background' | 'annotation' | 'wheel';

/** Papel escuro do editor (`--panel` no tema escuro): a referência de contraste dos tons claros. */
const PAPEL_ESCURO = '#171b20';

export function temaEscuroAtivo(): boolean {
  return typeof document !== 'undefined' && document.documentElement?.dataset?.theme === 'dark';
}

/** Mistura com branco a partir de `quanto`, clareando mais até o texto ficar legível no papel escuro. */
function clarear(cor: string, quanto: number): string {
  let tom = mix(cor, '#ffffff', quanto);
  for (let q = quanto; contrastRatio(tom, PAPEL_ESCURO) < 4.5 && q < 1; q += 0.04) tom = mix(cor, '#ffffff', q);
  return tom;
}

/** `escuro` é o fundo onde a cor vai aparecer: nele os tons clareiam em vez de escurecer. */
export function palette(
  kind: PaletteKind,
  base = accent(),
  escuro = temaEscuroAtivo(),
): { label: string; color: string }[] {
  const white = '#ffffff';
  const black = '#000000';
  switch (kind) {
    case 'text':
      if (escuro)
        return [
          { label: 'Destaque', color: clarear(base, 0.28) },
          { label: 'Destaque claro', color: clarear(base, 0.5) },
          { label: 'Destaque suave', color: clarear(base, 0.68) },
          { label: 'Tinta', color: clarear(base, 0.86) },
        ];
      return [
        { label: 'Destaque', color: base },
        { label: 'Destaque escuro', color: mix(base, black, 0.28) },
        { label: 'Destaque profundo', color: mix(base, black, 0.5) },
        { label: 'Tinta', color: mix(base, black, 0.72) },
      ];
    case 'background':
      return [
        { label: 'Tom suave', color: mix(white, base, 0.08) },
        { label: 'Tom claro', color: mix(white, base, 0.16) },
        { label: 'Tom médio', color: mix(white, base, 0.28) },
        { label: 'Destaque', color: base },
      ];
    case 'annotation':
      return [
        { label: 'Destaque', color: base },
        escuro
          ? { label: 'Destaque médio', color: clarear(base, 0.24) }
          : { label: 'Destaque escuro', color: mix(base, black, 0.3) },
        { label: 'Destaque claro', color: mix(white, base, 0.45) },
        { label: 'Contraste', color: mix(base, contrastText(base), 0.18) },
      ];
    case 'wheel': {
      const papel = escuro ? PAPEL_ESCURO : white;
      const tons = tonsDaRoda(parseColor(base) ?? parseColor(FALLBACK_ACCENT)!, escuro, (rgb) => {
        return contrastRatio(toHex(rgb), papel) >= 4.8;
      });
      return [
        { label: 'Destaque', color: palette('text', base, escuro)[0]!.color },
        ...tons.map((rgb, i) => ({ label: ['Roda +90°', 'Complementar', 'Roda −90°'][i]!, color: toHex(rgb) })),
      ];
    }
    default:
      return [];
  }
}

/** Sugestões do título, preservadas para os outros blocos. */
export function titlePalette(kind: 'text' | 'background'): { label: string; color: string }[] {
  const base = accent();
  return kind === 'background'
    ? [
        { label: 'Tom suave', color: mix('#ffffff', base, 0.12) },
        { label: 'Tom médio', color: mix('#ffffff', base, 0.28) },
        { label: 'Destaque', color: base },
        { label: 'Branco', color: '#ffffff' },
        { label: 'Areia', color: '#eee5d2' },
      ]
    : [
        { label: 'Destaque', color: base },
        { label: 'Destaque escuro', color: mix(base, '#000000', 0.3) },
        { label: 'Destaque profundo', color: mix(base, '#000000', 0.55) },
        { label: 'Tinta', color: '#243c30' },
        { label: 'Branco', color: '#ffffff' },
      ];
}

export function colorsMatch(a: string, b: string): boolean {
  const ca = parseColorWithAlpha(a);
  const cb = parseColorWithAlpha(b);
  if (!ca || !cb) return String(a).toLowerCase() === String(b).toLowerCase();
  return ca.r === cb.r && ca.g === cb.g && ca.b === cb.b;
}

function escapeAttr(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;');
}

export interface ColorLineOptions {
  kind?: PaletteKind;
  items?: { label: string; color: string }[] | null;
  value?: string;
  inputValue?: string;
  label?: string;
  inputAttrs?: string;
  swatchClass?: string;
  swatchAttrs?: (item: { label: string; color: string }, index: number) => string;
  extra?: string;
  showHex?: boolean;
  layout?: 'compact' | 'title';
  customLabel?: string;
  customIcon?: string;
  selectedIcon?: string;
}

/** Linha única de cor: chip nativo + presets compactos + HEX. */
export function colorLine(options: ColorLineOptions = {}): string {
  const {
    kind = 'text',
    items = null,
    value = '',
    inputValue,
    label = '',
    inputAttrs = '',
    swatchClass = 'studio-swatch',
    swatchAttrs = () => '',
    extra = '',
    showHex = true,
    layout = 'compact',
    customLabel = label,
    customIcon = '',
    selectedIcon = '',
  } = options;
  const list = items ?? palette(kind);
  const current = value || accent();
  const hex = current.startsWith('#')
    ? current.toUpperCase()
    : formatHex(parseColorWithAlpha(current) ?? { r: 0, g: 0, b: 0, a: 100 }).toUpperCase();
  if (layout === 'title') {
    return `<div class="color-options"><div class="swatches" role="group" aria-label="${escapeAttr(label)}">${list.map((item, index) => `<button class="swatch" ${swatchAttrs(item, index)} style="--swatch:${escapeAttr(item.color)}" aria-label="${escapeAttr(item.label)}" title="${escapeAttr(item.label)}" aria-pressed="${colorsMatch(value, item.color)}">${colorsMatch(value, item.color) ? selectedIcon : ''}</button>`).join('')}</div><label class="custom-color">${customIcon}<input type="color" value="${escapeAttr(inputValue ?? current)}" ${inputAttrs} aria-label="${escapeAttr(customLabel)}"/></label></div>`;
  }
  return (
    `<div class="studio-color-line">` +
    `<label class="studio-color-custom studio-color-custom--trigger" style="--custom-color-preview: ${escapeAttr(current)}">` +
    `<input type="color" value="${escapeAttr(hex.slice(0, 7))}" aria-label="${escapeAttr(label)}" ${inputAttrs} data-studio-color-input>` +
    `<span class="studio-color-preview" aria-hidden="true"></span>` +
    `</label>` +
    `<div class="studio-swatches" role="group" aria-label="${escapeAttr(label)}">` +
    list
      .map(
        (item, index) =>
          `<button type="button" class="${escapeAttr(swatchClass)}" style="--studio-swatch-color: ${escapeAttr(item.color)}; --studio-swatch-ink: ${escapeAttr(contrastText(item.color))}" aria-label="${escapeAttr(item.label)}" title="${escapeAttr(item.label)}" aria-pressed="${colorsMatch(current, item.color)}" ${swatchAttrs(item, index)}></button>`,
      )
      .join('') +
    `</div>` +
    (showHex ? `<output class="studio-color-hex" data-studio-color-hex>${escapeAttr(hex)}</output>` : '') +
    extra +
    `</div>`
  );
}

/** Recalcula os tokens vinculados depois de aplicar o destaque no documento. */
export function atualizarCoresHarmonicas(): void {
  for (const [nome, cor] of Object.entries(declaracoesHarmonicas(accent(), temaEscuroAtivo())))
    document.documentElement.style.setProperty(nome, cor);
}

/**
 * Todos os tokens harmônicos. O nome puro segue o tema; `-claro` e `-escuro` dizem o fundo e são
 * usados por `block-appearance.css` no slide ou bloco com fundo próprio, de tom contrário ao do tema.
 */
export function declaracoesHarmonicas(base: string, escuro: boolean): Record<string, string> {
  const saida: Record<string, string> = {};
  for (const tipo of TIPOS_PALETA_HARMONICA) {
    for (const [i, item] of palette(tipo, base, escuro).entries()) saida[`--harmonia-${tipo}-${i}`] = item.color;
    if (tipo === 'background') continue;
    for (const [i, item] of palette(tipo, base, false).entries()) saida[`--harmonia-${tipo}-${i}-claro`] = item.color;
    for (const [i, item] of palette(tipo, base, true).entries()) saida[`--harmonia-${tipo}-${i}-escuro`] = item.color;
  }
  return saida;
}
