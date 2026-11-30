/* =======================================================================
   Preset — morph
   O preset mais "editorial" de todos: papéis que existem nos DOIS slides
   não saem da tela — o conteúdo troca no mesmo lugar (crossfade curto +
   micro-deslocamento + blur leve). Papéis exclusivos deslizam normalmente.

   Para uma prova passo-a-passo, é o que preserva a continuidade: a
   fórmula "permanece" e evolui, em vez de a tela inteira trocar. Vale
   comparar com o editorial, que troca a página inteira.
   ======================================================================= */

import { DEFAULT_TIMING } from '../config.ts';
import type { FlowTimeline, PresetContext } from '../preset-types.ts';
import { tweenBackgroundToNeutral, tweenCameraToNeutral } from '../motion.ts';

function rolesOf(scene: HTMLElement): Set<string | undefined> {
  const set = new Set<string | undefined>();
  scene.querySelectorAll<HTMLElement>('.piece').forEach((p) => set.add(p.dataset.role));
  return set;
}

export function run(
  tl: FlowTimeline,
  {
    from,
    to,
    sign,
    travelX,
    timing: t,
    cueOf,
    piecesOf,
    camera,
    background,
  }: Pick<
    PresetContext,
    'from' | 'to' | 'sign' | 'travelX' | 'timing' | 'cueOf' | 'piecesOf' | 'camera' | 'background'
  >,
): void {
  const { beat, travel } = { ...DEFAULT_TIMING, ...t };
  const morph = travel * 0.45;
  const slide = travel;

  tweenCameraToNeutral(tl, camera, travel);
  tweenBackgroundToNeutral(tl, background, travel);

  const fromRoles = rolesOf(from);
  const toRoles = rolesOf(to);

  /* Saída: papel coincidente some no lugar; exclusivo desliza para fora. */
  piecesOf(from).forEach((piece) => {
    const role = piece.dataset.role;
    const cue = cueOf(role);

    if (toRoles.has(role)) {
      tl.to(
        piece,
        {
          opacity: 0,
          scale: 0.985,
          filter: 'blur(6px)',
          duration: morph,
          ease: 'power1.in',
        },
        cue.i * beat * 0.5,
      );
    } else {
      tl.to(
        piece,
        {
          x: -sign * travelX,
          y: cue.yOut,
          rotationZ: cue.rOut * sign,
          opacity: 0,
          filter: 'blur(10px)',
          duration: slide,
          ease: 'power2.in',
        },
        cue.i * beat,
      );
    }
  });

  /* Entrada: papel coincidente entra no MESMO lugar logo após o fade do
     antigo; exclusivo desliza para dentro. */
  piecesOf(to).forEach((piece) => {
    const role = piece.dataset.role;
    const cue = cueOf(role);

    if (fromRoles.has(role)) {
      tl.fromTo(
        piece,
        { x: 0, y: 0, scale: 1.015, opacity: 0, filter: 'blur(6px)' },
        {
          x: 0,
          y: 0,
          scale: 1,
          opacity: 1,
          filter: 'blur(0px)',
          duration: morph,
          ease: 'power2.out',
        },
        cue.i * beat * 0.5 + morph * 0.55,
      );
    } else {
      tl.fromTo(
        piece,
        { x: sign * travelX, y: cue.yIn, opacity: 0, filter: 'blur(10px)' },
        {
          x: 0,
          y: 0,
          opacity: 1,
          filter: 'blur(0px)',
          duration: slide,
          ease: 'power2.out',
        },
        cue.i * beat,
      );
    }
  });
}

export default { run };
