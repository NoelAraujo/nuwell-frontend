/** Paletas de código compartilhadas pelo estúdio do bloco, barra rápida e inserção em lote. */

import type { BlockAppearance } from '../../types.ts';

export interface TemaCodigo {
  id: string;
  /** Chave i18n do rótulo do tema. */
  label: string;
  /** Nome legível padrão em português (usado fora do catálogo i18n do estúdio). */
  nome: string;
  corFundo: string;
  corTexto: string;
  corSecundaria: string;
  borda: string;
}

/** Paletas rápidas do bloco de código; `label` aponta para o catálogo de i18n. */
export const CODE_THEMES: readonly TemaCodigo[] = [
  {
    id: 'default',
    label: 'code.theme.default',
    nome: 'Padrão escuro',
    corFundo: '#17212b',
    corTexto: '#e6edf3',
    corSecundaria: '#32445a',
    borda: 'transparent',
  },
  {
    id: 'light',
    label: 'code.theme.light',
    nome: 'Claro editorial',
    corFundo: '#f8fafc',
    corTexto: '#0f172a',
    corSecundaria: '#dbeafe',
    borda: '#cbd5e1',
  },
  {
    id: 'nord',
    label: 'code.theme.nord',
    nome: 'Nord',
    corFundo: '#2e3440',
    corTexto: '#eceff4',
    corSecundaria: '#434c5e',
    borda: '#4c566a',
  },
  {
    id: 'dracula',
    label: 'code.theme.dracula',
    nome: 'Dracula',
    corFundo: '#282a36',
    corTexto: '#f8f8f2',
    corSecundaria: '#44475a',
    borda: '#6272a4',
  },
  {
    id: 'solarized',
    label: 'code.theme.solarized',
    nome: 'Solarized claro',
    corFundo: '#fdf6e3',
    corTexto: '#586e75',
    corSecundaria: '#eee8d5',
    borda: '#d3cbb8',
  },
];

/** Aparência que aplica um tema; `default` limpa as cores para seguir o tema do deck. */
export function aparenciaDoTema(id: string): Partial<BlockAppearance> {
  const tema = CODE_THEMES.find((item) => item.id === id);
  if (!tema || tema.id === 'default') {
    return { corFundo: undefined, corTexto: undefined, corSecundaria: undefined, borda: undefined };
  }
  return {
    corFundo: tema.corFundo,
    corTexto: tema.corTexto,
    corSecundaria: tema.corSecundaria,
    borda: tema.borda,
  };
}

export function temaAtivo(aparencia: BlockAppearance | undefined, tema: TemaCodigo): boolean {
  if (tema.id === 'default') {
    return !aparencia?.corFundo && !aparencia?.corTexto && !aparencia?.corSecundaria && !aparencia?.borda;
  }
  return (
    aparencia?.corFundo === tema.corFundo &&
    aparencia?.corTexto === tema.corTexto &&
    aparencia?.corSecundaria === tema.corSecundaria &&
    aparencia?.borda === tema.borda
  );
}
