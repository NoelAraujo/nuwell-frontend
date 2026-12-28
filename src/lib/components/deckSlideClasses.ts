// Mapa de classes CSS por tipo de bloco do slide. O CSS dos layouts continua
// valendo (`.d-title`, `.d-metric`…); este módulo só concentra o mapa.

import type { BlockType } from '../types';

/** Classe de cada tipo de bloco: o CSS dos layouts continua valendo (`.d-title`, `.d-metric`…). */
export const BLOCK_CLASS: Readonly<Record<BlockType, string>> = {
  timeline: 'd-timeline',
  formas: 'd-formas',
  movimento: 'd-formas',
  grafos: 'd-grafos',
  cena3d: 'd-cena3d',
  video: 'd-video',
  relogio: 'd-relogio',
  artigo: 'd-artigo',
  atividade: 'd-activity',
  objeto3d: 'd-object3d',
  vazado: 'd-cutout-text',
  dispositivo: 'd-device',
  dinamico: 'd-dynamic',
  comparacao: 'd-comparison',
  titulo: 'd-title',
  texto: 'd-intro',
  indicador: 'd-metric',
  figura: 'd-photo',
  lista: 'd-list',
  equacao: 'd-equation',
  citacao: 'd-quote',
  codigo: 'd-code',
  tabela: 'd-table',
  caixa: 'd-box',
  fonte: 'd-source',
};
