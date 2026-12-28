// Importador de PowerPoint (`.pptx` OOXML) → Deck Nuwell (`deck.ndjson` v3).
//
// Puro, usa `fflate.unzipSync` (já presente no projeto): lê a ordem dos slides
// em `ppt/presentation.xml`, tema de cores (`ppt/theme/theme1.xml`), fundos
// (`<p:bg>` + imagens traseiras), herança de `slideLayout`, grupos `<p:grpSp>`,
// sobreposições (cards e legendas sobrepostas), títulos, listas, tabelas (`a:tbl`),
// imagens (`p:pic` / `a:blipFill` → `ppt/media/*`) e notas do apresentador.

import { imagemOffice } from './previaOffice.ts';
import { strFromU8, unzipSync } from 'fflate';
import type { Block, BlockAppearance, FundoSlide, Slide } from '../types.ts';
import type { DiagnosticoImportacao } from './pacote.ts';
import {
  criarBlocoFigura,
  decodificarEntidades,
  extensaoDoCaminho,
  extrairPrimeiroTitulo,
  montarResultadoImportacao,
  normalizarMatrizTabela,
  resultadoErroImportacao,
  tituloDoArquivo,
  type ResultadoImportacao,
} from './comum.ts';
import { resolverDiretivasEmBlocos } from './diretivasEmBlocos.ts';
import {
  extrairAlinhamentoShape,
  extrairCorBorda,
  extrairCorTextoShape,
  extrairSolidFill,
  extrairTemaCoresPptx,
  type TemaCoresPptx,
} from './pptxTema.ts';
import {
  SLIDE_H_PADRAO,
  SLIDE_W_PADRAO,
  detectarMediasPerifericasRepetidas,
  ehCandidatoLogoPeriferico,
  ehMicroIconeDecorativo,
  ehOcorrenciaLogoPeriferico,
  extrairTransformacaoGrupo,
  extrairXfrmBruto,
  indexarPlaceholdersLayout,
  listarNosArvorePptx,
  montarSlideComGeometriaPptx,
  projetarXfrmNoSlide,
  resolverPlaceholderBounds,
  resolverSobreposicoesEFundo,
  type BoundsPptx,
  type ElementoSlidePptx,
  type LogoPerifericoMediano,
  type MapaPlaceholdersLayout,
  type RetanguloDecorativoPptx,
  type TransformacaoGrupo,
} from './pptxGeometria.ts';

interface RelPptx {
  target: string;
  type: string;
}

interface ParagrafoPptx {
  texto: string;
  ehLista: boolean;
  ordenada: boolean;
  negrito: boolean;
  italico: boolean;
}

interface ContextoPptx {
  filename: string;
  contadorImagens: number;
  assetsExtraidos: Record<string, Uint8Array>;
  /** Deduplica `ppt/media/*` para não gravar a mesma imagem dezenas de vezes. */
  assetsPorMedia: Map<string, string>;
  /** Logos/marcas d'água repetidos em cantos/bordas detectados na Passagem 0. */
  logosPerifericos: Map<string, { xMed: number; yMed: number }>;
  diagnosticos: DiagnosticoImportacao[];
  tema: TemaCoresPptx;
}

const PLACEHOLDERS_IGNORADOS = new Set(['sldnum', 'ftr', 'dt']);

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

function diretorioDoCaminho(caminho: string): string {
  const idx = caminho.lastIndexOf('/');
  return idx >= 0 ? caminho.slice(0, idx) : '';
}

