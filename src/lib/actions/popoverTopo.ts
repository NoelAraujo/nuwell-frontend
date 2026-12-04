/**
 * Action Svelte para promover menus e popovers à camada de topo nativa do navegador
 * (`popover="manual"` + `showPopover()`), escapando de `overflow: hidden`, `transform`
 * e `<dialog:modal>` sem brigar com `z-index` nem mover nós manualmente quando há suporte.
 *
 * Requer que o elemento tenha `popover="manual"` (ou a própria action aplica) e
 * `position: fixed; inset: auto; margin: 0; padding: 0;` no CSS.
 */
import type { ActionReturn } from 'svelte/action';

export interface OpcoesPopoverTopo {
  /** Elemento que disparou o popover (usado apenas no fallback sem Popover API). */
  ancora?: HTMLElement | null;
}

export interface PosicaoPopover {
  esquerda: number;
  topo: number;
  largura: number;
  paraCima: boolean;
}

/**
 * Calcula coordenadas `left`/`top` em relação à viewport, abrindo para cima quando
 * não há espaço abaixo e mantendo o popover dentro das margens horizontais.
 */
export function posicionarPopover(
  gatilho: HTMLElement,
  lista: HTMLElement,
  opcoes: { larguraMinima?: number; alturaEstimada?: number; margem?: number; folga?: number } = {},
): PosicaoPopover {
  const larguraMinima = opcoes.larguraMinima ?? 260;
  const alturaEstimada = opcoes.alturaEstimada ?? 320;
  const margem = opcoes.margem ?? 8;
  const folga = opcoes.folga ?? 4;

  const caixa = gatilho.getBoundingClientRect();
  const larguraPopover = Math.max(caixa.width, larguraMinima);
  const abaixo = window.innerHeight - caixa.bottom;
  const paraCima = abaixo < alturaEstimada && caixa.top > abaixo;
  const esquerda = Math.max(margem, Math.min(caixa.left, window.innerWidth - larguraPopover - margem));
  const topo = paraCima ? Math.max(margem, caixa.top - lista.offsetHeight - folga) : caixa.bottom + folga;

  return { esquerda, topo, largura: caixa.width, paraCima };
}

/** Promove `no` para o Top Layer nativo (ou faz portal no ancestral adequado como fallback). */
export function popoverTopo(no: HTMLElement, opcoes: OpcoesPopoverTopo = {}): ActionReturn<OpcoesPopoverTopo> {
  if (!no.hasAttribute('popover')) {
    no.setAttribute('popover', 'manual');
  }

  if (typeof no.showPopover === 'function') {
    try {
      no.showPopover();
      return {
        destroy() {
          try {
            if (no.matches(':popover-open')) no.hidePopover();
          } catch {
            // Ignora se o elemento já saiu do DOM.
          }
        },
      };
    } catch {
      // Fallback abaixo para ambientes sem suporte à Popover API.
    }
  }

  const raiz =
    (opcoes.ancora?.closest('dialog:modal') as HTMLElement | null) ??
    (document.fullscreenElement as HTMLElement | null) ??
    document.body;
  raiz.appendChild(no);
  return {
    destroy() {
      no.remove();
    },
  };
}
