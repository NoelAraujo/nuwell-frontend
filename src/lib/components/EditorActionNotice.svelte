<script lang="ts">
  import { onDestroy, untrack } from 'svelte';
  import { editor } from '../state/editor.svelte';
  import { idioma } from '../state/idioma.svelte';
  import Icon from './Icon.svelte';
  import { avisoSuprimido } from './editorActionNoticeFilter';

  let lastRevision = untrack(() => editor.actionRevision);
  let text = $state('');
  let visible = $state(false);
  let offerUndo = $state(false);
  let timeout: ReturnType<typeof setTimeout> | undefined;

  $effect(() => {
    const revision = editor.actionRevision;
    if (revision === lastRevision) return;
    lastRevision = revision;
    untrack(() => {
      // O card já informa o salvamento de notas. Janelas têm seus próprios avisos.
      const message = editor.announcement;
      if (!message || avisoSuprimido(message) || document.querySelector('dialog[open]')) return;
      clearTimeout(timeout);
      text = message;
      visible = true;
      offerUndo =
        !/^(desfeito|refeito|undone|redone|não foi possível|nao foi possivel|falha|erro|pdf\b|nenhum slide|todos os slides|could not|failed|error|unable to)/i.test(
          message,
        );
      timeout = setTimeout(() => {
        visible = false;
      }, 5500);
    });
  });

  onDestroy(() => clearTimeout(timeout));
</script>

{#if visible}
  <div class="editor-action-notice" role="status">
    <span>{text}</span>
    {#if offerUndo && editor.podeDesfazer}
      <button
        type="button"
        onclick={() => {
          visible = false;
          editor.desfazer();
        }}
      >
        {idioma.atual === 'pt-BR' ? 'Desfazer' : 'Undo'}
      </button>
    {/if}
    <button
      type="button"
      class="notice-close"
      aria-label={idioma.atual === 'pt-BR' ? 'Fechar aviso' : 'Dismiss notification'}
      onclick={() => {
        visible = false;
      }}
    >
      <Icon name="close" />
    </button>
  </div>
{/if}

<style>
  .editor-action-notice {
    position: fixed;
    z-index: var(--layer-notification);
    inset-inline-end: 20px;
    bottom: 56px;
    display: flex;
    align-items: center;
    gap: 12px;
    max-width: calc(100vw - 24px);
    padding: 8px 8px 8px 16px;
    border: 1px solid var(--toast-border);
    border-radius: var(--radius-control);
    background: var(--toast-bg);
    color: var(--toast-ink);
    box-shadow: var(--shadow-float);
    font-size: var(--font-size-md);
  }
  .editor-action-notice > span {
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .editor-action-notice button {
    flex-shrink: 0;
    min-height: 32px;
    padding: 4px 8px;
    border-color: transparent;
    border-radius: var(--radius-sm);
    background: transparent;
    color: var(--toast-action);
    font-size: var(--font-size-sm);
  }
  .editor-action-notice .notice-close {
    display: grid;
    place-items: center;
    width: 32px;
    height: 32px;
    padding: 4px;
    color: var(--toast-ink);
  }
  .notice-close :global(svg) {
    width: 15px;
    height: 15px;
  }
  @media (hover: hover) {
    .editor-action-notice button:hover {
      background: var(--toast-hover);
    }
  }
  @media (max-width: 720px) {
    .editor-action-notice {
      inset-inline-end: 12px;
      bottom: 80px;
    }
  }
</style>
