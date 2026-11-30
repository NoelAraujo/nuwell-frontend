<script lang="ts">
  import { tick } from 'svelte';
  import { carregarMathLive, converterFormula } from '../../../math/mathLive';
  import MathText from '../../../components/MathText.svelte';
  import { sanitizarEnunciadoHtml, sanitizarLatexEnunciado } from './sanitizarEnunciado';

  /** `html` é o enunciado composto (blocos vinculados + pergunta); sem ele, cai no texto puro com fórmulas. */
  let { html = '', texto = '' }: { html?: string; texto?: string } = $props();

  let raiz = $state<HTMLDivElement>();
  const limpo = $derived(sanitizarEnunciadoHtml(html));

  // As fórmulas chegam como `<span class="atv-math" data-latex>`; o MathLive (sob demanda) as desenha no lugar.
  $effect(() => {
    if (!limpo) return;
    const alvo = raiz;
    if (!alvo) return;
    let ativo = true;
    void tick().then(async () => {
      const marcadores = [...alvo.querySelectorAll<HTMLElement>('.atv-math[data-latex]')];
      if (!marcadores.length) return;
      try {
        const mathLive = await carregarMathLive();
        if (!ativo) return;
        for (const marcador of marcadores) {
          const latex = sanitizarLatexEnunciado(marcador.dataset.latex ?? '');
          const { markup } = converterFormula(mathLive, latex, marcador.dataset.display === '1');
          marcador.innerHTML = markup;
          marcador.classList.add('is-pronta');
        }
      } catch {
        /* sem o MathLive a fórmula fica como texto LaTeX, legível */
      }
    });
    return () => {
      ativo = false;
    };
  });
</script>

{#if limpo}
  <!-- eslint-disable-next-line svelte/no-at-html-tags -- HTML sanitizado por sanitizarEnunciadoHtml (allowlist). -->
  <div class="enunciado" bind:this={raiz}>{@html limpo}</div>
{:else if texto}
  <p class="enunciado-texto"><MathText text={texto} /></p>
{/if}

<style>
  .enunciado {
    display: flex;
    flex-direction: column;
    gap: 0.6em;
    min-width: 0;
    overflow-wrap: anywhere;
    line-height: 1.4;
  }
  .enunciado :global(h2) {
    margin: 0;
    font-size: 1.1em;
  }
  .enunciado :global(h3) {
    margin: 0;
    font-size: 1em;
  }
  .enunciado :global(p),
  .enunciado :global(ul),
  .enunciado :global(ol),
  .enunciado :global(figure),
  .enunciado :global(blockquote),
  .enunciado :global(pre) {
    margin: 0;
  }
  .enunciado :global(ul),
  .enunciado :global(ol) {
    padding-inline-start: 1.3em;
  }
  .enunciado :global(.atv-pergunta) {
    font-weight: 700;
    font-size: 1.05em;
  }
  .enunciado :global(.atv-math[data-display='1']) {
    display: block;
    overflow-x: auto;
    text-align: center;
    padding: 0.2em 0;
  }
  .enunciado :global(.atv-eq) {
    display: flex;
    flex-direction: column;
    gap: 0.3em;
  }
  .enunciado :global(img) {
    display: block;
    max-width: 100%;
    height: auto;
    border-radius: 6px;
    margin-inline: auto;
  }
  .enunciado :global(figcaption) {
    text-align: center;
    font-size: 0.85em;
    color: var(--muted);
    margin-top: 0.3em;
  }
  .enunciado :global(pre) {
    overflow-x: auto;
    padding: 0.7em;
    border-radius: 6px;
    background: color-mix(in srgb, var(--ink) 7%, transparent);
    font-size: 0.85em;
  }
  .enunciado :global(table) {
    border-collapse: collapse;
    max-width: 100%;
    display: block;
    overflow-x: auto;
  }
  .enunciado :global(th),
  .enunciado :global(td) {
    border: 1px solid var(--line);
    padding: 0.3em 0.6em;
  }
  .enunciado :global(blockquote) {
    padding-inline-start: 0.8em;
    border-inline-start: 3px solid var(--line);
  }
  .enunciado :global(.atv-caixa) {
    padding: 0.6em 0.8em;
    border: 1px solid var(--line);
    border-radius: 6px;
  }
  .enunciado-texto {
    margin: 0;
    font-weight: 700;
    overflow-wrap: anywhere;
  }
</style>
