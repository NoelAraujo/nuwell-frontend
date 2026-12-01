/** Carregar um arquivo de código (arrastado ou escolhido) para o bloco de código. */

export const LIMITE_BYTES_ARQUIVO_CODIGO = 256 * 1024;

/** Extensão → valor de `linguagem` do bloco (o mesmo vocabulário do seletor de linguagem). */
const EXTENSOES: Record<string, string> = {
  py: 'python',
  pyw: 'python',
  js: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  ts: 'typescript',
  c: 'c',
  h: 'c',
  cpp: 'cpp',
  cc: 'cpp',
  cxx: 'cpp',
  hpp: 'cpp',
  java: 'java',
  cs: 'csharp',
  go: 'go',
  rs: 'rust',
  rb: 'ruby',
  php: 'php',
  r: 'r',
  f90: 'fortran',
  f95: 'fortran',
  f: 'fortran',
  m: 'matlab',
  sql: 'sql',
  sh: 'bash',
  bash: 'bash',
  json: 'json',
  html: 'html',
  htm: 'html',
  css: 'css',
  yml: 'yaml',
  yaml: 'yaml',
  md: 'markdown',
  tex: 'latex',
  txt: '',
};

export type ArquivoCodigo = { codigo: string; linguagem: string | null; nome: string };
export type ErroArquivoCodigo = 'grande' | 'binario' | 'vazio';

/** Linguagem pela extensão do nome; `null` quando desconhecida (o bloco mantém a atual). */
export function linguagemDoArquivo(nome: string): string | null {
  const ext = /\.([A-Za-z0-9]+)$/.exec(nome)?.[1]?.toLowerCase();
  if (!ext) return null;
  return Object.hasOwn(EXTENSOES, ext) ? EXTENSOES[ext] : null;
}

/** Normaliza o texto (BOM e CRLF) e recusa arquivo grande, binário ou vazio. */
export function interpretarArquivoCodigo(
  nome: string,
  bytes: Uint8Array,
): { ok: true; arquivo: ArquivoCodigo } | { ok: false; erro: ErroArquivoCodigo } {
  if (bytes.byteLength > LIMITE_BYTES_ARQUIVO_CODIGO) return { ok: false, erro: 'grande' };
  if (bytes.includes(0)) return { ok: false, erro: 'binario' };
  const texto = new TextDecoder('utf-8')
    .decode(bytes)
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n');
  if (!texto.trim()) return { ok: false, erro: 'vazio' };
  return { ok: true, arquivo: { codigo: texto, linguagem: linguagemDoArquivo(nome), nome } };
}
