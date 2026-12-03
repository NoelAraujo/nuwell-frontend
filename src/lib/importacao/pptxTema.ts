// Resolução de cores, tema (`ppt/theme/theme1.xml`), preenchimentos, bordas e
// alinhamento de texto em pacotes PowerPoint (`.pptx` OOXML).
// Puro, sem DOM nem `fs`: roda no Node e no navegador.

import { strFromU8 } from 'fflate';
import type { BlockAppearance } from '../types.ts';

export type TemaCoresPptx = Record<string, string>;

export interface CorResolvidaPptx {
  hex: string;
  /** Opacidade em `[0..1]`; ausente ou `1` significa opaco. */
  alpha: number;
}

const TEMA_PADRAO: TemaCoresPptx = {
  dk1: '#000000',
  lt1: '#ffffff',
  dk2: '#1f2937',
  lt2: '#f1f5f9',
  accent1: '#3b6fd8',
  accent2: '#ed7d31',
  accent3: '#64748b',
  accent4: '#eab308',
  accent5: '#0ea5e9',
  accent6: '#22c55e',
  tx1: '#000000',
  tx2: '#1f2937',
  bg1: '#ffffff',
  bg2: '#f1f5f9',
};

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function hexParaRgb(hex: string): [number, number, number] | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const v = parseInt(m[1]!, 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

function rgbParaHex(r: number, g: number, b: number): string {
  return '#' + [clampByte(r), clampByte(g), clampByte(b)].map((c) => c.toString(16).padStart(2, '0')).join('');
}

/** Luminância relativa aproximada `[0..1]` para decidir claro vs. escuro. */
export function luminanciaHex(hex: string): number {
  const rgb = hexParaRgb(hex);
  if (!rgb) return 0.5;
  return (0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]) / 255;
}

/** Extrai a paleta `<a:clrScheme>` de `ppt/theme/theme1.xml` (com fallback seguro). */
export function extrairTemaCoresPptx(arquivos: Record<string, Uint8Array>): TemaCoresPptx {
  const tema: TemaCoresPptx = { ...TEMA_PADRAO };
  const caminho = Object.keys(arquivos).find((k) => /^ppt\/theme\/theme\d+\.xml$/i.test(k));
  if (!caminho) return tema;
  const xml = strFromU8(arquivos[caminho]!);
  const scheme = /<a:clrScheme\b[^>]*>([\s\S]*?)<\/a:clrScheme>/i.exec(xml)?.[1];
  if (!scheme) return tema;

  const nomes = ['dk1', 'lt1', 'dk2', 'lt2', 'accent1', 'accent2', 'accent3', 'accent4', 'accent5', 'accent6'];
  for (const nome of nomes) {
    const bloco = new RegExp(`<a:${nome}\\b[^>]*>([\\s\\S]*?)<\\/a:${nome}>`, 'i').exec(scheme)?.[1];
    if (!bloco) continue;
    const srgb = /<a:srgbClr\b[^>]*\bval="([0-9a-f]{6})"/i.exec(bloco)?.[1];
    const sys = /<a:sysClr\b[^>]*\blastClr="([0-9a-f]{6})"/i.exec(bloco)?.[1];
    const hex = srgb || sys;
    if (hex) tema[nome] = `#${hex.toLowerCase()}`;
  }
  tema.tx1 = tema.dk1!;
  tema.tx2 = tema.dk2!;
  tema.bg1 = tema.lt1!;
  tema.bg2 = tema.lt2!;
  return tema;
}

