/** Cálculos puros da apresentação: navegação entre slides visíveis, auto-avanço e cor do cronômetro. */

/** Fração restante do tempo abaixo da qual o anel do cronômetro avisa (cor de alerta). */
const TIMER_WARNING_PROGRESS = 0.25;

/** Índice (em `slides`) do vizinho visível de `currentIndex`; `offset` é +1 (próximo) ou -1 (anterior). */
export function neighbourVisibleIndex(
  visibleIndexes: readonly number[],
  currentIndex: number,
  offset: 1 | -1,
): number | undefined {
  return visibleIndexes[visibleIndexes.indexOf(currentIndex) + offset];
}

/**
 * Slide em que a apresentação começa: o pedido (limitado ao deck) ou, se estiver
 * oculto, o próximo visível a partir dele (ou o último visível).
 */
export function resolveStartSlideIndex(
  requestedIndex: number,
  slides: readonly { hidden?: boolean }[],
  visibleIndexes: readonly number[],
): number {
  const boundedIndex = Math.max(0, Math.min(requestedIndex, slides.length - 1));
  return slides[boundedIndex]?.hidden
    ? (visibleIndexes.find((index) => index >= boundedIndex) ?? visibleIndexes.at(-1)!)
    : boundedIndex;
}

/** Fração (0–1) do tempo que resta; 0 quando não há tempo total. */
export function timerProgress(secondsLeft: number, totalSeconds: number): number {
  return totalSeconds > 0 ? Math.max(0, Math.min(1, secondsLeft / totalSeconds)) : 0;
}

export function timerRingColor(finished: boolean, progress: number): string {
  if (finished) return 'var(--danger)';
  return progress <= TIMER_WARNING_PROGRESS ? 'var(--warning)' : 'var(--accent)';
}

/** Tempo por slide: o que resta do cronômetro dividido pelos slides que faltam (0 = sem auto-avanço). */
export function autoAdvancePeriodMs(millisecondsRemaining: number, slidesRemaining: number): number {
  return slidesRemaining <= 1 || millisecondsRemaining <= 0 ? 0 : millisecondsRemaining / slidesRemaining;
}
