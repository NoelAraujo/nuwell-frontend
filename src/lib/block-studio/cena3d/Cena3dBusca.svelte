<script lang="ts">
  import Icon from '../../components/Icon.svelte';

  let { valor = $bindable(''), rotulo }: { valor: string; rotulo: string } = $props();
</script>

<label class="cena3d-busca">
  <Icon name="search" />
  <input type="search" bind:value={valor} placeholder={rotulo} aria-label={rotulo} autocomplete="off" />
</label>

<style>
  .cena3d-busca {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 0 10px;
    border: 1px solid var(--line-strong, var(--line));
    border-radius: var(--radius-sm);
    background: var(--panel);
    color: var(--muted);
  }
  .cena3d-busca:focus-within {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .cena3d-busca :global(svg) {
    width: 16px;
    height: 16px;
    flex: none;
  }
  .cena3d-busca input {
    flex: 1;
    min-width: 0;
    min-height: 34px;
    border: 0;
    background: transparent;
    color: var(--ink);
    outline: none;
  }
</style>
