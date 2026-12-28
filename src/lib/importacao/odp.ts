// Importador de LibreOffice Impress (`.odp` OpenDocument) → Deck Nuwell.
//
// Puro, usa `fflate.unzipSync`: lê `content.xml` e `styles.xml`, extrai cada
// `<draw:page>`, coordenadas 2D (`svg:x`, `svg:y`, `svg:width`, `svg:height`),
// estilos de preenchimento/borda/texto, tabelas (`table:table`), imagens
// (`draw:image` → `Pictures/*`, com deduplicação) e notas do apresentador
// (`presentation:notes`), e entrega o layout 2D ao motor compartilhado
// `./geometriaSlide.ts` (o mesmo usado pelo importador `.pptx`).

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
  detectarMediasPerifericasRepetidas,
  ehCandidatoLogoPeriferico,
  ehMicroIconeDecorativo,
  ehOcorrenciaLogoPeriferico,
  montarSlideComGeometria,
  resolverSobreposicoesEFundo,
  type BoundsSlide,
  type ElementoSlide2D,
  type LogoPerifericoMediano,
  type RetanguloDecorativoSlide,
} from './geometriaSlide.ts';

interface ContextoOdp {
  filename: string;
  contadorImagens: number;
  assetsExtraidos: Record<string, Uint8Array>;
  assetsPorHref: Map<string, string>;
  diagnosticos: DiagnosticoImportacao[];
}

interface EstiloOdp {
  corFundo?: string;
  alphaFundo?: number;
  borda?: string;
  corTexto?: string;
  fontSizePt?: number;
  alinhamento?: BlockAppearance['alinhamento'];
}

const CLASSES_FRAME_IGNORADAS = new Set(['page-number', 'footer', 'date-time']);
const LIMITE_REPETICAO_COLUNAS = 20;
const PAGINA_W_PADRAO_CM = 28;
const PAGINA_H_PADRAO_CM = 15.75;

function medidaParaCm(valor: string | undefined): number | null {
  if (!valor) return null;
  const m = /^(-?\d+(?:\.\d+)?)\s*(cm|mm|in|pt|pc|px)?$/i.exec(valor.trim());
  if (!m) return null;
  const n = Number(m[1]);
  if (!Number.isFinite(n)) return null;
  const unidade = (m[2] ?? 'cm').toLowerCase();
  if (unidade === 'cm') return n;
  if (unidade === 'mm') return n / 10;
  if (unidade === 'in') return n * 2.54;
  if (unidade === 'pt') return n * (2.54 / 72);
  if (unidade === 'pc') return n * (2.54 / 6);
  if (unidade === 'px') return n * (2.54 / 96);
  return n;
}

function medidaParaPt(valor: string | undefined): number | undefined {
  if (!valor) return undefined;
  const m = /^(\d+(?:\.\d+)?)\s*(pt|cm|mm|in|px)?$/i.exec(valor.trim());
  if (!m) return undefined;
  const n = Number(m[1]);
  if (!Number.isFinite(n) || n <= 0) return undefined;
  const unidade = (m[2] ?? 'pt').toLowerCase();
  if (unidade === 'pt') return n;
  if (unidade === 'cm') return (n / 2.54) * 72;
  if (unidade === 'mm') return (n / 25.4) * 72;
  if (unidade === 'in') return n * 72;
  if (unidade === 'px') return n * 0.75;
  return n;
}

function normalizarHex(cor: string | undefined): string | undefined {
  if (!cor) return undefined;
  const limpa = cor.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(limpa)) return limpa;
  if (/^#[0-9a-f]{3}$/.test(limpa)) {
    return `#${limpa[1]}${limpa[1]}${limpa[2]}${limpa[2]}${limpa[3]}${limpa[3]}`;
  }
  return undefined;
}

function extrairTamanhoPaginaOdp(stylesXml: string | null): { w: number; h: number } {
  if (stylesXml) {
    const props = /<style:page-layout-properties\b([^>]+)\/?\s*>/i.exec(stylesXml)?.[1];
    if (props) {
      const w = medidaParaCm(/\bfo:page-width="([^"]+)"/i.exec(props)?.[1]);
      const h = medidaParaCm(/\bfo:page-height="([^"]+)"/i.exec(props)?.[1]);
      if (w && h && w > 0 && h > 0) return { w, h };
    }
  }
  return { w: PAGINA_W_PADRAO_CM, h: PAGINA_H_PADRAO_CM };
}

