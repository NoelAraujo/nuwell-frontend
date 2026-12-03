// Importador de apresentações Reveal.js (`.reveal.html` / `.html`) → Deck Nuwell.
//
// Puro, sem DOM: extrai `<section>` folha, converte títulos, textos, listas,
// citações, tabelas, código, equações, imagens (incluindo `data:image/...;base64`)
// e vídeos (`<video>` / `<iframe>` YouTube/Vimeo/Dailymotion) + `<aside class="notes">`.

import type { Block, Slide } from '../types.ts';
import type { DiagnosticoImportacao } from './pacote.ts';
import { isEmbeddableVideoUrl } from '../blocos/video/embed.ts';
import { sanitizarSvg } from '../mermaid/sanitizar.ts';
import {
  criarBlocoFigura,
  decodificarEntidades,
  extrairDataUriImagem,
  extrairPrimeiroTitulo,
  montarResultadoImportacao,
  montarSlideEmColuna,
  normalizarMatrizTabela,
  resultadoErroImportacao,
  tituloDoArquivo,
  type ResultadoImportacao,
} from './comum.ts';
import { resolverDiretivasEmBlocos } from './diretivasEmBlocos.ts';

interface ContextoReveal {
  filename: string;
  contadorImagens: number;
  assetsExtraidos: Record<string, Uint8Array>;
  diagnosticos: DiagnosticoImportacao[];
}

function limparTags(html: string): string {
  return decodificarEntidades(
    html
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<[^>]+>/g, '')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim(),
  );
}

