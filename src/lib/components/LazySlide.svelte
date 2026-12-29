<script lang="ts" module>
  /**
   * Limita quantas miniaturas pesadas montam no mesmo quadro para que abrir ou
   * rolar a mesa de slides mantenha a animação fluida em vez de travar o navegador.
   */
  const MONTAGENS_POR_QUADRO = 4;
  const filaMontagem: Array<() => void> = [];
  let quadroFila = 0;

  function processarFila() {
    quadroFila = 0;
    const lote = filaMontagem.splice(0, MONTAGENS_POR_QUADRO);
    for (const montar of lote) montar();
    if (filaMontagem.length > 0) quadroFila = requestAnimationFrame(processarFila);
  }

  function agendarMontagem(montar: () => void): () => void {
    filaMontagem.push(montar);
    if (!quadroFila) quadroFila = requestAnimationFrame(processarFila);
    return () => {
      const idx = filaMontagem.indexOf(montar);
      if (idx >= 0) filaMontagem.splice(idx, 1);
    };
  }
</script>

<script lang="ts">
  /**
   * Slide montado só quando está ativo e chega perto da área visível. Até lá, um
   * `.deck-slide` vazio (mesma proporção 16:9) fica em skeleton. Depois de montado,
   * o próprio DeckSlide mantém o skeleton de fontes e imagem até carregarem.
   */
  import type { ComponentProps } from 'svelte';
  import { whenVisible } from '../actions/lazy';
  import { skeleton } from '../actions/skeleton';
  import DeckSlide from './DeckSlide.svelte';

  const DESMONTAR_AO_FECHAR_MS = 220;

  let { ativo = true, ...props }: ComponentProps<typeof DeckSlide> & { ativo?: boolean } = $props();
  let visible = $state(false);
  let placeholder = $state<HTMLDivElement>();

  $effect(() => {
    if (!ativo) {
      if (!visible) return;
      // Espera a transição de fechamento da mesa (~160 ms) terminar antes de
      // desmontar, evitando piscar skeleton enquanto a mesa some.
      const timer = setTimeout(() => {
        visible = false;
      }, DESMONTAR_AO_FECHAR_MS);
      return () => clearTimeout(timer);
    }
    if (visible || !placeholder) return;
    const controller = new AbortController();
    let cancelarFila: (() => void) | undefined;
    void whenVisible(placeholder, '120px', controller.signal).then(() => {
      if (controller.signal.aborted) return;
      cancelarFila = agendarMontagem(() => {
        if (!controller.signal.aborted) visible = true;
      });
    });
    return () => {
      controller.abort();
      cancelarFila?.();
    };
  });
</script>

{#if visible}
  <DeckSlide imageLoading="lazy" {...props} />
{:else}
  <div class="deck-slide" bind:this={placeholder} use:skeleton={ativo} aria-hidden="true"></div>
{/if}
