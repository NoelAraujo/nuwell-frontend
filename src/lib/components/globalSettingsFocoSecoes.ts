/**
 * Primeiro controle que recebe foco em cada seção do diálogo de configurações
 * gerais. Mapa puro de seção para seletor CSS; sem estado reativo.
 */

import type { Section } from './globalSettingsData';

export const FIRST_CONTROL_SELECTOR: Record<Section, string> = {
  dimensions: '#global-deck-metadata',
  blocks: '#global-block-radius',
  labels: '#global-slide-counter',
  projection: '#presentation-proportion',
  surround: '#presentation-surround-intensity',
  transition: '#global-transition select',
  animation: '#global-animation-options select, #global-animation-options button',
  timer: '#global-timer-enabled',
  live: '#global-live-session-pause',
  theme: '#global-theme-light',
  workspace: '#zoom',
  advanced: '#global-pdf-normalize',
};
