// Identidade e rótulo das linhas da árvore: a chave de `data-chave` (o slide ou
// um bloco dentro dele) e o nome legível do layout de um slide.

import { LAYOUTS, shortName } from '../data/layouts';
import type { BlockId, Slide } from '../types';

export const nomeDoLayout = (slide: Slide) => {
  const layout = LAYOUTS.find((item) => item.key === slide.layout);
  return layout ? shortName(layout) : slide.layout;
};
export const chaveDoSlide = (slideId: number) => `slide:${slideId}`;
export const chaveDoBloco = (slideId: number, bloco: BlockId) => `${slideId}:${bloco}`;
