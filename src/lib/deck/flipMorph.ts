const CURVA_FLIP = 'cubic-bezier(0.22, 1, 0.36, 1)';
const EPSILON_POS_PX = 1;
const EPSILON_ESCALA = 0.01;

const limpezasPendentes = new WeakMap<HTMLElement, () => void>();

function prefereMovimentoReduzido(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function cancelarLimpezaAnterior(el: HTMLElement): void {
  const cancelar = limpezasPendentes.get(el);
  if (cancelar) {
    limpezasPendentes.delete(el);
    cancelar();
  }
}

function limparEstilosFlip(el: HTMLElement): void {
  el.style.transition = '';
  el.style.willChange = '';
  el.style.transform = '';
  el.style.transformOrigin = '';
}

/**
 * Captura a caixa delimitadora atual (`getBoundingClientRect`) de cada bloco
 * (`[data-block]`) dentro do container informado.
 */
export function capturarRetangulosBlocos(container: HTMLElement | null): Map<string, DOMRect> {
  const mapa = new Map<string, DOMRect>();
  if (!container) return mapa;

  const elementos = container.querySelectorAll<HTMLElement>('[data-block]');
  for (const el of elementos) {
    const id = el.dataset.block;
    if (!id) continue;
    mapa.set(id, el.getBoundingClientRect());
  }
  return mapa;
}

/**
 * Executa uma animação FLIP (First, Last, Invert, Play) suave nos elementos
 * `[data-block]` dentro do `container` após a atualização do DOM.
 */
export function animarFlipBlocos(
  container: HTMLElement | null,
  antes: Map<string, DOMRect>,
  duracaoMs = 240,
): void {
  if (!container || antes.size === 0 || duracaoMs <= 0) return;
  if (prefereMovimentoReduzido()) return;
  if (typeof requestAnimationFrame !== 'function') return;

  requestAnimationFrame(() => {
    if (!container.isConnected) return;

    const elementos = container.querySelectorAll<HTMLElement>('[data-block]');
    const animados: HTMLElement[] = [];

    for (const el of elementos) {
      const id = el.dataset.block;
      if (!id) continue;
      const rectAntes = antes.get(id);
      if (!rectAntes) continue;

      cancelarLimpezaAnterior(el);
      limparEstilosFlip(el);

      // O fundo já recompõe a cena na nova caixa. Escalas diferentes em X e Y
      // deformariam estrelas e legendas durante a transição.
      if (el.querySelector('.fundo-dinamico')) continue;
      const rectDepois = el.getBoundingClientRect();
      if (
        rectDepois.width <= 0 ||
        rectDepois.height <= 0 ||
        rectAntes.width <= 0 ||
        rectAntes.height <= 0
      ) {
        continue;
      }

      const dx = rectAntes.left - rectDepois.left;
      const dy = rectAntes.top - rectDepois.top;
      const sx = rectAntes.width / rectDepois.width;
      const sy = rectAntes.height / rectDepois.height;

      if (
        Math.abs(dx) < EPSILON_POS_PX &&
        Math.abs(dy) < EPSILON_POS_PX &&
        Math.abs(sx - 1) < EPSILON_ESCALA &&
        Math.abs(sy - 1) < EPSILON_ESCALA
      ) {
        continue;
      }

      el.style.transformOrigin = 'top left';
      el.style.transition = 'none';
      el.style.willChange = 'transform';
      el.style.transform = `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})`;
      animados.push(el);
    }

    if (animados.length === 0) return;

    // Força reflow único para aplicar o estado invertido antes da transição.
    void container.offsetWidth;

    const transicao = `transform ${duracaoMs}ms ${CURVA_FLIP}`;
    for (const el of animados) {
      let finalizado = false;

      const onTransitionEnd = (event: TransitionEvent) => {
        if (event.target !== el || event.propertyName !== 'transform') return;
        concluir();
      };

      const concluir = () => {
        if (finalizado) return;
        finalizado = true;
        el.removeEventListener('transitionend', onTransitionEnd);
        window.clearTimeout(timerId);
        if (limpezasPendentes.get(el) === cancelar) {
          limpezasPendentes.delete(el);
        }
        limparEstilosFlip(el);
      };

      const cancelar = () => {
        if (finalizado) return;
        finalizado = true;
        el.removeEventListener('transitionend', onTransitionEnd);
        window.clearTimeout(timerId);
      };

      const timerId = window.setTimeout(concluir, duracaoMs + 60);
      limpezasPendentes.set(el, cancelar);
      el.addEventListener('transitionend', onTransitionEnd);

      el.style.transition = transicao;
      el.style.transform = 'none';
    }
  });
}
