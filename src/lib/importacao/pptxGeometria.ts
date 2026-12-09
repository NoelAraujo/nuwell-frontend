// Auxiliares de geometria específicos do PowerPoint (`.pptx` OpenXML):
// leitura de `<a:xfrm>` em EMUs, projeção de grupos `<p:grpSp>`,
// herança de `slideLayout` e leitura balanceada da árvore `<p:spTree>`.
//
// A composição 2D (fundos/véus, cards, legendas sobrepostas, roteiro→timeline,
// logos periféricos e particionamento XY-Cut) vive em `./geometriaSlide.ts`
// e é compartilhada com outros importadores baseados em coordenadas (ex.: `.odp`).

import type { BoundsSlide, ElementoSlide2D, RetanguloDecorativoSlide } from './geometriaSlide.ts';

export type BoundsPptx = BoundsSlide;
export type RetanguloDecorativoPptx = RetanguloDecorativoSlide;
export type ElementoSlidePptx = ElementoSlide2D;

export {
  detectarMediasPerifericasRepetidas,
  ehCandidatoLogoPeriferico,
  ehMicroIconeDecorativo,
  ehNaPeriferia,
  ehOcorrenciaLogoPeriferico,
  montarSlideComGeometria,
  montarSlideComGeometria as montarSlideComGeometriaPptx,
  resolverSobreposicoesEFundo,
  type LogoPerifericoMediano,
} from './geometriaSlide.ts';

export interface TransformacaoGrupo {
  /** Caixa do grupo no espaço absoluto do slide (em EMUs). */
  offX: number;
  offY: number;
  extCx: number;
  extCy: number;
  /** Espaço interno de coordenadas dos filhos do grupo (em EMUs). */
  chOffX: number;
  chOffY: number;
  chExtCx: number;
  chExtCy: number;
}

export type MapaPlaceholdersLayout = Map<string, BoundsPptx>;

export const SLIDE_W_PADRAO = 9144000;
export const SLIDE_H_PADRAO = 6858000;

/** Extrai `<a:off>` e `<a:ext>` brutos em EMUs de um trecho `<a:xfrm>` ou `<p:xfrm>`. */
export function extrairXfrmBruto(xml: string): { x: number; y: number; cx: number; cy: number } | null {
  const xfrmMatch = /<(?:a|p):xfrm\b[^>]*>([\s\S]*?)<\/(?:a|p):xfrm>/i.exec(xml);
  const trecho = xfrmMatch ? xfrmMatch[1]! : xml;
  const off = /<a:off\b([^>]+)\/?\s*>/i.exec(trecho);
  const ext = /<a:ext\b([^>]+)\/?\s*>/i.exec(trecho);
  if (!off || !ext) return null;
  const x = Number(/\bx="(-?\d+)"/i.exec(off[1]!)?.[1]);
  const y = Number(/\by="(-?\d+)"/i.exec(off[1]!)?.[1]);
  const cx = Number(/\bcx="(\d+)"/i.exec(ext[1]!)?.[1]);
  const cy = Number(/\bcy="(\d+)"/i.exec(ext[1]!)?.[1]);
  if (
    !Number.isFinite(x) ||
    !Number.isFinite(y) ||
    !Number.isFinite(cx) ||
    !Number.isFinite(cy) ||
    cx <= 0 ||
    cy <= 0
  ) {
    return null;
  }
  return { x, y, cx, cy };
}

/** Aplica a cadeia de transformações de grupos pais (do mais interno para o mais externo). */
export function projetarXfrmNoSlide(
  bruto: { x: number; y: number; cx: number; cy: number },
  grupos: readonly TransformacaoGrupo[],
  slideW: number,
  slideH: number,
): BoundsPptx {
  let { x, y, cx, cy } = bruto;
  for (let i = grupos.length - 1; i >= 0; i -= 1) {
    const g = grupos[i]!;
    const sx = g.chExtCx > 0 ? g.extCx / g.chExtCx : 1;
    const sy = g.chExtCy > 0 ? g.extCy / g.chExtCy : 1;
    x = g.offX + (x - g.chOffX) * sx;
    y = g.offY + (y - g.chOffY) * sy;
    cx = cx * sx;
    cy = cy * sy;
  }
  return {
    x: Math.max(0, Math.min(1, x / slideW)),
    y: Math.max(0, Math.min(1, y / slideH)),
    w: Math.max(0.005, Math.min(1, cx / slideW)),
    h: Math.max(0.005, Math.min(1, cy / slideH)),
  };
}

