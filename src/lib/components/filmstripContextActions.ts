import type { Slide } from '../types';
import { editor } from '../state/editor.svelte';

export interface ControladorAcoesDeContexto {
  api: typeof editor;
  obterSelecionados: () => readonly number[];
  definirSelecionados: (ids: number[]) => void;
  fecharMenu: () => void;
  inserirSlideEmBranco: (index: number) => void;
  inserirSlideNovo: (index: number) => void;
  duplicarSlides: (ids: number[]) => void;
  selecionarSlide: (index: number) => void;
  abrirNotas: () => void;
  focarSlideAtivo: () => void;
}

export function todosComSinal(
  ids: readonly (number | undefined)[],
  slides: readonly Slide[],
  sinal: 'hidden' | 'marked' | 'subslide',
): boolean {
  return ids.every((id) => slides.find((slide) => slide.id === id)?.[sinal]);
}

/** Executa as ações do menu da mesa sem misturar o dispatcher com o componente visual. */
export function criarControladorAcoesDeContexto(deps: ControladorAcoesDeContexto) {
  return (action: string, index: number, targetSection?: string) => {
    const slides = editor.slides;
    const slide = slides[index];
    const selected = deps.obterSelecionados();
    const ids = selected.includes(slide?.id ?? -1) ? [...selected] : slide ? [slide.id] : [];
    deps.fecharMenu();
    const indexes = ids.map((id) => slides.findIndex((item) => item.id === id));

    if (action === 'insert-before') deps.inserirSlideEmBranco(Math.min(...indexes));
    else if (action === 'insert-after') deps.inserirSlideEmBranco(Math.max(...indexes) + 1);
    else if (action === 'new-slide-before') deps.inserirSlideNovo(Math.min(...indexes));
    else if (action === 'new-slide-after') deps.inserirSlideNovo(Math.max(...indexes) + 1);
    else if (action === 'duplicate') deps.duplicarSlides(ids);
    else if (action === 'delete') {
      if (deps.api.removeSlides(ids)) deps.definirSelecionados([]);
    } else if (action === 'back' || action === 'forward') {
      deps.api.moveSlidesBy(ids, action === 'back' ? -1 : 1);
    } else if (action === 'section' && targetSection) deps.api.moveSlidesToSection(ids, targetSection);
    else if (action === 'hidden') deps.api.setSlidesHidden(ids, !todosComSinal(ids, slides, 'hidden'));
    else if (action === 'marked') deps.api.setSlidesMarked(ids, !todosComSinal(ids, slides, 'marked'));
    else if (action === 'subslide') deps.api.setSlidesSubslide(ids, !todosComSinal(ids, slides, 'subslide'));
    else if (action === 'notes' && slide) {
      deps.selecionarSlide(index);
      deps.abrirNotas();
    }

    if (action !== 'notes' && editor.slides.length) deps.focarSlideAtivo();
  };
}
