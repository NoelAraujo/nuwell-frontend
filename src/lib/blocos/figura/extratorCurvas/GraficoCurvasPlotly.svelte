<script lang="ts">
  import { onDestroy } from 'svelte';
  import { accent } from '../../../state/accent.svelte';
  import { tema } from '../../../state/tema.svelte';
  import type { DadosCurvasExtraidas } from './tipos';

  let {
    dados,
    interativo = true,
  }: {
    dados: DadosCurvasExtraidas;
    interativo?: boolean;
  } = $props();

  let container = $state<HTMLDivElement>();
  let erro = $state('');

  interface PlotlyLike {
    react: (
      el: HTMLElement,
      data: unknown[],
      layout: Record<string, unknown>,
      config: Record<string, unknown>,
    ) => Promise<unknown>;
    purge: (el: HTMLElement) => void;
  }

  interface TokensGrafico {
    texto: string;
    grade: string;
    acento: string;
    painel: string;
    fonte: string;
  }

  let plotlyRef: PlotlyLike | null = null;

  function lerTokenCss(el: HTMLElement, nome: string, fallback: string): string {
    const valorEl = getComputedStyle(el).getPropertyValue(nome).trim();
    if (valorEl) return valorEl;
    return getComputedStyle(document.documentElement).getPropertyValue(nome).trim() || fallback;
  }

  function lerTokensGrafico(el: HTMLElement): TokensGrafico {
    return {
      texto: lerTokenCss(el, '--deck-ink', 'currentColor'),
      grade: lerTokenCss(el, '--line', 'currentColor'),
      acento: lerTokenCss(el, '--accent', 'currentColor'),
      painel: lerTokenCss(el, '--panel', 'transparent'),
      fonte: lerTokenCss(el, '--font-ui', 'sans-serif'),
    };
  }

  function montarLayout(d: DadosCurvasExtraidas, tokens: TokensGrafico): Record<string, unknown> {
    return {
      autosize: true,
      paper_bgcolor: 'transparent',
      plot_bgcolor: 'transparent',
      font: { color: tokens.texto, family: tokens.fonte, size: 12 },
      hoverlabel: {
        bgcolor: tokens.painel,
        bordercolor: tokens.grade,
        font: { color: tokens.texto, family: tokens.fonte },
      },
      margin: { l: 52, r: 20, t: d.title ? 36 : 16, b: 44 },
      ...(d.title ? { title: { text: d.title, font: { size: 14, color: tokens.texto } } } : {}),
      xaxis: {
        title: d.xLabel || undefined,
        gridcolor: tokens.grade,
        zerolinecolor: tokens.grade,
        ...(d.xRange ? { range: d.xRange } : {}),
      },
      yaxis: {
        title: d.yLabel || undefined,
        gridcolor: tokens.grade,
        zerolinecolor: tokens.grade,
        ...(d.yRange ? { range: d.yRange } : {}),
      },
      legend: { orientation: 'h', y: -0.2 },
    };
  }

  $effect(() => {
    const el = container;
    void tema.value;
    void accent.value;
    const d = dados;
    const inter = interativo;
    if (!el || !d?.traces?.length) return;

    let ativo = true;
    erro = '';

    void import('plotly.js-dist-min')
      .then((mod) => {
        if (!ativo || !el) return;
        const Plotly = ((mod as { default?: PlotlyLike }).default ?? mod) as PlotlyLike;
        plotlyRef = Plotly;

        const tokens = lerTokensGrafico(el);
        const plotData = d.traces.map((trace) => ({
          type: 'scatter',
          mode: 'lines',
          name: trace.name,
          x: trace.x,
          y: trace.y,
          line: {
            color: trace.color || tokens.acento,
            width: 2.5,
            ...(trace.dash ? { dash: trace.dash } : {}),
          },
        }));

        return Plotly.react(el, plotData, montarLayout(d, tokens), {
          responsive: true,
          displayModeBar: inter,
          staticPlot: !inter,
          displaylogo: false,
        });
      })
      .catch((cause) => {
        if (!ativo) return;
        console.warn('[nuwell:curvas] Falha ao renderizar gráfico Plotly:', cause);
        erro = 'Não foi possível renderizar o gráfico interativo das curvas.';
      });

    return () => {
      ativo = false;
    };
  });

  onDestroy(() => {
    if (container && plotlyRef) {
      try {
        plotlyRef.purge(container);
      } catch {}
    }
  });
</script>

<div class="d-curve-plotly">
  {#if erro}
    <p class="d-curve-error" role="alert">{erro}</p>
  {:else}
    <div bind:this={container} class="d-curve-canvas"></div>
  {/if}
</div>

<style>
  .d-curve-plotly {
    width: 100%;
    height: 100%;
    min-height: 0;
    display: flex;
    flex-direction: column;
    background: var(--panel);
    border-radius: var(--deck-radius, 0.6cqw);
    overflow: hidden;
  }

  .d-curve-canvas {
    flex: 1 1 auto;
    width: 100%;
    height: 100%;
    min-height: 160px;
  }

  .d-curve-error {
    margin: auto;
    color: var(--danger);
    font-size: var(--deck-font-secundario);
  }
</style>
