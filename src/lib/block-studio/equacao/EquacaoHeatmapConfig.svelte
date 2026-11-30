<script lang="ts">
  import { sessaoEstudio } from '../sessao.svelte';
  import { t } from '../i18n';
  import { HEATMAP_PALETTES } from '../../../../vendor/equation-engine/origem/src/lib/math/shared/heatmap-palettes';
  import EquacaoPaletaDropdown from './EquacaoPaletaDropdown.svelte';
  import type { EquacaoHeatmap } from './heatmap/tipos';
  import './controles.css';

  const dados = $derived(sessaoEstudio.rascunho?.type === 'equacao' ? sessaoEstudio.rascunho.data : null);
  const config = $derived<EquacaoHeatmap>(dados?.heatmap ?? {});
  const ativo = $derived(config.ativo === true);
  const paleta = $derived(String(config.palette ?? 'bicolor'));
  const mostrarZero = $derived(config.showZero === true);
  const ocultarNumeros = $derived(config.hideLabels === true);
  const ajuste = $derived(config.ajuste ?? 'contain');

  function atualizarAtivo(value: boolean) {
    sessaoEstudio.atualizarDados({
      heatmap: { ...config, ativo: value },
      ...(value && dados?.grafico?.ativo ? { grafico: { ...dados.grafico, ativo: false } } : {}),
    });
  }

  function atualizarPaleta(value: string) {
    sessaoEstudio.atualizarDados({ heatmap: { ...config, palette: value } });
  }

  function atualizarOpcao(key: 'showZero' | 'hideLabels', value: boolean) {
    sessaoEstudio.atualizarDados({ heatmap: { ...config, [key]: value } });
  }
</script>

<div class="studio-control-stack eq-config">
  <div class="settings-row eq-config-toggle">
    <div>
      <b>{t('eq.heatmap.activate')}</b>
      <p>{t('eq.heatmap.hint')}</p>
    </div>
    <button
      class="settings-switch studio-settings-switch"
      type="button"
      role="switch"
      aria-label={t('eq.heatmap.activate')}
      aria-checked={ativo}
      onclick={() => atualizarAtivo(!ativo)}
    >
      <span></span>
    </button>
  </div>
  <EquacaoPaletaDropdown
    paletas={HEATMAP_PALETTES}
    valor={paleta}
    rotulo={t('eq.heatmap.palette')}
    onchange={atualizarPaleta}
  />
  <label class="studio-control-field eq-visualization-title-field" for="eq-heatmap-title">
    <span>{t('eq.heatmap.title')}</span>
    <input
      id="eq-heatmap-title"
      type="text"
      value={String(config.titulo ?? '')}
      oninput={(event) => sessaoEstudio.atualizarDados({ heatmap: { ...config, titulo: event.currentTarget.value } })}
    />
  </label>
  <div class="studio-control-field">
    <span>{t('eq.heatmap.fit')}</span>
    <div class="studio-control-choice" role="group" aria-label={t('eq.heatmap.fit')}>
      <button
        type="button"
        aria-pressed={ajuste === 'contain'}
        onclick={() => sessaoEstudio.atualizarDados({ heatmap: { ...config, ajuste: 'contain' } })}
      >
        {t('eq.heatmap.fitContain')}
      </button>
      <button
        type="button"
        aria-pressed={ajuste === 'fill'}
        onclick={() => sessaoEstudio.atualizarDados({ heatmap: { ...config, ajuste: 'fill' } })}
      >
        {t('eq.heatmap.fitFill')}
      </button>
    </div>
  </div>
  <div class="settings-row eq-config-toggle">
    <div><b>{t('eq.heatmap.showZero')}</b></div>
    <button
      class="settings-switch studio-settings-switch"
      type="button"
      role="switch"
      aria-label={t('eq.heatmap.showZero')}
      aria-checked={mostrarZero}
      onclick={() => atualizarOpcao('showZero', !mostrarZero)}
    >
      <span></span>
    </button>
  </div>
  <div class="settings-row eq-config-toggle">
    <div><b>{t('eq.heatmap.hideLabels')}</b></div>
    <button
      class="settings-switch studio-settings-switch"
      type="button"
      role="switch"
      aria-label={t('eq.heatmap.hideLabels')}
      aria-checked={ocultarNumeros}
      onclick={() => atualizarOpcao('hideLabels', !ocultarNumeros)}
    >
      <span></span>
    </button>
  </div>
</div>
