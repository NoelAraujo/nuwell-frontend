import type { Slide } from '../types';

export interface EstadoSelecaoSlides {
  selecionados: number[];
  ancoraId: number | null;
  modoSelecao: boolean;
}

/** Calcula a seleção sem acoplar as regras de clique ao componente da mesa. */
export function selecionarSlideNaMesa(
  estado: EstadoSelecaoSlides,
  slides: readonly { slide: Pick<Slide, 'id'>; index: number }[],
  index: number,
  modifiers: { shiftKey: boolean; ctrlKey: boolean; metaKey: boolean },
): EstadoSelecaoSlides | null {
  const slideId = slides[index]?.slide.id;
  if (slideId === undefined) return null;

  const anchor = slides.findIndex(({ slide }) => slide.id === estado.ancoraId);
  if (modifiers.shiftKey && anchor >= 0) {
    const start = Math.min(anchor, index);
    const end = Math.max(anchor, index);
    return {
      selecionados: [
        ...new Set([...estado.selecionados, ...slides.slice(start, end + 1).map(({ slide }) => slide.id)]),
      ],
      ancoraId: estado.ancoraId,
      modoSelecao: true,
    };
  }

  if (modifiers.ctrlKey || modifiers.metaKey || estado.modoSelecao) {
    return {
      selecionados: estado.selecionados.includes(slideId)
        ? estado.selecionados.filter((id) => id !== slideId)
        : [...estado.selecionados, slideId],
      ancoraId: slideId,
      modoSelecao: true,
    };
  }

  return { selecionados: [], ancoraId: slideId, modoSelecao: false };
}

/** Valida o resultado do Sortable antes de pedir ao estado do editor para reordenar. */
export function destinoDaReordenacao(
  ordemInicial: readonly number[],
  slidesAtuais: readonly Pick<Slide, 'id'>[],
  slideId: number,
  indiceAlvo: number | undefined,
): number | null {
  const indiceInicial = ordemInicial.indexOf(slideId);
  if (
    indiceInicial < 0 ||
    indiceAlvo === undefined ||
    indiceInicial === indiceAlvo ||
    ordemInicial.length !== slidesAtuais.length ||
    ordemInicial.some((id, index) => slidesAtuais[index]?.id !== id)
  ) {
    return null;
  }
  return Math.min(indiceAlvo, ordemInicial.length - 1);
}
