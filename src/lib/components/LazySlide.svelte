<script lang="ts">
  /**
   * Slide montado só quando chega perto da área visível. Até lá, um `.deck-slide`
   * vazio (mesma proporção 16:9) fica em skeleton. Depois de montado, o próprio
   * DeckSlide mantém o skeleton de fontes e imagem até carregarem.
   */
  import type { ComponentProps } from 'svelte';
  import { whenVisible } from '../actions/lazy';
  import { skeleton } from '../actions/skeleton';
  import DeckSlide from './DeckSlide.svelte';

  let props: ComponentProps<typeof DeckSlide> = $props();
  let visible = $state(false);
  let placeholder = $state<HTMLDivElement>();

  $effect(() => {
    if (visible || !placeholder) return;
    const controller = new AbortController();
    void whenVisible(placeholder, '200px', controller.signal).then(() => {
      if (!controller.signal.aborted) visible = true;
    });
    return () => controller.abort();
  });
</script>

{#if visible}
  <DeckSlide imageLoading="lazy" {...props} />
{:else}
  <div class="deck-slide" bind:this={placeholder} use:skeleton={true} aria-hidden="true"></div>
{/if}
