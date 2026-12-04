<script lang="ts">
  import Icon from './Icon.svelte';
  import type { BlockId } from '../types';
  import type { DirecaoInsercao } from '../deck/grade';
  import { t } from '../state/idioma.svelte';

  let {
    preview,
    disabled = false,
    slideId,
    oninsert,
  }: {
    preview: HTMLElement | undefined;
    disabled?: boolean;
    slideId: number;
    /** `after` é o bloco âncora; `direcao` é a borda em que o usuário clicou. */
    oninsert: (anchor: HTMLElement, after: BlockId | null, direcao?: DirecaoInsercao) => void;
  } = $props();
  /** Folga (px) para o botão não ficar cortado nas bordas do slide. */
  const EDGE_INSET = 16;
  const EMPTY_SLIDE_SIDE_INSET = 24;
  const MIN_GUIDE_WIDTH = 30;
  /** Margem (px) em volta do bloco para considerar que o ponteiro está sobre ele. */
  const BLOCK_MARGIN = 6;
  interface Guia {
    lado: DirecaoInsercao;
    after: BlockId | null;
    left: number;
    top: number;
    width: number;
    height: number;
    vertical: boolean;
  }
  let guide = $state<Guia | null>(null);
  let opened = false;
  let button = $state<HTMLButtonElement>();

  $effect(() => {
    void slideId;
    void disabled;
    guide = null;
    opened = false;
  });

  /** Guia na borda escolhida do bloco, presa dentro do quadro do slide. */
  function guiaDaBorda(rect: DOMRect, after: BlockId, lado: DirecaoInsercao, frame: DOMRect): Guia {
    const vertical = lado === 'esquerda' || lado === 'direita';
    if (vertical) {
      const x = lado === 'esquerda' ? rect.left : rect.right;
      return {
        lado,
        after,
        vertical: true,
        left: Math.min(Math.max(x, frame.left + EDGE_INSET), frame.right - EDGE_INSET),
        top: rect.top,
        width: 32,
        height: rect.height,
      };
    }
    const y = lado === 'acima' ? rect.top : rect.bottom;
    return {
      lado,
      after,
      vertical: false,
      left: rect.left,
      top: Math.min(Math.max(y, frame.top + EDGE_INSET), frame.bottom - EDGE_INSET),
      width: rect.width,
      height: 32,
    };
  }

  function track(event: PointerEvent) {
    if (disabled || event.pointerType === 'touch' || !preview) return;
    // Com o botão pressionado (arrasto de bloco ou de divisória) a guia some.
    if (event.buttons !== 0) {
      guide = null;
      return;
    }
    const target = event.target as Element;
    if (target.closest('.slide-block-inserter')) return;
    if (opened && target.closest('.estrutura-paleta')) return;
    if (button?.matches(':focus-visible')) return;
    opened = false;
    // Sobre uma área vazia da composição quem insere é ela mesma.
    if (!preview.contains(target) || target.closest('.deck-vaga')) {
      guide = null;
      return;
    }
    const frame = preview.getBoundingClientRect();
    const blocks = [
      ...preview.querySelectorAll<HTMLElement>(':is(.deck-content, .deck-area-unificada) > [data-block]:not([hidden])'),
    ];
    let alvo: { rect: DOMRect; id: BlockId; lado: DirecaoInsercao; distancia: number } | null = null;
    for (const block of blocks) {
      const rect = block.getBoundingClientRect();
      if (!rect.width || !rect.height) continue;
      const perto =
        event.clientX >= rect.left - BLOCK_MARGIN &&
        event.clientX <= rect.right + BLOCK_MARGIN &&
        event.clientY >= rect.top - BLOCK_MARGIN &&
        event.clientY <= rect.bottom + BLOCK_MARGIN;
      if (!perto) continue;
      const bordas: { lado: DirecaoInsercao; distancia: number }[] = [
        { lado: 'acima', distancia: Math.abs(event.clientY - rect.top) },
        { lado: 'abaixo', distancia: Math.abs(event.clientY - rect.bottom) },
        { lado: 'esquerda', distancia: Math.abs(event.clientX - rect.left) },
        { lado: 'direita', distancia: Math.abs(event.clientX - rect.right) },
      ];
      bordas.sort((a, b) => a.distancia - b.distancia);
      const maisProxima = bordas[0]!;
      if (!alvo || maisProxima.distancia < alvo.distancia)
        alvo = { rect, id: block.dataset.block!, lado: maisProxima.lado, distancia: maisProxima.distancia };
    }
    if (alvo) {
      guide = guiaDaBorda(alvo.rect, alvo.id, alvo.lado, frame);
    } else if (!blocks.length) {
      guide = {
        lado: 'abaixo',
        after: null,
        vertical: false,
        left: frame.left + EMPTY_SLIDE_SIDE_INSET,
        top: frame.top + frame.height / 2,
        width: Math.max(MIN_GUIDE_WIDTH, frame.width - EMPTY_SLIDE_SIDE_INSET * 2),
        height: 32,
      };
    } else guide = null;
  }

  function clear(event?: Event) {
    if (event?.type === 'scroll' && event.target instanceof Element && event.target.closest('.estrutura-paleta')) {
      return;
    }
    guide = null;
    opened = false;
  }

  $effect(() => {
    document.addEventListener('scroll', clear, true);
    return () => document.removeEventListener('scroll', clear, true);
  });
</script>

<svelte:window
  onpointermove={track}
  onresize={clear}
  onkeydown={(event) => {
    if (event.key === 'Escape') clear();
  }}
/>

{#if guide && !disabled}
  <div
    class="slide-block-inserter"
    class:vertical={guide.vertical}
    class:horizontal={!guide.vertical}
    style:left={`${guide.left}px`}
    style:top={`${guide.top}px`}
    style:width={`${guide.width}px`}
    style:height={`${guide.height}px`}
  >
    <button
      bind:this={button}
      type="button"
      aria-label={t('stage.insert')}
      title={t('stage.insert')}
      aria-haspopup="menu"
      onclick={(event) => {
        if (!guide) return;
        opened = true;
        oninsert(event.currentTarget, guide.after, guide.lado);
      }}
    >
      <Icon name="plus" />
    </button>
  </div>
{/if}

<style>
  .slide-block-inserter {
    position: fixed;
    z-index: var(--layer-slide-chrome);
    display: flex;
    align-items: center;
    justify-content: center;
    pointer-events: none;
  }
  .slide-block-inserter.horizontal {
    transform: translateY(-50%);
  }
  .slide-block-inserter.vertical {
    transform: translateX(-50%);
  }
  .slide-block-inserter.horizontal::before {
    content: '';
    position: absolute;
    inset-inline: 0;
    top: 50%;
    height: 1px;
    background: var(--accent);
  }
  .slide-block-inserter.vertical::before {
    content: '';
    position: absolute;
    inset-block: 0;
    left: 50%;
    width: 1px;
    background: var(--accent);
  }
  button {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 32px;
    height: 32px;
    min-height: 32px;
    padding: 0;
    border: 1px solid var(--accent);
    border-radius: var(--radius-control);
    background: var(--panel);
    color: var(--accent);
    cursor: pointer;
    pointer-events: auto;
  }
  button:hover {
    background: var(--accent);
    color: var(--ink-inverse);
  }
  button:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 3px;
  }
  button :global(svg) {
    width: 16px;
    height: 16px;
  }
</style>
