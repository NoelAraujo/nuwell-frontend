import { dimensaoEmPixels } from '../../presentation/slideDimensions';
import { autossave } from '../../projetos/autossave.svelte';
import { editor } from '../../state/editor.svelte';

export const preferencias: Record<string, (valor: any) => void> = {
  'editor.unidade_das_dimensoes': (valor) => {
    editor.slideUnit = valor === 'cm' ? 'cm' : 'px';
  },
  // O mesmo que o botão "Usar minha tela".
  'editor.usar_minha_tela': (valor) => {
    if (!valor) return;
    const { width, height } =
      document.fullscreenElement === document.documentElement
        ? { width: window.innerWidth, height: window.innerHeight }
        : window.screen;
    if (!(width > 0 && height > 0)) return;
    editor.slideWidthPx = dimensaoEmPixels(width, 'px');
    editor.slideHeightPx = dimensaoEmPixels(height, 'px');
    autossave.salvarPreferenciasDoDeck();
  },
};
