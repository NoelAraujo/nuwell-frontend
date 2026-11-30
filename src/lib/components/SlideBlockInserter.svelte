<script lang="ts">
  import Icon from './Icon.svelte';
  import type { BlockId } from '../types';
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
    oninsert: (anchor: HTMLElement, after: BlockId | null) => void;
  } = $props();
  /** Folga (px) para o botão não ficar cortado na borda inferior do slide. */
  const BOTTOM_INSET = 15;
  const EMPTY_SLIDE_SIDE_INSET = 24;
  const MIN_GUIDE_WIDTH = 30;
  let guide = $state<{ left: number; top: number; width: number; after: BlockId | null } | null>(null);
  let opened = false;
  let button = $state<HTMLButtonElement>();

  $effect(() => {
    void slideId;
    void disabled;
    guide = null;
    opened = false;
  });

  function track(event: PointerEvent) {
    if (disabled || event.pointerType === 'touch' || !preview) return;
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
    const blocks = [...preview.querySelectorAll<HTMLElement>('.deck-content > [data-block]:not([hidden])')];
    let nearest: { rect: DOMRect; after: BlockId; distance: number } | null = null;
    for (const block of blocks) {
      const rect = block.getBoundingClientRect();
      if (!rect.width || !rect.height || rect.bottom < frame.top || rect.bottom > frame.bottom + 1) continue;
      const dx = Math.max(rect.left - event.clientX, 0, event.clientX - rect.right);
      const distance = Math.hypot(dx, rect.bottom - event.clientY);
      if (!nearest || distance < nearest.distance) nearest = { rect, after: block.dataset.block!, distance };
    }
    if (nearest) {
      guide = {
        left: nearest.rect.left,
        top: Math.min(nearest.rect.bottom, frame.bottom - BOTTOM_INSET),
        width: nearest.rect.width,
        after: nearest.after,
      };
    } else if (!blocks.length) {
      guide = {
        left: frame.left + EMPTY_SLIDE_SIDE_INSET,
        top: frame.top + frame.height / 2,
        width: Math.max(MIN_GUIDE_WIDTH, frame.width - EMPTY_SLIDE_SIDE_INSET * 2),
        after: null,
      };
    } else guide = null;
  }

  function clear() {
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
    style:left={`${guide.left}px`}
    style:top={`${guide.top}px`}
    style:width={`${guide.width}px`}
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
        oninsert(event.currentTarget, guide.after);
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
    height: 32px;
    transform: translateY(-50%);
    display: flex;
    align-items: center;
    justify-content: center;
    pointer-events: none;
  }
  .slide-block-inserter::before {
    content: '';
    position: absolute;
    inset-inline: 0;
    top: 50%;
    height: 1px;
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
