<script lang="ts">
  import { idioma } from '../../../state/idioma.svelte';
  import IconeSvg from '../IconeSvg.svelte';
  import { FERRAMENTAS, type Ferramenta } from './ferramentas';

  let { ferramenta, aoEscolher }: { ferramenta: Ferramenta; aoEscolher: (f: Ferramenta) => void } = $props();

  const pt = (br: string, en: string) => (idioma.atual === 'en-US' ? en : br);
</script>

<div
  class="ferramentas"
  role="toolbar"
  aria-label={pt('Ferramentas de desenho', 'Drawing tools')}
  aria-orientation="vertical"
>
  {#each FERRAMENTAS as f (f.id)}
    <button
      type="button"
      aria-pressed={ferramenta === f.id}
      aria-keyshortcuts={f.tecla}
      title={`${pt(...f.nome)} (${f.tecla})`}
      onclick={() => aoEscolher(f.id)}
    >
      <IconeSvg d={f.icone} tamanho={20} />
      <span>{pt(...f.nome)}</span>
      <kbd>{f.tecla}</kbd>
    </button>
  {/each}
</div>

<style>
  .ferramentas {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  button {
    position: relative;
    flex-direction: column;
    gap: 2px;
    width: 68px;
    min-height: 52px;
    padding: 6px 2px 4px;
    font-size: 11px;
    line-height: 1.15;
    text-align: center;
  }
  button[aria-pressed='true'] {
    border-color: var(--accent);
    background: var(--accent-soft);
    color: var(--accent-ink);
  }
  kbd {
    position: absolute;
    top: 2px;
    right: 4px;
    color: var(--muted);
    font: inherit;
    font-size: 10px;
  }
  @container (max-width: 560px) {
    .ferramentas {
      flex-direction: row;
      flex-wrap: wrap;
    }
  }
</style>