function extrairBoundsOdp(attrs: string, pagina: { w: number; h: number }): BoundsSlide | null {
  const x = medidaParaCm(/\bsvg:x="([^"]+)"/i.exec(attrs)?.[1]);
  const y = medidaParaCm(/\bsvg:y="([^"]+)"/i.exec(attrs)?.[1]);
  const w = medidaParaCm(/\bsvg:width="([^"]+)"/i.exec(attrs)?.[1]);
  const h = medidaParaCm(/\bsvg:height="([^"]+)"/i.exec(attrs)?.[1]);
  if (x === null || y === null || w === null || h === null || w <= 0 || h <= 0) return null;
  return {
    x: Math.max(0, Math.min(1, x / pagina.w)),
    y: Math.max(0, Math.min(1, y / pagina.h)),
    w: Math.max(0.005, Math.min(1, w / pagina.w)),
    h: Math.max(0.005, Math.min(1, h / pagina.h)),
  };
}

function indexarEstilosOdp(...xmls: Array<string | null>): Map<string, EstiloOdp> {
  const estilos = new Map<string, EstiloOdp>();
  for (const xml of xmls) {
    if (!xml) continue;
    for (const m of xml.matchAll(/<style:style\b([^>]*)>([\s\S]*?)<\/style:style>/gi)) {
      const attrs = m[1]!;
      const corpo = m[2]!;
      const nome = /\bstyle:name="([^"]+)"/i.exec(attrs)?.[1];
      if (!nome) continue;

      const estilo: EstiloOdp = { ...(estilos.get(nome) ?? {}) };
      const gProps =
        /<style:graphic-properties\b([^>]+)\/?\s*>/i.exec(corpo)?.[1] ??
        /<style:drawing-page-properties\b([^>]+)\/?\s*>/i.exec(corpo)?.[1];
      if (gProps) {
        const fill = /\bdraw:fill="([^"]+)"/i.exec(gProps)?.[1]?.toLowerCase();
        const fillColor = normalizarHex(/\bdraw:fill-color="([^"]+)"/i.exec(gProps)?.[1]);
        if (fillColor && fill !== 'none') estilo.corFundo = fillColor;
        const opacity = /\bdraw:opacity="(\d+(?:\.\d+)?)%"/i.exec(gProps)?.[1];
        if (opacity) {
          const a = Number(opacity) / 100;
          if (Number.isFinite(a)) estilo.alphaFundo = Math.max(0, Math.min(1, a));
        }
        const stroke = /\bdraw:stroke="([^"]+)"/i.exec(gProps)?.[1]?.toLowerCase();
        const strokeColor = normalizarHex(/\bsvg:stroke-color="([^"]+)"/i.exec(gProps)?.[1]);
        if (strokeColor && stroke !== 'none') estilo.borda = strokeColor;
      }

      const tProps = /<style:text-properties\b([^>]+)\/?\s*>/i.exec(corpo)?.[1];
      if (tProps) {
        const corTexto = normalizarHex(/\bfo:color="([^"]+)"/i.exec(tProps)?.[1]);
        if (corTexto) estilo.corTexto = corTexto;
        const fontSizePt = medidaParaPt(/\bfo:font-size="([^"]+)"/i.exec(tProps)?.[1]);
        if (fontSizePt) estilo.fontSizePt = fontSizePt;
      }

      const pProps = /<style:paragraph-properties\b([^>]+)\/?\s*>/i.exec(corpo)?.[1];
      if (pProps) {
        const align = /\bfo:text-align="([^"]+)"/i.exec(pProps)?.[1]?.toLowerCase();
        if (align === 'center') estilo.alinhamento = 'center';
        else if (align === 'right' || align === 'end') estilo.alinhamento = 'right';
        else if (align === 'left' || align === 'start') estilo.alinhamento = 'left';
      }

      estilos.set(nome, estilo);
    }
  }
  return estilos;
}

