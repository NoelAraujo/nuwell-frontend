/* =======================================================================
   Preset — parallax
   Profundidade por papel: cada peça tem um Z distinto e a "câmera" voa
   entre as camadas. É o preset que mais depende do modelo de camadas —
   sem ele, não haveria como demonstrar que a câmera é opcional.
   ======================================================================= */

import { DEFAULT_TIMING, STACK_Z, STACK_DELAY_SCALE } from '../config.ts';
import type { FlowTimeline, PresetContext } from '../preset-types.ts';

export function run(
  tl: FlowTimeline,
  {
    from,
    to,
    sign,
    travelX,
    fromPose,
    toPose,
    timing: t,
    cueOf,
    piecesOf,
    camera,
    background,
  }: Pick<
    PresetContext,
    | 'from'
    | 'to'
    | 'sign'
    | 'travelX'
    | 'fromPose'
    | 'toPose'
    | 'timing'
    | 'cueOf'
    | 'piecesOf'
    | 'camera'
    | 'background'
  >,
): void {
  const { beat, travel } = { ...DEFAULT_TIMING, ...t };

  /* A câmera anima da pose da cena atual para a pose da cena destino —
     nunca acumula transform, porque a pose final é declarada por cena. */
  if (camera) {
    tl.fromTo(
      camera,
      { scale: fromPose.scale, z: 0 },
      { scale: toPose.scale, z: 0, duration: travel, ease: 'power2.inOut' },
      0,
    );
  }

  if (background) {
    tl.fromTo(
      background,
      { x: 0, scale: 1, opacity: 0 },
      { x: -sign * 80, scale: 1.05, opacity: 0.85, duration: travel * 1.1, ease: 'power2.out' },
      0,
    );
    tl.to(background, { x: 0, scale: 1, opacity: 0, duration: 0.4, ease: 'power2.out' });
  }

  piecesOf(from).forEach((piece) => {
    const cue = cueOf(piece.dataset.role);
    const z = STACK_Z[piece.dataset.role ?? ''] ?? 0;
    const delay = cue.i * beat + Math.max(0, z) * STACK_DELAY_SCALE;

    tl.to(
      piece,
      {
        x: -sign * travelX,
        y: cue.yOut,
        z: z - 200,
        scale: 0.85,
        rotationZ: cue.rOut * sign,
        opacity: 0,
        filter: 'blur(12px)',
        duration: travel,
        ease: 'power2.in',
      },
      delay,
    );
  });

  piecesOf(to).forEach((piece) => {
    const cue = cueOf(piece.dataset.role);
    const z = STACK_Z[piece.dataset.role ?? ''] ?? 0;
    const delay = cue.i * beat + Math.max(0, -z) * STACK_DELAY_SCALE;

    tl.fromTo(
      piece,
      { x: sign * travelX, y: cue.yIn, z: z + 200, scale: 0.85, opacity: 0, filter: 'blur(12px)' },
      {
        x: 0,
        y: 0,
        z,
        scale: 1,
        rotationZ: 0,
        opacity: 1,
        filter: 'blur(0px)',
        duration: travel,
        ease: 'power3.out',
      },
      delay,
    );
  });
}

export default { run };
