/* =======================================================================
   Preset — slide (horizontal e vertical)
   Deslize contínuo de câmera entre dois slides adjacentes: o slide que sai
   e o que entra movem-se juntos pela largura ou altura exata do palco,
   preservando a continuidade visual nas bordas (ex.: linha do tempo).
   ======================================================================= */

import type { FlowTimeline, PresetContext } from '../preset-types.ts';
import { SLIDE_EASE } from '../timeline.ts';

export const timing = {
  travel: 0.85,
  beat: 0,
};

function createRun(eixo: 'x' | 'y') {
  return function run(
    tl: FlowTimeline,
    {
      from,
      to,
      sign,
      viewportWidth,
      viewportHeight,
      timing: t,
      piecesOf,
      resetPiece,
    }: Pick<
      PresetContext,
      'from' | 'to' | 'sign' | 'viewportWidth' | 'viewportHeight' | 'timing' | 'piecesOf' | 'resetPiece'
    >,
  ): void {
    const duration = t.travel;
    const dx = eixo === 'x' ? sign * viewportWidth : 0;
    const dy = eixo === 'y' ? sign * viewportHeight : 0;

    tl.set(piecesOf(to), { ...resetPiece, opacity: 1, filter: 'none' }, 0);
    tl.fromTo(from, { x: 0, y: 0 }, { x: -dx, y: -dy, duration, ease: SLIDE_EASE }, 0);
    tl.fromTo(to, { x: dx, y: dy }, { x: 0, y: 0, duration, ease: SLIDE_EASE }, 0);
    tl.set(from, { x: 0, y: 0 });
  };
}

export const slideHorizontal = { run: createRun('x'), timing };
export const slideVertical = { run: createRun('y'), timing };