function extrairEstiloTextoBloco(
  attrsElemento: string,
  corpoXml: string,
  estilos: Map<string, EstiloOdp>,
): { aparencia?: BlockAppearance; maxFontPt?: number } {
  let corTexto: string | undefined;
  let alinhamento: BlockAppearance['alinhamento'] | undefined;
  let maxFontPt = 0;

  const nomes: string[] = [];
  for (const attrName of ['draw:style-name', 'presentation:style-name', 'draw:text-style-name']) {
    const val = new RegExp(`\\b${attrName}="([^"]+)"`, 'i').exec(attrsElemento)?.[1];
    if (val) nomes.push(val);
  }
  for (const m of corpoXml.matchAll(/\btext:style-name="([^"]+)"/gi)) {
    if (m[1]) nomes.push(m[1]);
  }

  for (const nome of nomes) {
    const est = estilos.get(nome);
    if (!est) continue;
    if (!corTexto && est.corTexto) corTexto = est.corTexto;
    if (!alinhamento && est.alinhamento) alinhamento = est.alinhamento;
    if (est.fontSizePt && est.fontSizePt > maxFontPt) maxFontPt = est.fontSizePt;
  }

  const aparencia: BlockAppearance = {
    ...(corTexto ? { corTexto } : {}),
    ...(alinhamento ? { alinhamento } : {}),
  };
  return {
    ...(Object.keys(aparencia).length ? { aparencia } : {}),
    ...(maxFontPt > 0 ? { maxFontPt } : {}),
  };
}

function limparXmlTexto(xml: string): string {
  return decodificarEntidades(
    xml
      .replace(/<text:line-break\s*\/?>/gi, '\n')
      .replace(/<text:tab\s*\/?>/gi, ' ')
      .replace(/<text:s(?:\s+text:c="(\d+)")?\s*\/?>/gi, (_, c: string) => ' '.repeat(Math.max(1, Number(c) || 1)))
      .replace(/<[^>]+>/g, '')
      .replace(/[ \t]+/g, ' ')
      .trim(),
  );
}

function extrairParagrafosOdp(xml: string): string[] {
  const paragrafos: string[] = [];
  for (const m of xml.matchAll(/<text:p\b[^>]*>([\s\S]*?)<\/text:p>/gi)) {
    const t = limparXmlTexto(m[1]!);
    if (t) paragrafos.push(t);
  }
  return paragrafos;
}

function extrairTabelaOdp(tblXml: string): { cabecalhos: string[]; linhas: string[][] } | null {
  const matriz: string[][] = [];
  for (const rowMatch of tblXml.matchAll(/<table:table-row\b[^>]*>([\s\S]*?)<\/table:table-row>/gi)) {
    const linha: string[] = [];
    for (const cellMatch of rowMatch[1]!.matchAll(/<table:table-cell\b([^>]*)>([\s\S]*?)<\/table:table-cell>/gi)) {
      const attrs = cellMatch[1]!;
      const rep = Number(/table:number-columns-repeated="(\d+)"/i.exec(attrs)?.[1] ?? 1);
      const texto = extrairParagrafosOdp(cellMatch[2]!).join(' ');
      const vezes = Math.min(rep, LIMITE_REPETICAO_COLUNAS);
      for (let i = 0; i < vezes; i++) linha.push(texto);
    }
    // Remove células vazias repetidas no final da linha (comum no LibreOffice).
    while (linha.length > 1 && !linha[linha.length - 1]) linha.pop();
    if (linha.some(Boolean)) matriz.push(linha);
  }
  return normalizarMatrizTabela(matriz);
}

function extrairNotasPaginaOdp(pageXml: string): { xmlSemNotas: string; notas: string } {
  let notas = '';
  const xmlSemNotas = pageXml.replace(
    /<presentation:notes\b[^>]*>([\s\S]*?)<\/presentation:notes>/gi,
    (_, corpoNotas: string) => {
      const linhas = extrairParagrafosOdp(corpoNotas).filter((t) => !/^\d+$/.test(t));
      if (linhas.length) notas = linhas.join('\n');
      return '';
    },
  );
  return { xmlSemNotas, notas };
}

