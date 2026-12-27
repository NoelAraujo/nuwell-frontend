import { aplicarPresetDeAula, type AulaPresetId } from '../../components/globalSettingsPresets';
import { editor } from '../../state/editor.svelte';

export const preferencias: Record<string, (valor: any) => void> = {
  // Número, ou ['relativo', passo] em "aumente"/"diminua".
  'editor.zoom': (valor: number | [string, number]) =>
    (editor.zoom = Math.max(60, Math.min(100, Array.isArray(valor) ? editor.zoom + valor[1] : valor))),
  'editor.perfil_de_aula': (valor: AulaPresetId) => aplicarPresetDeAula(valor),
};
