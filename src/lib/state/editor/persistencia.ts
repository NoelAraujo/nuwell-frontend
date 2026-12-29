import type { Slide } from '../../types';
import { slugDoTitulo } from '../../deck/projetos';
import { editorViewPreferences } from '../editorViewPreferences';

/**
 * Onde a sessão anterior parou, quando o deck que abre é o mesmo projeto: o slide
 * volta por id (reordenações não enganam) e o índice salvo é a reserva. Projeto
 * diferente (outro slug de título) começa do primeiro slide, como sempre.
 */
export function indiceDoUltimoSlide(
  deck: { titulo: string; slides: Slide[] },
  ultimo = editorViewPreferences.ler().ultimoSlide,
): number {
  if (!ultimo || ultimo.projeto !== slugDoTitulo(deck.titulo)) return 0;
  const porId = deck.slides.findIndex((slide) => slide.id === ultimo.slideId);
  if (porId >= 0) return porId;
  return Math.max(0, Math.min(ultimo.indice, deck.slides.length - 1));
}

/** Reusa referências que não mudaram ao aplicar uma atualização remota do deck. */
export function reutilizarSlidesSemAlteracao(atuais: Slide[], recebidos: Slide[]): Slide[] {
  const porId = new Map(atuais.map((slide) => [slide.id, slide]));
  return recebidos.map((novoSlide) => {
    const slideAtual = porId.get(novoSlide.id);
    if (!slideAtual) return novoSlide;
    if (JSON.stringify(slideAtual) === JSON.stringify(novoSlide)) return slideAtual;
    novoSlide.blocks = novoSlide.blocks.map((novoBloco) => {
      const blocoAtual = slideAtual.blocks.find((bloco) => bloco.id === novoBloco.id);
      return blocoAtual && JSON.stringify(blocoAtual) === JSON.stringify(novoBloco) ? blocoAtual : novoBloco;
    });
    return novoSlide;
  });
}