function extrairAssetImagemOdp(
  hrefBruto: string,
  arquivos: Record<string, Uint8Array>,
  indiceSlide: number,
  ctx: ContextoOdp,
): { nomeAsset: string; href: string } | null {
  const href = hrefBruto.replace(/^\.\//, '');
  const existente = ctx.assetsPorHref.get(href);
  if (existente) return { nomeAsset: existente, href };

  const imgBytes = arquivos[href];
  if (!imgBytes?.byteLength) return null;

  const imagem = imagemOffice(href, imgBytes);
  if (!imagem) {
    const ext = extensaoDoCaminho(href);
    ctx.diagnosticos.push({
      nivel: 'aviso',
      mensagem: `Imagem em formato "${ext || 'desconhecido'}" ignorada no slide ${indiceSlide}.`,
      arquivo: ctx.filename,
    });
    return null;
  }

  ctx.contadorImagens += 1;
  const nomeAsset = `odp-img-${ctx.contadorImagens}.${imagem.ext}`;
  ctx.assetsExtraidos[nomeAsset] = imagem.bytes;
  ctx.assetsPorHref.set(href, nomeAsset);
  return { nomeAsset, href };
}

/**
 * Passagem 0: varre imagens `<draw:frame><draw:image>` ao longo das páginas para
 * identificar logos/marcas d'água repetidos em cantos/bordas (>= 3 slides).
 */
function detectarLogosPerifericosOdp(
  paginas: readonly RegExpMatchArray[],
  pagina: { w: number; h: number },
): Map<string, LogoPerifericoMediano> {
  const porMedia = new Map<string, Array<{ slide: number; bounds: BoundsSlide }>>();
  paginas.forEach((pagMatch, idx) => {
    const { xmlSemNotas } = extrairNotasPaginaOdp(pagMatch[2]!);
    for (const m of xmlSemNotas.matchAll(/<draw:frame\b([^>]*)>([\s\S]*?)<\/draw:frame>/gi)) {
      const imgHref = /<draw:image\b[^>]*\bxlink:href="([^"]+)"[^>]*\/?>/i.exec(m[2]!)?.[1];
      if (!imgHref) continue;
      const bounds = extrairBoundsOdp(m[1]!, pagina);
      if (bounds && ehCandidatoLogoPeriferico(bounds)) {
        const href = imgHref.replace(/^\.\//, '');
        const lista = porMedia.get(href) ?? [];
        lista.push({ slide: idx, bounds });
        porMedia.set(href, lista);
      }
    }
  });
  return detectarMediasPerifericasRepetidas(porMedia);
}

