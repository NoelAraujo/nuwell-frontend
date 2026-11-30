// Recomposição reativa de figuras com lupas/anotações que usam tokens harmônicos
// (`var(--harmonia-annotation-0..3)`). Quando a cor de destaque global muda,
// figuras já compiladas no slide atualizam suas bordas de lupa e anotações ao vivo.

import { lerCorHarmonica } from '../../coresHarmonicas.ts';

export interface EdicaoFiguraMinima {
  pixels: string;
  modelo: Record<string, unknown>;
}

interface PinLike {
  color?: unknown;
}

interface AnnotationLike {
  color?: unknown;
}

/**
 * Verdadeiro quando o modelo da figura contém ao menos uma lupa (`pins`) ou
 * anotação (`annotations`) cuja cor é um token harmônico (`var(--harmonia-...)`).
 */
export function temCorHarmonicaNaFigura(edicao?: EdicaoFiguraMinima | null): boolean {
  if (!edicao?.pixels || !edicao.modelo) return false;
  const pins = Array.isArray(edicao.modelo.pins) ? (edicao.modelo.pins as PinLike[]) : [];
  const annotations = Array.isArray(edicao.modelo.annotations) ? (edicao.modelo.annotations as AnnotationLike[]) : [];
  return (
    pins.some((p) => lerCorHarmonica(p?.color) !== null) || annotations.some((a) => lerCorHarmonica(a?.color) !== null)
  );
}

interface MotorImagemModulo {
  rasterize: (image: HTMLImageElement) => Promise<ImageData>;
  compose: (pixels: ImageData, state: Record<string, unknown>) => Promise<HTMLCanvasElement>;
}

const MAX_CACHE_URLS = 48;
const MAX_CACHE_PIXELS = 16;

let motorPromessa: Promise<MotorImagemModulo> | null = null;
const cacheUrls = new Map<string, string>();
const cachePixels = new Map<string, Promise<ImageData>>();

function obterLru<V>(cache: Map<string, V>, chave: string): V | undefined {
  const valor = cache.get(chave);
  if (valor === undefined) return undefined;
  cache.delete(chave);
  cache.set(chave, valor);
  return valor;
}

function gravarLru<V>(
  cache: Map<string, V>,
  chave: string,
  valor: V,
  limite: number,
  aoDescartar?: (descartado: V) => void,
): void {
  if (cache.has(chave)) {
    const anterior = cache.get(chave)!;
    cache.delete(chave);
    if (anterior !== valor) aoDescartar?.(anterior);
  }
  cache.set(chave, valor);
  while (cache.size > limite) {
    const maisAntiga = cache.keys().next().value;
    if (maisAntiga === undefined) break;
    const descartado = cache.get(maisAntiga)!;
    cache.delete(maisAntiga);
    aoDescartar?.(descartado);
  }
}

function revogarUrl(url: string): void {
  if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
    URL.revokeObjectURL(url);
  }
}

async function carregarMotorImagem(): Promise<MotorImagemModulo> {
  if (!motorPromessa) {
    const url = new URL('/figure-studio/figura/motorImagem.js', window.location.origin).href;
    motorPromessa = (import(/* @vite-ignore */ url) as Promise<MotorImagemModulo>).catch((err) => {
      motorPromessa = null;
      throw err;
    });
  }
  return motorPromessa;
}

async function carregarPixelsBase(pixelsUrl: string): Promise<ImageData> {
  const existente = obterLru(cachePixels, pixelsUrl);
  if (existente) return existente;
  const promessa = (async () => {
    const motor = await carregarMotorImagem();
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = pixelsUrl;
    await img.decode();
    return motor.rasterize(img);
  })().catch((err) => {
    cachePixels.delete(pixelsUrl);
    throw err;
  });
  gravarLru(cachePixels, pixelsUrl, promessa, MAX_CACHE_PIXELS);
  return promessa;
}

/**
 * Recompõe `edicao.pixels` + `edicao.modelo` resolvendo os tokens harmônicos
 * atuais do `:root` e devolve um `blob:` URL pronto para `<img>`.
 */
export async function recompoerFiguraHarmonica(
  edicao: EdicaoFiguraMinima,
  chaveAcento: string,
): Promise<string | null> {
  if (typeof document === 'undefined' || !temCorHarmonicaNaFigura(edicao)) return null;

  const estado = {
    brightness: Number(edicao.modelo.brightness ?? 100),
    contrast: Number(edicao.modelo.contrast ?? 100),
    saturation: Number(edicao.modelo.saturation ?? 100),
    blur: Number(edicao.modelo.blur ?? 0),
    darkness: Number(edicao.modelo.darkness ?? 0),
    pins: Array.isArray(edicao.modelo.pins) ? edicao.modelo.pins : [],
    annotations: Array.isArray(edicao.modelo.annotations) ? edicao.modelo.annotations : [],
  };

  const cacheKey = `${edicao.pixels}|${chaveAcento}|${JSON.stringify(estado)}`;
  const cached = obterLru(cacheUrls, cacheKey);
  if (cached) return cached;

  const [motor, pixels] = await Promise.all([carregarMotorImagem(), carregarPixelsBase(edicao.pixels)]);
  const canvas = await motor.compose(pixels, estado);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) return null;

  const url = URL.createObjectURL(blob);
  gravarLru(cacheUrls, cacheKey, url, MAX_CACHE_URLS, revogarUrl);
  return url;
}
