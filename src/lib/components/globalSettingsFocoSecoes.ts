/**
 * Primeiro controle que recebe foco em cada seção do diálogo de configurações
 * gerais. Mapa puro de seção para seletor CSS; sem estado reativo.
 */

import type { Section } from './globalSettingsData';

export const FIRST_CONTROL_SELECTOR: Record<Section, string> = {
  presentation: '#global-deck-metadata',
  motion: '#global-transition select',
  timer: '#global-timer-enabled',
  live: '#global-live-session-pause',
  appearance: '#global-theme-light',
  advanced: '#global-pdf-normalize',
};
