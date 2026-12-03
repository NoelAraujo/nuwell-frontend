// Importador de PowerPoint (`.pptx` OOXML) → Deck Nuwell (`deck.ndjson` v3).
//
// Puro, usa `fflate.unzipSync` (já presente no projeto): lê a ordem dos slides
// em `ppt/presentation.xml`, extrai títulos, subtítulos, listas, parágrafos,
// tabelas (`a:tbl`), imagens (`p:pic` → `ppt/media/*`) e notas do apresentador
// (`ppt/notesSlides/notesSlide*.xml`).

import { strFromU8, unzipSync } from 'fflate';
import type { Block, LayoutKey, Slide } from '../types.ts';
import type { DiagnosticoImportacao } from './pacote.ts';
import {
  criarBlocoFigura,
  decodificarEntidades,
  ehExtensaoImagemSuportada,
  extensaoDoCaminho,
  extrairPrimeiroTitulo,
  montarResultadoImportacao,
  montarSlideEmColuna,
  normalizarMatrizTabela,
  resultadoErroImportacao,
  tituloDoArquivo,
  type ResultadoImportacao,
} from './comum.ts';
import { resolverDiretivasEmBlocos } from './diretivasEmBlocos.ts';

interface RelPptx {
  target: string;
  type: string;
}

interface ParagrafoPptx {
  texto: string;
  ehLista: boolean;
  ordenada: boolean;
}

interface BoundsPptx {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface ElementoSlidePptx {
  blocos: Block[];
  bounds: BoundsPptx | null;
  ehTituloPrincipal: boolean;
  ordemOriginal: number;
}

interface ContextoPptx {
  filename: string;
  contadorImagens: number;
  assetsExtraidos: Record<string, Uint8Array>;
  diagnosticos: DiagnosticoImportacao[];
}

const PLACEHOLDERS_IGNORADOS = new Set(['sldnum', 'ftr', 'dt']);
const SLIDE_W_PADRAO = 9144000;
const SLIDE_H_PADRAO = 6858000;

function lerTextoXml(arquivos: Record<string, Uint8Array>, caminho: string): string | null {
  const bytes = arquivos[caminho];
  if (!bytes) return null;
  return strFromU8(bytes);
}

function resolverCaminhoRelativo(baseDir: string, alvo: string): string {
  const limpo = alvo.replace(/\\/g, '/');
  if (limpo.startsWith('/')) return limpo.slice(1);
  const partes = [...baseDir.split('/').filter(Boolean), ...limpo.split('/')];
  const saida: string[] = [];
  for (const p of partes) {
    if (!p || p === '.') continue;
    if (p === '..') saida.pop();
    else saida.push(p);
  }
  return saida.join('/');
}

function parsearRels(xml: string | null): Map<string, RelPptx> {
  const mapa = new Map<string, RelPptx>();
  if (!xml) return mapa;
  for (const m of xml.matchAll(/<Relationship\b([^>]+)\/?\s*>/gi)) {
    const attrs = m[1]!;
    const id = /\bId="([^"]+)"/i.exec(attrs)?.[1];
    const target = /\bTarget="([^"]+)"/i.exec(attrs)?.[1];
    const type = /\bType="([^"]+)"/i.exec(attrs)?.[1] ?? '';
    if (id && target) mapa.set(id, { target, type });
  }
  return mapa;
}

function extrairParagrafosShape(shapeXml: string): ParagrafoPptx[] {
  const resultado: ParagrafoPptx[] = [];
  for (const pMatch of shapeXml.matchAll(/<a:p\b[^>]*>([\s\S]*?)<\/a:p>/gi)) {
    const pXml = pMatch[1]!;
    const partes: string[] = [];
    for (const m of pXml.matchAll(/<a:t\b[^>]*>([\s\S]*?)<\/a:t>|<a:br\b[^>]*\/?>/gi)) {
      partes.push(m[1] !== undefined ? decodificarEntidades(m[1]) : '\n');
    }
    const semMarcador = /<a:buNone\b/i.test(pXml);
    const ordenada = !semMarcador && /<a:buAutoNum\b/i.test(pXml);
    const ehLista = !semMarcador && (ordenada || /<a:buChar\b/i.test(pXml) || /\blvl="[1-9]"/i.test(pXml));
    for (const linhaBruta of partes.join('').split('\n')) {
      const texto = linhaBruta.replace(/\s+/g, ' ').trim();
      if (!texto) continue;
      resultado.push({ texto, ehLista, ordenada });
    }
  }
  return resultado;
}

