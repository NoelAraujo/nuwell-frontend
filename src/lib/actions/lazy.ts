/**
 * Carregamento sob demanda com skeleton: o elemento fica em skeleton até o que ele
 * de fato espera (fonte, imagem, entrar na tela) estar pronto. Regras em docs/SKELETON.md.
 */
import type { Action } from 'svelte/action';
import { setSkeleton, type SkeletonMode } from './skeleton';

/** O que o elemento espera antes de sair do skeleton. */
export type LoadCondition = 'fonts' | 'images' | 'visible';

export interface LoadingOptions {
  /** Padrão: `['images']`. */
  wait?: LoadCondition[];
  mode?: SkeletonMode;
  /** Mudou a chave (ex.: o `src` da imagem)? O elemento volta ao skeleton e espera de novo. */
  key?: unknown;
  /** `false` desliga (cópias invisíveis, como as da medição de layout). */
  enabled?: boolean;
}

/** Fontes de texto do editor (`@font-face` Heros em base.css). */
const FONT_FACES = ['1em Heros', '700 1em Heros'];
let fontsPromise: Promise<void> | null = null;

/** Resolve quando as fontes de texto carregaram (ou falharam: o texto aparece com a reserva). */
export function fontsReady(): Promise<void> {
  fontsPromise ??= Promise.all(FONT_FACES.map((font) => document.fonts.load(font))).then(
    () => undefined,
    () => undefined,
  );
  return fontsPromise;
}

/** Resolve quando todas as imagens do elemento (ou ele próprio, se for `<img>`) estão decodificadas. */
export function imagesReady(element: Element): Promise<void> {
  const images = element instanceof HTMLImageElement ? [element] : [...element.querySelectorAll('img')];
  return Promise.all(
    images.map((image) => {
      const decoded = () => image.decode().catch(() => undefined);
      if (image.complete) return image.naturalWidth ? decoded() : Promise.resolve();
      return new Promise<void>((resolve) => {
        const done = () => resolve();
        image.addEventListener('load', () => void decoded().then(done), { once: true });
        image.addEventListener('error', done, { once: true });
      });
    }),
  ).then(() => undefined);
}

/** Atributo do contêiner que ROLA (a barra de miniaturas): a margem de pré-carga mede a partir dele. */
export const LAZY_ROOT = 'data-lazy-root';

/** Um observador por raiz e margem, para todos os elementos que esperam nela. */
interface Espera {
  observer: IntersectionObserver;
  pendentes: Map<Element, Set<() => void>>;
}
const esperas = new WeakMap<Element | Document, Map<string, Espera>>();

function esperaEm(root: Element | null, rootMargin: string): Espera {
  const chave = root ?? document;
  let porMargem = esperas.get(chave);
  if (!porMargem) esperas.set(chave, (porMargem = new Map()));
  let espera = porMargem.get(rootMargin);
  if (!espera) {
    const pendentes = new Map<Element, Set<() => void>>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const prontos = pendentes.get(entry.target);
          pendentes.delete(entry.target);
          observer.unobserve(entry.target);
          prontos?.forEach((pronto) => pronto());
        }
      },
      { root, rootMargin },
    );
    espera = { observer, pendentes };
    porMargem.set(rootMargin, espera);
  }
  return espera;
}

/**
 * Resolve quando o elemento chega perto da área visível. Elemento dentro de um
 * `<dialog>` fechado só resolve quando a janela abre. `signal` cancela a espera.
 *
 * Dentro de um contêiner com `data-lazy-root`, a margem conta a partir DELE: sem
 * raiz, o observador mede contra a janela, e o recorte da barra que rola na
 * horizontal anulava a margem (medido: 8 miniaturas à vista, exatamente 8 montadas).
 */
export function whenVisible(element: Element, rootMargin = '200px', signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal?.aborted) return;
    const { observer, pendentes } = esperaEm(element.closest(`[${LAZY_ROOT}]`), rootMargin);
    let doElemento = pendentes.get(element);
    if (!doElemento) {
      pendentes.set(element, (doElemento = new Set()));
      observer.observe(element);
    }
    const aguardando = doElemento;
    function cancelar() {
      aguardando.delete(pronto);
      if (aguardando.size || pendentes.get(element) !== aguardando) return;
      pendentes.delete(element);
      observer.unobserve(element);
    }
    function pronto() {
      // Quem chega à tela não precisa mais do cancelamento: sem isto, cada espera
      // resolvida deixaria um ouvinte preso ao `signal` até o componente desmontar.
      signal?.removeEventListener('abort', cancelar);
      resolve();
    }
    aguardando.add(pronto);
    signal?.addEventListener('abort', cancelar, { once: true });
  });
}

function waitFor(element: Element, conditions: LoadCondition[]): Promise<void> {
  // Ordem importa: só pede imagens depois que o elemento está à vista.
  return conditions.reduce<Promise<void>>(
    (chain, condition) =>
      chain.then(() =>
        condition === 'fonts' ? fontsReady() : condition === 'visible' ? whenVisible(element) : imagesReady(element),
      ),
    Promise.resolve(),
  );
}

/**
 * `<figure use:loading={{ wait: ['images'] }}>`: skeleton até a imagem decodificar.
 * `<div use:loading={{ wait: ['fonts'], mode: 'content' }}>`: skeleton até as fontes.
 */
export const loading: Action<Element, LoadingOptions | undefined> = (element, initial) => {
  let options = initial ?? {};
  let run = 0;

  function start() {
    const current = ++run;
    if (options.enabled === false) {
      setSkeleton(element, false);
      return;
    }
    setSkeleton(element, options.mode ?? 'block');
    void waitFor(element, options.wait ?? ['images']).then(() => {
      // Só a espera mais recente desliga: uma troca de chave no meio do caminho vence.
      if (current === run) setSkeleton(element, false);
    });
  }

  start();
  return {
    update(next) {
      const previous = options;
      options = next ?? {};
      if (previous.key !== options.key || previous.enabled !== options.enabled) start();
    },
    destroy() {
      run++;
      setSkeleton(element, false);
    },
  };
};
