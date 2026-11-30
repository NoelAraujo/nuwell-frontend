import { luminanciaRGB, razaoContraste } from '../figura/contraste.ts';
import type { DadosVazado } from './modelo.ts';

/**
 * Medidor INDICATIVO do contraste entre a letra "vazada" (imagem limpa) e o entorno (imagem sob o véu).
 * Não é certificação de acessibilidade e não garante legibilidade de traços finos: a razão usa
 * luminâncias médias, não o pior caso. Puro: sem DOM, canvas, rede, fontes ou MathJax.
 * Nunca assume texto branco: compara o que realmente aparece dentro e fora da letra.
 */
export interface ResultadoContrasteVazado {
  razao: number;
  nivel: 'AAA' | 'AA' | 'baixo';
  luminanciaDentro: number;
  luminanciaFora: number;
  amostras: number;
  /** true quando não há máscara real da letra (compara a imagem inteira limpa vs. com véu). */
  estimativa: boolean;
}

type RGB = [number, number, number];
const HEX6 = /^#[0-9a-fA-F]{6}$/;
const hexParaRGB = (hex: string): RGB => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as RGB;
const dentroDe = (v: unknown, min: number, max: number): v is number =>
  typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;

function lerVeu(veu: DadosVazado['veu']): { cor: RGB; opacidade: number } | null {
  if (
    typeof veu !== 'object' ||
    veu === null ||
    typeof veu.cor !== 'string' ||
    !HEX6.test(veu.cor) ||
    !dentroDe(veu.opacidade, 0, 1)
  )
    return null;
  return { cor: hexParaRGB(veu.cor), opacidade: veu.opacidade };
}

/** Mistura sRGB como o CSS: base*(1-opacidade) + véu*opacidade. */
const comVeu = (c: RGB, v: { cor: RGB; opacidade: number }): RGB =>
  [0, 1, 2].map((i) => c[i]! * (1 - v.opacidade) + v.cor[i]! * v.opacidade) as RGB;

function resultado(
  razao: number,
  dentro: number,
  fora: number,
  amostras: number,
  estimativa: boolean,
): ResultadoContrasteVazado {
  return {
    razao,
    nivel: razao >= 7 ? 'AAA' : razao >= 4.5 ? 'AA' : 'baixo',
    luminanciaDentro: dentro,
    luminanciaFora: fora,
    amostras,
    estimativa,
  };
}

/**
 * Pixels RGBA 0..255. Cada RGB é composto sobre `fundoTransparente` (padrão branco) pelo alpha;
 * o véu é então misturado em sRGB. Com `mascara` (um alpha 0..255 por pixel: 255 = dentro da letra,
 * limpo; 0 = fora, com véu; intermediários suavizam) as médias são ponderadas e `estimativa` é false.
 * Sem máscara, compara a imagem toda limpa vs. a mesma imagem com véu (`estimativa: true`).
 * Retorna null para entradas inválidas ou quando a máscara não tem um dos lados.
 */
export function medirContrastePixels(
  pixels: ArrayLike<number>,
  veu: DadosVazado['veu'],
  opcoes: { mascara?: ArrayLike<number>; fundoTransparente?: string } = {},
): ResultadoContrasteVazado | null {
  const v = lerVeu(veu);
  if (!v || !pixels || !Number.isInteger(pixels.length) || pixels.length === 0 || pixels.length % 4 !== 0) return null;
  const fundoHex = opcoes.fundoTransparente ?? '#ffffff';
  if (typeof fundoHex !== 'string' || !HEX6.test(fundoHex)) return null;
  const bg = hexParaRGB(fundoHex);
  const n = pixels.length / 4;
  const mascara = opcoes.mascara;
  if (mascara !== undefined && (!mascara || mascara.length !== n)) return null;
  let somaDentro = 0,
    pesoDentro = 0,
    somaFora = 0,
    pesoFora = 0;
  for (let p = 0; p < n; p++) {
    const r = pixels[p * 4],
      g = pixels[p * 4 + 1],
      b = pixels[p * 4 + 2],
      a = pixels[p * 4 + 3];
    if (!dentroDe(r, 0, 255) || !dentroDe(g, 0, 255) || !dentroDe(b, 0, 255) || !dentroDe(a, 0, 255)) return null;
    const alpha = a / 255;
    const limpo: RGB = [
      r * alpha + bg[0] * (1 - alpha),
      g * alpha + bg[1] * (1 - alpha),
      b * alpha + bg[2] * (1 - alpha),
    ];
    const lumLimpa = luminanciaRGB(...limpo);
    const velado = comVeu(limpo, v);
    const lumVeu = luminanciaRGB(...velado);
    let w = 1,
      wFora = 1;
    if (mascara) {
      const m = mascara[p];
      if (!dentroDe(m, 0, 255)) return null;
      w = m / 255;
      wFora = 1 - w;
    }
    somaDentro += lumLimpa * w;
    pesoDentro += w;
    somaFora += lumVeu * wFora;
    pesoFora += wFora;
  }
  if (pesoDentro <= 0 || pesoFora <= 0) return null;
  const dentro = somaDentro / pesoDentro,
    fora = somaFora / pesoFora;
  return resultado(razaoContraste(dentro, fora), dentro, fora, n, !mascara);
}

const GRADE = 32;

/**
 * Cor sólida: um pixel. Gradiente: grade determinística 32x32, ângulo CSS em graus (0 sobe, 90 direita,
 * 180 desce), interpolação RGB. Imagem: null (o chamador precisa fornecer pixels). Sempre `estimativa: true`.
 */
export function medirContrasteFundo(
  fundo: DadosVazado['fundo'],
  veu: DadosVazado['veu'],
): ResultadoContrasteVazado | null {
  if (typeof fundo !== 'object' || fundo === null) return null;
  if (fundo.tipo === 'cor') {
    if (typeof fundo.cor !== 'string' || !HEX6.test(fundo.cor)) return null;
    return medirContrastePixels([...hexParaRGB(fundo.cor), 255], veu);
  }
  if (fundo.tipo !== 'gradiente') return null;
  const g = fundo.gradiente;
  if (
    typeof g !== 'object' ||
    g === null ||
    typeof g.inicio !== 'string' ||
    !HEX6.test(g.inicio) ||
    typeof g.fim !== 'string' ||
    !HEX6.test(g.fim) ||
    !dentroDe(g.angulo, -180, 180)
  )
    return null;
  const a = hexParaRGB(g.inicio),
    b = hexParaRGB(g.fim);
  const rad = (g.angulo * Math.PI) / 180;
  const dx = Math.sin(rad),
    dy = -Math.cos(rad);
  const comprimento = Math.abs(dx) + Math.abs(dy);
  const pixels = new Array<number>(GRADE * GRADE * 4);
  for (let y = 0; y < GRADE; y++)
    for (let x = 0; x < GRADE; x++) {
      const px = (x + 0.5) / GRADE - 0.5,
        py = (y + 0.5) / GRADE - 0.5;
      const t = Math.min(1, Math.max(0, 0.5 + (px * dx + py * dy) / comprimento));
      const i = (y * GRADE + x) * 4;
      for (let c = 0; c < 3; c++) pixels[i + c] = a[c]! + (b[c]! - a[c]!) * t;
      pixels[i + 3] = 255;
    }
  return medirContrastePixels(pixels, veu);
}
