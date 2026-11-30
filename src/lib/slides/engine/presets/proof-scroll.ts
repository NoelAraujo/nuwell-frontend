/* =======================================================================
   Preset — proof-scroll
   Fluxo vertical no eixo Y, estilo caderno de notas / artigo do arXiv:
   o conteúdo antigo sobe e o novo sobe atrás dele, como uma página que
   rola. O fundo rola mais devagar (profundidade de página).
   ======================================================================= */

import { DEFAULT_TIMING } from '../config.ts';
import type { FlowTimeline, PresetContext } from '../preset-types.ts';
import { tweenCameraToNeutral } from '../motion.ts';

export function run(
  tl: FlowTimeline,
  {
    from,
    to,
    sign,
    travelY,
    timing: t,
    cueOf,
    piecesOf,
    camera,
    background,
  }: Pick<
    PresetContext,
    'from' | 'to' | 'sign' | 'travelY' | 'timing' | 'cueOf' | 'piecesOf' | 'camera' | 'background'
  >,
): void {
  const { beat, travel } = { ...DEFAULT_TIMING, ...t };

  tweenCameraToNeutral(tl, camera, travel);

  /* Fundo rola junto e volta — dá a sensação de folha passando. */
  if (background) {
    tl.fromTo(
      background,
      { y: 0, scale: 1, opacity: 0 },
      { y: -sign * 120, scale: 1.04, opacity: 0.85, duration: travel * 1.15, ease: 'power2.out' },
      0,
    );
    tl.to(background, { y: 0, scale: 1, opacity: 0, duration: 0.35, ease: 'power2.out' });
  }

  piecesOf(from).forEach((piece) => {
    const cue = cueOf(piece.dataset.role);
    tl.to(
      piece,
      {
        x: 0,
        y: -sign * travelY,
        rotationZ: cue.rOut * sign,
        opacity: 0,
        filter: 'blur(8px)',
        duration: travel,
        ease: 'power2.in',
      },
      cue.i * beat,
    );
  });

  piecesOf(to).forEach((piece) => {
    const cue = cueOf(piece.dataset.role);
    tl.fromTo(
      piece,
      { y: sign * travelY, x: 0, opacity: 0, filter: 'blur(8px)' },
      { y: 0, x: 0, opacity: 1, filter: 'blur(0px)', duration: travel, ease: 'power2.out' },
      cue.i * beat,
    );
  });
}

export default { run };
