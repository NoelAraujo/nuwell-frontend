<script lang="ts">
  import { pontoDoPonteiro } from './geometria';
  import type { DadosObjeto3d } from './modelo';

  /** Um rótulo sobre o modelo. No modo de edição de rótulos a caixa pode ser arrastada. */
  let {
    rotulo,
    largura,
    altura,
    editavel = false,
    retanguloDoCanvas,
    aomudar,
  }: {
    rotulo: DadosObjeto3d['rotulos'][number];
    largura: number;
    altura: number;
    editavel?: boolean;
    retanguloDoCanvas: () => DOMRect;
    aomudar?: (caixa: { x: number; y: number }) => void;
  } = $props();

  const estiloDeCaixa = $derived({ x: `${rotulo.caixa.x * 100}%`, y: `${rotulo.caixa.y * 100}%` });
  /** Espaço até a borda do bloco: a caixa se desloca para dentro quando não cabe à direita ou embaixo. */
  const espaco = $derived({ x: `${(1 - rotulo.caixa.x) * largura}px`, y: `${(1 - rotulo.caixa.y) * altura}px` });

  const capturando = (e: PointerEvent & { currentTarget: HTMLElement }) =>
    e.currentTarget.hasPointerCapture(e.pointerId);
  function iniciar(e: PointerEvent & { currentTarget: HTMLElement }) {
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function arrastar(e: PointerEvent & { currentTarget: HTMLElement }) {
    if (!capturando(e)) return;
    e.preventDefault();
    e.stopPropagation();
    aomudar?.(pontoDoPonteiro(e.clientX, e.clientY, retanguloDoCanvas()));
  }
  function soltar(e: PointerEvent & { currentTarget: HTMLElement }) {
    if (capturando(e)) e.currentTarget.releasePointerCapture(e.pointerId);
  }
</script>

{#if editavel}
  <button
    type="button"
    class="object3d-rotulo editavel"
    style:left={estiloDeCaixa.x}
    style:top={estiloDeCaixa.y}
    style:--espaco-x={espaco.x}
    style:--espaco-y={espaco.y}
    aria-label={`Mover rótulo ${rotulo.texto}`}
    onpointerdown={iniciar}
    onpointermove={arrastar}
    onpointerup={(e) => {
      e.stopPropagation();
      soltar(e);
    }}
    onpointercancel={soltar}
  >
    {rotulo.texto}
  </button>
{:else}
  <span
    class="object3d-rotulo"
    style:left={estiloDeCaixa.x}
    style:top={estiloDeCaixa.y}
    style:--espaco-x={espaco.x}
    style:--espaco-y={espaco.y}
  >
    {rotulo.texto}
  </span>
{/if}

<style>
  .object3d-rotulo {
    position: absolute;
    width: max-content;
    max-width: 40%;
    transform: translate(min(0px, calc(var(--espaco-x) - 100%)), min(0px, calc(var(--espaco-y) - 100%)));
    overflow-wrap: anywhere;
    background: var(--panel);
    color: var(--ink);
    border: 1px solid var(--line);
    border-radius: 4px;
    padding: 0.35em 0.6em;
    pointer-events: none;
    font: inherit;
    font-size: min(calc(14px * var(--deck-slide-content-scale, 1) * var(--deck-content-scale, 1)), max(10px, 8cqmin));
  }
  .object3d-rotulo.editavel {
    pointer-events: auto;
    touch-action: none;
    cursor: move;
  }
  .object3d-rotulo.editavel:hover {
    background: var(--hover, var(--panel));
  }
  .object3d-rotulo.editavel:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
</style>
