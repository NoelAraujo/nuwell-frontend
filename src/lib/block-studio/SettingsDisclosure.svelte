<script lang="ts">
  import type { Snippet } from 'svelte';

  let {
    title,
    summary = '',
    summaryContent,
    open = false,
    name,
    children,
  }: {
    title: string;
    summary?: string;
    summaryContent?: Snippet;
    open?: boolean;
    name?: string;
    children: Snippet;
  } = $props();
</script>

<details class="settings-disclosure" {open} {name}>
  <summary>
    <strong>{title}</strong>
    {#if summaryContent}{@render summaryContent()}{:else if summary}<span>{summary}</span>{/if}
  </summary>
  <div class="settings-disclosure-content">
    {@render children()}
  </div>
</details>

<style>
  .settings-disclosure {
    min-width: 0;
    border-block-start: 1px solid var(--line);
  }

  .settings-disclosure > summary {
    display: flex;
    align-items: center;
    gap: 9px;
    min-height: 42px;
    cursor: pointer;
    list-style: none;
  }

  .settings-disclosure > summary::-webkit-details-marker {
    display: none;
  }

  .settings-disclosure > summary::before {
    content: '';
    width: 6px;
    height: 6px;
    flex: none;
    margin-inline: 3px;
    border: solid currentColor;
    border-width: 0 1.5px 1.5px 0;
    transform: rotate(-45deg);
  }

  .settings-disclosure[open] > summary::before {
    transform: rotate(45deg);
  }

  .settings-disclosure > summary > span {
    margin-inline-start: auto;
    color: var(--muted);
    font-size: 12px;
    font-variant-numeric: tabular-nums;
    text-align: end;
  }

  .settings-disclosure > summary:hover {
    color: var(--accent);
  }

  .settings-disclosure-content {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
    min-width: 0;
    padding-block: 4px 10px;
  }

  .settings-disclosure-content :global(.studio-control-stack) {
    gap: 12px;
  }

  .settings-disclosure-content :global(.settings-row) {
    margin-block: 0;
  }
</style>