function caminhoRelsDe(caminhoXml: string): string {
  const dir = diretorioDoCaminho(caminhoXml);
  const nome = caminhoXml.slice(dir ? dir.length + 1 : 0);
  return dir ? `${dir}/_rels/${nome}.rels` : `_rels/${nome}.rels`;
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
    const runs = [...pXml.matchAll(/<a:rPr\b([^>]*)/gi)];
    const negrito = runs.length > 0 && runs.every((r) => /\bb="1"/i.test(r[1]!));
    const italico = runs.length > 0 && runs.every((r) => /\bi="1"/i.test(r[1]!));
    for (const linhaBruta of partes.join('').split('\n')) {
      const texto = linhaBruta.replace(/\s+/g, ' ').trim();
      if (!texto) continue;
      resultado.push({ texto, ehLista, ordenada, negrito, italico });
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

function extrairAssetDeBlip(
  xml: string,
  rels: Map<string, RelPptx>,
  baseDir: string,
  arquivos: Record<string, Uint8Array>,
  indiceSlide: number,
  ctx: ContextoPptx,
): { nomeAsset: string; mediaPath: string } | null {
  const rId = /<a:blip\b[^>]*\br:embed="([^"]+)"/i.exec(xml)?.[1];
  if (!rId) return null;
  const rel = rels.get(rId);
  if (!rel) return null;
  const mediaPath = resolverCaminhoRelativo(baseDir, rel.target);
  const existente = ctx.assetsPorMedia.get(mediaPath);
  if (existente) return { nomeAsset: existente, mediaPath };

  const mediaBytes = arquivos[mediaPath];
  if (!mediaBytes?.byteLength) return null;

  const imagem = imagemOffice(mediaPath, mediaBytes);
  if (!imagem) {
    const ext = extensaoDoCaminho(mediaPath);
    ctx.diagnosticos.push({
      nivel: 'aviso',
      mensagem: `Imagem em formato "${ext || 'desconhecido'}" ignorada no slide ${indiceSlide}.`,
      arquivo: ctx.filename,
    });
    return null;
  }

  ctx.contadorImagens += 1;
  const nomeAsset = `pptx-img-${ctx.contadorImagens}.${imagem.ext}`;
  ctx.assetsExtraidos[nomeAsset] = imagem.bytes;
  ctx.assetsPorMedia.set(mediaPath, nomeAsset);
  return { nomeAsset, mediaPath };
}

function extrairFundoDeXml(
  xml: string | null,
  rels: Map<string, RelPptx>,
  baseDir: string,
  arquivos: Record<string, Uint8Array>,
  indiceSlide: number,
  ctx: ContextoPptx,
): FundoSlide | undefined {
  if (!xml) return undefined;
  const bg = /<p:bg\b[^>]*>([\s\S]*?)<\/p:bg>/i.exec(xml)?.[1];
  if (!bg) return undefined;
  const bgPr = /<p:bgPr\b[^>]*>([\s\S]*?)<\/p:bgPr>/i.exec(bg)?.[1] ?? bg;
  if (/<a:blipFill\b/i.test(bgPr)) {
    const asset = extrairAssetDeBlip(bgPr, rels, baseDir, arquivos, indiceSlide, ctx);
    if (asset) return { tipo: 'imagem', imagem: asset.nomeAsset, ajuste: 'cover', texto: 'auto' };
  }
  const cor = extrairSolidFill(bgPr, ctx.tema);
  if (cor && cor.alpha > 0.1) {
    // Fundo branco puro padrão não precisa sobrescrever o tema do editor.
    if (cor.hex === '#ffffff') return undefined;
    return { tipo: 'cor', cor: cor.hex, texto: 'auto' };
  }
  return undefined;
}

function resolverLayoutEMaster(
  arquivos: Record<string, Uint8Array>,
  slideRels: Map<string, RelPptx>,
): {
  layoutPath: string | null;
  layoutXml: string | null;
  layoutRels: Map<string, RelPptx>;
  masterPath: string | null;
  masterXml: string | null;
  masterRels: Map<string, RelPptx>;
} {
  let layoutPath: string | null = null;
  for (const rel of slideRels.values()) {
    if (rel.type.toLowerCase().includes('slidelayout')) {
      layoutPath = resolverCaminhoRelativo('ppt/slides', rel.target);
      break;
    }
  }
  const layoutXml = layoutPath ? lerTextoXml(arquivos, layoutPath) : null;
  const layoutRels = layoutPath ? parsearRels(lerTextoXml(arquivos, caminhoRelsDe(layoutPath))) : new Map();

  let masterPath: string | null = null;
  if (layoutPath) {
    for (const rel of layoutRels.values()) {
      if (rel.type.toLowerCase().includes('slidemaster')) {
        masterPath = resolverCaminhoRelativo(diretorioDoCaminho(layoutPath), rel.target);
        break;
      }
    }
  }
  const masterXml = masterPath ? lerTextoXml(arquivos, masterPath) : null;
  const masterRels = masterPath ? parsearRels(lerTextoXml(arquivos, caminhoRelsDe(masterPath))) : new Map();

  return { layoutPath, layoutXml, layoutRels, masterPath, masterXml, masterRels };
}