function extrairAtributo(tag: string, nome: string): string {
  const re = new RegExp(`\\b${nome}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i');
  const m = re.exec(tag);
  return decodificarEntidades(m?.[1] ?? m?.[2] ?? m?.[3] ?? '').trim();
}

interface SecaoFolha {
  html: string;
  subslide: boolean;
}

/**
 * Extrai `<section>...</section>` balanceadas preservando a hierarquia 2D do
 * Reveal.js: quando uma `<section>` contém `<section>` filhas, a primeira filha
 * é o slide principal da coluna e as seguintes recebem `subslide: true`.
 */
function extrairSecoesFolha(html: string): SecaoFolha[] {
  const tokens = [...html.matchAll(/<(\/?)section\b[^>]*>/gi)];
  if (!tokens.length) return [];

  interface NoSecao {
    inicioInterno: number;
    fimInterno: number;
    filhos: NoSecao[];
  }

  const pilha: NoSecao[] = [];
  const raizes: NoSecao[] = [];

  for (const tok of tokens) {
    const fechando = tok[1] === '/';
    const inicioTag = tok.index!;
    const fimTag = inicioTag + tok[0].length;
    if (!fechando) {
      const no: NoSecao = { inicioInterno: fimTag, fimInterno: fimTag, filhos: [] };
      if (pilha.length) pilha[pilha.length - 1]!.filhos.push(no);
      else raizes.push(no);
      pilha.push(no);
    } else if (pilha.length) {
      const topo = pilha.pop()!;
      topo.fimInterno = inicioTag;
    }
  }

  const folhas: SecaoFolha[] = [];
  function coletarDaColuna(no: NoSecao, pilhaColuna: string[]) {
    if (no.filhos.length) {
      for (const filho of no.filhos) coletarDaColuna(filho, pilhaColuna);
    } else {
      const corpo = html.slice(no.inicioInterno, no.fimInterno).trim();
      if (corpo) pilhaColuna.push(corpo);
    }
  }
  for (const raiz of raizes) {
    const pilhaColuna: string[] = [];
    coletarDaColuna(raiz, pilhaColuna);
    pilhaColuna.forEach((corpo, idx) => {
      folhas.push({ html: corpo, subslide: idx > 0 });
    });
  }
  return folhas;
}

function parsearTabelaHtml(tableHtml: string): { cabecalhos: string[]; linhas: string[][] } | null {
  const rows = [...tableHtml.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)];
  if (!rows.length) return null;

  const matriz: string[][] = [];
  for (const row of rows) {
    const celulas = [...row[1]!.matchAll(/<(t[hd])\b[^>]*>([\s\S]*?)<\/\1>/gi)];
    if (!celulas.length) continue;
    matriz.push(celulas.map((c) => limparTags(c[2]!)));
  }

  return normalizarMatrizTabela(matriz);
}

function extrairNotasSecao(secaoBruta: string): { semNotas: string; notas: string } {
  const notas: string[] = [];
  const semNotas = secaoBruta.replace(
    /<aside\b[^>]*class\s*=\s*["'][^"']*\bnotes\b[^"']*["'][^>]*>([\s\S]*?)<\/aside>/gi,
    (_, corpoNota: string) => {
      const txt = limparTags(corpoNota);
      if (txt) notas.push(txt);
      return '';
    },
  );
  return { semNotas, notas: notas.join('\n\n') };
}

function converterTagImagem(imgTag: string, legenda: string, ctx: ContextoReveal): Block | null {
  let src = extrairAtributo(imgTag, 'src') || extrairAtributo(imgTag, 'data-src');
  if (!src) return null;

  if (src.startsWith('data:image/')) {
    ctx.contadorImagens += 1;
    const extraido = extrairDataUriImagem(src, ctx.contadorImagens);
    if (!extraido) {
      ctx.diagnosticos.push({
        nivel: 'aviso',
        mensagem: 'Imagem base64 em formato não suportado ignorada.',
        arquivo: ctx.filename,
      });
      return null;
    }
    ctx.assetsExtraidos[extraido.caminho] = extraido.bytes;
    src = extraido.caminho;
  }

  const alt = extrairAtributo(imgTag, 'alt');
  return criarBlocoFigura({
    imagem: src,
    alt: alt || legenda || 'Imagem',
    legenda,
  });
}

function converterParagrafoHtml(trecho: string, ctx: ContextoReveal): Block | null {
  const imgDentro = trecho.match(/<img\b[^>]*>/i)?.[0];
  const texto = limparTags(trecho);

  if (imgDentro && !texto) {
    return converterTagImagem(imgDentro, '', ctx);
  }
  if (!texto) return null;

  const eqMatch = /^(?:\$\$([\s\S]+)\$\$|\\\[([\s\S]+)\\\])$/.exec(texto);
  if (eqMatch) {
    const latex = (eqMatch[1] ?? eqMatch[2] ?? '').trim();
    if (latex) return { id: '', type: 'equacao', data: { latex, legenda: '' } };
  }

  if (isEmbeddableVideoUrl(texto)) {
    return { id: '', type: 'video', data: { url: texto } };
  }

  return { id: '', type: 'texto', data: { texto } };
}

function converterElementoSecao(trecho: string, tag: string, blocos: Block[], ctx: ContextoReveal): void {
  if (/^h[1-4]$/.test(tag)) {
    const texto = limparTags(trecho);
    if (!texto) return;
    const ultimo = blocos[blocos.length - 1];
    if (ultimo && ultimo.type === 'titulo' && !ultimo.data.subtitulo && tag !== 'h1') {
      ultimo.data.subtitulo = texto;
    } else {
      blocos.push({ id: '', type: 'titulo', data: { titulo: texto, subtitulo: '' } });
    }
    return;
  }

  if (tag === 'pre') {
    const codeMatch = /<code\b([^>]*)>([\s\S]*?)<\/code>/i.exec(trecho);
    const attrs = codeMatch?.[1] ?? '';
    const classe = extrairAtributo(`<code ${attrs}>`, 'class');
    const langMatch = /(?:language-|lang-)([a-z0-9+#-]+)/i.exec(classe);
    const codigo = decodificarEntidades(
      (codeMatch?.[2] ?? trecho.replace(/<\/?pre[^>]*>/gi, '')).replace(/<[^>]+>/g, ''),
    ).trimEnd();
    if (codigo.trim()) {
      const linguagem = langMatch?.[1]?.toLowerCase() ?? '';
      if (linguagem === 'mermaid') {
        blocos.push({
          id: '',
          type: 'figura',
          data: { tipo: 'imagem', imagem: '', alt: 'Diagrama Mermaid', legenda: '', mermaid: codigo.trim() },
        });
      } else {
        blocos.push({
          id: '',
          type: 'codigo',
          data: { codigo, linguagem },
        });
      }
    }
    return;
  }

  if (tag === 'ul' || tag === 'ol') {
    const itens = [...trecho.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)].map((m) => limparTags(m[1]!)).filter(Boolean);
    if (itens.length) {
      blocos.push({
        id: '',
        type: 'lista',
        data: { titulo: '', itens, ...(tag === 'ol' ? { ordenada: true } : {}) },
      });
    }
    return;
  }

  if (tag === 'blockquote') {
    const texto = limparTags(trecho);
    if (texto) blocos.push({ id: '', type: 'citacao', data: { texto, fonte: '' } });
    return;
  }

  if (tag === 'table') {
    const tab = parsearTabelaHtml(trecho);
    if (tab && (tab.cabecalhos.length || tab.linhas.length)) {
      blocos.push({ id: '', type: 'tabela', data: tab });
    }
    return;
  }

  if (tag === 'video') {
    const src = extrairAtributo(trecho, 'src') || extrairAtributo(trecho.match(/<source\b[^>]*>/i)?.[0] ?? '', 'src');
    if (src) blocos.push({ id: '', type: 'video', data: { url: src } });
    return;
  }

  if (tag === 'iframe') {
    const src = extrairAtributo(trecho, 'src');
    if (src && isEmbeddableVideoUrl(src)) {
      blocos.push({ id: '', type: 'video', data: { url: src } });
    }
    return;
  }

  if (tag === 'figure' || tag === 'img') {
    const imgTag = tag === 'img' ? trecho : (trecho.match(/<img\b[^>]*>/i)?.[0] ?? '');
    const capMatch = tag === 'figure' ? /<figcaption\b[^>]*>([\s\S]*?)<\/figcaption>/i.exec(trecho) : null;
    const legenda = capMatch ? limparTags(capMatch[1]!) : '';
    if (imgTag) {
      const figura = converterTagImagem(imgTag, legenda, ctx);
      if (figura) blocos.push(figura);
      return;
    }
    const svg = trecho.match(/<svg\b[^>]*>[\s\S]*?<\/svg>/i)?.[0];
    if (svg) blocos.push(converterSvg(svg, legenda, ctx));
    return;
  }

  if (tag === 'svg') {
    blocos.push(converterSvg(trecho, '', ctx));
    return;
  }

  if (tag === 'p') {
    const bloco = converterParagrafoHtml(trecho, ctx);
    if (bloco) {
      if (bloco.type === 'texto' && anexarLegendaSeAplicavel(blocos, trecho, bloco.data.texto)) return;
      blocos.push(bloco);
    }
  }
}

const CLASSE_LEGENDA = /\b(?:caption|figcaption|legenda|img-caption|figure-caption|media-caption)\b/i;
const PREFIXO_LEGENDA =
  /^(?:(?:figura|fig\.?|figure|gr[aá]fico|chart|imagem|image|diagrama|diagram|foto|photo|quadro|esquema)\s*(?:\d+[a-z]?|[ivxlcdm]+)?\s*(?:[:—–-]\s*|\s+[—–-]\s+)|(?:fonte|source|cr[eé]dito|credit|legenda|caption)\s*:\s*)/i;

function pareceLegendaDeFigura(trechoHtml: string, texto: string): boolean {
  if (!texto || texto.length > 280) return false;
  const classe = extrairAtributo(trechoHtml.match(/^<p\b[^>]*>/i)?.[0] ?? '', 'class');
  if (CLASSE_LEGENDA.test(classe)) return true;
  return PREFIXO_LEGENDA.test(texto);
}

function anexarLegendaSeAplicavel(blocos: Block[], trechoHtml: string, texto: string): boolean {
  const ultimo = blocos.at(-1);
  if (!ultimo || ultimo.type !== 'figura' || ultimo.data.legenda.trim()) return false;
  if (!pareceLegendaDeFigura(trechoHtml, texto)) return false;
  ultimo.data.legenda = texto;
  ultimo.data.estiloLegenda = 'simples';
  return true;
}

function converterSvg(svg: string, legenda: string, ctx: ContextoReveal): Block {
  const aberturaOrig = svg.match(/^<svg\b[^>]*>/i)?.[0] ?? '';
  const vbMatch = /\bviewBox\s*=\s*["']\s*-?[\d.]+\s+-?[\d.]+\s+([\d.]+)\s+([\d.]+)\s*["']/i.exec(aberturaOrig);
  const vbW = vbMatch ? Math.round(Number(vbMatch[1])) : 0;
  const vbH = vbMatch ? Math.round(Number(vbMatch[2])) : 0;

  const seguro = sanitizarSvg(svg).replace(/^<svg\b[^>]*>/i, (abertura) => {
    let tag = abertura.replace(/\sxmlns="[^"]*"/gi, '').replace(/^<svg/i, '<svg xmlns="http://www.w3.org/2000/svg"');
    if (vbW > 0 && vbH > 0) {
      // SVGs de Reveal.js costumam vir com `width="100%"` e sem `height`: sem dimensões
      // intrínsecas numéricas, `<img src="*.svg">` não escala corretamente com o zoom.
      const temWidthFixo = /\bwidth\s*=\s*["']\s*[\d.]+(?:px)?\s*["']/i.test(tag);
      const temHeightFixo = /\bheight\s*=\s*["']\s*[\d.]+(?:px)?\s*["']/i.test(tag);
      if (!temWidthFixo) {
        tag = tag.replace(/\swidth\s*=\s*["'][^"']*["']/gi, '').replace(/^<svg\b/i, `<svg width="${vbW}"`);
      }
      if (!temHeightFixo) {
        tag = tag.replace(/\sheight\s*=\s*["'][^"']*["']/gi, '').replace(/^<svg\b/i, `<svg height="${vbH}"`);
      }
    }
    return tag;
  });
  const imagem = `embedded-${++ctx.contadorImagens}.svg`;
  ctx.assetsExtraidos[imagem] = new TextEncoder().encode(seguro);
  return criarBlocoFigura({
    imagem,
    alt: extrairAtributo(aberturaOrig, 'aria-label') || legenda || 'Imagem SVG',
    legenda,
  });
}

export function converterRevealHtml(conteudo: string, opcoes: { filename?: string } = {}): ResultadoImportacao {
  const filename = opcoes.filename ?? 'apresentacao.reveal.html';
  const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(conteudo);
  const tituloDoc = titleMatch ? limparTags(titleMatch[1]!) : '';
  const inicializacao = /<script\b[^>]*>\s*Reveal\.initialize\(\s*\{([\s\S]*?)\}\s*\)/i.exec(conteudo)?.[1];
  const transicao = /(?:^|,)\s*(?:transition|["']transition["'])\s*:\s*(['"])(slide|fade|none)\1/.exec(
    inicializacao ?? '',
  )?.[2];

  // Remove comentários, scripts e styles para não poluir a extração textual.
  const limpo = conteudo
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '');

  const secoes = extrairSecoesFolha(limpo);
  if (!secoes.length) {
    return resultadoErroImportacao(filename, 'Nenhuma seção <section> encontrada no arquivo HTML.', tituloDoc);
  }

  const ctx: ContextoReveal = {
    filename,
    contadorImagens: 0,
    assetsExtraidos: {},
    diagnosticos: [],
  };
  const slides: Slide[] = [];

  for (const secao of secoes) {
    const { semNotas, notas } = extrairNotasSecao(secao.html);
    const blocos: Block[] = [];
    const padraoElemento =
      /<(h[1-4]|p|ul|ol|blockquote|pre|table|figure|video|iframe|svg)\b[^>]*>[\s\S]*?<\/\1>|<img\b[^>]*>/gi;

    let fimAnterior = 0;
    for (const match of semNotas.matchAll(padraoElemento)) {
      const textoAntes = converterParagrafoHtml(semNotas.slice(fimAnterior, match.index).replace(/\s+/g, ' '), ctx);
      if (textoAntes) blocos.push(textoAntes);
      converterElementoSecao(match[0], (match[1] ?? 'img').toLowerCase(), blocos, ctx);
      fimAnterior = match.index + match[0].length;
    }
    const textoFinal = converterParagrafoHtml(semNotas.slice(fimAnterior).replace(/\s+/g, ' '), ctx);
    if (textoFinal) blocos.push(textoFinal);

    const blocosResolvidos = resolverDiretivasEmBlocos(blocos, {
      filename,
      diagnosticos: ctx.diagnosticos,
    });

    if (blocosResolvidos.length) {
      const slide = montarSlideEmColuna({ id: slides.length + 1, blocos: blocosResolvidos, notas });
      if (transicao === 'slide' || transicao === 'fade' || transicao === 'none') {
        slide.motion = { transition: { transition: transicao, speed: 1 } };
      }
      if (secao.subslide && slides.length > 0) slide.subslide = true;
      slides.push(slide);
    }
  }

  const titulo = tituloDoc || extrairPrimeiroTitulo(slides) || tituloDoArquivo(filename);
  return montarResultadoImportacao({
    titulo,
    slides,
    diagnosticos: ctx.diagnosticos,
    assetsExtraidos: ctx.assetsExtraidos,
  });
}
