/**
 * Constantes visuais, limites de zoom e normalização de busca usados pelo
 * BlockStudioDialog.svelte. Só valores fixos e funções puras — sem estado reativo.
 */

export const FERRAMENTAS_BLOQUEADAS_COM_VISUALIZACAO = ['latex', 'annotate', 'steps', 'deducao'];
export const MOTIVO_FERRAMENTA_BLOQUEADA = 'Desative a visualização para editar a expressão';
export const ZOOM_MIN = 40;
export const ZOOM_MAX = 200;
export const ZOOM_PADRAO = 100;
export const ICONE_SETA_EQUACAO = 'M18 4H6l6 8-6 8h12';
export const ICONE_SETA_PADRAO = 'm9 5 7 7-7 7';

export const FERRAMENTAS_LISTA = ['items', 'listTitle', 'markers', 'spacing'] as const;

export function normalizar(texto: string): string {
  return texto.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}
