<script lang="ts">
  import { estadoEstudio } from '../../state/editorStudio.svelte';
  import { idioma } from '../../state/idioma.svelte';
  import SettingsDisclosure from '../SettingsDisclosure.svelte';
  import type { FerramentaEquacao } from './ui.svelte';
  import DeducaoConfig from './deducao/DeducaoConfig.svelte';
  import EquacaoAcoes from './EquacaoAcoes.svelte';
  import EquacaoConfig from './EquacaoConfig.svelte';
  import EquacaoEdicao from './EquacaoEdicao.svelte';
  import EquacaoHeatmapConfig from './EquacaoHeatmapConfig.svelte';
  import EquacaoFerramentas from './EquacaoFerramentas.svelte';

  /** Painel de controles da ferramenta ativa do estúdio de equação. */
  const ferramenta = $derived(estadoEstudio.ferramentaAtiva as FerramentaEquacao | '');
</script>

{#if ferramenta === 'latex' || ferramenta === 'steps'}
  <EquacaoEdicao {ferramenta} />
  {#if ferramenta === 'latex'}<EquacaoFerramentas />{/if}
{:else if ferramenta === 'deducao'}
  <DeducaoConfig />
{:else if ferramenta === 'plot'}
  <EquacaoConfig />
  <SettingsDisclosure title={idioma.atual === 'en-US' ? 'Generate and export' : 'Gerar e exportar'}>
    <EquacaoAcoes />
  </SettingsDisclosure>
{:else if ferramenta === 'equationHeatmap'}
  <EquacaoHeatmapConfig />
{:else if ferramenta === 'annotate'}
  <div data-annotation-controls>
    <p class="studio-control-note eq-annotation-panel-empty">
      Use a vista Bloco para selecionar trechos e adicionar anotações.
    </p>
  </div>
{/if}