function aplicarModificadoresCor(hexBase: string, blocoCor: string): CorResolvidaPptx {
  const rgb = hexParaRgb(hexBase);
  let [r, g, b] = rgb ?? [0, 0, 0];

  const lerFator = (tag: string): number | null => {
    const val = new RegExp(`<a:${tag}\\b[^>]*\\bval="(-?\\d+)"`, 'i').exec(blocoCor)?.[1];
    return val !== undefined ? Number(val) / 100000 : null;
  };

  const tint = lerFator('tint');
  if (tint !== null) {
    r = r + (255 - r) * (1 - tint);
    g = g + (255 - g) * (1 - tint);
    b = b + (255 - b) * (1 - tint);
  }
  const shade = lerFator('shade');
  if (shade !== null) {
    r *= shade;
    g *= shade;
    b *= shade;
  }
  const lumMod = lerFator('lumMod');
  const lumOff = lerFator('lumOff');
  if (lumMod !== null || lumOff !== null) {
    const mod = lumMod ?? 1;
    const off = (lumOff ?? 0) * 255;
    r = r * mod + off;
    g = g * mod + off;
    b = b * mod + off;
  }

  const alpha = lerFator('alpha');
  return {
    hex: rgbParaHex(r, g, b),
    alpha: alpha !== null ? Math.max(0, Math.min(1, alpha)) : 1,
  };
}

/** Resolve o primeiro `<a:srgbClr>` ou `<a:schemeClr>` encontrado no trecho XML. */
export function resolverCorXml(xml: string, tema: TemaCoresPptx): CorResolvidaPptx | null {
  const srgb = /<a:srgbClr\b[^>]*\bval="([0-9a-f]{6})"[^>]*?(?:\/>|>([\s\S]*?)<\/a:srgbClr>)/i.exec(xml);
  if (srgb) {
    return aplicarModificadoresCor(`#${srgb[1]!.toLowerCase()}`, srgb[2] ?? '');
  }
  const scheme = /<a:schemeClr\b[^>]*\bval="([a-z0-9]+)"[^>]*?(?:\/>|>([\s\S]*?)<\/a:schemeClr>)/i.exec(xml);
  if (scheme) {
    const base = tema[scheme[1]!.toLowerCase()];
    if (!base) return null;
    return aplicarModificadoresCor(base, scheme[2] ?? '');
  }
  return null;
}

/** Extrai o preenchimento sólido (`<a:solidFill>`) de um `<p:spPr>` ou `<p:bgPr>`. */
export function extrairSolidFill(xml: string, tema: TemaCoresPptx): CorResolvidaPptx | null {
  if (/<a:noFill\b/i.test(xml)) return null;
  const fill = /<a:solidFill\b[^>]*>([\s\S]*?)<\/a:solidFill>/i.exec(xml)?.[1];
  if (!fill) return null;
  return resolverCorXml(fill, tema);
}

/** Extrai a cor da borda (`<a:ln><a:solidFill>`) de um `<p:spPr>`. */
export function extrairCorBorda(spPrXml: string, tema: TemaCoresPptx): string | null {
  const ln = /<a:ln\b[^>]*>([\s\S]*?)<\/a:ln>/i.exec(spPrXml)?.[1];
  if (!ln || /<a:noFill\b/i.test(ln)) return null;
  const cor = extrairSolidFill(ln, tema);
  return cor && cor.alpha > 0.1 ? cor.hex : null;
}

/** Extrai a cor de texto dominante (`<a:rPr><a:solidFill>`) de um shape de texto. */
export function extrairCorTextoShape(spXml: string, tema: TemaCoresPptx): string | null {
  const rPr = /<a:rPr\b[^>]*>([\s\S]*?)<\/a:rPr>/i.exec(spXml)?.[1];
  if (!rPr) return null;
  const cor = extrairSolidFill(rPr, tema);
  return cor && cor.alpha > 0.1 ? cor.hex : null;
}

/** Extrai o alinhamento horizontal dominante dos parágrafos (`<a:pPr algn="...">`). */
export function extrairAlinhamentoShape(spXml: string): BlockAppearance['alinhamento'] | undefined {
  const m = /<a:pPr\b[^>]*\balgn="([^"]+)"/i.exec(spXml)?.[1]?.toLowerCase();
  if (m === 'ctr') return 'center';
  if (m === 'r') return 'right';
  if (m === 'just') return 'justify';
  if (m === 'l') return 'left';
  return undefined;
}
