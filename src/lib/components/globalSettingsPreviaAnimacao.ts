/**
 * Conteúdo textual e contagem de unidades da prévia de animação das
 * configurações gerais. Só constantes puras: sem estado reativo.
 */

import type { FragmentGranularity } from '../slides/presentationMotionConfig';
import type { PreviewAnimationCategory } from './globalSettingsData';

export const previewText =
  'A energia se conserva, enquanto a temperatura muda; o sistema atinge equilíbrio. Depois, o processo recomeça.';
/**
 * Quantas unidades a prévia revela por categoria. Os números acompanham o markup
 * da prévia logo abaixo (3 itens, 3 linhas, 3×3 células) — mudar o desenho pede
 * mudar a contagem aqui também.
 */
export const UNIDADES_DA_PREVIA: Record<
  PreviewAnimationCategory,
  (granularidade: FragmentGranularity, unidadesDeTexto: number) => number
> = {
  text: (_granularidade, unidadesDeTexto) => unidadesDeTexto,
  list: (granularidade) => (granularidade.list === 'block' ? 1 : 3),
  table: (granularidade) => (granularidade.table === 'table' ? 1 : granularidade.table === 'row' ? 3 : 9),
  code: (granularidade) => (granularidade.code === 'block' ? 1 : granularidade.code === 'line' ? 4 : 2),
  block: (granularidade) => (granularidade.block === 'parts' ? 3 : 1),
};