function extrairTabelaPptx(tblXml: string): { cabecalhos: string[]; linhas: string[][] } | null {
  const matriz: string[][] = [];
  for (const trMatch of tblXml.matchAll(/<a:tr\b[^>]*>([\s\S]*?)<\/a:tr>/gi)) {
    const linha: string[] = [];
    for (const tcMatch of trMatch[1]!.matchAll(/<a:tc\b[^>]*>([\s\S]*?)<\/a:tc>/gi)) {
      const paragrafos = extrairParagrafosShape(tcMatch[1]!);
      linha.push(paragrafos.map((p) => p.texto).join(' '));
    }
    if (linha.length) matriz.push(linha);
  }
  return normalizarMatrizTabela(matriz);
}

function ordemSlidesPptx(arquivos: Record<string, Uint8Array>): string[] {
  const presXml = lerTextoXml(arquivos, 'ppt/presentation.xml');
  const presRels = parsearRels(lerTextoXml(arquivos, 'ppt/_rels/presentation.xml.rels'));

  if (presXml && presRels.size > 0) {
    const ordenados: string[] = [];
    for (const m of presXml.matchAll(/<p:sldId\b[^>]*\br:id="([^"]+)"[^>]*\/?>/gi)) {
      const rel = presRels.get(m[1]!);
      if (!rel) continue;
      const caminho = resolverCaminhoRelativo('ppt', rel.target);
      if (arquivos[caminho]) ordenados.push(caminho);
    }
    if (ordenados.length) return ordenados;
  }

  return Object.keys(arquivos)
    .filter((k) => /^ppt\/slides\/slide\d+\.xml$/i.test(k))
    .sort((a, b) => {
      const na = Number(/slide(\d+)\.xml$/i.exec(a)?.[1] ?? 0);
      const nb = Number(/slide(\d+)\.xml$/i.exec(b)?.[1] ?? 0);
      return na - nb;
    });
}

function extrairNotasSlidePptx(arquivos: Record<string, Uint8Array>, rels: Map<string, RelPptx>): string {
  for (const rel of rels.values()) {
    if (!rel.type.toLowerCase().includes('notesslide')) continue;
    const notesPath = resolverCaminhoRelativo('ppt/slides', rel.target);
    const notesXml = lerTextoXml(arquivos, notesPath);
    if (!notesXml) return '';
    return extrairParagrafosShape(notesXml)
      .map((p) => p.texto)
      .filter((t) => !/^\d+$/.test(t))
      .join('\n');
  }
  return '';
}

function agruparParagrafosEmBlocos(paragrafos: ParagrafoPptx[], forcarLista: boolean): Block[] {
  const blocos: Block[] = [];
  let listaAtual: { itens: string[]; ordenada: boolean } | null = null;

  const fecharLista = () => {
    if (!listaAtual || !listaAtual.itens.length) return;
    blocos.push({
      id: '',
      type: 'lista',
      data: {
        titulo: '',
        itens: listaAtual.itens,
        ...(listaAtual.ordenada ? { ordenada: true } : {}),
      },
    });
    listaAtual = null;
  };

  for (const p of paragrafos) {
    if (p.ehLista || forcarLista) {
      if (!listaAtual || listaAtual.ordenada !== p.ordenada) {
        fecharLista();
        listaAtual = { itens: [], ordenada: p.ordenada };
      }
      listaAtual.itens.push(p.texto);
    } else {
      fecharLista();
      blocos.push({ id: '', type: 'texto', data: { texto: p.texto } });
    }
  }
  fecharLista();
  return blocos;
}

