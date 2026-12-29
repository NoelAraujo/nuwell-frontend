<script lang="ts">
  import { idioma } from '../../state/idioma.svelte';

  let { disabled = false, onclick }: { disabled?: boolean; onclick: () => void } = $props();
  const pt = $derived(idioma.atual === 'pt-BR');
</script>

<button type="button" class="dash-icon-btn" {onclick} {disabled} aria-label={pt ? 'Fechar' : 'Close'}>
  <svg
    class="dash-ico"
    viewBox="0 0 16 16"
    fill="none"
    stroke="currentColor"
    stroke-width="1.5"
    stroke-linecap="round"
  >
    <path d="M4 4l8 8M12 4l-8 8" />
  </svg>
</button>
