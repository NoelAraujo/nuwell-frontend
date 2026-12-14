<script lang="ts">
  import { acoesGrafico, uiEquacao } from './ui.svelte';
  import { sessaoEstudio } from '../sessao.svelte';
  import SettingsSlider from '../../components/SettingsSlider.svelte';
  import CamposDoEsquema from './CamposDoEsquema.svelte';
  import SeletorConfig from './SeletorConfig.svelte';
  import EquacaoOpcoesAvancadas from './EquacaoOpcoesAvancadas.svelte';
  import type { EquacaoGrafico } from './graficos/tipos';
  import './controles.css';

  let { mostrarTitulo = true }: { mostrarTitulo?: boolean } = $props();
  const dados = $derived(sessaoEstudio.rascunho?.type === 'equacao' ? sessaoEstudio.rascunho.data : null);
  const config = $derived<EquacaoGrafico>(dados?.grafico ?? {});
  const opcoes = $derived(config.opcoes ?? {});
  const graficoAtivo = $derived(config.ativo === true);
  const ajusteFigura = $derived(config.ajuste ?? 'contain');
  const zoomFigura = $derived(Number(config.zoom ?? 100));
  const PADROES: Record<string, unknown> = {
    showTitle: true,
    showGrid: true,
    showAxisLabels: true,
    showLegend: true,
    showColorbar: true,
    enforce1to1: false,
    palette: 'bicolor',
  };
  const campos = $derived(
    (uiEquacao.schema?.fields ?? [])
      .filter((field) => field.key !== 'showLegend')
      .filter(
        (field) =>
          !field.modes || field.modes.includes(String(opcoes.viewMode ?? uiEquacao.defaults.viewMode ?? 'phase')),
      )
      // `semantics` é o sinal estável de "campo de janela"; a dica do motor é texto traduzido e muda de redação.
      .map((field) => (field.semantics === 'window' ? { ...field, hint: undefined } : field)),
  );
  function valor(key: string) {
    const legacy: Record<string, unknown> = { windowXMin: config.xMin, windowXMax: config.xMax };
    return opcoes[key] ?? legacy[key] ?? uiEquacao.defaults[key] ?? PADROES[key] ?? '';
  }
  function atualizar(key: string, value: unknown) {
    const proximasOpcoes = { ...opcoes, [key]: value };
    if (key === 'cameraView') delete proximasOpcoes.camera3d;
    sessaoEstudio.atualizarDados({ grafico: { ...config, opcoes: proximasOpcoes } });
  }
  function atualizarConfig(key: string, value: unknown) {
    sessaoEstudio.atualizarDados({
      grafico: { ...config, [key]: value },
      ...(key === 'ativo' && value === true && dados?.heatmap?.ativo
        ? { heatmap: { ...dados.heatmap, ativo: false } }
        : {}),
    });
  }
</script>

<div class="studio-control-stack eq-config eq-detected-controls">
  <div class="settings-row eq-config-toggle">
    <div>
      <b>Ativar gráfico</b>
      <p>Mostrar a figura gerada a partir da expressão.</p>
    </div>
    <button
      class="settings-switch studio-settings-switch"
      type="button"
      role="switch"
      aria-label="Ativar gráfico"
      aria-checked={graficoAtivo}
      onclick={() => atualizarConfig('ativo', !graficoAtivo)}
    >
      <span></span>
    </button>
  </div>
  <fieldset class="eq-graph-settings" disabled={!graficoAtivo}>
    <legend class="sr-only">Ajustes do gráfico</legend>
    <div class="studio-control-field">
      <span>Ajuste da figura</span>
      <div class="studio-control-choice" role="group" aria-label="Ajuste da figura">
        <button
          type="button"
          aria-pressed={ajusteFigura === 'contain'}
          onclick={() => atualizarConfig('ajuste', 'contain')}
        >
          Conter
        </button>
        <button type="button" aria-pressed={ajusteFigura === 'fill'} onclick={() => atualizarConfig('ajuste', 'fill')}>
          Preencher bloco
        </button>
      </div>
    </div>
    <SettingsSlider
      id="eq-figure-zoom"
      label="Zoom da figura"
      min={50}
      max={200}
      step={1}
      value={zoomFigura}
      format={(value) => `${value}%`}
      oninput={(value) => atualizarConfig('zoom', value)}
    />
    <label class="studio-control-field eq-config-select" for="eq-config-representacao">
      <span id="eq-config-representacao-label">Representação detectada</span>
      <SeletorConfig
        id="eq-config-representacao"
        rotuloId="eq-config-representacao-label"
        valor={String(config.familia ?? 'auto')}
        opcoes={[
          { value: 'auto', label: 'Detectar da expressão' },
          ...uiEquacao.candidatos.map((c) => ({ value: c.id, label: c.label })),
        ]}
        onchange={(value) => atualizarConfig('familia', value)}
      />
    </label>
    {#if uiEquacao.ativo && uiEquacao.candidatos.length}<p class="studio-control-note" role="status">
        {uiEquacao.candidatos.find((c) => c.id === uiEquacao.ativo)?.label}
      </p>{/if}
    <CamposDoEsquema {campos} {valor} padrao={(chave) => uiEquacao.defaults[chave]} onchange={atualizar} />
    {#if mostrarTitulo}
      <label class="studio-control-field eq-visualization-title-field" for="eq-graph-title">
        <span>Título do gráfico</span>
        <input
          id="eq-graph-title"
          type="text"
          value={String(config.titulo ?? '')}
          oninput={(event) => atualizarConfig('titulo', event.currentTarget.value)}
        />
      </label>
    {/if}
    <EquacaoOpcoesAvancadas
      config={{ ...uiEquacao.defaults, ...opcoes }}
      capabilities={uiEquacao.capabilities}
      series={uiEquacao.series}
      ready={uiEquacao.pronto}
      onchange={atualizar}
      onreset={() => acoesGrafico.atual?.restaurarVista()}
    />
  </fieldset>
  {#if uiEquacao.interativo}
    <div class="studio-control-actions">
      <button
        type="button"
        onclick={() => {
          uiEquacao.pausado = !uiEquacao.pausado;
          acoesGrafico.atual?.pausar(uiEquacao.pausado);
        }}
      >
        {uiEquacao.pausado ? 'Retomar animação' : 'Pausar animação'}
      </button>
      <button type="button" onclick={() => acoesGrafico.atual?.limpar()}>Limpar trajetórias</button>
    </div>
    <p class="studio-control-note">Arraste para mover a vista e clique no campo para acompanhar uma trajetória.</p>
  {/if}
</div>