function extrairTamanhoSlidePptx(arquivos: Record<string, Uint8Array>): { cx: number; cy: number } {
  const presXml = lerTextoXml(arquivos, 'ppt/presentation.xml');
  if (!presXml) return { cx: SLIDE_W_PADRAO, cy: SLIDE_H_PADRAO };
  const m = /<p:sldSz\b([^>]+)\/?\s*>/i.exec(presXml);
  if (!m) return { cx: SLIDE_W_PADRAO, cy: SLIDE_H_PADRAO };
  const cx = Number(/\bcx="(\d+)"/i.exec(m[1]!)?.[1] ?? 0);
  const cy = Number(/\bcy="(\d+)"/i.exec(m[1]!)?.[1] ?? 0);
  return {
    cx: cx > 0 ? cx : SLIDE_W_PADRAO,
    cy: cy > 0 ? cy : SLIDE_H_PADRAO,
  };
}

function extrairBoundsElemento(xml: string, slideW: number, slideH: number): BoundsPptx | null {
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
  return {
    x: Math.max(0, Math.min(1, x / slideW)),
    y: Math.max(0, Math.min(1, y / slideH)),
    w: Math.max(0.01, Math.min(1, cx / slideW)),
    h: Math.max(0.01, Math.min(1, cy / slideH)),
  };
}

function extrairImagemDePicXml(
  picXml: string,
  rels: Map<string, RelPptx>,
  arquivos: Record<string, Uint8Array>,
  indiceSlide: number,
  ctx: ContextoPptx,
): Block | null {
  const rId = /<a:blip\b[^>]*\br:embed="([^"]+)"/i.exec(picXml)?.[1];
  if (!rId) return null;
  const rel = rels.get(rId);
  if (!rel) return null;
  const mediaPath = resolverCaminhoRelativo('ppt/slides', rel.target);
  const mediaBytes = arquivos[mediaPath];
  if (!mediaBytes?.byteLength) return null;

  const ext = extensaoDoCaminho(mediaPath);
  if (!ehExtensaoImagemSuportada(ext)) {
    ctx.diagnosticos.push({
      nivel: 'aviso',
      mensagem: `Imagem em formato "${ext || 'desconhecido'}" ignorada no slide ${indiceSlide}.`,
      arquivo: ctx.filename,
    });
    return null;
  }

  ctx.contadorImagens += 1;
  const nomeAsset = `pptx-img-${ctx.contadorImagens}.${ext}`;
  ctx.assetsExtraidos[nomeAsset] = mediaBytes;
  const descr = /<p:cNvPr\b[^>]*\bdescr="([^"]+)"/i.exec(picXml)?.[1];
  const nomeShape = /<p:cNvPr\b[^>]*\bname="([^"]+)"/i.exec(picXml)?.[1];
  return criarBlocoFigura({
    imagem: nomeAsset,
    alt: decodificarEntidades(descr || nomeShape || `Imagem ${ctx.contadorImagens}`),
  });
}

