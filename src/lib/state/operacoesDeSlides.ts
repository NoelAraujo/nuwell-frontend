// Operações PURAS sobre listas de slides (seleção em lote, ordem, seções).
// Recebem e devolvem dados: quem registra histórico, move o slide ativo e anuncia
// é o `Editor` (editor.svelte.ts).
import { desvincularCopiaTimeline } from '../blocos/timeline/ligacao.ts';
import { renumerar } from '../deck/editar.ts';
import { idsDeSala, sorteioDeSlide } from '../colaboracao/ids.ts';
import type { Slide } from '../types';

/** Maior id de slide aceito (7 dígitos, como o codec do arquivo). */
export const ID_MAXIMO_DE_SLIDE = 9999999;

/**
 * Próximo id livre para um slide novo: acima do maior em uso; se estourar o teto,
 * o menor id vago. `null` quando o deck já não comporta mais slides.
 */
export function proximoIdLivreDeSlide(slides: readonly Slide[]): number | null {
  if (slides.length >= ID_MAXIMO_DE_SLIDE) return null;
  const usados = new Set(slides.map((slide) => slide.id));
  if (idsDeSala.ativo) {
    let sorteado = sorteioDeSlide();
    while (usados.has(sorteado)) sorteado = sorteioDeSlide();
    return sorteado;
  }
  let id = Math.max(0, ...usados) + 1;
  if (id > ID_MAXIMO_DE_SLIDE) {
    id = 1;
    while (usados.has(id) && id <= ID_MAXIMO_DE_SLIDE) id++;
  }
  return id > ID_MAXIMO_DE_SLIDE ? null : id;
}

/** Slide sem blocos que herda da `base` o que é do deck (rótulos, espaçamento, formato). */
export function montarSlideEmBranco(id: number, base: Slide): Slide {
  return {
    id,
    ...(base.secao !== undefined && { secao: base.secao }),
    layout: 'stack',
    square: base.square,
    ...(base.spacing && { spacing: base.spacing }),
    category: base.category,
    number: '',
    footer: base.footer,
    ...(base.credit !== undefined && { credit: base.credit }),
    blocks: [],
    grid: { colunas: [1], linhas: [1], areas: [['.']] },
  };
}

/**
 * Cópia de cada slide pedido, inserida logo após a origem, com ids novos.
 * `null` quando não há o que copiar ou os ids acabariam.
 */
export function duplicarSlidesSelecionados(
  slides: readonly Slide[],
  ids: readonly number[],
): { slides: Slide[]; novosIds: number[] } | null {
  const wanted = new Set(ids);
  const source = slides.filter((slide) => wanted.has(slide.id));
  if (!source.length || slides.length + source.length > ID_MAXIMO_DE_SLIDE) return null;
  const used = new Set(slides.map((slide) => slide.id));
  let candidate = Math.max(0, ...used) + 1;
  const novosIds: number[] = [];
  const copies = new Map<number, Slide>();
  for (const slide of source) {
    while (used.has(candidate) && candidate <= ID_MAXIMO_DE_SLIDE) candidate++;
    if (candidate > ID_MAXIMO_DE_SLIDE) return null;
    const id = candidate++;
    used.add(id);
    novosIds.push(id);
    const copy = { ...(JSON.parse(JSON.stringify(slide)) as Slide), id, number: '' };
    copy.blocks.forEach(desvincularCopiaTimeline);
    copies.set(slide.id, copy);
  }
  const next: Slide[] = [];
  for (const slide of slides) {
    next.push(slide);
    const copy = copies.get(slide.id);
    if (copy) next.push(copy);
  }
  return { slides: renumerar(next), novosIds };
}

/** Os slides que sobram depois de tirar `ids`, renumerados. */
export function slidesSemOsSelecionados(slides: readonly Slide[], ids: ReadonlySet<number>): Slide[] {
  return renumerar(slides.filter((slide) => !ids.has(slide.id)));
}

/**
 * Anda a seleção uma posição, mantendo a ordem interna; o slide que cruza a
 * fronteira passa para a seção do vizinho. `null` quando nada se mexeu.
 */
export function moverSelecaoUmaPosicao(
  slides: readonly Slide[],
  ids: readonly number[],
  offset: -1 | 1,
): Slide[] | null {
  const wanted = new Set(ids);
  // Cópias rasas: a troca de seção não vaza para os slides originais.
  const next = slides.map((slide) => ({ ...slide }));
  let moved = false;
  if (offset < 0) {
    for (let i = 1; i < next.length; i++) {
      if (!wanted.has(next[i]!.id) || wanted.has(next[i - 1]!.id)) continue;
      const [previous, selected] = [next[i - 1]!, next[i]!];
      selected.secao = previous.secao;
      next[i - 1] = selected;
      next[i] = previous;
      moved = true;
    }
  } else {
    for (let i = next.length - 2; i >= 0; i--) {
      if (!wanted.has(next[i]!.id) || wanted.has(next[i + 1]!.id)) continue;
      const [selected, following] = [next[i]!, next[i + 1]!];
      selected.secao = following.secao;
      next[i] = following;
      next[i + 1] = selected;
      moved = true;
    }
  }
  return moved ? renumerar(next) : null;
}

/** Onde inserir slides numa seção que já não tem nenhum: antes da próxima seção existente, ou depois da anterior. */
function indiceParaSecaoVazia(
  rest: readonly Slide[],
  sectionOrder: readonly string[],
  targetOrderIndex: number,
): number {
  for (let sectionIndex = targetOrderIndex + 1; sectionIndex < sectionOrder.length; sectionIndex++) {
    const nextSectionIndex = rest.findIndex((slide) => slide.secao === sectionOrder[sectionIndex]);
    if (nextSectionIndex >= 0) return nextSectionIndex;
  }
  for (let sectionIndex = targetOrderIndex - 1; sectionIndex >= 0; sectionIndex--) {
    let previousSectionIndex = -1;
    for (let index = 0; index < rest.length; index++)
      if (rest[index]!.secao === sectionOrder[sectionIndex]) previousSectionIndex = index;
    if (previousSectionIndex >= 0) return previousSectionIndex + 1;
  }
  return rest.length;
}

/**
 * Reagrupa os slides escolhidos no fim da seção de destino, preservando a ordem
 * interna. `null` quando não há nada a mover (ou já estão todos na seção).
 */
export function moverSelecaoParaSecao(
  slides: readonly Slide[],
  ids: readonly number[],
  section: string,
): Slide[] | null {
  const wanted = new Set(ids);
  const moving = slides.filter((slide) => wanted.has(slide.id));
  if (!moving.length || moving.every((slide) => slide.secao === section)) return null;
  const sectionOrder: string[] = [];
  for (const slide of slides)
    if (slide.secao !== undefined && !sectionOrder.includes(slide.secao)) sectionOrder.push(slide.secao);
  const targetOrderIndex = sectionOrder.indexOf(section);
  const rest = slides.filter((slide) => !wanted.has(slide.id));
  const moved = moving.map((slide) => ({ ...slide, secao: section }));
  let lastInSection = -1;
  for (let index = 0; index < rest.length; index++) if (rest[index]!.secao === section) lastInSection = index;
  let insertionIndex = lastInSection + 1;
  if (lastInSection < 0 && targetOrderIndex >= 0)
    insertionIndex = indiceParaSecaoVazia(rest, sectionOrder, targetOrderIndex);
  rest.splice(insertionIndex, 0, ...moved);
  return renumerar(rest);
}
