/** Carregar um arquivo de código (arrastado ou escolhido) para o bloco de código. */

import { linguagemPorExtensao } from './codigoExtensoes.ts';

export const LIMITE_BYTES_ARQUIVO_CODIGO = 256 * 1024;

export type ArquivoCodigo = { codigo: string; linguagem: string | null; nome: string };
export type ErroArquivoCodigo = 'grande' | 'binario' | 'vazio';

/** Linguagem pela extensão do nome; `null` quando desconhecida (o bloco mantém a atual). */
export function linguagemDoArquivo(nome: string): string | null {
  return linguagemPorExtensao(nome);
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
