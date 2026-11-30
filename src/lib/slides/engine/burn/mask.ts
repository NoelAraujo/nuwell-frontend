/* =======================================================================
   burn/mask.ts — a máscara que consome o slide, e como aplicá-la.

   A máscara é uma imagem ruidosa: uma linha esfarrapada, com grão na borda
   e furinhos à frente dela. Ela é aplicada na camada que sai e varrida por
   `mask-position`; onde ela chegou, a camada fica transparente e o slide
   novo aparece por baixo.

   DUAS imagens por variante, porque o efeito queima nos dois sentidos:
   `urlUp` (o palco intacto fica acima da linha) e `urlDn` (abaixo). A
   variante carrega junto a irregularidade por coluna em byte, que o shader
   lê por textura para desenhar o fogo exatamente na mesma linha.

   O trabalho aqui é CARO (ruído por pixel + encode de PNG), por isso as
   variantes são geradas uma por transição, até um teto, e reaproveitadas
   por tamanho de palco.
   ======================================================================= */

import { AMP, PAD } from './geometry.ts';

export interface BurnVariant {
  urlUp: string;
  urlDown: string;
  texture: Uint8Array;
  textureWidth: number;
}

interface VariantCacheEntry {
  list: BurnVariant[];
  nextSeed: number;
}

interface WebkitMaskStyle extends CSSStyleDeclaration {
  webkitMaskImage: string;
  webkitMaskSize: string;
  webkitMaskRepeat: string;
  webkitMaskPosition: string;
}

/** Resolução mínima da imagem gerada, para palcos muito pequenos. */
const MIN_WIDTH = 160;
const MIN_HEIGHT = 120;
/** A imagem tem metade do palco: `mask-size: 100% 200%` estica 2×. */
const SCALE = 2;
/** Quantas bordas diferentes sortear antes de reaproveitar as existentes. */
const VARIANT_CAP = 6;
/** Quantos tamanhos de palco manter: redimensionar a janela não pode acumular PNGs sem fim. */
const SIZE_CAP = 4;

/** Grão da borda e furinhos que a queima abre à frente da linha. */
const GRAIN = 1.5;
const SPECKLE_MIN = 0.74;
const SPECKLE_REACH = 3;
const SPECKLE_DEPTH = 0.18;

const MASK_SIZE = '100% 200%';

/** `${w}x${h}` → { list, next } — o cache por tamanho de palco. */
const cache = new Map<string, VariantCacheEntry>();

/** Ruído de valor 2D semeado: a mesma borda para a mesma semente. */
export function makeNoise(seed: number): (x: number, y: number) => number {
  function hash(ix: number, iy: number): number {
    let n = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ Math.imul(seed, 974711);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  }

  return function noise(x, y) {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const ux = fx * fx * (3 - 2 * fx);
    const uy = fy * fy * (3 - 2 * fy);
    const a = hash(ix, iy);
    const b = hash(ix + 1, iy);
    const c = hash(ix, iy + 1);
    const d = hash(ix + 1, iy + 1);
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
  };
}

/**
 * Alpha de um lado da linha: rampa suave cruzando a borda, perturbada pelo
 * grão, com furinhos esparsos um pouco à frente — é o que faz a queima
 * parecer papel e não um corte.
 */
export function edgeAlpha(distance: number, fuzz: number, grain: number, speckle: number): number {
  const ramp = distance / fuzz + (grain - 0.5) * GRAIN;
  const clamped = ramp < 0 ? 0 : ramp > 1 ? 1 : ramp;
  const hasSpeckle = speckle > SPECKLE_MIN && distance > 0.5 && distance < fuzz * SPECKLE_REACH;
  return hasSpeckle ? clamped * SPECKLE_DEPTH : clamped;
}

/** RGBA cru → data URL PNG. `null` quando não há canvas 2D (jsdom). */
function toPngUrl(rgba: Uint8ClampedArray, width: number, height: number): string | null {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    const image = ctx.createImageData(width, height);
    image.data.set(rgba);
    ctx.putImageData(image, 0, 0);
    const url = canvas.toDataURL('image/png');
    return url && url.startsWith('data:image') ? url : null;
  } catch {
    return null;
  }
}

/**
 * Uma variante = uma borda. Devolve `null` se o ambiente não tem canvas 2D
 * (testes em jsdom): quem chama degrada para um dissolve.
 */
