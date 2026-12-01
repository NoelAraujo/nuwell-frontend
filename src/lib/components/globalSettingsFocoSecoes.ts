/**
 * Primeiro controle que recebe foco em cada seção do diálogo de configurações
 * gerais. Mapa puro de seção para seletor CSS; sem estado reativo.
 */

import type { Section } from './globalSettingsData';

export const FIRST_CONTROL_SELECTOR: Record<Section, string> = {
  project: '#project-title',
  dimensions: '#global-slide-format',
  transition: '#global-transition select',
  animation: '#global-animation select',
  timer: '#global-timer-enabled',
  live: '#global-live-session-pause',
  workspace: '#zoom',
  accent: '#global-accent .settings-choice',
  about: '#global-about-changelog',
};
