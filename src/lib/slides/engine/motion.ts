/* =======================================================================
   motion.ts — primitivas de coreografia.

   Vinte e cinco efeitos novos não podem significar vinte e cinco jeitos
   diferentes de escrever a mesma coisa. Aqui ficam os três movimentos que
   praticamente todo preset reutiliza:

     1. devolver câmera/fundo ao neutro;
     2. cobrir a tela, trocar o conteúdo escondido, descobrir;
     3. escalonar peças pela ORDEM DE LEITURA (`cueOf`).

   Um preset de ciência fica com ~25 linhas: escolhe a cobertura, o
   movimento das peças e o perfil de partículas. Nada de DOM, nada de
   estado — só coreografia sobre a timeline mestre.
   ======================================================================= */

import type { PieceElement } from './config.ts';
import type { FlowTimeline, PresetContext } from './preset-types.ts';
import type { TweenVars } from './timeline.ts';

/**
 * Devolve a câmera ao neutro ANIMANDO (nunca com `set`, que dá salto seco
 * quando o preset anterior deixou uma pose).
 */
export function tweenCameraToNeutral(
  tl: FlowTimeline,
  camera: HTMLElement | null | undefined,
  duration: number,
  ease = 'power2.inOut',
): void {
  if (!camera) return;
  tl.to(camera, { x: 0, y: 0, scale: 1, rotationZ: 0, duration, ease }, 0);
}

/** Idem para o fundo (sem rotação). */
export function tweenBackgroundToNeutral(
  tl: FlowTimeline,
  background: HTMLElement | null | undefined,
  duration: number,
  ease = 'power2.inOut',
): void {
  if (!background) return;
  tl.to(background, { x: 0, y: 0, scale: 1, duration, ease }, 0);
}

/* ── Cobertura ─────────────────────────────────────────────────────────
   Cada modo descreve três estados da MESMA superfície (`ctx.cover`):
     setup   como ela nasce
     closed  como ela fica quando cobre tudo
     open    para onde ela vai ao descobrir

   `instant` marca os modos que já nascem cobrindo (não têm fase de
   fechamento): aí a troca acontece no próprio instante inicial. */
const COVER_MODES: Record<string, { setup: TweenVars; closed: TweenVars; open: TweenVars; instant?: boolean }> = {
  /* Duas metades fecham do centro para as bordas e reabrem. */
  curtain: {
    setup: { opacity: 1, clipPath: 'inset(0 50% 0 50%)', xPercent: 0, yPercent: 0, scale: 1, borderRadius: '0%' },
    closed: { clipPath: 'inset(0 0% 0 0)' },
    open: { clipPath: 'inset(0 50% 0 50%)' },
  },
  /* Faixas horizontais fecham de cima e de baixo para o meio. */
  'split-v': {
    setup: { opacity: 1, clipPath: 'inset(50% 0 50% 0)', xPercent: 0, yPercent: 0, scale: 1, borderRadius: '0%' },
    closed: { clipPath: 'inset(0% 0 0% 0)' },
    open: { clipPath: 'inset(50% 0 50% 0)' },
  },
  /* Círculo cresce do centro até cobrir e encolhe de volta. A escala √2
     já cobre os cantos de um retângulo; 1.5 dá folga.
     Não existe mais como efeito próprio (saiu do catálogo), mas continua
     sendo o modo usado por `cell`, onde o círculo é a membrana. */
  iris: {
    setup: { opacity: 1, scale: 0, borderRadius: '50%', xPercent: 0, yPercent: 0, clipPath: 'none' },
    closed: { scale: 1.5 },
    open: { scale: 0 },
  },
  /* Lâmina desce, cobre e continua até sair por baixo. */
  'sweep-down': {
    setup: { opacity: 1, yPercent: -100, xPercent: 0, scale: 1, borderRadius: '0%', clipPath: 'none' },
    closed: { yPercent: 0 },
    open: { yPercent: 100 },
  },
  /* Lâmina sobe, cobre e sai por cima. */
  'sweep-up': {
    setup: { opacity: 1, yPercent: 100, xPercent: 0, scale: 1, borderRadius: '0%', clipPath: 'none' },
    closed: { yPercent: 0 },
    open: { yPercent: -100 },
  },
  /* Cortina de luz: aparece coberta, sai por corte para cima. Boa para
     clarão — sem fade, para não deixar véu translúcido sobre o slide. */
  flash: {
    setup: { opacity: 1, clipPath: 'inset(0 0 0 0)', xPercent: 0, yPercent: 0, scale: 1, borderRadius: '0%' },
    closed: {},
    open: { clipPath: 'inset(0 0 100% 0)' },
    instant: true,
  },
  /* Escurecer e clarear. O único que usa opacidade de propósito. */
  fade: {
    setup: { opacity: 0, clipPath: 'none', xPercent: 0, yPercent: 0, scale: 1, borderRadius: '0%' },
    closed: { opacity: 1 },
    open: { opacity: 0 },
  },
};

/**
 * Ciclo completo de cobertura.
 *
 * @returns {number} o instante em que a tela está coberta — é ALI que o
 *                   preset deve trocar o conteúdo.
 */
export function coverCycle(
  tl: FlowTimeline,
  { cover }: Pick<PresetContext, 'cover'>,
  {
    mode = 'fade',
    close = 0.32,
    open = 0.42,
    hold = 0,
    at = 0,
  }: { mode?: string; close?: number; open?: number; hold?: number; at?: number } = {},
): number {
  if (!cover) return at;
  const spec = COVER_MODES[mode] ?? COVER_MODES.fade;
  tl.set(cover, spec.setup, at);

  let swapAt = at;
  if (!spec.instant) {
    tl.to(cover, { ...spec.closed, duration: close, ease: 'power2.inOut' }, at);
    swapAt = at + close;
  }
  swapAt += hold;

  tl.to(cover, { ...spec.open, duration: open, ease: 'power2.inOut' }, swapAt);
  tl.set(cover, { opacity: 0 }, swapAt + open);
  return swapAt;
}

/**
 * Escalona um tween pela ORDEM DE LEITURA dos papéis.
 *
 * @param {Element} scene  cena cujas peças serão animadas
 * @param {Object}  opts   { from?, vars, at?, beat?, ease? }
 *   com `from` vira fromTo; sem `from` vira to (partindo do estado atual).
 * @returns {Element[]} as peças, para quem quiser encadear mais tweens.
 */
export function staggerByCue(
  tl: FlowTimeline,
  ctx: Pick<PresetContext, 'piecesOf' | 'cueOf' | 'timing'>,
  scene: HTMLElement,
  {
    from = null,
    vars,
    at = 0,
    beat = null,
    ease = 'power2.out',
  }: { from?: TweenVars | null; vars?: TweenVars; at?: number; beat?: number | null; ease?: string } = {},
): PieceElement[] {
  const pieces = ctx.piecesOf(scene);
  const step = beat ?? ctx.timing.beat;

  pieces.forEach((piece) => {
    const cue = ctx.cueOf(piece.dataset.role);
    const time = at + cue.i * step;
    if (from) tl.fromTo(piece, { ...from }, { ...vars, ease }, time);
    else tl.to(piece, { ...vars, ease }, time);
  });
  return pieces;
}

/** Todas as peças de uma cena, para movimento em bloco (sem stagger). */
export function pieces(ctx: Pick<PresetContext, 'piecesOf'>, scene: HTMLElement): PieceElement[] {
  return ctx.piecesOf(scene);
}
