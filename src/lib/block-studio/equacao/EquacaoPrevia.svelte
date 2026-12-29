<script lang="ts">
  import { estadoEstudio } from '../../state/editorStudio.svelte';
  import { graficoAtivo, heatmapAtivo, type FerramentaEquacao } from './ui.svelte';
  import { sessaoEstudio } from '../sessao.svelte';
  import DeducaoPrevia from './deducao/DeducaoPrevia.svelte';
  import { deducaoAtiva } from './deducao/quadros';
  import EquacaoAnotacoes from './EquacaoAnotacoes.svelte';
  import EquacaoHeatmapPreview from './EquacaoHeatmapPreview.svelte';
  import EquacaoPreview from './EquacaoPreview.svelte';

  /**
   * Decide o que a área de prévia do estúdio mostra: a ferramenta de anotações
   * ou a prévia da expressão. `compacto` é a miniatura dentro do slide real.
   */
  let { compacto = false }: { compacto?: boolean } = $props();
  const FERRAMENTAS = new Set<FerramentaEquacao>(['latex', 'annotate', 'plot', 'equationHeatmap', 'steps', 'deducao']);
  const ferramenta = $derived<FerramentaEquacao>(
    FERRAMENTAS.has(estadoEstudio.ferramentaAtiva as FerramentaEquacao)
      ? (estadoEstudio.ferramentaAtiva as FerramentaEquacao)
      : 'latex',
  );
  const modo = $derived<FerramentaEquacao>(
    compacto || graficoAtivo() ? 'plot' : ferramenta === 'equationHeatmap' ? 'latex' : ferramenta,
  );
  const mostraDeducao = $derived(
    !graficoAtivo() &&
      (ferramenta === 'deducao' ||
        (compacto && sessaoEstudio.rascunho?.type === 'equacao' && Boolean(deducaoAtiva(sessaoEstudio.rascunho.data)))),
  );
  const mostraHeatmap = $derived(heatmapAtivo() || (!graficoAtivo() && ferramenta === 'equationHeatmap'));
</script>

{#if mostraHeatmap}
  <EquacaoHeatmapPreview {compacto} />
{:else if mostraDeducao}
  <DeducaoPrevia {compacto} />
{:else if compacto || ferramenta !== 'annotate' || graficoAtivo()}
  <EquacaoPreview {modo} {compacto} />
{:else}
  <EquacaoAnotacoes />
{/if}
