// Importador de PowerPoint (`.pptx` OOXML) → Deck Nuwell (`deck.ndjson` v3).
//
// Puro, usa `fflate.unzipSync` (já presente no projeto): lê a ordem dos slides
// em `ppt/presentation.xml`, extrai títulos, subtítulos, listas, parágrafos,
// tabelas (`a:tbl`), imagens (`p:pic` → `ppt/media/*`) e notas do apresentador
// (`ppt/notesSlides/notesSlide*.xml`).

import { strFromU8, unzipSync } from 'fflate';
import type { Block, Slide } from '../types.ts';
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

interface ContextoPptx {
  filename: string;
  contadorImagens: number;
  assetsExtraidos: Record<string, Uint8Array>;
  diagnosticos: DiagnosticoImportacao[];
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

function extrairBlocosShapesPptx(slideXml: string): Block[] {
  const blocos: Block[] = [];
  let blocoTitulo: Extract<Block, { type: 'titulo' }> | null = null;

  for (const spMatch of slideXml.matchAll(/<p:sp\b[^>]*>([\s\S]*?)<\/p:sp>/gi)) {
    const spXml = spMatch[1]!;
    const phType = /<p:ph\b[^>]*\btype="([^"]+)"/i.exec(spXml)?.[1]?.toLowerCase() ?? '';
    if (PLACEHOLDERS_IGNORADOS.has(phType)) continue;

    const paragrafos = extrairParagrafosShape(spXml);
    if (!paragrafos.length) continue;

    if (phType === 'title' || phType === 'ctrtitle') {
      const textoTitulo = paragrafos.map((p) => p.texto).join(' ');
      if (!blocoTitulo) {
        blocoTitulo = { id: '', type: 'titulo', data: { titulo: textoTitulo, subtitulo: '' } };
        blocos.push(blocoTitulo);
      } else {
        blocos.push({ id: '', type: 'texto', data: { texto: textoTitulo } });
      }
      continue;
    }

    if (phType === 'subtitle' && blocoTitulo && !blocoTitulo.data.subtitulo) {
      blocoTitulo.data.subtitulo = paragrafos.map((p) => p.texto).join(' ');
      continue;
    }

    blocos.push(...agruparParagrafosEmBlocos(paragrafos, phType === 'body' && paragrafos.length > 1));
  }

  return blocos;
}

function extrairImagensSlidePptx(
  slideXml: string,
  rels: Map<string, RelPptx>,
  arquivos: Record<string, Uint8Array>,
  indiceSlide: number,
  ctx: ContextoPptx,
): Block[] {
  const blocos: Block[] = [];

  for (const picMatch of slideXml.matchAll(/<p:pic\b[^>]*>([\s\S]*?)<\/p:pic>/gi)) {
    const picXml = picMatch[1]!;
    const rId = /<a:blip\b[^>]*\br:embed="([^"]+)"/i.exec(picXml)?.[1];
    if (!rId) continue;
    const rel = rels.get(rId);
    if (!rel) continue;
    const mediaPath = resolverCaminhoRelativo('ppt/slides', rel.target);
    const mediaBytes = arquivos[mediaPath];
    if (!mediaBytes?.byteLength) continue;

    const ext = extensaoDoCaminho(mediaPath);
    if (!ehExtensaoImagemSuportada(ext)) {
      ctx.diagnosticos.push({
        nivel: 'aviso',
        mensagem: `Imagem em formato "${ext || 'desconhecido'}" ignorada no slide ${indiceSlide}.`,
        arquivo: ctx.filename,
      });
      continue;
    }

    ctx.contadorImagens += 1;
    const nomeAsset = `pptx-img-${ctx.contadorImagens}.${ext}`;
    ctx.assetsExtraidos[nomeAsset] = mediaBytes;
    const descr = /<p:cNvPr\b[^>]*\bdescr="([^"]+)"/i.exec(picXml)?.[1];
    const nomeShape = /<p:cNvPr\b[^>]*\bname="([^"]+)"/i.exec(picXml)?.[1];
    blocos.push(
      criarBlocoFigura({
        imagem: nomeAsset,
        alt: decodificarEntidades(descr || nomeShape || `Imagem ${ctx.contadorImagens}`),
      }),
    );
  }

  return blocos;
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
    const blocos: Block[] = extrairBlocosShapesPptx(slideXml);

    for (const tblMatch of slideXml.matchAll(/<a:tbl\b[^>]*>([\s\S]*?)<\/a:tbl>/gi)) {
      const tab = extrairTabelaPptx(tblMatch[1]!);
      if (tab) blocos.push({ id: '', type: 'tabela', data: tab });
    }

    blocos.push(...extrairImagensSlidePptx(slideXml, rels, arquivos, slides.length + 1, ctx));

    const blocosResolvidos = resolverDiretivasEmBlocos(blocos, {
      filename,
      diagnosticos: ctx.diagnosticos,
    });

    if (blocosResolvidos.length) {
      slides.push(montarSlideEmColuna({ id: slides.length + 1, blocos: blocosResolvidos, notas }));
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
