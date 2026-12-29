<script lang="ts">
  import { autossave } from '../../projetos/autossave.svelte';
  import {
    DEFAULT_SLIDE_HEIGHT_PX,
    DEFAULT_SLIDE_WIDTH_PX,
    dimensaoEmPixels,
    dimensaoNaUnidade,
    rotuloPreset,
    SLIDE_DIMENSION_PRESETS,
  } from '../../presentation/slideDimensions';
  import { editor } from '../../state/editor.svelte';
  import { idioma, t } from '../../state/idioma.svelte';
  import { AULA_PRESETS, aplicarPresetDeAula, type AulaPresetId } from '../globalSettingsPresets';
  import Icon from '../Icon.svelte';

  interface Props {
    active: boolean;
    oneditmetadata: () => void;
  }

  let { active, oneditmetadata }: Props = $props();

  let presetNotice = $state('');
  let erroDetectarTela = $state(false);
  const selectedDimensionPreset = $derived(rotuloPreset(editor.slideWidthPx, editor.slideHeightPx));
  let slideWidthDraft = $state(String(dimensaoNaUnidade(editor.slideWidthPx, editor.slideUnit)));
  let slideHeightDraft = $state(String(dimensaoNaUnidade(editor.slideHeightPx, editor.slideUnit)));
  let slideWidthFocused = $state(false);
  let slideHeightFocused = $state(false);
  let slideWidthDirty = $state(false);
  let slideHeightDirty = $state(false);

  $effect(() => {
    if (!active) presetNotice = '';
  });

  $effect(() => {
    const widthPx = editor.slideWidthPx;
    const heightPx = editor.slideHeightPx;
    const unit = editor.slideUnit;
    if (!slideWidthFocused || !slideWidthDirty) slideWidthDraft = String(dimensaoNaUnidade(widthPx, unit));
    if (!slideHeightFocused || !slideHeightDirty) slideHeightDraft = String(dimensaoNaUnidade(heightPx, unit));
  });

  export function limparAvisoPreset() {
    presetNotice = '';
  }

  function aplicarPreset(id: AulaPresetId) {
    aplicarPresetDeAula(id);
    const preset = AULA_PRESETS.find((item) => item.id === id);
    presetNotice = t('settings.presetApplied', { name: preset ? t(preset.labelKey) : '' });
  }

  function setSlideUnit(value: string) {
    editor.slideUnit = value === 'cm' ? 'cm' : 'px';
  }

  function usarMinhaTela() {
    const { width, height } =
      document.fullscreenElement === document.documentElement
        ? { width: window.innerWidth, height: window.innerHeight }
        : window.screen;
    if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
      erroDetectarTela = true;
      return;
    }
    erroDetectarTela = false;
    slideWidthDirty = slideHeightDirty = false;
    editor.slideWidthPx = dimensaoEmPixels(width, 'px');
    editor.slideHeightPx = dimensaoEmPixels(height, 'px');
    autossave.salvarPreferenciasDoDeck();
  }

  function chooseSlidePreset(id: string) {
    const preset = SLIDE_DIMENSION_PRESETS.find((option) => option.id === id);
    if (!preset) return;
    editor.slideWidthPx = preset.widthPx;
    editor.slideHeightPx = preset.heightPx;
    autossave.salvarPreferenciasDoDeck();
  }

  function editSlideDimension(axis: 'width' | 'height', value: string) {
    if (axis === 'width') {
      slideWidthDraft = value;
      slideWidthDirty = true;
    } else {
      slideHeightDraft = value;
      slideHeightDirty = true;
    }
    const parsed = Number(value);
    if (!Number.isFinite(parsed) || parsed <= 0) return;
    const pixels = dimensaoEmPixels(
      parsed,
      editor.slideUnit,
      axis === 'width' ? DEFAULT_SLIDE_WIDTH_PX : DEFAULT_SLIDE_HEIGHT_PX,
    );
    if (axis === 'width') editor.slideWidthPx = pixels;
    else editor.slideHeightPx = pixels;
    autossave.salvarPreferenciasDoDeck();
  }

  function finishSlideDimension(axis: 'width' | 'height') {
    if (axis === 'width') {
      slideWidthFocused = false;
      slideWidthDirty = false;
    } else {
      slideHeightFocused = false;
      slideHeightDirty = false;
    }
  }
</script>

