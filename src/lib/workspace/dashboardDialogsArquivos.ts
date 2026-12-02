/**
 * Constantes e funções puras de arquivos usadas pelo `DashboardDialogs`:
 * as extensões aceitas na importação e os helpers de nome/entrada principal.
 */

import { EXTENSOES_CODIGO_COM_PONTO } from '../blocos/codigo/codigoExtensoes.ts';

const EXTENSOES_DOCUMENTO = [
  '.ndjson',
  '.json',
  '.tex',
  '.md',
  '.markdown',
  '.pptx',
  '.odp',
  '.ipynb',
  '.html',
  '.htm',
  '.org',
  '.zip',
  '.bib',
];

const EXTENSOES_IMAGEM = ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg', '.avif'];

/** Formatos aceitos na importação do dashboard (documentos, código e imagens). */
export const ACCEPT_IMPORT = [
  ...new Set([...EXTENSOES_DOCUMENTO, ...EXTENSOES_CODIGO_COM_PONTO, ...EXTENSOES_IMAGEM]),
].join(',');
export const nomeRelativo = (file: File) => file.webkitRelativePath || file.name;
export const ehEntradaPrincipal = (file: File) => /\.(tex|md|markdown)$/i.test(file.name);