function agruparParagrafosEmBlocos(
  paragrafos: ParagrafoPptx[],
  forcarLista: boolean,
  aparencia?: BlockAppearance,
): Block[] {
  const blocos: Block[] = [];
  let listaAtual: { itens: string[]; ordenada: boolean } | null = null;
  const comAparencia = (bloco: Block): Block =>
    aparencia && Object.keys(aparencia).length ? { ...bloco, aparencia: { ...aparencia } } : bloco;

  const fecharLista = () => {
    if (!listaAtual || !listaAtual.itens.length) return;
    blocos.push(
      comAparencia({
        id: '',
        type: 'lista',
        data: {
          titulo: '',
          itens: listaAtual.itens,
          ...(listaAtual.ordenada ? { ordenada: true } : {}),
        },
      }),
    );
    listaAtual = null;
  };

  let textoAtual: { linhas: string[]; negrito: boolean; italico: boolean } | null = null;

  const fecharTexto = () => {
    if (!textoAtual || !textoAtual.linhas.length) return;
    blocos.push(
      comAparencia({
        id: '',
        type: 'texto',
        data: {
          texto: textoAtual.linhas.join('\n'),
          ...(textoAtual.negrito ? { negrito: true } : {}),
          ...(textoAtual.italico ? { italico: true } : {}),
        },
      }),
    );
    textoAtual = null;
  };

  for (const p of paragrafos) {
    if (p.ehLista || forcarLista) {
      fecharTexto();
      if (!listaAtual || listaAtual.ordenada !== p.ordenada) {
        fecharLista();
        listaAtual = { itens: [], ordenada: p.ordenada };
      }
      listaAtual.itens.push(p.texto);
    } else {
      fecharLista();
      if (textoAtual && textoAtual.negrito === p.negrito && textoAtual.italico === p.italico) {
        textoAtual.linhas.push(p.texto);
      } else {
        fecharTexto();
        textoAtual = { linhas: [p.texto], negrito: p.negrito, italico: p.italico };
      }
    }
  }
  fecharLista();
  fecharTexto();
  return blocos;
}

function ehDecoracaoDescartavel(bounds: BoundsPptx | null): boolean {
  return ehMicroIconeDecorativo(bounds);
}

/**
 * Passagem 0: varre todas as ocorrências de `ppt/media/*` ao longo do deck para
 * detectar logos/marcas d'água repetidos em cantos/bordas (>= 3 slides na mesma
 * faixa periférica e área <= 2.5%), preservando ocorrências grandes (ex.: capa).
 */
function detectarLogosPerifericos(
  arquivos: Record<string, Uint8Array>,
  caminhosSlides: readonly string[],
  tamanhoSlide: { cx: number; cy: number },
): Map<string, LogoPerifericoMediano> {
  const porMedia = new Map<string, Array<{ slide: number; bounds: BoundsPptx }>>();

  caminhosSlides.forEach((slidePath, idx) => {
    const slideXml = lerTextoXml(arquivos, slidePath);
    if (!slideXml) return;
    const slideFile = slidePath.split('/').pop()!;
    const rels = parsearRels(lerTextoXml(arquivos, `ppt/slides/_rels/${slideFile}.rels`));
    const spTree = /<p:spTree\b[^>]*>([\s\S]*?)<\/p:spTree>/i.exec(slideXml)?.[1] ?? slideXml;

    function visitar(containerXml: string, grupos: TransformacaoGrupo[]) {
      for (const no of listarNosArvorePptx(containerXml)) {
        if (no.tag === 'p:grpsp') {
          const grpSpPr = /<p:grpSpPr\b[^>]*>([\s\S]*?)<\/p:grpSpPr>/i.exec(no.corpo)?.[1] ?? '';
          const tx = extrairTransformacaoGrupo(grpSpPr);
          visitar(no.corpo, tx ? [...grupos, tx] : grupos);
          continue;
        }
        if (no.tag !== 'p:pic' && !(no.tag === 'p:sp' && /<a:blipFill\b/i.test(no.corpo))) continue;
        const rId = /<a:blip\b[^>]*\br:embed="([^"]+)"/i.exec(no.corpo)?.[1];
        const rel = rId ? rels.get(rId) : undefined;
        if (!rel) continue;
        const bruto = extrairXfrmBruto(no.corpo);
        if (!bruto) continue;
        const bounds = projetarXfrmNoSlide(bruto, grupos, tamanhoSlide.cx, tamanhoSlide.cy);
        if (ehCandidatoLogoPeriferico(bounds)) {
          const mediaPath = resolverCaminhoRelativo('ppt/slides', rel.target);
          const lista = porMedia.get(mediaPath) ?? [];
          lista.push({ slide: idx, bounds });
          porMedia.set(mediaPath, lista);
        }
      }
    }
    visitar(spTree, []);
  });

  return detectarMediasPerifericasRepetidas(porMedia);
}