function extrairElementosSlidePptx(
  slideXml: string,
  rels: Map<string, RelPptx>,
  arquivos: Record<string, Uint8Array>,
  indiceSlide: number,
  tamanhoSlide: { cx: number; cy: number },
  ctx: ContextoPptx,
): ElementoSlidePptx[] {
  const elementos: ElementoSlidePptx[] = [];
  let elementoTitulo: ElementoSlidePptx | null = null;
  let blocoTitulo: Extract<Block, { type: 'titulo' }> | null = null;
  let ordem = 0;

  for (const match of slideXml.matchAll(/<(p:sp|p:pic|p:graphicFrame|a:tbl)\b[^>]*>([\s\S]*?)<\/\1>/gi)) {
    const tag = match[1]!.toLowerCase();
    const corpo = match[2]!;
    const bounds = extrairBoundsElemento(corpo, tamanhoSlide.cx, tamanhoSlide.cy);

    if (tag === 'p:sp') {
      const phType = /<p:ph\b[^>]*\btype="([^"]+)"/i.exec(corpo)?.[1]?.toLowerCase() ?? '';
      if (PLACEHOLDERS_IGNORADOS.has(phType)) continue;

      const paragrafos = extrairParagrafosShape(corpo);
      if (!paragrafos.length) continue;

      if (phType === 'title' || phType === 'ctrtitle') {
        const textoTitulo = paragrafos.map((p) => p.texto).join(' ');
        if (!blocoTitulo) {
          blocoTitulo = { id: '', type: 'titulo', data: { titulo: textoTitulo, subtitulo: '' } };
          elementoTitulo = {
            blocos: [blocoTitulo],
            bounds,
            ehTituloPrincipal: true,
            ordemOriginal: ordem++,
          };
          elementos.push(elementoTitulo);
        } else {
          elementos.push({
            blocos: [{ id: '', type: 'texto', data: { texto: textoTitulo } }],
            bounds,
            ehTituloPrincipal: false,
            ordemOriginal: ordem++,
          });
        }
        continue;
      }

      if (phType === 'subtitle' && blocoTitulo && !blocoTitulo.data.subtitulo) {
        blocoTitulo.data.subtitulo = paragrafos.map((p) => p.texto).join(' ');
        if (elementoTitulo?.bounds && bounds) {
          const topo = Math.min(elementoTitulo.bounds.y, bounds.y);
          const base = Math.max(elementoTitulo.bounds.y + elementoTitulo.bounds.h, bounds.y + bounds.h);
          elementoTitulo.bounds = {
            x: Math.min(elementoTitulo.bounds.x, bounds.x),
            y: topo,
            w: Math.max(elementoTitulo.bounds.w, bounds.w),
            h: Math.min(1, base - topo),
          };
        }
        continue;
      }

      const blocosShape = agruparParagrafosEmBlocos(paragrafos, phType === 'body' && paragrafos.length > 1);
      if (blocosShape.length) {
        elementos.push({
          blocos: blocosShape,
          bounds,
          ehTituloPrincipal: false,
          ordemOriginal: ordem++,
        });
      }
      continue;
    }

    if (tag === 'p:graphicframe' || tag === 'a:tbl') {
      const blocosTabela: Block[] = [];
      if (tag === 'a:tbl') {
        const tab = extrairTabelaPptx(corpo);
        if (tab) blocosTabela.push({ id: '', type: 'tabela', data: tab });
      } else {
        for (const tblMatch of corpo.matchAll(/<a:tbl\b[^>]*>([\s\S]*?)<\/a:tbl>/gi)) {
          const tab = extrairTabelaPptx(tblMatch[1]!);
          if (tab) blocosTabela.push({ id: '', type: 'tabela', data: tab });
        }
      }
      if (blocosTabela.length) {
        elementos.push({
          blocos: blocosTabela,
          bounds,
          ehTituloPrincipal: false,
          ordemOriginal: ordem++,
        });
      }
      continue;
    }

    if (tag === 'p:pic') {
      const fig = extrairImagemDePicXml(corpo, rels, arquivos, indiceSlide, ctx);
      if (fig) {
        elementos.push({
          blocos: [fig],
          bounds,
          ehTituloPrincipal: false,
          ordemOriginal: ordem++,
        });
      }
    }
  }

  return elementos;
}

function sobreposicaoIntervalo(aInicio: number, aTam: number, bInicio: number, bTam: number): number {
  return Math.max(0, Math.min(aInicio + aTam, bInicio + bTam) - Math.max(aInicio, bInicio));
}

