/**
 * Skeleton em qualquer elemento: o elemento vira o próprio placeholder
 * (`data-skeleton`, estilos em `src/styles/skeleton.css`). Regras em docs/SKELETON.md.
 */
import type { Action } from 'svelte/action';

/** `block`: o elemento inteiro é um bloco. `content`: cada filho direto vira um bloco. */
export type SkeletonMode = 'block' | 'content';
/** `true` equivale a `'block'`; `false` desliga. */
export type SkeletonValue = boolean | SkeletonMode;
export type SkeletonTarget = Element | string | Iterable<Element>;

/** `aria-busy` que o elemento tinha antes, para devolver ao desligar. */
const previousBusy = new WeakMap<Element, string | null>();

function resolveTargets(target: SkeletonTarget): Element[] {
  if (typeof target === 'string') return [...document.querySelectorAll(target)];
  if (target instanceof Element) return [target];
  return [...target];
}

/** Liga ou desliga o skeleton. Chamar de novo com o mesmo valor não reinicia a animação. */
export function setSkeleton(target: SkeletonTarget, value: SkeletonValue = true): void {
  for (const element of resolveTargets(target)) {
    if (!value) {
      if (!element.hasAttribute('data-skeleton')) continue;
      element.removeAttribute('data-skeleton');
      element.removeAttribute(FORA_DA_TELA);
      observadorDeTela()?.unobserve(element);
      const busy = previousBusy.get(element);
      if (busy == null) element.removeAttribute('aria-busy');
      else element.setAttribute('aria-busy', busy);
      previousBusy.delete(element);
      continue;
    }
    const mode: SkeletonMode = value === true ? 'block' : value;
    if (!element.hasAttribute('data-skeleton')) {
      previousBusy.set(element, element.getAttribute('aria-busy'));
      observadorDeTela()?.observe(element);
    }
    element.setAttribute('data-skeleton', mode);
    element.setAttribute('aria-busy', 'true');
    agendarFase();
  }
}

/**
 * Fora da tela o brilho PARA (`skeleton.css`): `background-position` animado
 * recalcula estilo a cada quadro, e um placeholder que ninguém vê — miniatura além
 * da rolagem, slide de janela fechada — gastava a CPU da página parada. Um só
 * observador para todos; `null` onde o navegador não tem IntersectionObserver.
 */
const FORA_DA_TELA = 'data-skeleton-fora';
let observador: IntersectionObserver | null | undefined;

function observadorDeTela(): IntersectionObserver | null {
  if (observador === undefined) {
    observador =
      typeof IntersectionObserver === 'function'
        ? new IntersectionObserver((entries) => {
            for (const entry of entries) entry.target.toggleAttribute(FORA_DA_TELA, !entry.isIntersecting);
            // Quem voltou à tela retoma de onde pausou: realinha com os outros.
            agendarFase();
          })
        : null;
  }
  return observador;
}

/**
 * Todas as animações do skeleton começam na origem da linha do tempo do documento:
 * skeletons ligados em momentos diferentes brilham juntos. Repetir não reinicia nada.
 *
 * Uma vez por quadro, não por chamada: `getAnimations()` força o recálculo de
 * estilo na hora, e o carregamento liga dezenas de skeletons seguidos (medido:
 * 46 recálculos forçados, ~60 ms). Juntos no `requestAnimationFrame`, é um só.
 */
let faseAgendada = false;

function sincronizarFase() {
  faseAgendada = false;
  for (const animation of document.getAnimations()) {
    // Pausada (fora da tela) fica como está: mexer no início a faria tocar.
    if (
      animation instanceof CSSAnimation &&
      animation.animationName === 'skeleton-shimmer' &&
      animation.playState === 'running' &&
      animation.startTime !== 0
    )
      animation.startTime = 0;
  }
}

function agendarFase() {
  if (faseAgendada) return;
  faseAgendada = true;
  // Roda no ócio (depois que a transição que ligou os skeletons pintou): chamar
  // `document.getAnimations()` no rAF do clique forçava recálculo de estilo (~75 ms).
  if (typeof requestIdleCallback === 'function') {
    requestIdleCallback(sincronizarFase, { timeout: 220 });
  } else {
    setTimeout(sincronizarFase, 180);
  }
}

/** Mostra o skeleton enquanto a promessa não termina (com sucesso ou erro). */
export async function withSkeleton<T>(
  target: SkeletonTarget,
  work: Promise<T> | (() => Promise<T>),
  mode: SkeletonMode = 'block',
): Promise<T> {
  const elements = resolveTargets(target);
  setSkeleton(elements, mode);
  try {
    return await (typeof work === 'function' ? work() : work);
  } finally {
    setSkeleton(elements, false);
  }
}

/** `<div use:skeleton={carregando}>` ou `use:skeleton={carregando && 'content'}`. */
export const skeleton: Action<Element, SkeletonValue | undefined> = (element, value) => {
  setSkeleton(element, value ?? false);
  return {
    update: (next) => setSkeleton(element, next ?? false),
    destroy: () => setSkeleton(element, false),
  };
};

declare global {
  interface Window {
    /** Só em desenvolvimento: `__skeleton('#main-preview .d-photo')`, `__skeleton('.filmstrip', 'content')`, `__skeleton('*', false)`. */
    __skeleton?: (target: SkeletonTarget, value?: SkeletonValue) => void;
  }
}

/** Atalho no console para experimentar o skeleton em qualquer elemento da tela. */
export function installSkeletonDevHook() {
  window.__skeleton = (target, value = true) => {
    if (target === '*' && value === false) target = '[data-skeleton]';
    setSkeleton(target, value);
  };
}
