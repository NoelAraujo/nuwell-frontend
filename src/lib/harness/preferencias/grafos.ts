import { uiGrafos } from '../../block-studio/grafos/ui.svelte';
import type { AlgoritmoGrafo } from '../../grafos/tipos';

export const preferencias: Record<string, (valor: any) => void> = {
  'editor.grafos_comparar': (valor: boolean) => {
    uiGrafos.compararAberto = valor;
  },
  'editor.grafos_algoritmo_comparar': (valor: AlgoritmoGrafo) => {
    uiGrafos.algoritmoComparar = valor;
    uiGrafos.compararAberto = true;
  },
};
