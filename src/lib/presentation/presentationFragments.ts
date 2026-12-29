import { moverHorizontal, moverVertical, type MapaNavegacao2D } from './navegacao2d';
import { neighbourVisibleIndex } from './presentationFlow';
import { collectSlideFragments } from '../slides/slideFragments';
import { fragmentStepCount, scheduleFragments } from '../slides/fragmentSchedule';
import { resolveSlideAnimation } from '../slides/presentationMotion.svelte';
import type { SlideAnimationSettings } from '../slides/presentationMotionConfig';
import type { Slide } from '../types';

/** Número de passos de revelação que a navegação oferece para um slide. */
export function countSlideFragmentSteps(
  slide: Slide | undefined,
  animationPreference: SlideAnimationSettings,
): number {
  if (!slide) return 0;
  const animation = resolveSlideAnimation(slide, animationPreference).animation;
  const morph = animation.equationMorph && animation.mode !== 'static';
  return fragmentStepCount(scheduleFragments(collectSlideFragments(slide, animation.granularity, morph)));
}

interface EstadoNavegacao {
  step: number;
  stepCount: number;
  estatico: boolean;
  mapa2d: MapaNavegacao2D;
  visiblePosition: number;
  visibleIndexes: number[];
  slideIndex: number;
}

/** Esgota os fragmentos antes de mudar de slide, inclusive no mapa de subslides. */
export function destinoApresentacao(delta: -1 | 1, eixo: 'linear' | 'horizontal' | 'vertical', estado: EstadoNavegacao) {
  const { step, stepCount, estatico, mapa2d, visiblePosition, visibleIndexes, slideIndex } = estado;
  if (!estatico && (delta === 1 ? step < stepCount - 1 : step > 0))
    return { tipo: 'fragmento', indice: step + delta } as const;

  const mover = eixo === 'horizontal' ? moverHorizontal : moverVertical;
  const indice = eixo === 'linear'
    ? neighbourVisibleIndex(visibleIndexes, slideIndex, delta)
    : visibleIndexes[mover(mapa2d, Math.max(0, visiblePosition), delta)];
  if (indice === undefined || (eixo !== 'linear' && indice === slideIndex)) return null;
  return { tipo: 'slide', indice } as const;
}
