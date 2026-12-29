<script lang="ts">
  import { getContext } from 'svelte';
  import { skeleton } from '../actions/skeleton';
  import { CHAVE_CONTEXTO_MINIATURA, carregarMathLive, converterFormula, mathLivePronto } from '../math/mathLive';
  import { stripMathDelimiters, mathLiveLatex } from '../math/equationLatex';

  let { latex, display = true }: { latex: string; display?: boolean } = $props();
  const formula = $derived(mathLiveLatex(stripMathDelimiters(latex)));
  const emMiniatura = getContext<boolean>(CHAVE_CONTEXTO_MINIATURA) === true;

  // O conversor chega sob demanda (`math/mathLive.ts`). Até lá, a fórmula fica em
  // skeleton com o próprio LaTeX como recheio, para o espaço já existir; se o
  // download falhar, o LaTeX aparece como texto em vez de um skeleton eterno.
  const jaCarregado = mathLivePronto();
  let mathLive = $state(jaCarregado);
  let falhou = $state(false);
  if (!jaCarregado)
    carregarMathLive().then(
      (modulo) => {
        mathLive = modulo;
      },
      () => {
        falhou = true;
      },
    );

  const convertida = $derived(mathLive ? converterFormula(mathLive, formula, display, !emMiniatura) : null);
  const markup = $derived(convertida?.markup ?? '');
  const mathml = $derived(convertida?.mathml ?? '');
</script>

{#if mathLive}
  <span class="latex-math" data-latex={formula}>
    <span aria-hidden="true">
      <!-- eslint-disable svelte/no-at-html-tags -- markup MathML/HTML gerado pelo conversor MathLive -->{@html markup}<!-- eslint-enable svelte/no-at-html-tags -->
    </span>{#if !emMiniatura}<span class="visually-hidden">
        <math xmlns="http://www.w3.org/1998/Math/MathML">
          <!-- eslint-disable svelte/no-at-html-tags -- MathML gerado pelo conversor MathLive -->{@html mathml}<!-- eslint-enable svelte/no-at-html-tags -->
        </math>
      </span>{/if}
  </span>
{:else}
  <span class="latex-math" data-latex={formula} use:skeleton={!falhou}>{formula}</span>
{/if}
