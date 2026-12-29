import type { Slide } from '../../types';

/** Cria um slide derivado herdando a apresentação visual e sem sinais transitórios. */
export function criarSlideDerivado(
  origem: Slide,
  id: number,
  blocks: Slide['blocks'],
  grid: Slide['grid'],
  number = '',
): Slide {
  return {
    id,
    layout: origem.layout,
    square: origem.square,
    category: origem.category,
    number,
    footer: origem.footer,
    blocks,
    grid,
    ...(origem.secao !== undefined && { secao: origem.secao }),
    ...(origem.subsecao !== undefined && { subsecao: origem.subsecao }),
    ...(origem.spacing !== undefined && { spacing: origem.spacing }),
    ...(origem.contentScale !== undefined && { contentScale: origem.contentScale }),
    ...(origem.autoFragment !== undefined && { autoFragment: origem.autoFragment }),
    ...(origem.semRotulos !== undefined && { semRotulos: origem.semRotulos }),
    ...(origem.subslide && { subslide: true }),
    ...(origem.motion !== undefined && { motion: JSON.parse(JSON.stringify(origem.motion)) }),
    ...(origem.credit !== undefined && { credit: origem.credit }),
    ...(origem.fundo !== undefined && { fundo: JSON.parse(JSON.stringify(origem.fundo)) }),
    ...(origem.referencias !== undefined && { referencias: JSON.parse(JSON.stringify(origem.referencias)) }),
  };
}
