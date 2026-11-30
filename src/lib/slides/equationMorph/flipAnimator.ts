/**
 * FLIP Layout Measurement Utility
 *
 * Computes bounding boxes of tokens relative to a common ancestor element.
 * Provides the "First" and "Last" measurement phases of the FLIP
 * (First, Last, Invert, Play) animation technique.
 *
 * Portado de `mockup/slides_transitions/src/morph/flipAnimator.ts` para o
 * V2 do nuwell-frontend.
 */

/** An annotated token element with an assigned numerical ID. */
export interface PositionedToken {
  /** Unique token identifier. */
  id: number;
  /** The physical DOM element corresponding to this token. */
  el: HTMLElement;
}

/** Mapping from token ID to its bounding rectangle relative to the parent container. */
export type RectMap = Map<number, DOMRect>;

/**
 * Measures the bounding boxes of a collection of tokens relative to a common
 * container. Used in both the FIRST (before swap) and LAST (after swap)
 * phases of the FLIP technique.
 *
 * @param tokens - Array of tokens containing element references.
 * @param container - The reference ancestor element (typically the morph
 *   stage or KaTeX display).
 * @returns Map associating each token ID with its container-relative DOMRect.
 */
export function measurePositions(tokens: PositionedToken[], container: HTMLElement): RectMap {
  const cRect = container.getBoundingClientRect();
  const out: RectMap = new Map();

  for (const t of tokens) {
    const r = t.el.getBoundingClientRect();
    out.set(t.id, new DOMRect(r.left - cRect.left, r.top - cRect.top, r.width, r.height));
  }

  return out;
}