function extrairElementosPaginaOdp(params: {
  xmlSemNotas: string;
  arquivos: Record<string, Uint8Array>;
  estilos: Map<string, EstiloOdp>;
  pagina: { w: number; h: number };
  logosPerifericos: Map<string, LogoPerifericoMediano>;
  indiceSlide: number;
  ctx: ContextoOdp;
}): { elementos: ElementoSlide2D[]; decorativos: RetanguloDecorativoSlide[] } {
  const { xmlSemNotas, arquivos, estilos, pagina, logosPerifericos, indiceSlide, ctx } = params;
  const elementos: ElementoSlide2D[] = [];
  const decorativos: RetanguloDecorativoSlide[] = [];
  let blocoTitulo: Extract<Block, { type: 'titulo' }> | null = null;
  let zOrder = 0;

  const regexNos =
    /<draw:frame\b([^>]*)>([\s\S]*?)<\/draw:frame>|<draw:(?:custom-shape|rect)\b([^>]*?)\/\s*>|<draw:(?:custom-shape|rect)\b([^>]*)>([\s\S]*?)<\/draw:(?:custom-shape|rect)>/gi;

  for (const match of xmlSemNotas.matchAll(regexNos)) {
    zOrder += 1;
    // Caso 1: retângulo / forma geométrica (`draw:custom-shape` ou `draw:rect`, self-closing ou com corpo)
    if (match[3] !== undefined || match[4] !== undefined) {
      const attrs = match[3] ?? match[4] ?? '';
      const corpo = match[5] ?? '';
      const bounds = extrairBoundsOdp(attrs, pagina);
      const estiloNome = /\bdraw:style-name="([^"]+)"/i.exec(attrs)?.[1];
      const est = estiloNome ? estilos.get(estiloNome) : undefined;
      const paragrafos = extrairParagrafosOdp(corpo);

      if (!paragrafos.length) {
        if (bounds && (est?.corFundo || est?.borda)) {
          decorativos.push({
            bounds,
            ...(est.corFundo ? { corFundo: est.corFundo } : {}),
            alphaFundo: est.alphaFundo ?? 1,
            ...(est.borda ? { borda: est.borda } : {}),
            zOrder,
          });
        }
        continue;
      }

      const { aparencia: apTexto, maxFontPt } = extrairEstiloTextoBloco(attrs, corpo, estilos);
      const aparencia: BlockAppearance = {
        ...apTexto,
        ...(est?.corFundo ? { corFundo: est.corFundo } : {}),
        ...(est?.borda ? { borda: est.borda } : {}),
      };
      const blocosForma = resolverDiretivasEmBlocos(
        [
          {
            id: '',
            type: 'texto',
            data: { texto: paragrafos.join('\n') },
            ...(Object.keys(aparencia).length ? { aparencia } : {}),
          },
        ],
        { filename: ctx.filename, diagnosticos: ctx.diagnosticos },
      );
      if (blocosForma.length) {
        elementos.push({
          blocos: blocosForma,
          bounds,
          ehTituloPrincipal: false,
          ...(maxFontPt ? { maxFontPt } : {}),
          zOrder,
        });
      }
      continue;
    }

    // Caso 2: `<draw:frame>`
    const attrs = match[1]!;
    const corpo = match[2]!;
    const pClass = /presentation:class="([^"]+)"/i.exec(attrs)?.[1]?.toLowerCase() ?? '';
    if (CLASSES_FRAME_IGNORADAS.has(pClass)) continue;
    const bounds = extrairBoundsOdp(attrs, pagina);

    const tblMatch = /<table:table\b[^>]*>([\s\S]*?)<\/table:table>/i.exec(corpo);
    if (tblMatch) {
      const tab = extrairTabelaOdp(tblMatch[1]!);
      if (tab) {
        elementos.push({
          blocos: [{ id: '', type: 'tabela', data: tab }],
          bounds,
          ehTituloPrincipal: false,
          zOrder,
        });
      }
      continue;
    }

    const imgMatch = /<draw:image\b[^>]*\bxlink:href="([^"]+)"[^>]*\/?>/i.exec(corpo);
    if (imgMatch) {
      const hrefLimpo = imgMatch[1]!.replace(/^\.\//, '');
      if (ehOcorrenciaLogoPeriferico(hrefLimpo, bounds, logosPerifericos)) continue;
      if (!/<draw:object-ole\b/i.test(corpo) && ehMicroIconeDecorativo(bounds)) continue;
      const asset = extrairAssetImagemOdp(hrefLimpo, arquivos, indiceSlide, ctx);
      if (asset) {
        const alt = /<svg:title>([\s\S]*?)<\/svg:title>/i.exec(corpo)?.[1];
        const figura = criarBlocoFigura({
          imagem: asset.nomeAsset,
          alt: alt ? limparXmlTexto(alt) : `Imagem ${ctx.contadorImagens}`,
        });
        elementos.push({
          blocos: [figura],
          bounds,
          ehTituloPrincipal: false,
          imagemFundoCandidata: asset.nomeAsset,
          zOrder,
        });
      }
      continue;
    }

    const boxMatch = /<draw:text-box\b[^>]*>([\s\S]*?)<\/draw:text-box>/i.exec(corpo);
    if (!boxMatch) continue;
    const boxXml = boxMatch[1]!;
    const { aparencia, maxFontPt } = extrairEstiloTextoBloco(attrs, boxXml, estilos);

    if (pClass === 'title') {
      const txt = extrairParagrafosOdp(boxXml).join(' ');
      if (txt) {
        if (!blocoTitulo) {
          blocoTitulo = {
            id: '',
            type: 'titulo',
            data: { titulo: txt, subtitulo: '' },
            ...(aparencia ? { aparencia } : {}),
          };
          elementos.push({
            blocos: [blocoTitulo],
            bounds,
            ehTituloPrincipal: true,
            ...(maxFontPt ? { maxFontPt } : {}),
            zOrder,
          });
        } else {
          elementos.push({
            blocos: [{ id: '', type: 'texto', data: { texto: txt }, ...(aparencia ? { aparencia } : {}) }],
            bounds,
            ehTituloPrincipal: false,
            ...(maxFontPt ? { maxFontPt } : {}),
            zOrder,
          });
        }
      }
      continue;
    }

    if (pClass === 'subtitle' && blocoTitulo && !blocoTitulo.data.subtitulo) {
      const txt = extrairParagrafosOdp(boxXml).join(' ');
      if (txt) blocoTitulo.data.subtitulo = txt;
      continue;
    }

    const blocosCaixa: Block[] = [];
    const padraoCaixa = /<text:list\b[^>]*>([\s\S]*?)<\/text:list>|<text:p\b[^>]*>([\s\S]*?)<\/text:p>/gi;
    const temListaNaCaixa = /<text:list\b/i.test(boxXml);

    if (temListaNaCaixa) {
      for (const m of boxXml.matchAll(padraoCaixa)) {
        if (m[1] !== undefined) {
          const itens: string[] = [];
          for (const li of m[1].matchAll(/<text:list-item\b[^>]*>([\s\S]*?)<\/text:list-item>/gi)) {
            const t = extrairParagrafosOdp(li[1]!).join('\n');
            if (t) itens.push(t);
          }
          if (itens.length) {
            blocosCaixa.push({
              id: '',
              type: 'lista',
              data: { titulo: '', itens },
              ...(aparencia ? { aparencia } : {}),
            });
          }
        } else if (m[2] !== undefined) {
          const t = limparXmlTexto(m[2]);
          if (t) {
            blocosCaixa.push({
              id: '',
              type: 'texto',
              data: { texto: t },
              ...(aparencia ? { aparencia } : {}),
            });
          }
        }
      }
    } else {
      const paragrafos = extrairParagrafosOdp(boxXml);
      if (!paragrafos.length) continue;
      if (pClass === 'outline' && paragrafos.length > 1) {
        blocosCaixa.push({
          id: '',
          type: 'lista',
          data: { titulo: '', itens: paragrafos },
          ...(aparencia ? { aparencia } : {}),
        });
      } else {
        for (const p of paragrafos) {
          blocosCaixa.push({
            id: '',
            type: 'texto',
            data: { texto: p },
            ...(aparencia ? { aparencia } : {}),
          });
        }
      }
    }

    const resolvidos = resolverDiretivasEmBlocos(blocosCaixa, {
      filename: ctx.filename,
      diagnosticos: ctx.diagnosticos,
    });
    if (resolvidos.length) {
      elementos.push({
        blocos: resolvidos,
        bounds,
        ehTituloPrincipal: false,
        ...(maxFontPt ? { maxFontPt } : {}),
        zOrder,
      });
    }
  }

  return { elementos, decorativos };
}

