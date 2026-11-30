import Swiper from 'swiper';
import { EffectCube, EffectFlip } from 'swiper/modules';
import type { Swiper as SwiperInstance } from 'swiper';

export type SwiperDeckPreset = 'cube' | 'flip';

/** Svelte-compatible port of the original frontend's three-face Swiper deck. */
export function createSwiperDeck(options: {
  root: HTMLElement;
  viewport: HTMLElement;
  outgoingFace: HTMLElement;
  liveFace: HTMLElement;
  returningFace: HTMLElement;
  preset: SwiperDeckPreset;
  duration: () => number;
}) {
  const { root, viewport, outgoingFace, liveFace, returningFace, preset, duration } = options;
  let swiper: SwiperInstance | null = null;
  let finishPending: (() => void) | null = null;
  let disposed = false;

  function mount() {
    if (disposed) throw new Error('O deck de slides já foi desmontado.');
    if (swiper && !swiper.destroyed) return swiper;
    root.querySelectorAll('.swiper-cube-shadow').forEach((node) => node.remove());
    swiper = new Swiper(root, {
      modules: [EffectCube, EffectFlip],
      ...(preset === 'cube'
        ? {
            effect: 'cube' as const,
            cubeEffect: { shadow: true, shadowOffset: 24, shadowScale: 0.92, slideShadows: false },
          }
        : { effect: 'flip' as const, flipEffect: { slideShadows: false, limitRotation: true } }),
      initialSlide: 1,
      speed: duration(),
      allowTouchMove: false,
      keyboard: false,
      navigation: false,
      pagination: false,
      loop: false,
      watchSlidesProgress: true,
      // As três faces são fixas. Observar a montagem da cópia dispara updates
      // concorrentes com a rotação; o ResizeObserver já acompanha o viewport.
      observer: false,
      observeParents: false,
      resizeObserver: true,
    });
    return swiper;
  }

  async function animate(direction: 'forward' | 'backward', clone: HTMLElement, onCloneMounted?: () => void) {
    const deck = mount();
    const cloneFace = direction === 'backward' ? returningFace : outgoingFace;
    clone.removeAttribute('id');
    clone.removeAttribute('data-math-interaction-root');
    clone.setAttribute('aria-hidden', 'true');
    cloneFace.replaceChildren(clone);
    viewport.dataset.flowBody = 'true';
    const faceIndex = direction === 'backward' ? 2 : 0;

    // First show the frozen old slide without motion, then turn toward the live face.
    deck.slideTo(faceIndex, 0);
    void root.offsetWidth;
    // A face já tem a geometria final antes de restaurar scrollLeft/scrollTop.
    onCloneMounted?.();
    const travel = duration();
    await new Promise<void>((resolve) => {
      let finished = false;
      const finish = () => {
        if (finished) return;
        finished = true;
        window.clearTimeout(timer);
        deck.off('slideChangeTransitionEnd', finish);
        finishPending = null;
        resolve();
      };
      finishPending = finish;
      const timer = window.setTimeout(finish, travel + 300);
      deck.on('slideChangeTransitionEnd', finish);
      deck.slideTo(1, travel);
    });
    cloneFace.replaceChildren();
    outgoingFace.replaceChildren();
    returningFace.replaceChildren();
    viewport.removeAttribute('data-flow-body');
    liveFace.querySelectorAll<HTMLElement>('[data-block]').forEach((block) => {
      block.dispatchEvent(new Event('contentgeometrychange'));
    });
  }

  function destroy() {
    if (disposed) return;
    disposed = true;
    finishPending?.();
    outgoingFace.replaceChildren();
    returningFace.replaceChildren();
    viewport.removeAttribute('data-flow-body');
    const active = swiper;
    swiper = null;
    if (active && !active.destroyed) active.destroy(true, true);
    root.querySelectorAll('.swiper-cube-shadow').forEach((node) => node.remove());
    // Swiper's cleanup leaves the live Svelte face in place and visible.
    liveFace.removeAttribute('aria-hidden');
  }

  return { mount, animate, destroy };
}
