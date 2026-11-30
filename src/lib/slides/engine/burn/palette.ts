/* =======================================================================
   burn/palette.ts — a cor do fogo sai do DESTAQUE ATIVO do tema.

   O tema publica uma escala por destaque (`--accent-color-400` é a cor
   viva, `--accent-color-500` a mais funda, `--accent-color-deep` a mais
   escura). O fogo usa essa escala como degradê em vez de inventar cores:
   trocar a cor no menu muda as chamas, e o efeito continua coerente com o
   resto da interface em qualquer destaque.

   O preset não importa o tema — lê as custom properties do elemento. Isso
   mantém a engine portável: no mockup elas não existem e a paleta cai no
   roxo padrão do Burn My Windows.
   ======================================================================= */

export type Rgb = [number, number, number];

export interface BurnPalette {
  mid: Rgb;
  hot: Rgb;
  core: Rgb;
  ember: Rgb;
  char: Rgb;
  spark: Rgb;
}

const WHITE: Rgb = [1, 1, 1];

/** Roxo clássico: usado quando o tema não publica destaque (mockup, testes). */
export const DEFAULT_PALETTE: BurnPalette = {
  mid: [0.42, 0.1, 0.72],
  hot: [0.95, 0.3, 0.86],
  core: [1.0, 0.72, 0.98],
  ember: [0.86, 0.24, 0.52],
  char: [0.07, 0.055, 0.05],
  spark: [1.0, 0.82, 0.95],
};

/* Quanto cada degrau do fogo se afasta da cor viva. O núcleo é claro mas
   SATURADO: um núcleo quase branco sumiria no papel branco do app. */
const CORE_LIGHTEN = 0.58;
const SPARK_LIGHTEN = 0.74;
const MID_DARKEN = 0.32;
const DEEP_DARKEN = 0.6;
const CHAR_DARKEN = 0.7;

const CHAR_BASE: Rgb = [0.03, 0.02, 0.02];

export function mixRgb(a: Rgb, b: Rgb, t: number): Rgb {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

/** "rgb(r, g, b)" — o que o browser normaliza — → [r,g,b] em 0..1. */
export function parseRgb(value: string): Rgb | null {
  const m = /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/i.exec(value || '');
  if (!m) return null;
  return [Number(m[1]) / 255, Number(m[2]) / 255, Number(m[3]) / 255];
}

/**
 * Resolve uma custom property de cor do tema para rgb. Passa por um
 * elemento de sondagem porque o valor pode vir como hex, `hsl()`,
 * `color-mix()` ou `var()` — e o `color` computado é sempre `rgb()`.
 */
function themeColor(el: Element | null, name: string): Rgb | null {
  if (!el?.ownerDocument && typeof document === 'undefined') return null;
  try {
    const doc = el?.ownerDocument ?? document;
    const probe = doc.createElement('span');
    probe.style.display = 'none';
    probe.style.color = `var(${name})`;
    (doc.body ?? doc.documentElement).appendChild(probe);
    const resolved = getComputedStyle(probe).color;
    probe.remove();
    return parseRgb(resolved);
  } catch {
    return null;
  }
}

/**
 * Degradê do fogo para o destaque ativo. Sem `--accent-color-400` (tema
 * ausente ou teste em jsdom) devolve a paleta padrão.
 */
export function paletteFor(el: Element | null): BurnPalette {
  const hot = themeColor(el, '--accent-color-400');
  if (!hot) return DEFAULT_PALETTE;

  const mid = themeColor(el, '--accent-color-500') ?? mixRgb(hot, [0, 0, 0], MID_DARKEN);
  const deep = themeColor(el, '--accent-color-deep') ?? mixRgb(hot, [0, 0, 0], DEEP_DARKEN);

  return {
    mid,
    hot,
    core: mixRgb(hot, WHITE, CORE_LIGHTEN),
    ember: deep,
    char: mixRgb(deep, CHAR_BASE, CHAR_DARKEN),
    spark: mixRgb(hot, WHITE, SPARK_LIGHTEN),
  };
}
