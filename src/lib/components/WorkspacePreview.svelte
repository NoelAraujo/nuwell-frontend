<script lang="ts">
  import { tick } from 'svelte';
  import { abrir } from '../deck/ndjson';
  import { numerarEquacoes } from '../math/equationNumbering';
  import { numerarFiguras } from '../deck/figuras';
  import type { Slide } from '../types';
  import DeckSlide from './DeckSlide.svelte';
  import LazySlide from './LazySlide.svelte';

  interface Props {
    texto: string;
    projeto?: string;
    selecionado?: number;
    onselect?: (index: number) => void;
    carregando?: boolean;
    mensagem?: string;
  }
  let { texto, projeto = '', selecionado, onselect, carregando = false, mensagem = '' }: Props = $props();
  let ownSelection = $state(0);
  let thumbRail = $state<HTMLDivElement>();
  const parsed = $derived(abrir(texto));
  const slides = $derived(parsed.ok ? parsed.deck.slides : []);
  const active = $derived(Math.max(0, Math.min(selecionado ?? ownSelection, slides.length - 1)));
  const current = $derived(slides[active]);
  const numeracaoEquacoes = $derived(numerarEquacoes(slides));
  const numeracaoFiguras = $derived(numerarFiguras(slides));

  function choose(index: number) {
    ownSelection = index;
    onselect?.(index);
    void tick().then(() => {
      const button = thumbRail?.querySelector<HTMLButtonElement>(`[data-slide-index="${index}"]`);
      button?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      button?.focus({ preventScroll: true });
    });
  }
  /** O slide para onde a tecla leva, ou `null` se a tecla não navega. */
  function destinoDaTecla(key: string, index: number): number | null {
    if (key === 'ArrowRight') return Math.min(slides.length - 1, index + 1);
    if (key === 'ArrowLeft') return Math.max(0, index - 1);
    if (key === 'Home') return 0;
    if (key === 'End') return slides.length - 1;
    return null;
  }
  function keyboard(event: KeyboardEvent, index: number) {
    const destino = destinoDaTecla(event.key, index);
    if (destino === null) return;
    event.preventDefault();
    choose(destino);
  }
</script>

<section class="workspace-preview" aria-label="Prévia da apresentação">
  {#if current}
    <div class="preview-topline">
      <p class="preview-title">{parsed.ok ? parsed.deck.titulo : 'Prévia'}</p>
      <span class="slide-count">Slide {active + 1} <span>de</span> {slides.length}</span>
    </div>
    <div class="stage" aria-busy={carregando}>
      <div class="stage-slide">
        <DeckSlide
          {projeto}
          slide={current as Slide}
          equationNumbers={numeracaoEquacoes}
          figureNumbers={numeracaoFiguras}
          imageLoading="lazy"
          showLabels={false}
        />
      </div>
      {#if carregando}<div class="loading-cover" role="status">{mensagem || 'Preparando apresentação…'}</div>{/if}
    </div>
    <div class="thumb-rail" bind:this={thumbRail} aria-label="Slides da apresentação">
      {#each slides as slide, index (slide.id)}
        <button
          class="thumb"
          class:is-active={active === index}
          data-slide-index={index}
          type="button"
          tabindex={active === index ? 0 : -1}
          aria-label={`Slide ${index + 1}`}
          aria-current={active === index ? 'true' : undefined}
          onclick={() => choose(index)}
          onkeydown={(event) => keyboard(event, index)}
        >
          <span class="thumb-slide">
            <LazySlide
              {projeto}
              {slide}
              equationNumbers={numeracaoEquacoes}
              figureNumbers={numeracaoFiguras}
              ariaHidden
              showLabels={false}
            />
          </span>
          <span class="thumb-number">{String(index + 1).padStart(2, '0')}</span>
        </button>
      {/each}
    </div>
  {:else}
    <p class="preview-error" role="alert">{parsed.ok ? 'A apresentação não tem slides.' : parsed.erro}</p>
  {/if}
</section>

<style>
  .workspace-preview {
    display: flex;
    flex-direction: column;
    gap: 14px;
    min-width: 0;
    color: var(--text);
  }
  .preview-topline {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 12px;
  }
  .preview-title {
    margin: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 14px;
    font-weight: 650;
  }
  .slide-count {
    flex: none;
    color: var(--muted);
    font-size: var(--font-size-md);
    font-variant-numeric: tabular-nums;
  }
  .slide-count span {
    padding: 0 3px;
    color: var(--muted-2);
  }
  .stage {
    position: relative;
    width: min(100%, 760px, 88vh);
    aspect-ratio: 16/9;
    margin-inline: auto;
    overflow: hidden;
    border: 1px solid var(--line);
    border-radius: var(--radius-2xs);
    background: var(--panel);
    box-shadow: 0 10px 30px rgb(20 32 39 / 9%);
  }
  .stage-slide {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    overflow: hidden;
  }
  .stage-slide :global(.deck-slide) {
    width: 100%;
    height: 100%;
    aspect-ratio: 16/9;
  }
  .loading-cover {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    background: color-mix(in srgb, var(--panel) 82%, transparent);
    color: var(--muted);
    font-size: var(--font-size-lg);
    backdrop-filter: blur(2px);
  }
  .thumb-rail {
    display: flex;
    width: min(100%, 760px);
    justify-content: safe center;
    gap: 9px;
    overflow-x: auto;
    overscroll-behavior-inline: contain;
    padding: 2px 2px 8px;
    margin-inline: auto;
    scrollbar-width: thin;
    scroll-snap-type: x mandatory;
  }
  .thumb {
    position: relative;
    flex: 0 0 clamp(104px, 14vw, 136px);
    padding: 5px;
    border: 1px solid var(--line);
    border-radius: var(--radius-2xs);
    background: var(--panel);
    color: var(--muted);
    cursor: pointer;
    scroll-snap-align: start;
    text-align: center;
  }
  .thumb:is(:hover, :focus-visible) {
    border-color: var(--accent);
    outline: none;
  }
  .thumb:focus-visible {
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 25%, transparent);
  }
  .thumb.is-active {
    border-color: var(--accent);
    box-shadow: inset 0 0 0 1px var(--accent);
  }
  .thumb-slide {
    display: block;
    aspect-ratio: 16/9;
    overflow: hidden;
    border-radius: var(--radius-sm);
    background: var(--surface, var(--panel));
  }
  .thumb-slide :global(.deck-slide) {
    width: 100%;
    height: 100%;
    aspect-ratio: 16/9;
  }
  .thumb-number {
    display: block;
    width: 100%;
    padding: 5px 0 0;
    color: var(--muted);
    font-size: var(--font-size-sm);
    font-variant-numeric: tabular-nums;
    text-align: center;
  }
  .thumb.is-active .thumb-number {
    color: var(--accent);
    font-weight: 700;
  }
  .preview-error {
    margin: 0;
    padding: 16px;
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    color: var(--danger, var(--text));
  }
  @media (max-width: 600px) {
    .workspace-preview {
      gap: 10px;
    }
    .stage {
      width: min(100%, 88vw);
    }
    .thumb {
      flex-basis: 106px;
    }
  }
</style>