function buildVariant(seed: number, stageWidth: number, stageHeight: number): BurnVariant | null {
  try {
    const width = Math.max(MIN_WIDTH, Math.round(stageWidth / SCALE));
    const height = Math.max(MIN_HEIGHT, Math.round(stageHeight));

    const noise = makeNoise(seed);
    const shape = makeNoise(seed + 977);

    /* Cada variante tem caráter próprio — línguas largas, dentes finos,
       amplitude — senão todas as bordas parecem a mesma borda. */
    const bigFreq = 0.01 + shape(3.1, 1.7) * 0.016;
    const smallFreq = 0.04 + shape(7.7, 2.3) * 0.045;
    const smallMix = 0.22 + shape(1.3, 9.9) * 0.45;
    const amplitude = AMP * (0.72 + shape(5.5, 4.4) * 0.6);

    /* Irregularidade por coluna, normalizada em [-1, 1]. */
    const ragged = new Float32Array(width);
    for (let x = 0; x < width; x++) {
      const big = noise(x * bigFreq, 0.5);
      const small = noise(x * smallFreq + 9.3, 7.1);
      const value = (big - 0.5) * 1.6 + (small - 0.5) * smallMix * 2;
      ragged[x] = Math.max(-1, Math.min(1, value));
    }

    /* Em px da imagem: a amplitude e a folga valem metade, porque a imagem
       é esticada 2× ao ser aplicada. */
    const ampPx = (amplitude * stageHeight) / 2;
    const padPx = (PAD * stageHeight) / 2;
    const fuzz = Math.max(2.5, amplitude * stageHeight * (0.08 + shape(2.2, 6.6) * 0.1));

    const up = new Uint8ClampedArray(width * height * 4);
    const down = new Uint8ClampedArray(width * height * 4);

    for (let x = 0; x < width; x++) {
      const offset = ragged[x] * ampPx;
      /* Linha de cada lado, em px da imagem. Para cima ela fica no
         meio-baixo (o queimado é o que está embaixo); para baixo, no topo. */
      const lineUp = height / 2 + padPx + ampPx - offset;
      const lineDown = padPx + ampPx + offset;

      for (let y = 0; y < height; y++) {
        const grain = noise(x * 0.06, y * 0.06);
        const speckle = noise(x * 0.42 + 37, y * 0.42 + 91);
        const i = (y * width + x) * 4;

        up[i] = up[i + 1] = up[i + 2] = 255;
        up[i + 3] = edgeAlpha(lineUp - y, fuzz, grain, speckle) * 255;
        down[i] = down[i + 1] = down[i + 2] = 255;
        down[i + 3] = edgeAlpha(y - lineDown, fuzz, grain, speckle) * 255;
      }
    }

    /* Irregularidade em byte ([-1,1] → [0,255]) para a textura do shader. */
    const texture = new Uint8Array(width);
    for (let x = 0; x < width; x++) texture[x] = Math.round((ragged[x] * 0.5 + 0.5) * 255);

    const urlUp = toPngUrl(up, width, height);
    const urlDown = toPngUrl(down, width, height);
    if (!urlUp || !urlDown) return null;

    return { urlUp, urlDown, texture, textureWidth: width };
  } catch {
    return null;
  }
}

/**
 * Variantes prontas para este tamanho de palco. Constrói no máximo UMA por
 * chamada, até o teto: gerar todas de uma vez custaria dezenas de ms no
 * primeiro quadro da transição.
 */
export function variantsFor(stageWidth: number, stageHeight: number): BurnVariant[] {
  const key = `${stageWidth}x${stageHeight}`;
  let entry = cache.get(key);
  if (entry)
    cache.delete(key); // reinsere no fim: o Map vira uma LRU
  else entry = { list: [], nextSeed: 1 };
  cache.set(key, entry);
  while (cache.size > SIZE_CAP) cache.delete(cache.keys().next().value as string);

  if (entry.list.length < VARIANT_CAP) {
    const variant = buildVariant(entry.nextSeed++, stageWidth, stageHeight);
    if (variant) entry.list.push(variant);
  }

  return entry.list;
}

/** Aleatoriamente, uma das bordas já geradas. */
export function pickVariant(variants: BurnVariant[]): BurnVariant | undefined {
  return variants[Math.floor(Math.random() * variants.length)];
}

/* ── Aplicação no DOM ──────────────────────────────────────────────────
   `mask-image` como data URL; a imagem tem o dobro da altura do palco e é
   varrida por `mask-position`. */

export function applyMask(el: HTMLElement, url: string): void {
  const style = el.style as WebkitMaskStyle;
  style.webkitMaskImage = style.maskImage = `url("${url}")`;
  style.webkitMaskSize = style.maskSize = MASK_SIZE;
  style.webkitMaskRepeat = style.maskRepeat = 'no-repeat';
  style.webkitMaskPosition = style.maskPosition = '0px 0px';
}

export function setMaskOffset(el: HTMLElement, offsetY: number): void {
  const style = el.style as WebkitMaskStyle;
  style.webkitMaskPosition = style.maskPosition = `0px ${offsetY}px`;
}

export function clearMask(el: HTMLElement): void {
  const style = el.style as WebkitMaskStyle;
  style.webkitMaskImage = style.maskImage = 'none';
  style.webkitMaskPosition = style.maskPosition = '';
  style.webkitMaskSize = style.maskSize = '';
  style.webkitMaskRepeat = style.maskRepeat = '';
}
