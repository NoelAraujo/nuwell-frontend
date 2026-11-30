<script lang="ts">
  import { sessaoEstudio } from '../sessao.svelte';
  import { equationLatex } from '../../math/equationLatex';
  import { estadoResolucao } from '../../state/editorResolucao.svelte';
  import { analisarExpressao, type PlotCandidate } from './graficos/index';
  import { ehCandidatoHeatmap } from './heatmap/tipos';
  import { rotuloDaFerramenta } from './resolucaoJanela';
  const latex = $derived(sessaoEstudio.rascunho?.type === 'equacao' ? equationLatex(sessaoEstudio.rascunho.data) : '');
  let ferramentas = $state<PlotCandidate[]>([]);
  $effect(() => {
    const source = latex;
    let cancelado = false;
    void analisarExpressao(source).then((analysis) => {
      if (!cancelado) ferramentas = analysis.candidates.filter((c) => c.kind === 'tool' && !ehCandidatoHeatmap(c));
    });
    return () => {
      cancelado = true;
    };
  });
</script>

{#if ferramentas.length}
  <section class="eq-detected-tools" aria-label="Ferramentas matemáticas detectadas">
    <p class="studio-control-note">Ferramentas reconhecidas nesta expressão</p>
    <!-- A janela de resolução mora FORA do estúdio (ResolucaoHost, no App): dentro dele, os estilos
         globais de botão do estúdio deformariam as alças de redimensionar da janela. -->
    <div class="studio-control-actions">
      {#each ferramentas as tool (tool.id)}<button
          type="button"
          data-math-tool={tool.id}
          onclick={() => estadoResolucao.abrir(tool, latex)}
        >
          {rotuloDaFerramenta(tool)}
        </button>{/each}
    </div>
  </section>
{/if}

<style>
  .eq-detected-tools {
    margin-top: 20px;
  }
</style>