function extrairMaiorFontePt(spXml: string): number {
  let max = 0;
  for (const m of spXml.matchAll(/\bsz="(\d+)"/gi)) {
    const pt = Number(m[1]) / 100;
    if (Number.isFinite(pt) && pt > max) max = pt;
  }
  return max;
}

function extrairAparenciaShape(spXml: string, tema: TemaCoresPptx): BlockAppearance | undefined {
  const spPr = /<p:spPr\b[^>]*>([\s\S]*?)<\/p:spPr>/i.exec(spXml)?.[1] ?? '';
  const aparencia: BlockAppearance = {};
  const fill = extrairSolidFill(spPr, tema);
  if (fill && fill.alpha > 0.15) aparencia.corFundo = fill.hex;
  const borda = extrairCorBorda(spPr, tema);
  if (borda) aparencia.borda = borda;
  const corTexto = extrairCorTextoShape(spXml, tema);
  if (corTexto) aparencia.corTexto = corTexto;
  const alinhamento = extrairAlinhamentoShape(spXml);
  if (alinhamento) aparencia.alinhamento = alinhamento;
  return Object.keys(aparencia).length ? aparencia : undefined;
}

function extrairElementosSlidePptx(params: {
  slideXml: string;
  rels: Map<string, RelPptx>;
  arquivos: Record<string, Uint8Array>;
  indiceSlide: number;
  tamanhoSlide: { cx: number; cy: number };
  placeholdersLayout: MapaPlaceholdersLayout;
  ctx: ContextoPptx;
}): { elementos: ElementoSlidePptx[]; decorativos: RetanguloDecorativoPptx[] } {
  const { slideXml, rels, arquivos, indiceSlide, tamanhoSlide, placeholdersLayout, ctx } = params;
  const elementos: ElementoSlidePptx[] = [];
  const decorativos: RetanguloDecorativoPptx[] = [];
  let elementoTitulo: ElementoSlidePptx | null = null;
  let blocoTitulo: Extract<Block, { type: 'titulo' }> | null = null;
  let zOrder = 0;

  const spTree = /<p:spTree\b[^>]*>([\s\S]*?)<\/p:spTree>/i.exec(slideXml)?.[1] ?? slideXml;

  function visitarContainer(containerXml: string, grupos: TransformacaoGrupo[]) {
    for (const no of listarNosArvorePptx(containerXml)) {
      if (no.tag === 'p:grpsp') {
        const grpSpPr = /<p:grpSpPr\b[^>]*>([\s\S]*?)<\/p:grpSpPr>/i.exec(no.corpo)?.[1] ?? '';
        const tx = extrairTransformacaoGrupo(grpSpPr);
        visitarContainer(no.corpo, tx ? [...grupos, tx] : grupos);
        continue;
      }

      const bruto = extrairXfrmBruto(no.corpo);
      let bounds: BoundsPptx | null = bruto
        ? projetarXfrmNoSlide(bruto, grupos, tamanhoSlide.cx, tamanhoSlide.cy)
        : null;

      if (no.tag === 'p:sp') {
        const phTag = /<p:ph\b([^>]+)\/?\s*>/i.exec(no.corpo)?.[1] ?? '';
        const phType = /\btype="([^"]+)"/i.exec(phTag)?.[1]?.toLowerCase() ?? '';
        const phIdx = /\bidx="([^"]+)"/i.exec(phTag)?.[1] ?? '';
        if (PLACEHOLDERS_IGNORADOS.has(phType)) continue;

        if (!bounds && phTag) {
          bounds = resolverPlaceholderBounds(placeholdersLayout, phType, phIdx);
        }

        const paragrafos = extrairParagrafosShape(no.corpo);
        const spPr = /<p:spPr\b[^>]*>([\s\S]*?)<\/p:spPr>/i.exec(no.corpo)?.[1] ?? '';

        // Shape sem texto com imagem (`a:blipFill`) → trata como figura / candidata a fundo.
        if (!paragrafos.length && /<a:blipFill\b/i.test(spPr)) {
          if (ehDecoracaoDescartavel(bounds)) continue;
          const rId = /<a:blip\b[^>]*\br:embed="([^"]+)"/i.exec(spPr)?.[1];
          const rel = rId ? rels.get(rId) : undefined;
          if (
            rel &&
            ehOcorrenciaLogoPeriferico(resolverCaminhoRelativo('ppt/slides', rel.target), bounds, ctx.logosPerifericos)
          ) {
            continue;
          }
          const asset = extrairAssetDeBlip(spPr, rels, 'ppt/slides', arquivos, indiceSlide, ctx);
          if (asset) {
            const nomeShape = /<p:cNvPr\b[^>]*\bname="([^"]+)"/i.exec(no.corpo)?.[1];
            elementos.push({
              blocos: [
                criarBlocoFigura({
                  imagem: asset.nomeAsset,
                  alt: decodificarEntidades(nomeShape || `Imagem ${ctx.contadorImagens}`),
                }),
              ],
              bounds,
              ehTituloPrincipal: false,
              imagemFundoCandidata: asset.nomeAsset,
              zOrder: zOrder++,
            });
          }
          continue;
        }

        // Shape sem texto com preenchimento ou borda → possível card ou véu de fundo.
        if (!paragrafos.length) {
          if (bounds && !ehDecoracaoDescartavel(bounds)) {
            const fill = extrairSolidFill(spPr, ctx.tema);
            const borda = extrairCorBorda(spPr, ctx.tema);
            if (fill || borda) {
              decorativos.push({
                bounds,
                corFundo: fill?.hex,
                alphaFundo: fill?.alpha ?? 1,
                borda: borda ?? undefined,
                zOrder: zOrder++,
              });
            }
          }
          continue;
        }

        const aparencia = extrairAparenciaShape(no.corpo, ctx.tema);

        if (phType === 'title' || phType === 'ctrtitle') {
          const textoTitulo = paragrafos.map((p) => p.texto).join(' ');
          if (!blocoTitulo) {
            blocoTitulo = {
              id: '',
              type: 'titulo',
              data: { titulo: textoTitulo, subtitulo: '' },
              ...(aparencia ? { aparencia } : {}),
            };
            elementoTitulo = {
              blocos: [blocoTitulo],
              bounds,
              ehTituloPrincipal: true,
              ehCapaCentral: phType === 'ctrtitle',
              zOrder: zOrder++,
            };
            elementos.push(elementoTitulo);
          } else {
            elementos.push({
              blocos: [{ id: '', type: 'texto', data: { texto: textoTitulo }, ...(aparencia ? { aparencia } : {}) }],
              bounds,
              ehTituloPrincipal: false,
              zOrder: zOrder++,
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

        const blocosShape = agruparParagrafosEmBlocos(
          paragrafos,
          phType === 'body' && paragrafos.length > 1,
          aparencia,
        );
        if (blocosShape.length) {
          elementos.push({
            blocos: blocosShape,
            bounds,
            ehTituloPrincipal: false,
            maxFontPt: extrairMaiorFontePt(no.corpo),
            zOrder: zOrder++,
          });
        }
        continue;
      }

      // OLE pode trazer uma prévia p:pic no mc:Fallback. Nunca executar o objeto.
      const previaOle = no.tag === 'p:graphicframe' && /<p:oleObj\b/i.test(no.corpo);
      if ((no.tag === 'p:graphicframe' && !previaOle) || no.tag === 'a:tbl') {
        const blocosTabela: Block[] = [];
        if (no.tag === 'a:tbl') {
          const tab = extrairTabelaPptx(no.corpo);
          if (tab) blocosTabela.push({ id: '', type: 'tabela', data: tab });
        } else {
          for (const tblMatch of no.corpo.matchAll(/<a:tbl\b[^>]*>([\s\S]*?)<\/a:tbl>/gi)) {
            const tab = extrairTabelaPptx(tblMatch[1]!);
            if (tab) blocosTabela.push({ id: '', type: 'tabela', data: tab });
          }
        }
        if (blocosTabela.length) {
          elementos.push({
            blocos: blocosTabela,
            bounds,
            ehTituloPrincipal: false,
            zOrder: zOrder++,
          });
        }
        continue;
      }

      if (no.tag === 'p:pic' || previaOle) {
        if (!previaOle && ehDecoracaoDescartavel(bounds)) continue;
        const rId = /<a:blip\b[^>]*\br:embed="([^"]+)"/i.exec(no.corpo)?.[1];
        const rel = rId ? rels.get(rId) : undefined;
        if (
          rel &&
          ehOcorrenciaLogoPeriferico(resolverCaminhoRelativo('ppt/slides', rel.target), bounds, ctx.logosPerifericos)
        ) {
          continue;
        }
        const asset = extrairAssetDeBlip(no.corpo, rels, 'ppt/slides', arquivos, indiceSlide, ctx);
        if (asset) {
          const descr = /<p:cNvPr\b[^>]*\bdescr="([^"]+)"/i.exec(no.corpo)?.[1];
          const nomeShape = /<p:cNvPr\b[^>]*\bname="([^"]+)"/i.exec(no.corpo)?.[1];
          elementos.push({
            blocos: [
              criarBlocoFigura({
                imagem: asset.nomeAsset,
                alt: decodificarEntidades(descr || nomeShape || `Imagem ${ctx.contadorImagens}`),
              }),
            ],
            bounds,
            ehTituloPrincipal: false,
            imagemFundoCandidata: asset.nomeAsset,
            zOrder: zOrder++,
          });
        }
      }
    }
  }

  visitarContainer(spTree, []);
  return { elementos, decorativos };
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
  const logosPerifericos = detectarLogosPerifericos(arquivos, caminhosSlides, tamanhoSlide);
  const ctx: ContextoPptx = {
    filename,
    contadorImagens: 0,
    assetsExtraidos: {},
    assetsPorMedia: new Map(),
    logosPerifericos,
    diagnosticos: [],
    tema: extrairTemaCoresPptx(arquivos),
  };
  const slides: Slide[] = [];

  for (const slidePath of caminhosSlides) {
    const slideXml = lerTextoXml(arquivos, slidePath);
    if (!slideXml) continue;

    const slideFile = slidePath.split('/').pop()!;
    const rels = parsearRels(lerTextoXml(arquivos, `ppt/slides/_rels/${slideFile}.rels`));
    const notas = extrairNotasSlidePptx(arquivos, rels);
    const { layoutPath, layoutXml, layoutRels, masterPath, masterXml, masterRels } = resolverLayoutEMaster(
      arquivos,
      rels,
    );
    const placeholdersLayout = indexarPlaceholdersLayout(layoutXml, tamanhoSlide.cx, tamanhoSlide.cy);

    const fundoExplicito =
      extrairFundoDeXml(slideXml, rels, 'ppt/slides', arquivos, slides.length + 1, ctx) ??
      (layoutPath
        ? extrairFundoDeXml(layoutXml, layoutRels, diretorioDoCaminho(layoutPath), arquivos, slides.length + 1, ctx)
        : undefined) ??
      (masterPath
        ? extrairFundoDeXml(masterXml, masterRels, diretorioDoCaminho(masterPath), arquivos, slides.length + 1, ctx)
        : undefined);

    const { elementos: elementosBrutos, decorativos } = extrairElementosSlidePptx({
      slideXml,
      rels,
      arquivos,
      indiceSlide: slides.length + 1,
      tamanhoSlide,
      placeholdersLayout,
      ctx,
    });

    const { elementos: elementosCompostos, fundo } = resolverSobreposicoesEFundo({
      elementos: elementosBrutos,
      decorativos,
      fundoExplicito,
    });

    const elementosResolvidos: ElementoSlidePptx[] = [];
    for (const el of elementosCompostos) {
      const blocosResolvidos = resolverDiretivasEmBlocos(el.blocos, {
        filename,
        diagnosticos: ctx.diagnosticos,
      });
      if (blocosResolvidos.length) {
        elementosResolvidos.push({ ...el, blocos: blocosResolvidos });
      }
    }

    if (elementosResolvidos.length) {
      slides.push(
        montarSlideComGeometriaPptx({
          id: slides.length + 1,
          elementos: elementosResolvidos,
          fundo,
          notas,
        }),
      );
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