export function converterOdp(
  zipBytes: Uint8Array,
  opcoes: { filename?: string; arquivos?: Record<string, Uint8Array> } = {},
): ResultadoImportacao {
  const filename = opcoes.filename ?? 'apresentacao.odp';

  // O importador do navegador já descompacta pelo `zipSeguro` (limite real) e
  // entrega as entradas aqui; o serviço local continua usando `unzipSync`.
  let arquivos: Record<string, Uint8Array>;
  if (opcoes.arquivos) {
    arquivos = opcoes.arquivos;
  } else {
    try {
      arquivos = unzipSync(zipBytes);
    } catch {
      return resultadoErroImportacao(filename, 'O arquivo .odp não é um pacote ZIP válido.');
    }
  }

  const contentBytes = arquivos['content.xml'];
  if (!contentBytes) {
    return resultadoErroImportacao(filename, 'O arquivo .odp não contém content.xml.');
  }

  const contentXml = strFromU8(contentBytes);
  const stylesXml = arquivos['styles.xml'] ? strFromU8(arquivos['styles.xml']) : null;
  const paginas = [...contentXml.matchAll(/<draw:page\b([^>]*)>([\s\S]*?)<\/draw:page>/gi)];
  if (!paginas.length) {
    return resultadoErroImportacao(filename, 'Nenhum slide (<draw:page>) encontrado no arquivo .odp.');
  }

  const pagina = extrairTamanhoPaginaOdp(stylesXml);
  const estilos = indexarEstilosOdp(stylesXml, contentXml);
  const logosPerifericos = detectarLogosPerifericosOdp(paginas, pagina);

  const ctx: ContextoOdp = {
    filename,
    contadorImagens: 0,
    assetsExtraidos: {},
    assetsPorHref: new Map(),
    diagnosticos: [],
  };
  const slides: Slide[] = [];

  for (const pagMatch of paginas) {
    const pagAttrs = pagMatch[1] ?? '';
    const pagCorpo = pagMatch[2]!;
    const { xmlSemNotas, notas } = extrairNotasPaginaOdp(pagCorpo);

    const estiloPag = /\bdraw:style-name="([^"]+)"/i.exec(pagAttrs)?.[1];
    const corFundoPag = estiloPag ? estilos.get(estiloPag)?.corFundo : undefined;
    const fundoExplicito: FundoSlide | undefined = corFundoPag
      ? { tipo: 'cor', cor: corFundoPag, texto: 'auto' }
      : undefined;

    const { elementos: brutos, decorativos } = extrairElementosPaginaOdp({
      xmlSemNotas,
      arquivos,
      estilos,
      pagina,
      logosPerifericos,
      indiceSlide: slides.length + 1,
      ctx,
    });

    const { elementos, fundo } = resolverSobreposicoesEFundo({
      elementos: brutos,
      decorativos,
      ...(fundoExplicito ? { fundoExplicito } : {}),
    });

    const temConteudo = elementos.some((el) => el.blocos.length > 0);
    if (temConteudo) {
      slides.push(
        montarSlideComGeometria({
          id: slides.length + 1,
          elementos,
          notas,
          ...(fundo ? { fundo } : {}),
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
