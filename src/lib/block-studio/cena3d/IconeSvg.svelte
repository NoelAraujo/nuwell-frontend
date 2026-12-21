<script lang="ts">
  let { d, tamanho = 18 }: { d: string; tamanho?: number } = $props();
</script>

<svg
  class="cena3d-icone"
  viewBox="0 0 24 24"
  width={tamanho}
  height={tamanho}
  fill="none"
  stroke="currentColor"
  stroke-width="1.7"
  stroke-linecap="round"
  stroke-linejoin="round"
  aria-hidden="true"
  style:width="{tamanho}px"
  style:height="{tamanho}px"
>
  <path {d} />
</svg>

<style>
  .cena3d-icone {
    flex: none;
  }
</style>
