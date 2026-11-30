<script lang="ts">
  import ColorControl from '../../components/ColorControl.svelte';
  import SettingsSlider from '../../components/SettingsSlider.svelte';
  import {
    coresPersonalizadas3D,
    estiloVisual3D,
    velocidadeRotacao3D,
    type CoresPersonalizadas3D,
  } from './graficos/estilo3d';
  import type { GraficoCapacidades as CapabilitySet, GraficoSerie as Serie } from './graficos/tipos';

  type SeriesStyle = Partial<Pick<Serie, 'color' | 'width' | 'dash' | 'visible' | 'markers'>>;
  let {
    config,
    capabilities,
    series,
    ready = false,
    onchange,
    onreset,
  }: {
    config: Record<string, unknown>;
    capabilities: CapabilitySet;
    series: Serie[];
    ready?: boolean;
    onchange: (key: string, value: unknown) => void;
    onreset: () => void;
  } = $props();

  const value = <T,>(key: string, fallback: T): T => (config[key] as T | undefined) ?? fallback;
  const dashOptions: [string, string][] = [
    ['solid', 'Contínua'],
    ['dash', 'Tracejada'],
    ['dot', 'Pontilhada'],
  ];
  const axisScales: [string, string][] = [
    ['linear', 'Linear'],
    ['log', 'Logarítmica'],
  ];
  const precisionValue = $derived.by(() => {
    const current = config.hoverPrecision;
    return typeof current === 'number' && Number.isInteger(current) && current >= 0 && current <= 8
      ? String(current)
      : 'auto';
  });
  const exportScaleValue = $derived(
    [1, 2, 3].includes(Number(config.exportScale)) ? String(Number(config.exportScale)) : '1',
  );
  /** Os estilos por série gravados em `config.seriesStyles`; o motor aceita um objeto solto. */
  function estilosDeSerie(): Record<string, SeriesStyle> {
    const estilos = config.seriesStyles;
    return estilos && typeof estilos === 'object' ? (estilos as Record<string, SeriesStyle>) : {};
  }
  function setStyle(key: string, prop: keyof SeriesStyle, next: unknown) {
    const styles = estilosDeSerie();
    onchange('seriesStyles', { ...styles, [key]: { ...styles[key], [prop]: next } });
  }
  function styleFor(serie: Serie): SeriesStyle {
    return estilosDeSerie()[serie.key] ?? {};
  }
  const axes = [
    { id: 'X', title: 'Eixo X' },
    { id: 'Y', title: 'Eixo Y' },
    { id: 'Z', title: 'Eixo Z' },
  ];
  const visualStyle = $derived(estiloVisual3D(config));
  const customColors = $derived(coresPersonalizadas3D(config));
  const autoRotate = $derived(config.autoRotate === true);
  const rotateSpeed = $derived(velocidadeRotacao3D(config));
  function setCustomColor(key: keyof CoresPersonalizadas3D, color: string) {
    onchange('customColors', { ...customColors, [key]: color });
  }
</script>

