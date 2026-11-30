/** Folga (px) abaixo da qual uma diferença de rolagem não vale a pena animar/corrigir. */
const SCROLL_EPSILON_PX = 4;
/** Respiro (px, no máximo) entre a etapa e a borda do contêiner; também limitado a 5% da altura. */
const FRAGMENT_PADDING_MAX_PX = 16;
const PAGE_SCROLL_PADDING_MAX_PX = 8;
const PADDING_HEIGHT_RATIO = 0.05;
/** Fração da altura visível percorrida por uma rolagem de página. */
const PAGE_SCROLL_RATIO = 0.85;
/** Respiro (px, no máximo) deixado abaixo da fórmula ao acompanhar o crescimento do morph. */
const MORPH_BOTTOM_PADDING_MAX_PX = 8;

/** Posição que deixa a etapa no enquadramento, sem mover os demais ancestrais. */
export function fragmentScrollTop(scroller: HTMLElement, fragment: HTMLElement, resizing = false): number {
  const viewport = scroller.getBoundingClientRect();
  const rect = fragment.getBoundingClientRect();
  const scale = scroller.offsetHeight ? viewport.height / scroller.offsetHeight : 1;
  if (scale <= 0 || scroller.clientHeight <= 0) return scroller.scrollTop;
  const padding = Math.min(FRAGMENT_PADDING_MAX_PX, scroller.clientHeight * PADDING_HEIGHT_RATIO);
  let top = (rect.top - viewport.top) / scale + scroller.scrollTop - scroller.clientTop;
  let height = rect.height / scale;
  const style = getComputedStyle(fragment);
  if (style.display !== 'inline' && style.transform !== 'none') {
    // A medição usa a posição de destino, sem o deslocamento/zoom de entrada.
    const transform = new DOMMatrixReadOnly(style.transform);
    const originY = parseFloat(style.transformOrigin.split(' ')[1] ?? '0');
    top -= transform.m42 + (1 - transform.m22) * originY;
    if (transform.m22 > 0) height /= transform.m22;
  }
  const bottom = top + height;
  let destination = scroller.scrollTop;
  if (resizing) {
    // Uma linha do morph não é um novo bloco: não recentraliza nem sobe a página
    // quando encolhe. Só acompanha crescimento que realmente corta a fórmula.
    if (
      height <= scroller.clientHeight &&
      top >= destination - SCROLL_EPSILON_PX &&
      bottom > destination + scroller.clientHeight + SCROLL_EPSILON_PX
    ) {
      destination = bottom - scroller.clientHeight + Math.min(MORPH_BOTTOM_PADDING_MAX_PX, padding);
    }
  } else if (height > scroller.clientHeight - padding * 2) {
    // Etapas maiores que a tela começam pelo topo e continuam roláveis depois.
    destination = top - padding;
  } else if (top < destination + padding) {
    destination = top - padding;
  } else if (bottom > destination + scroller.clientHeight - padding) {
    destination = bottom - scroller.clientHeight + padding;
  }
  return Math.max(0, Math.min(scroller.scrollHeight - scroller.clientHeight, destination));
}

/** Termina o enquadramento antes de liberar a animação de entrada do fragmento. */
export function positionFragment(
  scroller: HTMLElement,
  fragment: HTMLElement,
  duration: number,
  signal: AbortSignal,
): Promise<boolean> {
  if (signal.aborted) return Promise.resolve(false);
  const start = scroller.scrollTop;
  const destination = fragmentScrollTop(scroller, fragment);
  if (Math.abs(destination - start) <= SCROLL_EPSILON_PX) return Promise.resolve(true);
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    scroller.scrollTop = destination;
    return Promise.resolve(true);
  }
  return new Promise((resolve) => {
    const started = performance.now();
    let frame = 0;
    const finish = (complete: boolean) => {
      cancelAnimationFrame(frame);
      signal.removeEventListener('abort', abort);
      resolve(complete);
    };
    const abort = () => finish(false);
    const animate = (now: number) => {
      const progress = Math.min(1, (now - started) / Math.max(1, duration));
      const eased = progress * progress * (3 - 2 * progress);
      scroller.scrollTop = start + (destination - start) * eased;
      if (progress < 1) frame = requestAnimationFrame(animate);
      else finish(true);
    };
    signal.addEventListener('abort', abort, { once: true });
    frame = requestAnimationFrame(animate);
  });
}

/** Rola no máximo uma página, sem ultrapassar o fim/início da etapa atual. */
export function fragmentPageScrollTop(scroller: HTMLElement, fragment: HTMLElement, direction: 1 | -1): number {
  const viewport = scroller.getBoundingClientRect();
  const rect = fragment.getBoundingClientRect();
  const scale = scroller.offsetHeight ? viewport.height / scroller.offsetHeight : 1;
  if (scale <= 0 || scroller.clientHeight <= 0) return scroller.scrollTop;
  const padding = Math.min(PAGE_SCROLL_PADDING_MAX_PX, scroller.clientHeight * PADDING_HEIGHT_RATIO);
  const remaining =
    direction > 0
      ? Math.max(0, (rect.bottom - viewport.bottom) / scale + padding)
      : Math.max(0, (viewport.top - rect.top) / scale + padding);
  const distance = Math.min(scroller.clientHeight * PAGE_SCROLL_RATIO, remaining);
  return Math.max(
    0,
    Math.min(scroller.scrollHeight - scroller.clientHeight, scroller.scrollTop + direction * distance),
  );
}
