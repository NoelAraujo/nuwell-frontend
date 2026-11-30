<script lang="ts">
  import { onMount } from 'svelte';
  import MathText from '../../components/MathText.svelte';
  import { runsFor } from './modelo.js';
  import { hifenizarTexto } from '../../text/hyphenation';
  import { fontFor, loadFont } from './fontes.js';
  import type { TitleMark } from './tipos';
  let {
    text,
    marks = [],
    editable = false,
    blockId,
    field,
  }: {
    text: string;
    marks?: TitleMark[];
    editable?: boolean;
    blockId: string;
    field: 'titulo' | 'subtitulo';
  } = $props();
  const runs = $derived(runsFor(text, marks));
  let mounted = $state(false);
  onMount(() => {
    mounted = true;
  });
  $effect(() => {
    if (!mounted) return;
    for (const id of new Set(marks.map((m) => m.font).filter((id): id is string => Boolean(id))))
      loadFont(id).catch(() => {});
  });
</script>

{#snippet rich()}
  {#if marks.length}{#each runs as run, index (index)}<span
        style:color={run.color || (run.accent ? 'var(--titulo-accent)' : 'inherit')}
        style:background={typeof run.highlight === 'string'
          ? run.highlight
          : run.highlight
            ? 'var(--titulo-highlight)'
            : 'transparent'}
        style:font-family={fontFor(run.font)?.family || 'inherit'}
        style:font-weight={run.bold ? '700' : 'inherit'}
        style:vertical-align={run.superscript ? 'super' : run.subscript ? 'sub' : 'baseline'}
        style:font-size={run.superscript || run.subscript ? '0.7em' : 'inherit'}
      >
        {hifenizarTexto(run.text)}
      </span>{/each}{:else}{#if editable}{text}{:else}<MathText {text} preserveLineBreaks hyphenate />{/if}{/if}
{/snippet}
{#if editable}
  {#key text}<span
      class="titulo-texto inline-content-field"
      contenteditable="plaintext-only"
      role="textbox"
      tabindex="0"
      aria-label={`Editar ${field}`}
      aria-multiline="true"
      data-inline-block={blockId}
      data-inline-field={field}
      data-inline-original={text}
      spellcheck="true"
    >
      {@render rich()}
    </span>{/key}
{:else}<span class="titulo-texto">{@render rich()}</span>{/if}

<style>
  .titulo-texto {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .titulo-texto[contenteditable] {
    cursor: text;
    caret-color: var(--accent);
  }
  .titulo-texto:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 3px;
  }
</style>