{#snippet seta()}
  <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
    <path d="m5 7 5 5 5-5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" />
  </svg>
{/snippet}

<div class="eq-advanced-options">
  {#if capabilities.legend}
    <fieldset class="eq-axis-group">
      <legend>Legenda</legend>
      <label class="eq-option-row">
        <span>Mostrar legenda</span>
        <button
          type="button"
          class="settings-switch studio-settings-switch"
          role="switch"
          aria-label="Mostrar legenda"
          aria-checked={Boolean(value('showLegend', true))}
          onclick={() => onchange('showLegend', !value('showLegend', true))}
        >
          <span></span>
        </button>
      </label>
      {#if value('showLegend', true)}
        <div class="eq-option-field">
          <label for="eq-legend-position">Posição da legenda</label>
          <div class="eq-config-select-wrap">
            <select
              id="eq-legend-position"
              class="settings-choice"
              value={value('legendPosition', 'top-right')}
              onchange={(event) => onchange('legendPosition', event.currentTarget.value)}
            >
              <option value="top-right">Superior direita</option><option value="top-left">
                Superior esquerda
              </option><option value="bottom-right">Inferior direita</option><option value="bottom-left">
                Inferior esquerda
              </option><option value="right">Fora: à direita</option><option value="bottom">Abaixo do gráfico</option>
            </select>{@render seta()}
          </div>
        </div>
      {/if}
    </fieldset>
  {/if}

  {#if capabilities.curves}
    <fieldset class="eq-axis-group">
      <legend>Curvas</legend>
      {#each series as serie (serie.key)}
        {@const style = styleFor(serie)}
        <div class="eq-series">
          <h4>
            <span class="eq-series-swatch" style={`--series-color:${style.color ?? serie.color}`}></span>{serie.name}
          </h4>
          <div class="eq-series-controls">
            <div class="eq-color-field">
              <span>Cor</span><ColorControl
                label={`Cor de ${serie.name}`}
                value={style.color ?? serie.color}
                oninput={(color) => setStyle(serie.key, 'color', color)}
              />
            </div>
            <div class="eq-option-field">
              <label for={`eq-dash-${serie.key}`}>Linha</label>
              <div class="eq-config-select-wrap">
                <select
                  id={`eq-dash-${serie.key}`}
                  class="settings-choice"
                  value={style.dash ?? serie.dash}
                  onchange={(event) => setStyle(serie.key, 'dash', event.currentTarget.value)}
                >
                  {#each dashOptions as [v, text] (v)}<option value={v}>{text}</option>{/each}
                </select>{@render seta()}
              </div>
            </div>
          </div>
          <SettingsSlider
            id={`eq-width-${serie.key}`}
            label="Espessura"
            min={1}
            max={8}
            step={1}
            value={style.width ?? serie.width}
            oninput={(n) => setStyle(serie.key, 'width', n)}
          />
          <label class="eq-option-row">
            <span>Visível</span><button
              type="button"
              class="settings-switch studio-settings-switch"
              role="switch"
              aria-label={`Visível: ${serie.name}`}
              aria-checked={style.visible ?? serie.visible}
              onclick={() => setStyle(serie.key, 'visible', !(style.visible ?? serie.visible))}
            >
              <span></span>
            </button>
          </label>
          <label class="eq-option-row">
            <span>Marcadores</span><button
              type="button"
              class="settings-switch studio-settings-switch"
              role="switch"
              aria-label={`Marcadores: ${serie.name}`}
              aria-checked={style.markers ?? serie.markers}
              onclick={() => setStyle(serie.key, 'markers', !(style.markers ?? serie.markers))}
            >
              <span></span>
            </button>
          </label>
        </div>
      {/each}
    </fieldset>
  {/if}

  {#if capabilities.cartesian || capabilities.scene}
    <fieldset class="eq-axis-group">
      <legend>Eixos</legend>
      {#each axes as axis (axis.id)}
        {#if axis.id !== 'Z' || capabilities.scene}
          <section class="eq-axis-options" aria-label={axis.title}>
            <h4>{axis.title}</h4>
            <label class="eq-option-field">
              <span>Título</span><input
                aria-label={`Nome do eixo ${axis.id}`}
                class="eq-text-input"
                type="text"
                value={value(`axis${axis.id}Title`, '')}
                placeholder="Automático"
                oninput={(event) => onchange(`axis${axis.id}Title`, event.currentTarget.value)}
              />
            </label>
            <label class="eq-option-field">
              <span>Unidade</span><input
                aria-label={`Unidade do eixo ${axis.id}`}
                class="eq-text-input"
                type="text"
                value={value(`axis${axis.id}Unit`, '')}
                placeholder="Ex.: m, s, kg"
                oninput={(event) => onchange(`axis${axis.id}Unit`, event.currentTarget.value)}
              />
            </label>
            <div class="eq-option-field">
              <label for={`eq-scale-${axis.id}`}>Escala</label>
              <div class="eq-config-select-wrap">
                <select
                  id={`eq-scale-${axis.id}`}
                  class="settings-choice"
                  value={value(`axis${axis.id}Scale`, 'linear')}
                  onchange={(event) => onchange(`axis${axis.id}Scale`, event.currentTarget.value)}
                >
                  {#each axisScales as [v, text] (v)}<option value={v}>{text}</option>{/each}
                </select>{@render seta()}
              </div>
            </div>
          </section>
        {/if}
      {/each}
    </fieldset>
  {/if}

  <fieldset class="eq-axis-group">
    <legend>Interação</legend>
    {#if capabilities.plotly}<div class="eq-option-field">
        <label for="eq-hover-mode">Destaque ao passar o cursor</label>
        <div class="eq-config-select-wrap">
          <select
            id="eq-hover-mode"
            class="settings-choice"
            value={value('hoverMode', 'closest')}
            onchange={(event) => onchange('hoverMode', event.currentTarget.value)}
          >
            <option value="closest">Ponto mais próximo</option>{#if capabilities.compare}<option value="compare">
                Comparar todas as curvas
              </option>{/if}<option value="none">Desativado</option>
          </select>{@render seta()}
        </div>
      </div>
      {#if capabilities.cartesian || capabilities.scene}<div class="eq-option-field">
          <label for="eq-hover-precision">Precisão do valor</label>
          <div class="eq-config-select-wrap">
            <select
              id="eq-hover-precision"
              class="settings-choice"
              value={precisionValue}
              onchange={(event) =>
                onchange(
                  'hoverPrecision',
                  event.currentTarget.value === 'auto' ? 'auto' : Number(event.currentTarget.value),
                )}
            >
              <option value="auto">Automática</option>{#each [0, 1, 2, 3, 4, 5, 6, 7, 8] as n (n)}<option
                  value={String(n)}
                >
                  {n}
                  {n === 1 ? 'casa decimal' : 'casas decimais'}
                </option>{/each}
            </select>{@render seta()}
          </div>
        </div>
      {/if}{/if}
    {#if capabilities.cartesian}<div class="eq-option-field">
        <label for="eq-drag-mode">Arrastar para</label>
        <div class="eq-config-select-wrap">
          <select
            id="eq-drag-mode"
            class="settings-choice"
            value={value('dragMode', 'zoom')}
            onchange={(event) => onchange('dragMode', event.currentTarget.value)}
          >
            <option value="zoom">Ampliar região</option><option value="pan">Mover gráfico</option>
          </select>{@render seta()}
        </div>
      </div>{/if}
    {#if capabilities.scene}
      <div class="eq-option-field">
        <label for="eq-visual-style">Estilo visual</label>
        <div class="eq-config-select-wrap">
          <select
            id="eq-visual-style"
            class="settings-choice"
            value={visualStyle}
            onchange={(event) => onchange('visualStyle', event.currentTarget.value)}
          >
            <option value="default">Padrão</option>
            <option value="editorial">Editorial (fundo branco)</option>
            <option value="blueprint">Blueprint</option>
            <option value="custom">Personalizado</option>
          </select>
          {@render seta()}
        </div>
      </div>
      {#if visualStyle === 'custom'}
        <div class="eq-custom-3d-colors">
          <div class="eq-color-field">
            <span>Fundo</span><ColorControl
              label="Cor de fundo 3D"
              value={customColors.background}
              oninput={(color) => setCustomColor('background', color)}
            />
          </div>
          <div class="eq-color-field">
            <span>Malha</span><ColorControl
              label="Cor da malha 3D"
              value={customColors.mesh}
              oninput={(color) => setCustomColor('mesh', color)}
            />
          </div>
          <div class="eq-color-field">
            <span>Eixos e destaque</span><ColorControl
              label="Cor dos eixos e destaque 3D"
              value={customColors.accent}
              oninput={(color) => setCustomColor('accent', color)}
            />
          </div>
        </div>
      {/if}
      <label class="eq-option-row">
        <span>Rotação automática</span>
        <button
          type="button"
          class="settings-switch studio-settings-switch"
          role="switch"
          aria-label="Rotação automática"
          aria-checked={autoRotate}
          onclick={() => onchange('autoRotate', !autoRotate)}
        >
          <span></span>
        </button>
      </label>
      {#if autoRotate}
        <div class="eq-option-field">
          <label for="eq-rotate-speed">Velocidade da rotação</label>
          <div class="eq-config-select-wrap">
            <select
              id="eq-rotate-speed"
              class="settings-choice"
              value={rotateSpeed}
              onchange={(event) => onchange('autoRotateSpeed', event.currentTarget.value)}
            >
              <option value="slow">Lenta</option>
              <option value="normal">Normal</option>
              <option value="fast">Rápida</option>
            </select>
            {@render seta()}
          </div>
        </div>
      {/if}
      <div class="eq-option-field">
        <label for="eq-camera-view">Vista inicial</label>
        <div class="eq-config-select-wrap">
          <select
            id="eq-camera-view"
            class="settings-choice"
            value={value('cameraView', 'isometric')}
            onchange={(event) => onchange('cameraView', event.currentTarget.value)}
          >
            <option value="isometric">Isométrica</option><option value="top">De cima</option><option value="front">
              Frontal
            </option><option value="side">Lateral</option>
          </select>{@render seta()}
        </div>
      </div>
    {/if}
    <button type="button" class="eq-reset-view" disabled={!ready} onclick={onreset}>Restaurar vista</button>
  </fieldset>

  <fieldset class="eq-axis-group">
    <legend>Exportação</legend>
    <div class="eq-option-field">
      <label for="eq-export-scale">Resolução do PNG</label>
      <div class="eq-config-select-wrap">
        <select
          id="eq-export-scale"
          class="settings-choice"
          value={exportScaleValue}
          onchange={(event) => onchange('exportScale', Number(event.currentTarget.value))}
        >
          <option value="1">Padrão</option><option value="2">Alta (2×)</option><option value="3">
            Muito alta (3×)
          </option>
        </select>{@render seta()}
      </div>
    </div>
    {#if capabilities.plotly}<div class="eq-option-field">
        <label for="eq-export-background">Fundo</label>
        <div class="eq-config-select-wrap">
          <select
            id="eq-export-background"
            class="settings-choice"
            value={value('exportBackground', 'white')}
            onchange={(event) => onchange('exportBackground', event.currentTarget.value)}
          >
            <option value="white">Branco</option><option value="transparent">Transparente</option>
          </select>{@render seta()}
        </div>
      </div>
    {/if}
  </fieldset>
  <label class="eq-option-field eq-description">
    <span>Descrição da figura <small>(opcional)</small></span><textarea
      class="eq-text-input"
      rows="3"
      value={value('description', '')}
      oninput={(event) => onchange('description', event.currentTarget.value)}></textarea>
  </label>
</div>

<style>
  .eq-advanced-options {
    min-width: 0;
  }
  .eq-advanced-options .eq-axis-group {
    margin-top: 28px;
  }
  .eq-option-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    min-height: 46px;
    padding: 8px 0;
    color: var(--ink);
    font-size: var(--font-size-md);
  }
  .eq-option-field {
    display: grid;
    gap: 7px;
    min-width: 0;
    margin: 12px 0;
    color: var(--ink);
    font-size: var(--font-size-md);
  }
  .eq-option-field > span,
  .eq-option-field > label {
    font-weight: 600;
  }
  .eq-text-input {
    box-sizing: border-box;
    width: 100%;
    min-width: 0;
    min-height: 40px;
    padding: 9px 11px;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-md);
    background: var(--panel);
    color: var(--ink);
    font: inherit;
  }
  .eq-text-input:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  textarea.eq-text-input {
    resize: vertical;
  }
  .eq-series {
    padding: 12px 0 4px;
  }
  .eq-series + .eq-series {
    margin-top: 14px;
  }
  .eq-series h4,
  .eq-axis-options h4 {
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 0 0 8px;
    color: var(--ink);
    font-size: var(--font-size-md);
    font-weight: 700;
  }
  .eq-series-swatch {
    width: 12px;
    height: 12px;
    border-radius: 50%;
    background: var(--series-color);
  }
  .eq-series-controls {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 0;
    align-items: end;
  }
  .eq-color-field {
    display: grid;
    gap: 7px;
    margin: 12px 0;
    color: var(--ink);
    font-size: var(--font-size-md);
  }
  .eq-axis-options {
    padding: 8px 0;
  }
  .eq-axis-options + .eq-axis-options {
    margin-top: 8px;
  }
  .eq-axis-options h4 {
    margin-bottom: 4px;
  }
  .eq-reset-view {
    min-height: 40px;
    padding: 8px 12px;
    border: 0;
    border-radius: 4px;
    background: var(--selected);
    color: var(--ink);
    font: inherit;
    cursor: pointer;
  }
  .eq-reset-view:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .eq-description {
    margin-top: 28px;
  }
  @media (max-width: 360px) {
    .eq-series-controls {
      grid-template-columns: minmax(0, 1fr);
      gap: 0;
    }
  }
</style>
