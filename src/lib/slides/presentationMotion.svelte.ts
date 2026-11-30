/** Port adaptado das preferências de transição e revelação do nuwell-frontend. */

import { armazenamentoLocal } from '../windows/armazenamento';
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

const TRANSITION_KEY = 'nuwellSlidesTransition';
const TRANSITION_SPEED_KEY = 'nuwellSlidesTransitionSpeed';
const ANIMATION_KEY = 'nuwellSlideAnimations';
const DEFAULT_TRANSITION: SlideTransition = 'fade';
const preferencias = armazenamentoLocal();

function loadTransition(): SlideTransition {
  try {
    const raw = preferencias.ler(TRANSITION_KEY);
    return TRANSITIONS.some((option) => option.id === raw) ? (raw as SlideTransition) : DEFAULT_TRANSITION;
  } catch {
    return DEFAULT_TRANSITION;
  }
}

function loadSpeed(key: string): number {
  try {
    const raw = preferencias.ler(key);
    return raw === null || raw === undefined ? 1 : clampMotionSpeed(JSON.parse(raw));
  } catch {
    return 1;
  }
}

function loadAnimationSettings(): SlideAnimationSettings {
  try {
    const raw = preferencias.ler(ANIMATION_KEY);
    return raw ? normalizeAnimationSettings(JSON.parse(raw)) : DEFAULT_ANIMATION_SETTINGS;
  } catch {
    return DEFAULT_ANIMATION_SETTINGS;
  }
}

class PresentationMotion {
  transition = $state<SlideTransition>(loadTransition());
  transitionSpeed = $state(loadSpeed(TRANSITION_SPEED_KEY));
  animation = $state<SlideAnimationSettings>(loadAnimationSettings());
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
    preferencias.gravar(TRANSITION_KEY, value);
    this.#notifyGlobal('transition');
  }

  setTransitionSpeed(value: number) {
    this.transitionSpeed = clampMotionSpeed(value);
    preferencias.gravar(TRANSITION_SPEED_KEY, JSON.stringify(this.transitionSpeed));
    this.#notifyGlobal('transition');
  }

  updateAnimation<K extends keyof SlideAnimationSettings>(key: K, value: SlideAnimationSettings[K]) {
    this.animation = normalizeAnimationSettings({ ...this.animation, [key]: value });
    preferencias.gravar(ANIMATION_KEY, JSON.stringify(this.animation));
    this.#notifyGlobal('animation');
  }

  updateGranularity<K extends keyof FragmentGranularity>(key: K, value: FragmentGranularity[K]) {
    this.updateAnimation('granularity', { ...this.animation.granularity, [key]: value });
  }
}

export const presentationMotion = new PresentationMotion();
