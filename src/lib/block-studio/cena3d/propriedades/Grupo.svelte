<script lang="ts">
  import type { Snippet } from 'svelte';
  import { gruposAbertos } from './abertos.svelte';

  let {
    id,
    titulo,
    padrao = true,
    children,
  }: { id: string; titulo: string; padrao?: boolean; children: Snippet } = $props();

  const aberto = $derived(gruposAbertos[id] ?? padrao);
</script>

<details class="c3p-grupo" open={aberto} ontoggle={(e) => (gruposAbertos[id] = e.currentTarget.open)}>
  <summary>{titulo}</summary>
  <div class="c3p-corpo">{@render children()}</div>
</details>
