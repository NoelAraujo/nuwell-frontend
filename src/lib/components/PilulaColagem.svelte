<script lang="ts">
  import { onMount } from 'svelte';

  let { ancora, nomes, atual, escolher, fechar }: {
    ancora: HTMLElement;
    nomes: string[];
    atual: number;
    escolher: (i: number) => void;
    fechar: () => void;
  } = $props();

  let barra: HTMLElement;
  let x = $state(0);
  let y = $state(0);
  let prazo: ReturnType<typeof setTimeout>;
  function adiar() { clearTimeout(prazo); }
  function contar() { adiar(); prazo = setTimeout(fechar, 10000); }
  onMount(() => {
    function posicionar() {
      const pai = barra.offsetParent;
      if (!pai || !ancora.isConnected) return;
      const caixa = pai.getBoundingClientRect();
      const alvo = ancora.getBoundingClientRect();
      x = Math.max(0, Math.min(caixa.width - barra.offsetWidth, alvo.left - caixa.left + (alvo.width - barra.offsetWidth) / 2));
      const abaixo = alvo.bottom - caixa.top + 8;
      y = abaixo + barra.offsetHeight <= caixa.height ? abaixo : Math.max(0, alvo.top - caixa.top - barra.offsetHeight - 8);
    }
    const observer = new ResizeObserver(posicionar);
    observer.observe(barra);
    observer.observe(ancora);
    window.addEventListener('scroll', posicionar, true);
    contar();
    return () => {
      adiar();
      observer.disconnect();
      window.removeEventListener('scroll', posicionar, true);
    };
  });
</script>

<div class="pilula-colagem" role="group" aria-label="Opções de colagem" bind:this={barra}
  style:left={x + 'px'} style:top={y + 'px'} onpointerenter={adiar} onpointerleave={contar}
  onfocusin={adiar} onfocusout={contar}>
  {#each nomes as nome, i (i)}
    <button type="button" aria-pressed={i === atual} onclick={() => escolher(i)}>
      {i === atual ? '✓ ' : ''}{nome}
    </button>
  {/each}
  <button type="button" aria-label="Fechar opções de colagem" onclick={fechar}>×</button>
</div>

<style>
  .pilula-colagem {
    position: absolute;
    z-index: var(--layer-menu);
    display: flex;
    flex-wrap: wrap;
    max-width: 100%;
    padding: 4px;
    gap: 2px;
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: 14px;
    box-shadow: var(--shadow-float);
  }
  button {
    display: flex;
    justify-content: flex-start;
    text-align: left;
    border: 0;
    min-height: 0;
    padding: 6px 10px;
    border-radius: var(--radius-pill);
    font: 500 var(--font-size-sm) var(--font-ui);
    background: transparent;
    color: var(--ink);
    cursor: pointer;
  }
  button:hover { background: var(--surface-hover); }
  button[aria-pressed='true'] { background: var(--accent); color: var(--ink-inverse); }
</style>