/** Extrai a transformação `<p:grpSpPr><a:xfrm>` de um `<p:grpSp>`. */
export function extrairTransformacaoGrupo(grpSpPrXml: string): TransformacaoGrupo | null {
  const xfrm = /<a:xfrm\b[^>]*>([\s\S]*?)<\/a:xfrm>/i.exec(grpSpPrXml)?.[1];
  if (!xfrm) return null;
  const off = /<a:off\b([^>]+)\/?\s*>/i.exec(xfrm);
  const ext = /<a:ext\b([^>]+)\/?\s*>/i.exec(xfrm);
  const chOff = /<a:chOff\b([^>]+)\/?\s*>/i.exec(xfrm);
  const chExt = /<a:chExt\b([^>]+)\/?\s*>/i.exec(xfrm);
  if (!off || !ext) return null;
  const offX = Number(/\bx="(-?\d+)"/i.exec(off[1]!)?.[1] ?? 0);
  const offY = Number(/\by="(-?\d+)"/i.exec(off[1]!)?.[1] ?? 0);
  const extCx = Number(/\bcx="(\d+)"/i.exec(ext[1]!)?.[1] ?? 0);
  const extCy = Number(/\bcy="(\d+)"/i.exec(ext[1]!)?.[1] ?? 0);
  const chOffX = Number(/\bx="(-?\d+)"/i.exec(chOff?.[1] ?? '')?.[1] ?? offX);
  const chOffY = Number(/\by="(-?\d+)"/i.exec(chOff?.[1] ?? '')?.[1] ?? offY);
  const chExtCx = Number(/\bcx="(\d+)"/i.exec(chExt?.[1] ?? '')?.[1] ?? extCx);
  const chExtCy = Number(/\bcy="(\d+)"/i.exec(chExt?.[1] ?? '')?.[1] ?? extCy);
  if (extCx <= 0 || extCy <= 0) return null;
  return { offX, offY, extCx, extCy, chOffX, chOffY, chExtCx, chExtCy };
}

/**
 * Indexa as caixas `<a:xfrm>` dos placeholders de um `slideLayout*.xml` por
 * `type:idx`, `type` e `idx` para herança quando o slide omite `<a:xfrm>`.
 */
export function indexarPlaceholdersLayout(
  layoutXml: string | null,
  slideW: number,
  slideH: number,
): MapaPlaceholdersLayout {
  const mapa: MapaPlaceholdersLayout = new Map();
  if (!layoutXml) return mapa;
  for (const m of layoutXml.matchAll(/<p:sp\b[^>]*>([\s\S]*?)<\/p:sp>/gi)) {
    const corpo = m[1]!;
    const phTag = /<p:ph\b([^>]+)\/?\s*>/i.exec(corpo)?.[1];
    if (!phTag) continue;
    const bruto = extrairXfrmBruto(corpo);
    if (!bruto) continue;
    const bounds = projetarXfrmNoSlide(bruto, [], slideW, slideH);
    const type = /\btype="([^"]+)"/i.exec(phTag)?.[1]?.toLowerCase() ?? '';
    const idx = /\bidx="([^"]+)"/i.exec(phTag)?.[1] ?? '';
    if (type && idx) mapa.set(`${type}:${idx}`, bounds);
    if (type && !mapa.has(`type:${type}`)) mapa.set(`type:${type}`, bounds);
    if (idx && !mapa.has(`idx:${idx}`)) mapa.set(`idx:${idx}`, bounds);
  }
  return mapa;
}

export function resolverPlaceholderBounds(
  mapa: MapaPlaceholdersLayout,
  phType: string,
  phIdx: string,
): BoundsPptx | null {
  if (phType && phIdx && mapa.has(`${phType}:${phIdx}`)) return mapa.get(`${phType}:${phIdx}`)!;
  if (phIdx && mapa.has(`idx:${phIdx}`)) return mapa.get(`idx:${phIdx}`)!;
  if (phType && mapa.has(`type:${phType}`)) return mapa.get(`type:${phType}`)!;
  return null;
}

/**
 * Percorre os filhos diretos de `<p:spTree>` ou `<p:grpSp>` respeitando balanceamento
 * de tags aninhadas (necessário para desempacotar `<p:grpSp>` recursivamente).
 */
export interface NoArvorePptx {
  tag: 'p:sp' | 'p:pic' | 'p:graphicframe' | 'p:grpsp' | 'a:tbl';
  corpo: string;
}

export function listarNosArvorePptx(xmlContainer: string): NoArvorePptx[] {
  const nos: NoArvorePptx[] = [];
  const tagsAlvo = new Set(['p:sp', 'p:pic', 'p:graphicframe', 'p:grpsp', 'a:tbl']);
  const regexTag = /<(\/?)(p:sp|p:pic|p:graphicFrame|p:grpSp|a:tbl)\b([^>]*)>/gi;

  let m: RegExpExecArray | null;
  while ((m = regexTag.exec(xmlContainer)) !== null) {
    const fechando = m[1] === '/';
    const tag = m[2]!.toLowerCase();
    const attrs = m[3] ?? '';
    if (fechando || !tagsAlvo.has(tag)) continue;
    if (attrs.trimEnd().endsWith('/')) continue;

    const inicioCorpo = m.index + m[0].length;
    let profundidade = 1;
    const regexMesma = new RegExp(`<(\\/?)${tag}\\b([^>]*)>`, 'gi');
    regexMesma.lastIndex = inicioCorpo;
    let fimCorpo = -1;
    let m2: RegExpExecArray | null;
    while ((m2 = regexMesma.exec(xmlContainer)) !== null) {
      const f = m2[1] === '/';
      const a = m2[2] ?? '';
      if (!f && a.trimEnd().endsWith('/')) continue;
      profundidade += f ? -1 : 1;
      if (profundidade === 0) {
        fimCorpo = m2.index;
        regexTag.lastIndex = m2.index + m2[0].length;
        break;
      }
    }
    if (fimCorpo >= 0) {
      nos.push({
        tag: tag as NoArvorePptx['tag'],
        corpo: xmlContainer.slice(inicioCorpo, fimCorpo),
      });
    }
  }
  return nos;
}
