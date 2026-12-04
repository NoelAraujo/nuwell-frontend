<script lang="ts">
  import LatexMath from './LatexMath.svelte';
  import { accent as corDestaqueAtual } from '../block-studio/cores';
  import { lerCorHarmonica } from '../coresHarmonicas';
  import { resolverCorInline, resolverParMarcador } from '../math/coresInline';
  import { parseRichText, type RichTextPart } from '../math/mathText';
  import { accent } from '../state/accent.svelte';
  import { ACENTO_OPCOES } from '../state/editorViewPreferences';
  import { hifenizarTexto } from '../text/hyphenation';
  let {
    text,
    hyphenate = false,
    preserveLineBreaks = false,
  }: { text: string; hyphenate?: boolean; preserveLineBreaks?: boolean } = $props();
  // Texto com fórmulas ($…$, \(…\), $$…$$) e formatação (\textbf, \emph, \textit,
  // \underline, \texttt, \textcolor, \colorbox). O modelo fica numa linha só: espaço entre nós viraria texto no uso inline.
  const parts = $derived(parseRichText(text));
  const destaque = $derived.by(() => {
    const id = accent.value;
    const opcao = ACENTO_OPCOES.find((item) => item.value === id);
    if (opcao && opcao.amostra.startsWith('#')) return opcao.amostra;
    return corDestaqueAtual();
  });
  function corTextoCss(cor: string | undefined): string | undefined {
    if (!cor) return undefined;
    if (lerCorHarmonica(cor)) return cor;
    return resolverCorInline(cor, destaque);
  }
</script>

<!-- prettier-ignore -->
{#snippet render(lista: RichTextPart[])}{#each lista as part, index (index)}{#if 'formato' in part}{#if part.formato === 'negrito'}<strong>{@render render(part.partes)}</strong>{:else if part.formato === 'italico'}<em>{@render render(part.partes)}</em>{:else if part.formato === 'codigo'}<code class="inline-code">{@render render(part.partes)}</code>{:else if part.formato === 'cor'}<span class="inline-color" style:color={corTextoCss(part.cor)}>{@render render(part.partes)}</span>{:else if part.formato === 'marcador'}{@const par = part.cor ? resolverParMarcador(part.cor, destaque) : undefined}<mark class="inline-mark" style:--mark-light={par?.light} style:--mark-dark={par?.dark}>{@render render(part.partes)}</mark>{:else}<u>{@render render(part.partes)}</u>{/if}{:else if part.latex !== undefined}<span class:math-display={part.display} data-equacao-latex={part.latex}><LatexMath latex={part.latex} display={part.display} /></span>{:else}{#each (hyphenate ? hifenizarTexto(part.text) : part.text).split('\n') as line, lineIndex (lineIndex)}{#if lineIndex > 0}<br style:display={preserveLineBreaks ? 'initial' : undefined} />{/if}{line}{/each}{/if}{/each}{/snippet}{@render render(
  parts,
)}

<style>
  .inline-code {
    font-family: var(--font-mono, ui-monospace, monospace);
    font-size: 0.9em;
    padding: 0.05em 0.28em;
    border-radius: 0.22em;
    background: color-mix(in srgb, currentColor 9%, transparent);
  }

  :global(.inline-mark) {
    color: inherit;
    background-color: var(--mark-light);
    padding: 0;
    border-radius: 0.14em;
    box-decoration-break: clone;
    -webkit-box-decoration-break: clone;
  }

  :global(html[data-theme='dark'] .inline-mark),
  :global([data-slide-bg-tone='dark'] .inline-mark),
  :global(.blk-bg-dark .inline-mark) {
    background-color: var(--mark-dark, var(--mark-light));
  }

  :global([data-slide-bg-tone='light'] .inline-mark),
  :global(.blk-bg-light .inline-mark) {
    background-color: var(--mark-light);
  }
</style>
