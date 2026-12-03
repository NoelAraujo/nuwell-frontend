// Helpers compartilhados pelos importadores de formatos (.ipynb, .reveal.html,
// .pptx, .odp, .org, código avulso e imagens avulsas).
//
// Puro, sem DOM nem `fs`: roda no Node e no navegador.

import type { Block, Slide } from '../types.ts';
import type { Deck } from '../deck/ndjson.ts';
import { gradeDoLayout } from '../deck/presets.ts';
import type { DiagnosticoImportacao } from './pacote.ts';

export interface ResultadoImportacao {
  deck: Deck;
  diagnosticos: DiagnosticoImportacao[];
  /** Assets extraídos de binários embutidos (base64, ppt/media, Pictures) para gravar em `imagens/`. */
  assetsExtraidos?: Record<string, Uint8Array>;
}

export const IMAGEM_EXTENSOES_SUPORTADAS: ReadonlySet<string> = new Set([
  'png',
  'jpg',
  'jpeg',
  'webp',
  'gif',
  'svg',
  'avif',
]);

const MIME_PARA_EXT: Readonly<Record<string, string>> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/svg+xml': 'svg',
  'image/avif': 'avif',
};

/** Extrai a extensão em minúsculas do nome do arquivo (ou string vazia se não houver extensão). */
export function extensaoDoCaminho(caminho: string): string {
  const base = caminho.split(/[\\/]/).pop() ?? '';
  const ponto = base.lastIndexOf('.');
  if (ponto <= 0 || ponto === base.length - 1) return '';
  return base.slice(ponto + 1).toLowerCase();
}

/** Verifica se a extensão (sem ponto) corresponde a um formato de imagem suportado. */
export function ehExtensaoImagemSuportada(ext: string): boolean {
  return IMAGEM_EXTENSOES_SUPORTADAS.has(ext.toLowerCase());
}

/** Decodifica base64 (limpando quebras de linha) para Uint8Array sem depender de Buffer. */
export function base64ParaBytes(base64: string): Uint8Array {
  const limpo = base64.replace(/\s+/g, '');
  if (typeof Buffer !== 'undefined') {
    const buf = Buffer.from(limpo, 'base64');
    return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  }
  const binario = atob(limpo);
  const bytes = new Uint8Array(binario.length);
  for (let i = 0; i < binario.length; i++) bytes[i] = binario.charCodeAt(i);
  return bytes;
}

/**
 * Converte uma data URI (`data:image/png;base64,...`) em um caminho virtual e bytes,
 * retornando `null` quando o MIME não é imagem suportada.
 */
export function extrairDataUriImagem(dataUri: string, indice: number): { caminho: string; bytes: Uint8Array } | null {
  const m = /^data:(image\/[a-z0-9.+-]+)(?:;charset=[^;,]+)?;base64,([\s\S]+)$/i.exec(dataUri.trim());
  if (!m) return null;
  const mime = m[1]!.toLowerCase();
  const ext = MIME_PARA_EXT[mime];
  if (!ext) return null;
  try {
    const bytes = base64ParaBytes(m[2]!);
    if (!bytes.byteLength) return null;
    return { caminho: `embedded-${indice}.${ext}`, bytes };
  } catch {
    return null;
  }
}

/** Extrai extensão suportada de MIME de imagem (ou null). */
export function extensaoDoMimeImagem(mime: string): string | null {
  return MIME_PARA_EXT[mime.toLowerCase()] ?? null;
}

/** Remove extensão e gera título legível a partir do nome do arquivo. */
export function tituloDoArquivo(filename: string): string {
  const base = filename.split(/[\\/]/).pop() ?? filename;
  const semExt = base.replace(/(\.reveal)?\.[^.]+$/i, '');
  const limpo = semExt.replace(/[_-]+/g, ' ').trim();
  return limpo || 'Apresentação importada';
}

function codigoParaCaractere(codePoint: number, original: string): string {
  if (!Number.isInteger(codePoint) || codePoint < 0 || codePoint > 0x10ffff) {
    return original;
  }
  return String.fromCodePoint(codePoint);
}

