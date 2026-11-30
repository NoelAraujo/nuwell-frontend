/**
 * Consultas e ajustes de rolagem sobre o DOM do slide em apresentação. Nenhuma
 * função guarda estado: recebem os elementos e devolvem/alteram só eles.
 */

/** Folga (px) para ignorar diferenças de arredondamento ao medir excesso de conteúdo. */
const OVERFLOW_TOLERANCE_PX = 4;
/** Folga (px) ao decidir se um fragmento está cortado pelo contêiner. */
const CLIP_TOLERANCE_PX = 2;
/** Margem (px) deixada ao trazer um fragmento para dentro na horizontal. */
const HORIZONTAL_REVEAL_MARGIN_PX = 16;

const SCROLLABLE_OVERFLOW = /(auto|scroll|overlay)/;

/** Ancestrais de `element` (até `outer`) que realmente rolam; `outer` entra se tiver excesso vertical. */
export function scrollableAncestors(element: HTMLElement, outer: HTMLElement): HTMLElement[] {
  const candidates: HTMLElement[] = [];
  for (let node = element.parentElement; node; node = node.parentElement) {
    const style = getComputedStyle(node);
    const vertical =
      SCROLLABLE_OVERFLOW.test(style.overflowY) && node.scrollHeight > node.clientHeight + OVERFLOW_TOLERANCE_PX;
    const horizontal =
      SCROLLABLE_OVERFLOW.test(style.overflowX) && node.scrollWidth > node.clientWidth + OVERFLOW_TOLERANCE_PX;
    if ((vertical || horizontal) && !candidates.includes(node)) candidates.push(node);
    if (node === outer) break;
  }
  if (!candidates.includes(outer) && outer.scrollHeight > outer.clientHeight + OVERFLOW_TOLERANCE_PX)
    candidates.push(outer);
  return candidates;
}

/** Contêineres que cortam o fragmento na vertical; cai para `outer` se nenhum corta. */
export function fragmentScrollers(fragment: HTMLElement, outer: HTMLElement): HTMLElement[] {
  const clipped: HTMLElement[] = [];
  for (const candidate of scrollableAncestors(fragment, outer)) {
    const rect = fragment.getBoundingClientRect();
    const box = candidate.getBoundingClientRect();
    if (rect.top < box.top - CLIP_TOLERANCE_PX || rect.bottom > box.bottom + CLIP_TOLERANCE_PX) clipped.push(candidate);
  }
  return clipped.length ? clipped : [outer];
}

/** Primeiro contêiner que corta o fragmento na horizontal e tem para onde rolar. */
export function fragmentHorizontalScroller(fragment: HTMLElement, outer: HTMLElement): HTMLElement | null {
  for (const candidate of scrollableAncestors(fragment, outer)) {
    const rect = fragment.getBoundingClientRect();
    const box = candidate.getBoundingClientRect();
    if (
      candidate.scrollWidth > candidate.clientWidth + OVERFLOW_TOLERANCE_PX &&
      (rect.left < box.left - CLIP_TOLERANCE_PX || rect.right > box.right + CLIP_TOLERANCE_PX)
    )
      return candidate;
  }
  return null;
}

/** Fragmento cuja faixa de etapas (`data-fragment-index` + `data-fragment-step-count`) contém `targetStep`. */
export function fragmentForStep(scroller: HTMLElement, targetStep: number): HTMLElement | null {
  return (
    Array.from(scroller.querySelectorAll<HTMLElement>('[data-fragment-index]')).find((element) => {
      const start = Number(element.dataset.fragmentIndex);
      const count = Number(element.dataset.fragmentStepCount ?? 1);
      return targetStep >= start && targetStep < start + count;
    }) ?? null
  );
}

/** Devolve ao topo/esquerda tudo que estiver rolado dentro de `scroller` (inclusive ele). */
export function resetScrollTree(scroller: HTMLElement) {
  for (const element of [scroller, ...scroller.querySelectorAll<HTMLElement>('*')]) {
    if (element.scrollTop || element.scrollLeft) element.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }
}

/** Rola `element` até o fim vertical, sem animação. */
export function scrollToBottomInstant(element: HTMLElement) {
  element.scrollTo({ top: element.scrollHeight - element.clientHeight, behavior: 'instant' });
}

/**
 * Captura a rolagem do original e devolve a função que a aplica na cópia.
 * `cloneNode` não copia a rolagem; aplique só depois de montar a cópia, quando
 * suas dimensões permitem os deslocamentos.
 */
export function preserveCloneScroll(source: HTMLElement, clone: HTMLElement): () => void {
  const originals = [source, ...source.querySelectorAll<HTMLElement>('*')];
  const copies = [clone, ...clone.querySelectorAll<HTMLElement>('*')];
  const positions = originals.flatMap((element, index) =>
    element.scrollTop || element.scrollLeft
      ? [{ element: copies[index], top: element.scrollTop, left: element.scrollLeft }]
      : [],
  );
  return () => {
    for (const { element, top, left } of positions) element?.scrollTo({ top, left, behavior: 'instant' });
  };
}

/** Novo `scrollLeft` que traz o fragmento para dentro de `scroller`, ou o atual se já está visível. */
export function horizontalRevealScrollLeft(scroller: HTMLElement, fragment: HTMLElement): number {
  const bounds = scroller.getBoundingClientRect();
  const rect = fragment.getBoundingClientRect();
  const scale = scroller.offsetWidth ? bounds.width / scroller.offsetWidth : 1;
  const delta =
    rect.left < bounds.left
      ? (rect.left - bounds.left - HORIZONTAL_REVEAL_MARGIN_PX) / scale
      : rect.right > bounds.right
        ? (rect.right - bounds.right + HORIZONTAL_REVEAL_MARGIN_PX) / scale
        : 0;
  return Math.max(0, Math.min(scroller.scrollWidth - scroller.clientWidth, scroller.scrollLeft + delta));
}
