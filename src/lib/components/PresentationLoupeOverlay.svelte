<script lang="ts">
  /**
   * Lupa interativa ao vivo para imagens no modo de apresentação.
   * Quando ativa, acompanha o ponteiro sobre qualquer `<img>` visível dentro
   * do slide e exibe uma lente ampliada (2.2×) sem alterar o layout do slide.
   */
  let {
    ativo = false,
    container,
    zoom = 2.2,
  }: {
    ativo: boolean;
    container: HTMLElement | undefined;
    zoom?: number;
  } = $props();

  let visivel = $state(false);
  let lensX = $state(0);
  let lensY = $state(0);
  let imgSrc = $state('');
  let bgWidth = $state(0);
  let bgHeight = $state(0);
  let bgPosX = $state(0);
  let bgPosY = $state(0);

  const LENS_SIZE = 210;
  const HALF = LENS_SIZE / 2;

  function escaparUrlCss(url: string): string {
    return url.replaceAll('\\', '\\\\').replaceAll('"', '\\"');
  }

  function onPointerMove(event: PointerEvent) {
    if (!ativo || !container) {
      visivel = false;
      return;
    }
    const alvo = document.elementFromPoint(event.clientX, event.clientY);
    const img = alvo instanceof HTMLImageElement && container.contains(alvo) ? alvo : null;
    if (!img || !img.currentSrc) {
      visivel = false;
      return;
    }
    const rect = img.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      visivel = false;
      return;
    }
    const fator = zoom > 0 ? zoom : 2.2;
    const relX = Math.max(0, Math.min(rect.width, event.clientX - rect.left));
    const relY = Math.max(0, Math.min(rect.height, event.clientY - rect.top));
    imgSrc = img.currentSrc;
    lensX = event.clientX - HALF;
    lensY = event.clientY - HALF;
    bgWidth = rect.width * fator;
    bgHeight = rect.height * fator;
    bgPosX = -(relX * fator - HALF);
    bgPosY = -(relY * fator - HALF);
    visivel = true;
  }

  function ocultarLupa() {
    visivel = false;
  }

  $effect(() => {
    if (!ativo) visivel = false;
  });
</script>

<svelte:window onpointermove={onPointerMove} onpointerleave={ocultarLupa} onblur={ocultarLupa} />

{#if ativo && visivel && imgSrc}
  <div
    class="presentation-loupe-lens"
    aria-hidden="true"
    style:left={`${lensX}px`}
    style:top={`${lensY}px`}
    style:width={`${LENS_SIZE}px`}
    style:height={`${LENS_SIZE}px`}
    style:background-image={`url("${escaparUrlCss(imgSrc)}")`}
    style:background-size={`${bgWidth}px ${bgHeight}px`}
    style:background-position={`${bgPosX}px ${bgPosY}px`}
  ></div>
{/if}

<style>
  .presentation-loupe-lens {
    position: fixed;
    border-radius: 50%;
    border: 3px solid var(--accent);
    box-shadow:
      0 0 0 2px var(--panel),
      var(--shadow-elevated);
    background-repeat: no-repeat;
    background-color: var(--panel);
    pointer-events: none;
    z-index: var(--layer-window);
  }
</style>
