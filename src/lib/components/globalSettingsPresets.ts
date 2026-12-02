/**
 * Perfis de aula em um clique para a seção de apresentação das configurações
 * globais: cada perfil aplica um conjunto coerente de preferências já existentes,
 * sem gravar um "preset ativo" próprio (o usuário continua livre para ajustar).
 */
import { editor } from '../state/editor.svelte';
import { pdfPreferencias } from '../state/pdfPreferencias.svelte';
import { presentationProportion } from '../state/presentationProportion.svelte';
import { presentationNavigation } from '../presentation/presentationNavigation.svelte';
import { presentationMotion } from '../slides/presentationMotion.svelte';
import { contentScale } from '../zoom/contentScale.svelte';

export const AULA_PRESET_IDS = ['step-by-step', 'clean-talk', 'print'] as const;
export type AulaPresetId = (typeof AULA_PRESET_IDS)[number];

export interface AulaPresetDefinition {
  id: AulaPresetId;
  labelKey: string;
  helpKey: string;
}

export const AULA_PRESETS: readonly AulaPresetDefinition[] = [
  { id: 'step-by-step', labelKey: 'settings.presetStepByStep', helpKey: 'settings.presetStepByStepHelp' },
  { id: 'clean-talk', labelKey: 'settings.presetCleanTalk', helpKey: 'settings.presetCleanTalkHelp' },
  { id: 'print', labelKey: 'settings.presetPrint', helpKey: 'settings.presetPrintHelp' },
];

/** Aplica o perfil; cada escrita passa pelas mesmas stores das configurações individuais. */
export function aplicarPresetDeAula(id: AulaPresetId): void {
  switch (id) {
    case 'step-by-step':
      presentationMotion.updateAnimation('mode', 'reveal');
      presentationMotion.updateAnimation('equationMorph', true);
      editor.timerEnabled = true;
      presentationNavigation.setScrollBeforeAdvance(true);
      break;
    case 'clean-talk':
      presentationMotion.updateAnimation('mode', 'static');
      presentationMotion.setTransition('fade');
      editor.showSlideLabels = false;
      presentationProportion.setMode('tela');
      break;
    case 'print':
      presentationMotion.updateAnimation('mode', 'static');
      presentationNavigation.setScrollBeforeAdvance(false);
      if (contentScale.alturaAcompanha) contentScale.toggleAltura();
      pdfPreferencias.setNormalizarZoom(true);
      break;
  }
}