/** Decodifica entidades HTML/XML básicas. */
export function decodificarEntidades(texto: string): string {
  return texto
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (orig, n: string) => codigoParaCaractere(Number(n), orig))
    .replace(/&#x([0-9a-f]+);/gi, (orig, h: string) => codigoParaCaractere(parseInt(h, 16), orig));
}

/**
 * Normaliza uma matriz de células preenchendo colunas faltantes com `''`
 * e separando a primeira linha como cabeçalho.
 */
export function normalizarMatrizTabela(
  matriz: ReadonlyArray<ReadonlyArray<string>>,
): { cabecalhos: string[]; linhas: string[][] } | null {
  if (!matriz.length) return null;
  const cols = Math.max(...matriz.map((r) => r.length));
  if (cols === 0) return null;
  const norm = matriz.map((r) => (r.length === cols ? [...r] : [...r, ...Array<string>(cols - r.length).fill('')]));
  return { cabecalhos: norm[0]!, linhas: norm.slice(1) };
}

/** Retorna o texto do primeiro bloco `titulo` encontrado nos slides (ou string vazia). */
export function extrairPrimeiroTitulo(slides: ReadonlyArray<Slide>): string {
  for (const slide of slides) {
    for (const block of slide.blocks) {
      if (block.type === 'titulo') {
        const titulo = block.data.titulo.trim();
        if (titulo) return titulo;
      }
    }
  }
  return '';
}

/** Cria um bloco `figura` do tipo imagem com estilo de legenda consistente. */
export function criarBlocoFigura(params: {
  imagem: string;
  alt: string;
  legenda?: string;
  id?: string;
}): Extract<Block, { type: 'figura' }> {
  const legenda = params.legenda ?? '';
  return {
    id: params.id ?? '',
    type: 'figura',
    data: {
      tipo: 'imagem',
      imagem: params.imagem,
      alt: params.alt,
      legenda,
      estiloLegenda: legenda ? 'simples' : 'nenhuma',
    },
  };
}

/** Constrói um resultado de erro padronizado com deck vazio e diagnóstico fatal. */
export function resultadoErroImportacao(filename: string, mensagem: string, titulo?: string): ResultadoImportacao {
  return {
    deck: { titulo: titulo || tituloDoArquivo(filename), slides: [] },
    diagnosticos: [{ nivel: 'erro', mensagem, arquivo: filename }],
  };
}

/** Monta o resultado final da importação omitindo `assetsExtraidos` quando vazio. */
export function montarResultadoImportacao(params: {
  titulo: string;
  slides: Slide[];
  diagnosticos: DiagnosticoImportacao[];
  assetsExtraidos?: Record<string, Uint8Array>;
}): ResultadoImportacao {
  const temAssets = params.assetsExtraidos && Object.keys(params.assetsExtraidos).length > 0;
  return {
    deck: { titulo: params.titulo, slides: params.slides },
    diagnosticos: params.diagnosticos,
    ...(temAssets ? { assetsExtraidos: params.assetsExtraidos } : {}),
  };
}

/**
 * Monta um Slide canônico (layout `'stack'` — Empilhado) a partir de uma lista
 * de blocos, atribuindo IDs estáveis (`b1`, `b2`, ...) e garantindo categoria
 * quando não há bloco de título.
 */
export function montarSlideEmColuna(params: {
  id: number;
  blocos: Block[];
  categoria?: string;
  notas?: string;
}): Slide {
  const blocos = params.blocos.map((b, idx) => ({
    ...b,
    id: b.id || `b${idx + 1}`,
  })) as Block[];

  const temTitulo = blocos.some((b) => b.type === 'titulo');
  const category = params.categoria?.trim() || (temTitulo ? '' : `Slide ${params.id}`);

  return {
    id: params.id,
    number: String(params.id).padStart(2, '0'),
    category,
    footer: '',
    credit: '',
    square: false,
    layout: 'stack',
    grid: gradeDoLayout(
      'stack',
      blocos,
      blocos.map((b) => b.id),
    ),
    blocks: blocos,
    ...(params.notas?.trim() ? { notes: params.notas.trim() } : {}),
  };
}
