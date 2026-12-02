// Configuração estática do PainelMarkdown: props do componente, layouts rápidos e
// chaves/intervalo persistidos. Sem estado reativo, DOM ou acesso ao editor.

import type { ModoMarkdown } from '../markdown';
import type { LayoutKey } from '../types';

export interface Props {
  modo: ModoMarkdown;
  onchangemodo: (modo: ModoMarkdown) => void;
  onclose: () => void;
  onselectslide: (index: number) => void;
  onopensettings?: () => void;
}

export const LAYOUTS_RAPIDOS: ReadonlyArray<{ key: LayoutKey; pt: string; en: string }> = [
  { key: 'coluna', pt: 'Coluna', en: 'Column' },
  { key: 'columns', pt: '2 colunas', en: '2 columns' },
  { key: 'three-columns', pt: '3 colunas', en: '3 columns' },
  { key: 'two-bands', pt: '2 linhas', en: '2 rows' },
  { key: 'split', pt: 'Dividido', en: 'Split' },
  { key: 'grid-four', pt: 'Grade 2×2', en: '2×2 grid' },
  { key: 'focus-left', pt: 'Foco esq.', en: 'Focus left' },
  { key: 'bento', pt: 'Mosaico', en: 'Bento' },
];

export const CHAVE_SEGUIR = 'nuwell-markdown:seguir-cursor';
export const CHAVE_WRAP = 'nuwell-markdown:wrap';
export const CHAVE_SIDEBAR = 'nuwell-markdown:sidebar';
export const DEBOUNCE_MS = 300;
