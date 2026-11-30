// As vagas genéricas recebem os blocos na ordem de leitura do slide.
import type { LayoutFamily, LayoutGoal } from '../types.ts';

export const EXTRA_LAYOUTS = [
  // Simples: colunas e linhas iguais
  {
    key: 'three-columns',
    name: '3 colunas',
    family: 'simples',
    detail: 'Três colunas verticais de mesma largura.',
    goals: ['compare', 'steps'],
    areas: ['a b c'],
  },
  {
    key: 'four-columns',
    name: '4 colunas',
    family: 'simples',
    detail: 'Quatro colunas verticais de mesma largura.',
    goals: ['compare', 'organize'],
    areas: ['a b c d'],
  },
  {
    key: 'two-bands',
    name: '2 linhas',
    family: 'simples',
    detail: 'Duas faixas horizontais de mesma altura.',
    goals: ['compare', 'steps'],
    areas: ['a', 'b'],
  },
  {
    key: 'three-bands',
    name: '3 linhas',
    family: 'simples',
    detail: 'Três faixas horizontais em sequência.',
    goals: ['steps', 'organize'],
    areas: ['a', 'b', 'c'],
  },
  {
    key: 'four-bands',
    name: '4 linhas',
    family: 'simples',
    detail: 'Quatro faixas horizontais de mesma altura.',
    goals: ['steps', 'organize'],
    areas: ['a', 'b', 'c', 'd'],
  },
  // Grades equilibradas
  {
    key: 'grid-four',
    name: 'Grade 2 × 2',
    family: 'grades',
    detail: 'Quatro áreas de conteúdo equilibradas.',
    goals: ['compare', 'organize'],
    areas: ['a b', 'c d'],
  },
  {
    key: 'grid-six',
    name: 'Grade 3 × 2',
    family: 'grades',
    detail: 'Seis áreas em três colunas e duas linhas.',
    goals: ['compare', 'organize'],
    areas: ['a b c', 'd e f'],
  },
  {
    key: 'three-steps',
    name: 'Três etapas',
    family: 'grades',
    detail: 'Três introduções com seus conteúdos abaixo.',
    goals: ['steps', 'compare'],
    areas: ['a a b b c c', 'd d e e f f', 'd d e e f f'],
  },
  {
    key: 'comparison-summary',
    name: 'Comparação e síntese',
    family: 'grades',
    detail: 'Dois argumentos com uma faixa de conclusões.',
    goals: ['compare', 'organize'],
    areas: ['a a a b b b', 'c c c d d d', 'e e f f g g'],
  },
  // Proporções e destaque
  {
    key: 'focus-left',
    name: 'Destaque à esquerda',
    family: 'proporcoes',
    detail: 'Área principal à esquerda com o dobro da largura (2:1).',
    goals: ['highlight', 'compare'],
    areas: ['a a b'],
  },
  {
    key: 'focus-right',
    name: 'Destaque à direita',
    family: 'proporcoes',
    detail: 'Área principal à direita com o dobro da largura (1:2).',
    goals: ['highlight', 'compare'],
    areas: ['a b b'],
  },
  {
    key: 'editorial',
    name: 'Editorial',
    family: 'proporcoes',
    detail: 'Texto em uma lateral e dois destaques na outra.',
    goals: ['highlight', 'organize'],
    areas: ['a b', 'a c'],
  },
  {
    key: 'editorial-margin',
    name: 'Margem editorial',
    family: 'proporcoes',
    detail: 'Texto lateral, imagem ampla e três apoios.',
    goals: ['highlight', 'organize'],
    areas: ['a b b b', 'a b b b', 'a c d e'],
  },
  {
    key: 'demonstration',
    name: 'Demonstração',
    family: 'proporcoes',
    detail: 'Área principal em três quartos da largura e três apoios.',
    goals: ['highlight', 'steps'],
    areas: ['a a a b', 'a a a c', 'a a a d'],
  },
  // Mosaicos
  {
    key: 'panorama',
    name: 'Panorama e detalhes',
    family: 'mosaico',
    detail: 'Área panorâmica acima de quatro detalhes.',
    goals: ['highlight', 'organize'],
    areas: ['a a a a', 'a a a a', 'b c d e'],
  },
  {
    key: 'bento-main',
    name: 'Peça principal',
    family: 'mosaico',
    detail: 'Um bloco amplo e sete áreas de apoio.',
    goals: ['highlight', 'organize'],
    areas: ['a a b c', 'a a d e', 'f f g h'],
  },
  {
    key: 'bento-center',
    name: 'Centro de gravidade',
    family: 'mosaico',
    detail: 'Destaque central com apoios laterais.',
    goals: ['highlight', 'organize'],
    areas: ['a b b c', 'a b b d', 'e f f g'],
  },
  {
    key: 'bento-tower',
    name: 'Faixa e torre',
    family: 'mosaico',
    detail: 'Faixa horizontal, torre lateral e bloco amplo.',
    goals: ['highlight', 'organize'],
    areas: ['a a a b', 'c d d b', 'e d d f'],
  },
  {
    key: 'bento-rhythm',
    name: 'Ritmo vertical',
    family: 'mosaico',
    detail: 'Uma torre e dois destaques entre apoios menores.',
    goals: ['highlight', 'organize'],
    areas: ['a b b c', 'a b b d', 'a e f f', 'g g f f'],
  },
] as const satisfies readonly {
  key: string;
  name: string;
  family: LayoutFamily;
  detail: string;
  goals: readonly LayoutGoal[];
  areas: readonly string[];
}[];
