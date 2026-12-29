<script lang="ts">
  import { TRANSITIONS, type SlideTransition } from '../slides/presentationMotionConfig';
  import type { LayoutKey, Slide } from '../types';
  import { LAYOUTS_RAPIDOS } from './painelMarkdownConfig';

  type CampoToggle = 'hidden' | 'marked' | 'subslide' | 'semRotulos' | 'square';

  interface Props {
    pt: boolean;
    slide: Slide;
    slideIdx: number;
    pos: { top: number; left: number };
    popoverEl?: HTMLDivElement;
    onclose: () => void;
    onlayout: (layout: LayoutKey) => void;
    ontransicao: (transicao: SlideTransition | 'global') => void;
    ontoggle: (campo: CampoToggle) => void;
    onopensettings?: () => void;
  }

  let {
    pt,
    slide,
    slideIdx,
    pos,
    popoverEl = $bindable(),
    onclose,
    onlayout,
    ontransicao,
    ontoggle,
    onopensettings,
  }: Props = $props();
</script>

<div
  class="md-slide-popover"
  bind:this={popoverEl}
  role="dialog"
  aria-label={pt ? `Opções rápidas do Slide ${slide.number}` : `Quick options for Slide ${slide.number}`}
  style:top={`${pos.top}px`}
  style:left={`${pos.left}px`}
>
  <div class="md-pop-head">
    <strong>Slide {slide.number}</strong>
    <button type="button" class="md-pop-close" aria-label={pt ? 'Fechar' : 'Close'} onclick={onclose}>×</button>
  </div>

  <div class="md-pop-group">
    <span class="md-pop-label">{pt ? 'Layout' : 'Layout'}</span>
    <div class="md-pop-grid">
      {#each LAYOUTS_RAPIDOS as item (item.key)}
        <button
          type="button"
          class="md-pop-chip"
          class:is-selected={slide.layout === item.key}
          onclick={() => onlayout(item.key)}
        >
          {pt ? item.pt : item.en}
        </button>
      {/each}
    </div>
  </div>

  <div class="md-pop-group">
    <span class="md-pop-label">{pt ? 'Transição deste slide' : 'Slide transition'}</span>
    <div class="md-pop-chips">
      <button
        type="button"
        class="md-pop-chip"
        class:is-selected={!slide.motion?.transition}
        onclick={() => ontransicao('global')}
      >
        {pt ? 'Global' : 'Global'}
      </button>
      {#each TRANSITIONS as tr (tr.id)}
        <button
          type="button"
          class="md-pop-chip"
          class:is-selected={slide.motion?.transition?.transition === tr.id}
          onclick={() => ontransicao(tr.id)}
        >
          {tr.label}
        </button>
      {/each}
    </div>
  </div>

  <div class="md-pop-group">
    <span class="md-pop-label">{pt ? 'Atalhos' : 'Quick toggles'}</span>
    <div class="md-pop-chips">
      <button
        type="button"
        class="md-pop-chip"
        class:is-selected={Boolean(slide.hidden)}
        onclick={() => ontoggle('hidden')}
      >
        {pt ? 'Oculto' : 'Hidden'}
      </button>
      <button
        type="button"
        class="md-pop-chip"
        class:is-selected={Boolean(slide.marked)}
        onclick={() => ontoggle('marked')}
      >
        {pt ? 'Marcado' : 'Marked'}
      </button>
      <button
        type="button"
        class="md-pop-chip"
        class:is-selected={Boolean(slide.subslide)}
        disabled={slideIdx === 0}
        onclick={() => ontoggle('subslide')}
      >
        Subslide
      </button>
      <button
        type="button"
        class="md-pop-chip"
        class:is-selected={Boolean(slide.semRotulos)}
        onclick={() => ontoggle('semRotulos')}
      >
        {pt ? 'Sem rótulos' : 'No labels'}
      </button>
      <button
        type="button"
        class="md-pop-chip"
        class:is-selected={Boolean(slide.square)}
        onclick={() => ontoggle('square')}
      >
        {pt ? 'Cantos retos' : 'Square'}
      </button>
    </div>
  </div>

  {#if onopensettings}
    <div class="md-pop-foot">
      <button
        type="button"
        class="md-pop-more"
        onclick={() => {
          onclose();
          onopensettings?.();
        }}
      >
        {pt ? 'Todas as configurações do slide…' : 'All slide settings…'}
      </button>
    </div>
  {/if}
</div>
