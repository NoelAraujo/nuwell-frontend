import { EXTRA_LAYOUTS } from './extraLayouts.ts';
import type { LayoutDefinition, LayoutFamily, LayoutGoal } from '../types.ts';

const extrasPorFamilia = (familia: LayoutFamily): LayoutDefinition[] =>
  EXTRA_LAYOUTS.filter((layout) => layout.family === familia).map((layout) => ({
    ...layout,
    goals: [...layout.goals],
  }));

/* Seletor de layout ordenado dos mais simples (empilhado, colunas, linhas) aos grids e mosaicos. */
export const LAYOUTS: readonly LayoutDefinition[] = [
  // 1. Simples: empilhado, 2–4 colunas, 2–4 linhas
  {
    key: 'coluna',
    name: 'Uma coluna',
    family: 'simples',
    detail: 'Um bloco embaixo do outro com rolagem.',
    goals: ['steps', 'organize'],
  },
  {
    key: 'stack',
    name: 'Empilhado',
    family: 'simples',
    detail: 'Blocos de cima para baixo, na ordem de leitura.',
    goals: ['steps', 'organize'],
  },
  {
    key: 'columns',
    name: '2 colunas',
    family: 'simples',
    detail: 'Duas metades equilibradas, lado a lado.',
    goals: ['compare', 'organize'],
  },
  ...extrasPorFamilia('simples'),
  // 2. Grades equilibradas
  ...extrasPorFamilia('grades').slice(0, 2),
  {
    key: 'center',
    name: 'Título central',
    family: 'grades',
    detail: 'Título em faixa inteira e blocos em sequência abaixo.',
    goals: ['highlight', 'steps'],
  },
  ...extrasPorFamilia('grades').slice(2),
  // 3. Proporções e destaque
  {
    key: 'split',
    name: 'Dividido',
    family: 'proporcoes',
    detail: 'Texto de um lado, imagem grande do outro.',
    goals: ['highlight', 'compare'],
  },
  {
    key: 'photo',
    name: 'Imagem em destaque',
    family: 'proporcoes',
    detail: 'A foto ocupa metade do slide e o texto acompanha.',
    goals: ['highlight', 'compare'],
  },
  ...extrasPorFamilia('proporcoes'),
  // 4. Mosaicos
  {
    key: 'bento',
    name: 'Bento · Destaque',
    family: 'mosaico',
    detail: 'Título forte à esquerda e blocos em mosaico.',
    goals: ['highlight', 'organize'],
  },
  ...extrasPorFamilia('mosaico'),
];

/**
 * As categorias do menu, na ordem em que aparecem: primeiro os layouts simples
 * (empilhado, colunas e linhas), depois grades, proporções assimétricas e mosaicos.
 */
export const FAMILIES: readonly { key: LayoutFamily; name: string; detail: string }[] = [
  { key: 'simples', name: 'Simples', detail: 'Empilhado, colunas e linhas iguais.' },
  { key: 'grades', name: 'Grades equilibradas', detail: 'Blocos em colunas e linhas regulares.' },
  { key: 'proporcoes', name: 'Proporções e destaque', detail: 'Um lado maior para imagem, texto ou demonstração.' },
  { key: 'mosaico', name: 'Mosaicos', detail: 'Grades compostas com áreas de tamanhos variados.' },
];

export const GOAL_LABELS: Readonly<Record<LayoutGoal, string>> = {
  highlight: 'Dar destaque',
  compare: 'Comparar',
  steps: 'Mostrar etapas',
  organize: 'Organizar blocos',
  layers: 'Sobrepor elementos',
};

export const GOAL_ORDER: readonly LayoutGoal[] = ['highlight', 'compare', 'steps', 'organize', 'layers'];

/**
 * Quantos layouts cada objetivo cobre. O menu mostra o número no próprio botão:
 * zero é um filtro que não leva a lugar nenhum, e por isso fica desabilitado em
 * vez de abrir uma lista vazia (era o caso de "Sobrepor elementos").
 */
export const GOAL_COUNTS: Readonly<Record<LayoutGoal, number>> = Object.freeze(
  Object.fromEntries(
    GOAL_ORDER.map((id) => [id, LAYOUTS.filter((layout) => layout.goals.includes(id)).length]),
  ) as Record<LayoutGoal, number>,
);

/** Nome de cada tipo de bloco, para dizer o que ficaria de fora de um layout. */
export const BLOCK_NAMES: Readonly<Record<string, string>> = {
  titulo: 'Título',
  texto: 'Texto',
  indicador: 'Indicador',
  figura: 'Figura',
  lista: 'Lista',
  equacao: 'Equação',
  citacao: 'Citação',
};

export const shortName = (layout: LayoutDefinition): string => layout.name.split(' · ').at(-1)!;

const normalize = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

export function matchesSearch(layout: LayoutDefinition, query: string): boolean {
  const family = FAMILIES.find((item) => item.key === layout.family);
  const haystack = normalize(`${layout.name} ${layout.detail} ${family?.name ?? ''} ${family?.detail ?? ''}`);
  return normalize(query)
    .trim()
    .split(/\s+/)
    .every((word) => haystack.includes(word));
}
