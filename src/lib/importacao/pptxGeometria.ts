// Geometria 2D, herança de slideLayout, desempacotamento de `<p:grpSp>`,
// promoção de fundos/véus, fusão de sobreposições (cards + legendas sobrepostas)
// e montagem de grade Nuwell para o importador de PowerPoint (`.pptx`).
// Puro, sem DOM nem `fs`: roda no Node e no navegador.

import type { Block, BlockAppearance, FundoSlide, LayoutKey, PosicaoLegenda, Slide } from '../types.ts';
import { montarSlideEmColuna } from './comum.ts';
import { gradeDoLayout } from '../deck/presets.ts';
import { luminanciaHex } from './pptxTema.ts';

export interface BoundsPptx {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface RetanguloDecorativoPptx {
  bounds: BoundsPptx;
  corFundo?: string;
  alphaFundo: number;
  borda?: string;
  zOrder: number;
}

export interface ElementoSlidePptx {
  blocos: Block[];
  bounds: BoundsPptx | null;
  ehTituloPrincipal: boolean;
  ehCapaCentral?: boolean;
  /** Imagem extraída pronta (para possível promoção a `slide.fundo`). */
  imagemFundoCandidata?: string;
  zOrder: number;
}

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

function sobreposicaoIntervalo(aInicio: number, aTam: number, bInicio: number, bTam: number): number {
  return Math.max(0, Math.min(aInicio + aTam, bInicio + bTam) - Math.max(aInicio, bInicio));
}

function fracaoContida(interno: BoundsPptx, externo: BoundsPptx): number {
  const ox = sobreposicaoIntervalo(interno.x, interno.w, externo.x, externo.w);
  const oy = sobreposicaoIntervalo(interno.y, interno.h, externo.y, externo.h);
  const areaInt = Math.max(0.0001, interno.w * interno.h);
  return (ox * oy) / areaInt;
}

function textoCurtoDoElemento(el: ElementoSlidePptx): string | null {
  if (el.blocos.length !== 1) return null;
  const b = el.blocos[0]!;
  if (b.type === 'texto') {
    const t = b.data.texto.trim();
    return t.length > 0 && t.length <= 140 ? t : null;
  }
  return null;
}

function inferirPosicaoLegenda(texto: BoundsPptx, imagem: BoundsPptx): PosicaoLegenda {
  const cyRel = (texto.y + texto.h / 2 - imagem.y) / Math.max(0.01, imagem.h);
  const cxRel = (texto.x + texto.w / 2 - imagem.x) / Math.max(0.01, imagem.w);
  const larguraRel = texto.w / Math.max(0.01, imagem.w);
  if (larguraRel >= 0.7 && cyRel >= 0.55) return 'faixa';
  const vert = cyRel < 0.45 ? 'superior' : 'inferior';
  const horiz = cxRel < 0.5 ? 'esquerda' : 'direita';
  return `${vert}-${horiz}`;
}

function aplicarAparenciaNoBloco(bloco: Block, patch: Partial<BlockAppearance>): Block {
  const atual = bloco.aparencia ?? {};
  const proxima: BlockAppearance = { ...atual };
  if (patch.corFundo && !proxima.corFundo) proxima.corFundo = patch.corFundo;
  if (patch.borda && !proxima.borda) proxima.borda = patch.borda;
  if (patch.corTexto && !proxima.corTexto) proxima.corTexto = patch.corTexto;
  if (patch.alinhamento && !proxima.alinhamento) proxima.alinhamento = patch.alinhamento;
  return { ...bloco, aparencia: proxima };
}

/**
 * Resolve fundos implícitos (imagem traseira >= 70% + véu translúcido), funde
 * retângulos-card com textos internos, converte textos curtos sobre imagens em
 * legendas sobrepostas e descarta formas decorativas.
 */
export function resolverSobreposicoesEFundo(params: {
  elementos: ElementoSlidePptx[];
  decorativos: RetanguloDecorativoPptx[];
  fundoExplicito?: FundoSlide;
}): { elementos: ElementoSlidePptx[]; fundo?: FundoSlide } {
  let fundo: FundoSlide | undefined = params.fundoExplicito ? { ...params.fundoExplicito } : undefined;
  let elementos = [...params.elementos];
  const decorativos = [...params.decorativos];

  // 1) Fase 1.2: Imagem em camada traseira cobrindo >= 70% do slide com outros elementos acima → `slide.fundo`.
  if (!fundo || fundo.tipo === 'cor') {
    const idxFundo = elementos.findIndex((el) => {
      if (!el.imagemFundoCandidata || !el.bounds) return false;
      const area = el.bounds.w * el.bounds.h;
      if (area < 0.7) return false;
      // Precisa haver ao menos um outro elemento acima dela no zOrder sobrepondo-a.
      return elementos.some(
        (outro) =>
          outro !== el && outro.zOrder > el.zOrder && outro.bounds && fracaoContida(outro.bounds, el.bounds!) >= 0.2,
      );
    });

    if (idxFundo >= 0) {
      const imgFundo = elementos[idxFundo]!;
      fundo = {
        tipo: 'imagem',
        imagem: imgFundo.imagemFundoCandidata!,
        ajuste: 'cover',
        texto: 'auto',
      };

      // Procura retângulo translúcido logo acima da imagem de fundo → vira `slide.fundo.veu`.
      const idxVeu = decorativos.findIndex(
        (d) =>
          d.zOrder > imgFundo.zOrder &&
          d.corFundo &&
          d.alphaFundo < 0.92 &&
          d.alphaFundo >= 0.1 &&
          d.bounds.w * d.bounds.h >= 0.65,
      );
      if (idxVeu >= 0) {
        const veu = decorativos[idxVeu]!;
        const claro = luminanciaHex(veu.corFundo!) >= 0.55;
        fundo.veu = {
          cor: claro ? 'claro' : 'escuro',
          intensidade: Math.round(veu.alphaFundo * 100) / 100,
        };
        decorativos.splice(idxVeu, 1);
      }

      elementos.splice(idxFundo, 1);
    }
  }

  // 2) Fase 2.1: Retângulo colorido/borda contendo textos/listas (>= 80%) → card (`caixa` ou `aparencia`).
  const containers = decorativos.filter(
    (d) => (d.corFundo || d.borda) && d.bounds.w >= 0.12 && d.bounds.h >= 0.08 && d.bounds.w * d.bounds.h < 0.85,
  );
  for (const card of containers) {
    const internos = elementos.filter(
      (el) =>
        el.zOrder > card.zOrder &&
        el.bounds &&
        !el.ehTituloPrincipal &&
        el.blocos.every((b) => b.type === 'texto' || b.type === 'lista' || b.type === 'titulo') &&
        fracaoContida(el.bounds, card.bounds) >= 0.8,
    );
    if (!internos.length) continue;

    internos.sort((a, b) => (a.bounds!.y ?? 0) - (b.bounds!.y ?? 0));
    const aparenciaCard: Partial<BlockAppearance> = {
      ...(card.corFundo ? { corFundo: card.corFundo } : {}),
      ...(card.borda ? { borda: card.borda } : {}),
    };

    if (internos.length >= 2) {
      const primeiro = internos[0]!.blocos[0];
      const tituloCard =
        primeiro?.type === 'titulo' ? primeiro.data.titulo : primeiro?.type === 'texto' ? primeiro.data.texto : '';
      const restante = internos.slice(1).flatMap((el) => el.blocos);
      const linhasCorpo: string[] = [];
      for (const b of restante) {
        if (b.type === 'texto') linhasCorpo.push(b.data.texto);
        else if (b.type === 'lista') linhasCorpo.push(...b.data.itens.map((it) => `• ${it}`));
        else if (b.type === 'titulo') linhasCorpo.push(b.data.titulo);
      }
      if (tituloCard && linhasCorpo.length) {
        const blocoCaixa: Block = {
          id: '',
          type: 'caixa',
          data: {
            estilo: 'normal',
            titulo: tituloCard,
            texto: linhasCorpo.join('\n'),
          },
          aparencia: aparenciaCard,
        };
        const primeiroIdx = elementos.indexOf(internos[0]!);
        elementos = elementos.filter((el) => !internos.includes(el));
        elementos.splice(Math.max(0, primeiroIdx), 0, {
          blocos: [blocoCaixa],
          bounds: card.bounds,
          ehTituloPrincipal: false,
          zOrder: card.zOrder,
        });
        continue;
      }
    }

    // Caso 1 bloco dentro do retângulo: aplica fundo/borda direto na `aparencia` e usa a caixa do card.
    const alvo = internos[0]!;
    alvo.blocos = alvo.blocos.map((b) => aplicarAparenciaNoBloco(b, aparenciaCard));
    alvo.bounds = card.bounds;
  }

  // 3) Fase 2.2: Texto curto sobreposto a imagem → `legenda` com `estiloLegenda: 'sobreposta'`.
  const removidos = new Set<ElementoSlidePptx>();
  for (const el of elementos) {
    if (removidos.has(el) || !el.bounds) continue;
    const texto = textoCurtoDoElemento(el);
    if (!texto) continue;
    const imagemBase = elementos.find(
      (cand) =>
        cand !== el &&
        !removidos.has(cand) &&
        cand.zOrder < el.zOrder &&
        cand.bounds &&
        cand.blocos.length === 1 &&
        cand.blocos[0]!.type === 'figura' &&
        !cand.blocos[0]!.data.legenda.trim() &&
        fracaoContida(el.bounds!, cand.bounds) >= 0.75,
    );
    if (!imagemBase) continue;
    const fig = imagemBase.blocos[0] as Extract<Block, { type: 'figura' }>;
    fig.data.legenda = texto;
    fig.data.estiloLegenda = 'sobreposta';
    fig.data.posicaoLegenda = inferirPosicaoLegenda(el.bounds, imagemBase.bounds!);
    removidos.add(el);
  }
  if (removidos.size) {
    elementos = elementos.filter((el) => !removidos.has(el));
  }

  return { elementos, fundo };
}

function normalizarPesos(valores: readonly number[], minimo: number): number[] {
  const ajustados = valores.map((v) => Math.max(minimo, v));
  const soma = ajustados.reduce((acc, v) => acc + v, 0) || 1;
  return ajustados.map((v) => Math.round((v / soma) * 100) / 100);
}

function agruparEmFaixas(elementos: readonly ElementoSlidePptx[]): ElementoSlidePptx[][] {
  const ordenados = [...elementos].sort((a, b) => {
    if (!a.bounds || !b.bounds) return a.zOrder - b.zOrder;
    if (Math.abs(a.bounds.y - b.bounds.y) > 0.04) return a.bounds.y - b.bounds.y;
    return a.bounds.x - b.bounds.x;
  });

  const faixas: ElementoSlidePptx[][] = [];
  for (const el of ordenados) {
    const faixaAtual = faixas.at(-1);
    const ehCabecalhoLargo = el.ehTituloPrincipal && (!el.bounds || el.bounds.w >= 0.72);
    if (!faixaAtual || !el.bounds || ehCabecalhoLargo) {
      faixas.push([el]);
      continue;
    }

    const faixaTemCabecalho = faixaAtual.some(
      (item) => item.ehTituloPrincipal && (!item.bounds || item.bounds.w >= 0.72),
    );
    const itensComBounds = faixaAtual.filter((item): item is ElementoSlidePptx & { bounds: BoundsPptx } =>
      Boolean(item.bounds),
    );
    if (faixaTemCabecalho || !itensComBounds.length) {
      faixas.push([el]);
      continue;
    }

    const faixaTopo = Math.min(...itensComBounds.map((i) => i.bounds.y));
    const faixaBase = Math.max(...itensComBounds.map((i) => i.bounds.y + i.bounds.h));
    const faixaAltura = Math.max(0.01, faixaBase - faixaTopo);
    const overlapY = sobreposicaoIntervalo(faixaTopo, faixaAltura, el.bounds.y, el.bounds.h);
    const mesmoNivelVertical = overlapY / Math.min(faixaAltura, el.bounds.h) >= 0.35;
    const semSobreposicaoHorizontal = itensComBounds.every((item) => {
      const overlapX = sobreposicaoIntervalo(item.bounds.x, item.bounds.w, el.bounds!.x, el.bounds!.w);
      return overlapX / Math.min(item.bounds.w, el.bounds!.w) < 0.2;
    });

    if (mesmoNivelVertical && semSobreposicaoHorizontal && faixaAtual.length < 4) {
      faixaAtual.push(el);
    } else {
      faixas.push([el]);
    }
  }

  for (const faixa of faixas) {
    faixa.sort((a, b) => {
      if (!a.bounds || !b.bounds) return a.zOrder - b.zOrder;
      return a.bounds.x - b.bounds.x;
    });
  }
  return faixas;
}

function distribuirColunas(qtdItens: number, totalCols: number): number[] {
  const base = Math.floor(totalCols / qtdItens);
  const resto = totalCols % qtdItens;
  return Array.from({ length: qtdItens }, (_, i) => base + (i < resto ? 1 : 0));
}

export function montarSlideComGeometriaPptx(params: {
  id: number;
  elementos: ElementoSlidePptx[];
  fundo?: FundoSlide;
  notas?: string;
}): Slide {
  const temGeometria = params.elementos.some((el) => el.bounds !== null);
  if (!temGeometria) {
    const slide = montarSlideEmColuna({
      id: params.id,
      blocos: params.elementos.flatMap((el) => el.blocos),
      notas: params.notas,
    });
    return params.fundo ? { ...slide, fundo: params.fundo } : slide;
  }

  const faixas = agruparEmFaixas(params.elementos);
  const maxCols = Math.max(1, ...faixas.map((f) => f.length));

  // Atribui IDs estáveis na ordem de leitura (cima → baixo, esquerda → direita).
  let contadorBlocos = 0;
  const todosBlocos: Block[] = [];
  const faixasComIds = faixas.map((faixa) =>
    faixa.map((el) => {
      const blocosComId = el.blocos.map((b) => {
        contadorBlocos += 1;
        const bloco = { ...b, id: b.id || `b${contadorBlocos}` } as Block;
        todosBlocos.push(bloco);
        return bloco;
      });
      return { ...el, blocos: blocosComId };
    }),
  );

  // Fase 3: Capa central (`ctrTitle` + opcionalmente apenas 1 texto curto de crédito) → layout 'center'.
  const ehCapa =
    maxCols === 1 &&
    params.elementos.some((el) => el.ehCapaCentral) &&
    todosBlocos.length <= 2 &&
    todosBlocos[0]?.type === 'titulo';

  if (ehCapa) {
    const blocosCentralizados = todosBlocos.map((b) => aplicarAparenciaNoBloco(b, { alinhamento: 'center' }));
    return {
      id: params.id,
      number: String(params.id).padStart(2, '0'),
      category: '',
      footer: '',
      credit: '',
      square: false,
      layout: 'center',
      grid: gradeDoLayout(
        'center',
        blocosCentralizados,
        blocosCentralizados.map((b) => b.id),
      ),
      blocks: blocosCentralizados,
      ...(params.fundo ? { fundo: params.fundo } : {}),
      ...(params.notas?.trim() ? { notes: params.notas.trim() } : {}),
    };
  }

  // Slide em coluna única: layout 'stack' (Empilhado) na ordem vertical real.
  if (maxCols === 1) {
    const slide = montarSlideEmColuna({
      id: params.id,
      blocos: todosBlocos,
      notas: params.notas,
    });
    return params.fundo ? { ...slide, fundo: params.fundo } : slide;
  }

  // Slide multi-coluna (2+ colunas lado a lado): constrói grade 2D proporcional.
  const faixaRefCols = faixasComIds.find((f) => f.length === maxCols)!;
  const largurasRef = faixaRefCols.map((el) => el.bounds?.w ?? 1 / maxCols);
  const colunas = normalizarPesos(largurasRef, 0.2);

  const areas: string[][] = [];
  const pesosLinhasBrutos: number[] = [];

  for (const faixa of faixasComIds) {
    const alturaFaixa = Math.max(...faixa.map((el) => el.bounds?.h ?? 0.3));
    if (faixa.length === 1) {
      const item = faixa[0]!;
      const subAltura = alturaFaixa / item.blocos.length;
      for (const bloco of item.blocos) {
        areas.push(Array<string>(maxCols).fill(bloco.id));
        pesosLinhasBrutos.push(subAltura);
      }
      continue;
    }

    const spans = distribuirColunas(faixa.length, maxCols);
    const maxSubLinhas = Math.max(...faixa.map((el) => el.blocos.length));
    const subAltura = alturaFaixa / maxSubLinhas;
    for (let sub = 0; sub < maxSubLinhas; sub += 1) {
      const linhaArea: string[] = [];
      for (let colIdx = 0; colIdx < faixa.length; colIdx += 1) {
        const item = faixa[colIdx]!;
        const bloco = item.blocos[Math.min(sub, item.blocos.length - 1)]!;
        for (let s = 0; s < spans[colIdx]!; s += 1) {
          linhaArea.push(bloco.id);
        }
      }
      areas.push(linhaArea);
      pesosLinhasBrutos.push(subAltura);
    }
  }

  const linhas = normalizarPesos(pesosLinhasBrutos, 0.16);
  const layout: LayoutKey = maxCols === 2 ? 'split' : 'columns';
  const temTitulo = todosBlocos.some((b) => b.type === 'titulo');
  const category = temTitulo ? '' : `Slide ${params.id}`;

  return {
    id: params.id,
    number: String(params.id).padStart(2, '0'),
    category,
    footer: '',
    credit: '',
    square: false,
    layout,
    grid: {
      colunas,
      linhas,
      areas,
      rolagem: false,
    },
    blocks: todosBlocos,
    ...(params.fundo ? { fundo: params.fundo } : {}),
    ...(params.notas?.trim() ? { notes: params.notas.trim() } : {}),
  };
}
