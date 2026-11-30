/**
 * Constantes e funções puras de arquivos usadas pelo `DashboardDialogs`:
 * as extensões aceitas na importação e os helpers de nome/entrada principal.
 */

export const ACCEPT_IMPORT =
  '.ndjson,.json,.tex,.md,.markdown,.pptx,.odp,.ipynb,.html,.htm,.org,.zip,.bib,.py,.js,.mjs,.cjs,.ts,.mts,.c,.h,.cpp,.cc,.cxx,.hpp,.java,.cs,.go,.rs,.rb,.php,.r,.f90,.f95,.m,.sql,.sh,.bash,.png,.jpg,.jpeg,.webp,.gif,.svg,.avif';
export const nomeRelativo = (file: File) => file.webkitRelativePath || file.name;
export const ehEntradaPrincipal = (file: File) => /\.(tex|md|markdown)$/i.test(file.name);
