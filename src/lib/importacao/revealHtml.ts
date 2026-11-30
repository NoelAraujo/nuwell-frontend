// Importador de apresentações Reveal.js (`.reveal.html` / `.html`) → Deck Nuwell.
//
// Puro, sem DOM: extrai `<section>` folha, converte títulos, textos, listas,
// citações, tabelas, código, equações, imagens (incluindo `data:image/...;base64`)
// e vídeos (`<video>` / `<iframe>` YouTube/Vimeo/Dailymotion) + `<aside class="notes">`.

import type { Block, Slide } from '../types.ts';
import type { DiagnosticoImportacao } from './pacote.ts';
import { isEmbeddableVideoUrl } from '../blocos/video/embed.ts';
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
    if (!imgTag) return;
    const capMatch = tag === 'figure' ? /<figcaption\b[^>]*>([\s\S]*?)<\/figcaption>/i.exec(trecho) : null;
    const legenda = capMatch ? limparTags(capMatch[1]!) : '';
    const figura = converterTagImagem(imgTag, legenda, ctx);
    if (figura) blocos.push(figura);
    return;
  }

  if (tag === 'p') {
    const bloco = converterParagrafoHtml(trecho, ctx);
    if (bloco) blocos.push(bloco);
  }
}

export function converterRevealHtml(conteudo: string, opcoes: { filename?: string } = {}): ResultadoImportacao {
  const filename = opcoes.filename ?? 'apresentacao.reveal.html';
  const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(conteudo);
  const tituloDoc = titleMatch ? limparTags(titleMatch[1]!) : '';

  // Remove scripts e styles para não poluir extração textual.
  const limpo = conteudo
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
      /<(h[1-4]|p|ul|ol|blockquote|pre|table|figure|video|iframe)\b[^>]*>[\s\S]*?<\/\1>|<img\b[^>]*>/gi;

    let match: RegExpExecArray | null;
    while ((match = padraoElemento.exec(semNotas)) !== null) {
      converterElementoSecao(match[0], (match[1] ?? 'img').toLowerCase(), blocos, ctx);
    }

    if (!blocos.length) {
      const fallback = limparTags(semNotas);
      if (fallback) blocos.push({ id: '', type: 'texto', data: { texto: fallback } });
    }

    const blocosResolvidos = resolverDiretivasEmBlocos(blocos, {
      filename,
      diagnosticos: ctx.diagnosticos,
    });

    if (blocosResolvidos.length) {
      const slide = montarSlideEmColuna({ id: slides.length + 1, blocos: blocosResolvidos, notas });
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
