/** Limite de rolagem do conteúdo desenhado, sem contar espaço de etapas ocultas. */
export function visibleSlideScrollLimit(scroller: HTMLElement): number {
  const slide = scroller.closest<HTMLElement>('.deck-slide');
  // O texto futuro pode aparecer desfocado, mas ainda não é uma etapa de leitura.
  const hidesFuture = slide?.dataset.presentationMode === 'reveal' || slide?.dataset.presentationMode === 'spotlight';
  const excluded = '.visually-hidden,.katex-mathml,.morph-hidden,.morph-ghost,[hidden]';
  const visibility = new Map<Element, boolean>();
  const isVisible = (element: Element): boolean => {
    if (element === scroller) return true;
    const cached = visibility.get(element);
    if (cached !== undefined) return cached;
    const style = getComputedStyle(element);
    const visible =
      !element.matches(excluded) &&
      !(hidesFuture && element.getAttribute('data-fragment-state') === 'future') &&
      style.display !== 'none' &&
      style.visibility !== 'hidden' &&
      style.visibility !== 'collapse' &&
      Number(style.opacity) !== 0 &&
      (!element.parentElement || isVisible(element.parentElement));
    visibility.set(element, visible);
    return visible;
  };

  const viewport = scroller.getBoundingClientRect();
  const scale = scroller.offsetHeight > 0 ? viewport.height / scroller.offsetHeight : 1;
  if (scale <= 0 || scroller.clientHeight <= 0) return 0;
  let bottom = 0;
  const include = (rect: DOMRect) => {
    if (rect.width <= 0 || rect.height <= 0 || rect.right <= viewport.left || rect.left >= viewport.right) return;
    bottom = Math.max(bottom, (rect.bottom - viewport.top) / scale + scroller.scrollTop - scroller.clientTop);
  };

  // Medir caixas de texto evita contar a altura reservada de seções e linhas da grade.
  const walker = document.createTreeWalker(scroller, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  let node: Node | null;
  while ((node = walker.nextNode())) {
    if (!node.textContent?.trim() || !node.parentElement || !isVisible(node.parentElement)) continue;
    range.selectNodeContents(node);
    for (const rect of range.getClientRects()) include(rect);
  }
  for (const element of scroller.querySelectorAll('img,svg,canvas,video,iframe,hr')) {
    if (isVisible(element)) include(element.getBoundingClientRect());
  }

  const overflow = bottom - scroller.clientHeight;
  return overflow > 4 ? Math.min(scroller.scrollHeight - scroller.clientHeight, overflow + 8) : 0;
}
