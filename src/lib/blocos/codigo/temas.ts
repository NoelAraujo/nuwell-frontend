/** Paletas de código compartilhadas pelo estúdio do bloco e pela inserção em lote. */

import type { BlockAppearance } from '../../types.ts';

export interface TemaCodigo {
  id: string;
  label: string;
  corFundo: string;
  corTexto: string;
  corSecundaria: string;
  borda: string;
}

/** Temas aplicados à aparência do bloco de código. `default` usa os tokens do deck. */
export const CODE_THEMES: readonly TemaCodigo[] = [
  {
    id: 'default',
    label: 'Padrão escuro',
    corFundo: '#17212b',
    corTexto: '#e6edf3',
    corSecundaria: '#32445a',
    borda: 'transparent',
  },
  {
    id: 'light',
    label: 'Claro editorial',
    corFundo: '#f8fafc',
    corTexto: '#0f172a',
    corSecundaria: '#dbeafe',
    borda: '#cbd5e1',
  },
  { id: 'nord', label: 'Nord', corFundo: '#2e3440', corTexto: '#eceff4', corSecundaria: '#434c5e', borda: '#4c566a' },
  {
    id: 'dracula',
    label: 'Dracula',
    corFundo: '#282a36',
    corTexto: '#f8f8f2',
    corSecundaria: '#44475a',
    borda: '#6272a4',
  },
  {
    id: 'solarized',
    label: 'Solarized claro',
    corFundo: '#fdf6e3',
    corTexto: '#586e75',
    corSecundaria: '#eee8d5',
    borda: '#d3cbb8',
  },
];

/** Aparência do bloco para um tema; `undefined` em `default` (sem sobrescrita). */
export function aparenciaDoTema(id: string): BlockAppearance | undefined {
  const tema = CODE_THEMES.find((item) => item.id === id);
  if (!tema || tema.id === 'default') return undefined;
  return {
    corFundo: tema.corFundo,
    corTexto: tema.corTexto,
    corSecundaria: tema.corSecundaria,
    borda: tema.borda,
  };
}