<section id="global-presentation" class="project-settings-section" hidden={!active}>
  <div class="settings-section-heading">
    <h3>{t('settings.tabDimensions')}</h3>
    <p>{t('settings.tabDimensionsDesc')}</p>
  </div>

  <div class="settings-presets" aria-label={t('settings.presetsTitle')}>
    <div class="settings-presets-heading">
      <b>{t('settings.presetsTitle')}</b>
      <p>{t('settings.presetsHelp')}</p>
    </div>
    <div class="settings-presets-grid">
      <button type="button" class="settings-preset" onclick={() => aplicarPreset('step-by-step')}>
        <Icon name="steps" />
        <span>
          <b>{t('settings.presetStepByStep')}</b>
          <small>{t('settings.presetStepByStepHelp')}</small>
        </span>
      </button>
      <button type="button" class="settings-preset" onclick={() => aplicarPreset('clean-talk')}>
        <Icon name="presentation" />
        <span>
          <b>{t('settings.presetCleanTalk')}</b>
          <small>{t('settings.presetCleanTalkHelp')}</small>
        </span>
      </button>
      <button type="button" class="settings-preset" onclick={() => aplicarPreset('print')}>
        <Icon name="file" />
        <span>
          <b>{t('settings.presetPrint')}</b>
          <small>{t('settings.presetPrintHelp')}</small>
        </span>
      </button>
    </div>
    {#if presetNotice}<p class="settings-presets-notice" role="status">{presetNotice}</p>{/if}
  </div>

  <div class="project-settings-metadata">
    <div>
      <span>{idioma.atual === 'pt-BR' ? 'Metadados da apresentação' : 'Presentation metadata'}</span>
      <small>
        {idioma.atual === 'pt-BR'
          ? 'Autor, instituição, assunto e referências.'
          : 'Author, institution, subject, and references.'}
      </small>
    </div>
    <button type="button" class="settings-action" id="global-deck-metadata" onclick={oneditmetadata}>
      {idioma.atual === 'pt-BR' ? 'Editar metadados' : 'Edit metadata'}
    </button>
  </div>

  <div class="settings-section-heading settings-subheading">
    <h3>{t('settings.slideDimensions')}</h3>
    <p>{t('settings.slideDimensionsHelp')}</p>
  </div>
  <label class="global-field" for="global-slide-format">
    <span>{t('settings.dimensionFormat')}</span><select
      id="global-slide-format"
      value={selectedDimensionPreset}
      onchange={(event) => chooseSlidePreset(event.currentTarget.value)}
    >
      <option value="custom">
        {t('settings.presetCustom')}
      </option>{#each SLIDE_DIMENSION_PRESETS as preset (preset.id)}<option value={preset.id}>
          {t(preset.labelKey)}
        </option>{/each}
    </select>
  </label>
  <div class="settings-row screen-size-row">
    <div>
      <b>{t('settings.currentScreen')}</b>
      <p>{t('settings.useScreenHelp')}</p>
    </div>
    <button id="global-use-screen" class="settings-action screen-size-action" type="button" onclick={usarMinhaTela}>
      <Icon name="fit" />{t('settings.useScreen')}
    </button>
  </div>
  {#if erroDetectarTela}<p role="status">{t('settings.screenUnavailable')}</p>{/if}
  <div class="settings-row dimension-unit-row">
    <div>
      <b>{t('settings.dimensionUnit')}</b>
      <p>{t('settings.dimensionUnitHelp')}</p>
    </div>
    <select
      id="global-slide-unit"
      aria-label={t('settings.dimensionUnit')}
      value={editor.slideUnit}
      onchange={(event) => setSlideUnit(event.currentTarget.value)}
    >
      <option value="px">{t('settings.unitPixels')}</option><option value="cm">
        {t('settings.unitCentimeters')}
      </option>
    </select>
  </div>
  <div class="settings-row dimension-values-row" id="global-slide-dimensions-values">
    <label for="global-slide-width">
      <span class="dimension-label-text">
        {t('settings.slideWidth')} <small>({editor.slideUnit})</small>
      </span><input
        id="global-slide-width"
        type="number"
        min={editor.slideUnit === 'px' ? 1 : 0.03}
        step={editor.slideUnit === 'px' ? 1 : 0.01}
        value={slideWidthDraft}
        onfocus={() => (slideWidthFocused = true)}
        oninput={(event) => editSlideDimension('width', event.currentTarget.value)}
        onblur={() => finishSlideDimension('width')}
        onkeydown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
      />
    </label>
    <label for="global-slide-height">
      <span class="dimension-label-text">
        {t('settings.slideHeight')} <small>({editor.slideUnit})</small>
      </span><input
        id="global-slide-height"
        type="number"
        min={editor.slideUnit === 'px' ? 1 : 0.03}
        step={editor.slideUnit === 'px' ? 1 : 0.01}
        value={slideHeightDraft}
        onfocus={() => (slideHeightFocused = true)}
        oninput={(event) => editSlideDimension('height', event.currentTarget.value)}
        onblur={() => finishSlideDimension('height')}
        onkeydown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
      />
    </label>
  </div>
</section>
