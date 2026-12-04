/** Preferências de transição e revelação da apresentação atual (salvas em `deck.ndjson` → `cfg`). */

import {
  clampMotionSpeed,
  DEFAULT_ANIMATION_SETTINGS,
  normalizeAnimationSettings,
  TRANSITIONS,
  type SlideTransition,
  type SlideAnimationSettings,
  type FragmentGranularity,
} from './presentationMotionConfig';

export {
  clampMotionSpeed,
  DEFAULT_ANIMATION_SETTINGS,
  normalizeAnimationSettings,
  normalizeSlideMotionOverride,
  normalizeSlideTransitionOverride,
  resolveSlideAnimation,
  resolveSlideTransition,
  TRANSITIONS,
} from './presentationMotionConfig';
export type {
  SlideTransition,
  SlideTransitionOverride,
  SlideMotionOverride,
  PresentationMode,
  TextGranularity,
  ListGranularity,
  BlockGranularity,
  TableGranularity,
  CodeGranularity,
  AppearStyle,
  SpotlightStyle,
  EquationMorphStyle,
  FragmentGranularity,
  SlideAnimationSettings,
} from './presentationMotionConfig';

const DEFAULT_TRANSITION: SlideTransition = 'fade';

class PresentationMotion {
  transition = $state<SlideTransition>(DEFAULT_TRANSITION);
  transitionSpeed = $state(1);
  animation = $state<SlideAnimationSettings>(DEFAULT_ANIMATION_SETTINGS);
  #globalListeners = new Set<(kind: 'transition' | 'animation') => void>();

  onGlobalChange(listener: (kind: 'transition' | 'animation') => void): () => void {
    this.#globalListeners.add(listener);
    return () => {
      this.#globalListeners.delete(listener);
    };
  }

  #notifyGlobal(kind: 'transition' | 'animation') {
    for (const listener of this.#globalListeners) listener(kind);
  }

  setTransition(value: SlideTransition) {
    this.transition = value;
    this.#notifyGlobal('transition');
  }

  setTransitionSpeed(value: number) {
    this.transitionSpeed = clampMotionSpeed(value);
    this.#notifyGlobal('transition');
  }

  updateAnimation<K extends keyof SlideAnimationSettings>(key: K, value: SlideAnimationSettings[K]) {
    this.animation = normalizeAnimationSettings({ ...this.animation, [key]: value });
    this.#notifyGlobal('animation');
  }

  updateGranularity<K extends keyof FragmentGranularity>(key: K, value: FragmentGranularity[K]) {
    this.updateAnimation('granularity', { ...this.animation.granularity, [key]: value });
  }

  aplicarDoDeck(opcoes?: {
    transicao?: SlideTransition;
    velocidadeTransicao?: number;
    animacao?: SlideAnimationSettings;
  }) {
    this.transition =
      opcoes?.transicao && TRANSITIONS.some((t) => t.id === opcoes.transicao) ? opcoes.transicao : DEFAULT_TRANSITION;
    this.transitionSpeed = opcoes?.velocidadeTransicao !== undefined ? clampMotionSpeed(opcoes.velocidadeTransicao) : 1;
    this.animation = opcoes?.animacao ? normalizeAnimationSettings(opcoes.animacao) : DEFAULT_ANIMATION_SETTINGS;
  }
}

export const presentationMotion = new PresentationMotion();
