<script lang="ts">
  import type { BlockData } from '../../types';
  import { contentScale } from '../../zoom/contentScale.svelte';
  import { assinaturaMapaCalor } from './heatmap/assinatura';
  import { renderizarHeatmap } from './heatmap/render';
  import { usarVisualizacaoCanvas } from './visualizacaoCanvas.svelte';
  import 'katex/dist/katex.min.css';
  import './equacao.css';

  let {
    data,
    slideContentScale = 1,
    isSlide = false,
    mostrarEstado = false,
  }: {
    data: BlockData['equacao'];
    slideContentScale?: number;
    isSlide?: boolean;
    mostrarEstado?: boolean;
  } = $props();
  let host = $state<HTMLDivElement>();

  const visualizacao = usarVisualizacaoCanvas({
    host: () => host,
    assinatura: () => assinaturaMapaCalor(data),
    desenhar: (canvas, sinal) => {
      // O texto KaTeX (o `\cdot`, expoentes) herda o font-size do slide, que cresce com o zoom; as matrizes são em px fixos.
      // Sem cancelar a escala herdada, a 420% o texto ficava 4x maior que as matrizes e quebrava o layout. O zoom atua só no transform.
      canvas.style.fontSize = 'calc(1em / var(--deck-content-scale, 1) / var(--deck-slide-content-scale, 1))';
      return renderizarHeatmap(canvas, data, sinal);
    },
    // O tamanho vem só da escala global (transform em `ajustarCanvasVisualizacao`), limitada ao tamanho do bloco.
    ajuste: () => ({ ...data.heatmap, escalaGlobal: contentScale.value * slideContentScale }),
    // `fontScale` fixo: somá-lo ao transform ampliaria o rótulo duas vezes.
    layout: () => ({ title: data.heatmap?.titulo ?? '', fontScale: 1 }),
  });
</script>

<div
  class="eq-plot"
  class:equation-slide-visualization={isSlide}
  aria-label="Mapa de calor da matriz"
  aria-busy={visualizacao.carregando}
  bind:this={host}
></div>
{#if mostrarEstado && visualizacao.carregando}<p class="eq-help" role="status">Gerando mapa de calor…</p>{/if}
{#if visualizacao.erro}<p class="equation-visualization-error" role="status">{visualizacao.erro}</p>{/if}
