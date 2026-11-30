<script lang="ts">
  import LatexMath from './LatexMath.svelte';
  import { parseRichText, type RichTextPart } from '../math/mathText';
  import { hifenizarTexto } from '../text/hyphenation';
  let {
    text,
    hyphenate = false,
    preserveLineBreaks = false,
  }: { text: string; hyphenate?: boolean; preserveLineBreaks?: boolean } = $props();
  // Texto com fórmulas ($…$, \(…\), $$…$$) e formatação (\textbf, \emph, \textit,
  // \underline, \texttt). O modelo fica numa linha só: espaço entre nós viraria texto no uso inline.
  const parts = $derived(parseRichText(text));
</script>

{#snippet render(
  lista: RichTextPart[],
)}{#each lista as part, index (index)}{#if 'formato' in part}{#if part.formato === 'negrito'}<strong>
          {@render render(part.partes)}
        </strong>{:else if part.formato === 'italico'}<em>
          {@render render(part.partes)}
        </em>{:else if part.formato === 'codigo'}<code class="inline-code">
          {@render render(part.partes)}
        </code>{:else}<u>{@render render(part.partes)}</u>{/if}{:else if part.latex !== undefined}<span
        class:math-display={part.display}
        data-equacao-latex={part.latex}
      >
        <LatexMath latex={part.latex} display={part.display} />
      </span>{:else}{#each (hyphenate ? hifenizarTexto(part.text) : part.text).split('\n') as line, lineIndex (lineIndex)}{#if lineIndex > 0}<br
            style:display={preserveLineBreaks ? 'initial' : undefined}
          />{/if}{line}{/each}{/if}{/each}{/snippet}{@render render(parts)}

<style>
  .inline-code {
    font-family: var(--font-mono, ui-monospace, monospace);
    font-size: 0.9em;
    padding: 0.05em 0.28em;
    border-radius: 0.22em;
    background: color-mix(in srgb, currentColor 9%, transparent);
  }
</style>
