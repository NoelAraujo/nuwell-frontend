<script lang="ts">
  import LatexMath from '../../components/LatexMath.svelte';
  import { equationFormatting } from '../../math/equationFormatting';
  import { equationLatex } from '../../math/equationLatex';
  import { sessaoEstudio } from '../sessao.svelte';
  import EquacaoMapaCalor from './EquacaoMapaCalor.svelte';

  let { compacto = false }: { compacto?: boolean } = $props();
  const dados = $derived(sessaoEstudio.rascunho?.type === 'equacao' ? sessaoEstudio.rascunho.data : null);
  const aparencia = $derived(sessaoEstudio.rascunho?.type === 'equacao' ? sessaoEstudio.rascunho.aparencia : undefined);
  const formato = $derived(equationFormatting(dados, aparencia));
  const latex = $derived(dados ? equationLatex(dados) : '');
  const ativo = $derived(dados?.heatmap?.ativo === true);
</script>

{#if dados}
  <div
    class="eq-preview"
    class:is-embedded={compacto}
    style:--equation-size={`${formato.tamanho}px`}
    style:--equation-color={formato.cor ?? 'var(--ink)'}
    style:--equation-align={formato.alinhamento}
    style:justify-content={formato.posicaoVertical}
  >
    {#if !ativo}
      <div class="eq-live">
        <div class="eq-expression-surface"><LatexMath {latex} /></div>
        {#if dados.legenda}<p class="eq-caption">{dados.legenda}</p>{/if}
        {#if !compacto}<p class="eq-help">Ative o mapa de calor para visualizar a matriz.</p>{/if}
      </div>
    {:else}
      <div class="eq-plot-wrap">
        {#if !compacto}<div class="eq-plot-head">
            <strong>Mapa de calor da matriz</strong>
            <span>{latex || '—'}</span>
          </div>{/if}
        <EquacaoMapaCalor data={dados} mostrarEstado />
      </div>
    {/if}
  </div>
{/if}