function normalizarPesos(valores: readonly number[], minimo: number): number[] {
  const ajustados = valores.map((v) => Math.max(minimo, v));
  const soma = ajustados.reduce((acc, v) => acc + v, 0) || 1;
  return ajustados.map((v) => Math.round((v / soma) * 100) / 100);
}

function agruparEmFaixas(elementos: readonly ElementoSlidePptx[]): ElementoSlidePptx[][] {
  const ordenados = [...elementos].sort((a, b) => {
    if (!a.bounds || !b.bounds) return a.ordemOriginal - b.ordemOriginal;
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
      if (!a.bounds || !b.bounds) return a.ordemOriginal - b.ordemOriginal;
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

function montarSlideComGeometriaPptx(params: { id: number; elementos: ElementoSlidePptx[]; notas?: string }): Slide {
  const temGeometria = params.elementos.some((el) => el.bounds !== null);
  if (!temGeometria) {
    return montarSlideEmColuna({
      id: params.id,
      blocos: params.elementos.flatMap((el) => el.blocos),
      notas: params.notas,
    });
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

  // Slide em coluna única: mantém layout 'coluna' com rolagem, agora na ordem vertical real.
  if (maxCols === 1) {
    return montarSlideEmColuna({
      id: params.id,
      blocos: todosBlocos,
      notas: params.notas,
    });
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
    ...(params.notas?.trim() ? { notes: params.notas.trim() } : {}),
  };
}

export function converterPptx(
  zipBytes: Uint8Array,
  opcoes: { filename?: string; arquivos?: Record<string, Uint8Array> } = {},
): ResultadoImportacao {
  const filename = opcoes.filename ?? 'apresentacao.pptx';

  // O importador do navegador já descompacta pelo `zipSeguro` (limite real) e
  // entrega as entradas aqui; o serviço local continua usando `unzipSync`.
  let arquivos: Record<string, Uint8Array>;
  if (opcoes.arquivos) {
    arquivos = opcoes.arquivos;
  } else {
    try {
      arquivos = unzipSync(zipBytes);
    } catch {
      return resultadoErroImportacao(filename, 'O arquivo .pptx não é um pacote ZIP válido.');
    }
  }

  const caminhosSlides = ordemSlidesPptx(arquivos);
  if (!caminhosSlides.length) {
    return resultadoErroImportacao(filename, 'Nenhum slide encontrado dentro do arquivo .pptx.');
  }

  const tamanhoSlide = extrairTamanhoSlidePptx(arquivos);
  const ctx: ContextoPptx = {
    filename,
    contadorImagens: 0,
    assetsExtraidos: {},
    diagnosticos: [],
  };
  const slides: Slide[] = [];

  for (const slidePath of caminhosSlides) {
    const slideXml = lerTextoXml(arquivos, slidePath);
    if (!slideXml) continue;

    const slideFile = slidePath.split('/').pop()!;
    const rels = parsearRels(lerTextoXml(arquivos, `ppt/slides/_rels/${slideFile}.rels`));
    const notas = extrairNotasSlidePptx(arquivos, rels);
    const elementosBrutos = extrairElementosSlidePptx(slideXml, rels, arquivos, slides.length + 1, tamanhoSlide, ctx);

    const elementosResolvidos: ElementoSlidePptx[] = [];
    for (const el of elementosBrutos) {
      const blocosResolvidos = resolverDiretivasEmBlocos(el.blocos, {
        filename,
        diagnosticos: ctx.diagnosticos,
      });
      if (blocosResolvidos.length) {
        elementosResolvidos.push({ ...el, blocos: blocosResolvidos });
      }
    }

    if (elementosResolvidos.length) {
      slides.push(montarSlideComGeometriaPptx({ id: slides.length + 1, elementos: elementosResolvidos, notas }));
    }
  }

  const titulo = extrairPrimeiroTitulo(slides) || tituloDoArquivo(filename);
  return montarResultadoImportacao({
    titulo,
    slides,
    diagnosticos: ctx.diagnosticos,
    assetsExtraidos: ctx.assetsExtraidos,
  });
}
