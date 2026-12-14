<script lang="ts">
  import { contentScale } from '../../zoom/contentScale.svelte';
  import { editor } from '../../state/editor.svelte';
  import { registrarCameraPalco } from './cameraPalco';
  import type { BlockData } from '../../types';
  import { equationLatex } from '../../math/equationLatex';
  import {
    analisarExpressao,
    configuracoesCandidato,
    renderizarCandidato,
    selecionarCandidato,
  } from './graficos/index';
  import type { VisualizacaoHandle } from './graficos/tipos';
  import { ehCandidatoHeatmap } from './heatmap/tipos';
  import { assinaturaDaEquacao, opcoesDaEquacao, tituloDoGrafico } from './graficos/receita';
  import { coresAtivas3D, estiloVisual3D } from './graficos/estilo3d';
  import { usarVisualizacaoCanvas } from './visualizacaoCanvas.svelte';
  import 'katex/dist/katex.min.css';
  import '../../../../vendor/equation-engine/origem/src/lib/math/ode-field/canvas-tokens.css';
  import './equacao.css';
  let { data, slideContentScale = 1 }: { data: BlockData['equacao']; slideContentScale?: number } = $props();
  let host = $state<HTMLDivElement>();

  /** Escolhe o gráfico da expressão (o mapa de calor é outra visualização) e o desenha no canvas. */
  async function desenharGrafico(canvas: HTMLElement, sinal: AbortSignal): Promise<VisualizacaoHandle> {
    const receita = data;
    const analise = await analisarExpressao(equationLatex(receita));
    if (sinal.aborted) throw new DOMException('Renderização cancelada.', 'AbortError');
    const analiseDoGrafico = {
      ...analise,
      candidates: analise.candidates.filter((candidate) => !ehCandidatoHeatmap(candidate)),
    };
    const { candidato } = selecionarCandidato(analiseDoGrafico, String(receita.grafico?.familia ?? 'auto'));
    if (!candidato)
      throw new Error(
        analise.errors[0]?.message ?? analise.rejection?.reason ?? 'Esta expressão não possui um gráfico disponível.',
      );
    const schema = await configuracoesCandidato(candidato);
    if (sinal.aborted) throw new DOMException('Renderização cancelada.', 'AbortError');
    return renderizarCandidato(canvas, {
      candidate: candidato.plotCandidate,
      settings: opcoesDaEquacao(receita, schema),
      signal: sinal,
    });
  }

  const visualizacao = usarVisualizacaoCanvas({
    host: () => host,
    assinatura: () => assinaturaDaEquacao(data),
    chaveCamera: () =>
      JSON.stringify([
        equationLatex(data),
        data.grafico?.familia ?? 'auto',
        data.grafico?.opcoes?.cameraView ?? 'isometric',
        data.grafico?.opcoes?.camera3d ?? null,
      ]),
    desenhar: desenharGrafico,
    ajuste: () => data.grafico,
    layout: () => ({ title: tituloDoGrafico(data.grafico), fontScale: contentScale.value * slideContentScale }),
    ajustarAoCriar: true,
  });

  $effect(() => {
    const container = host;
    const slideId = editor.slide?.id;
    const blockId = container?.closest<HTMLElement>('[data-block]')?.dataset.block;
    if (!container?.closest('#main-preview') || slideId == null || !blockId) return;
    return registrarCameraPalco(slideId, blockId, () => visualizacao.handle?.getCamera?.() ?? null);
  });

  const ehCena3D = $derived(visualizacao.handle?.capabilities?.scene === true);
  const estilo3d = $derived(ehCena3D ? estiloVisual3D(data.grafico?.opcoes) : 'default');
  const cores3d = $derived(ehCena3D ? coresAtivas3D(data.grafico?.opcoes) : null);

  // Pausa a animação quando o gráfico sai da tela.
  $effect(() => {
    const atual = visualizacao.handle;
    const container = host;
    if (!atual?.pause || !container) return;
    const observador = new IntersectionObserver((entradas) => {
      for (const entrada of entradas) atual.pause?.(!entrada.isIntersecting);
    });
    observador.observe(container);
    return () => observador.disconnect();
  });
</script>

<div
  class="equation-slide-visualization eq-plot"
  data-plot-style={estilo3d}
  style:--eq-plot-bg={cores3d?.background}
  style:--eq-plot-mesh={cores3d?.mesh}
  style:--eq-plot-accent={cores3d?.accent}
  aria-label={String(data.grafico?.opcoes?.description || 'Gráfico da equação')}
  aria-busy={visualizacao.carregando}
  bind:this={host}
></div>
{#if visualizacao.erro}<p class="equation-visualization-error" role="status">{visualizacao.erro}</p>{/if}
