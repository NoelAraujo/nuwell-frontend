/* =======================================================================
   Preset — fade
   Cross-dissolve puro do CONTEÚDO sobre a página compartilhada. É o
   `fade` do frontend, reimplementado no motor novo para que a comparação
   com o `editorial` seja feita no mesmo terreno.
   ======================================================================= */

import type { FlowTimeline, PresetContext } from '../preset-types.ts';
import { tweenBackgroundToNeutral, tweenCameraToNeutral } from '../motion.ts';

export const timing = { beat: 0, travel: 0.22, ease: 'power1.inOut' } as const;

export function run(
  tl: FlowTimeline,
  {
    from,
    to,
    timing: t,
    piecesOf,
    camera,
    background,
  }: Pick<PresetContext, 'from' | 'to' | 'timing' | 'piecesOf' | 'camera' | 'background'>,
): void {
  tweenCameraToNeutral(tl, camera, t.travel, 'power1.inOut');
  tweenBackgroundToNeutral(tl, background, t.travel, 'power1.inOut');

  /* `filter` explícito: o core prepara o destino com blur(4px) para evitar
     flash, e um tween que só mexe em opacity deixaria o blur preso. */
  tl.to(piecesOf(from), { opacity: 0, filter: 'none', duration: t.travel, ease: 'power1.inOut' }, 0);
  tl.fromTo(
    piecesOf(to),
    { opacity: 0, filter: 'none', x: 0, y: 0, scale: 1 },
    { opacity: 1, filter: 'none', duration: t.travel, ease: 'power1.inOut' },
    0,
  );
}

export default { timing, run };
