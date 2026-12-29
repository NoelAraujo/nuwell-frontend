<script lang="ts" module>
  /**
   * No Svelte 5, atribuir `visible = true` agenda a montagem para a microtask
   * seguinte — medir `performance.now()` no laço não enxergaria o custo real.
   * Limitar a contagem por quadro garante que nunca montem 30+ miniaturas juntas.
   */
  const MONTAGENS_POR_QUADRO = 2;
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
    // Espera dois quadros quando a fila acorda do zero, garantindo que o clique
    // que abriu a mesa pinte a transição antes do primeiro lote de miniaturas.
    if (!quadroFila) {
      quadroFila = requestAnimationFrame(() => {
        quadroFila = requestAnimationFrame(processarFila);
      });
    }
    return () => {
      const idx = filaMontagem.indexOf(montar);
      if (idx >= 0) filaMontagem.splice(idx, 1);
    };
  }
</script>

<script lang="ts">
  /**
   * Slide montado só quando está ativo e chega perto da área visível. Até lá, um
   * `.deck-slide` vazio (mesma proporção 16:9) fica como espaço leve sem custo de
   * animação em centenas de itens fora da tela. Depois de montado, o próprio
   * DeckSlide mantém o skeleton de fontes e imagem até carregarem.
   */
  import { setContext, type ComponentProps } from 'svelte';
  import { whenVisible } from '../actions/lazy';
  import { CHAVE_CONTEXTO_MINIATURA } from '../math/mathLive';
  import DeckSlide from './DeckSlide.svelte';

  const DESMONTAR_AO_FECHAR_MS = 220;

  setContext(CHAVE_CONTEXTO_MINIATURA, true);

  let { ativo = true, ...props }: ComponentProps<typeof DeckSlide> & { ativo?: boolean } = $props();
  let visible = $state(false);
  let placeholder = $state<HTMLDivElement>();

  $effect(() => {
    if (!ativo) {
      if (!visible) return;
      // Espera a transição de fechamento da mesa (~160 ms) terminar antes de
      // desmontar, evitando piscar vazio enquanto a mesa some.
      const timer = setTimeout(() => {
        visible = false;
      }, DESMONTAR_AO_FECHAR_MS);
      return () => clearTimeout(timer);
    }
    if (visible || !placeholder) return;
    const alvo = placeholder;
    const controller = new AbortController();
    let cancelarFila: (() => void) | undefined;
    // Adia o registro no IntersectionObserver para o quadro seguinte ao clique,
    // evitando trabalho síncrono em 200+ itens no frame em que a mesa abre.
    const quadro = requestAnimationFrame(() => {
      if (controller.signal.aborted) return;
      void whenVisible(alvo, '120px', controller.signal).then(() => {
        if (controller.signal.aborted) return;
        cancelarFila = agendarMontagem(() => {
          if (!controller.signal.aborted) visible = true;
        });
      });
    });
    return () => {
      cancelAnimationFrame(quadro);
      controller.abort();
      cancelarFila?.();
    };
  });
</script>

{#if visible}
  <DeckSlide imageLoading="lazy" {...props} />
{:else}
  <div class="deck-slide" bind:this={placeholder} aria-hidden="true"></div>
{/if}
