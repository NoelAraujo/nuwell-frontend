<script lang="ts">
  interface Props {
    pt: boolean;
    mostrarSubstituir: boolean;
    termoBusca: string;
    termoSubstituir: string;
    indiceBusca: number;
    totalOcorrencias: number;
    inputEl?: HTMLInputElement;
    ontogglesubstituir: () => void;
    onresetindice: () => void;
    onirpara: (delta: -1 | 1) => void;
    onfechar: () => void;
    onsubstituiratual: () => void;
    onsubstituirtodas: () => void;
  }

  let {
    pt,
    mostrarSubstituir,
    termoBusca = $bindable(),
    termoSubstituir = $bindable(),
    indiceBusca,
    totalOcorrencias,
    inputEl = $bindable(),
    ontogglesubstituir,
    onresetindice,
    onirpara,
    onfechar,
    onsubstituiratual,
    onsubstituirtodas,
  }: Props = $props();
</script>

<div class="md-find-bar" role="search">
  <div class="md-find-row">
    <button
      type="button"
      class="md-find-btn"
      title={pt ? 'Mostrar/ocultar substituir (Ctrl/Cmd+H)' : 'Toggle replace (Ctrl/Cmd+H)'}
      onclick={ontogglesubstituir}
    >
      {mostrarSubstituir ? '▾' : '▸'}
    </button>
    <input
      bind:this={inputEl}
      type="search"
      class="md-find-input"
      bind:value={termoBusca}
      placeholder={pt ? 'Buscar no Markdown…' : 'Find in Markdown…'}
      oninput={onresetindice}
      onkeydown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          onirpara(e.shiftKey ? -1 : 1);
        } else if (e.key === 'Escape') {
          e.preventDefault();
          onfechar();
        }
      }}
    />
    <span class="md-find-count">
      {termoBusca.trim() ? (totalOcorrencias ? `${(indiceBusca % totalOcorrencias) + 1}/${totalOcorrencias}` : '0/0') : ''}
    </span>
    <button type="button" class="md-find-btn" disabled={!totalOcorrencias} onclick={() => onirpara(-1)}>↑</button>
    <button type="button" class="md-find-btn" disabled={!totalOcorrencias} onclick={() => onirpara(1)}>↓</button>
    <button type="button" class="md-find-btn" aria-label={pt ? 'Fechar busca' : 'Close find'} onclick={onfechar}>
      ✕
    </button>
  </div>
  {#if mostrarSubstituir}
    <div class="md-find-row">
      <input
        type="text"
        class="md-find-input"
        bind:value={termoSubstituir}
        placeholder={pt ? 'Substituir por…' : 'Replace with…'}
        onkeydown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            onsubstituiratual();
          } else if (e.key === 'Escape') {
            e.preventDefault();
            onfechar();
          }
        }}
      />
      <button type="button" class="md-find-btn" disabled={!totalOcorrencias} onclick={onsubstituiratual}>
        {pt ? 'Substituir' : 'Replace'}
      </button>
      <button type="button" class="md-find-btn" disabled={!totalOcorrencias} onclick={onsubstituirtodas}>
        {pt ? 'Todas' : 'All'}
      </button>
    </div>
  {/if}
</div>
