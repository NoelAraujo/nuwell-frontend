<script lang="ts">
  import {
    ESPACO_MAXIMO_DOS_BLOCOS,
    ESPACO_PADRAO_DOS_BLOCOS,
    MARGEM_MAXIMA_DO_SLIDE,
    MARGEM_PADRAO_DO_SLIDE,
    RAIO_MAXIMO_DOS_BLOCOS,
    RAIO_PADRAO_DOS_BLOCOS,
  } from '../../deck/ndjson';
  import { editor } from '../../state/editor.svelte';
  import { t } from '../../state/idioma.svelte';
  import { DEFAULT_SLIDE_CREDIT } from '../../types';
  import type { Section } from '../globalSettingsData';
  import SettingsSlider from '../SettingsSlider.svelte';

  let { section }: { section: Section } = $props();

  type SlideLabelField = 'category' | 'footer' | 'credit';
  function resumoRotuloGlobal(field: SlideLabelField): { valor: string; misto: boolean } {
    const fallback = field === 'credit' ? DEFAULT_SLIDE_CREDIT : '';
    const valores = editor.slides.map((slide) => slide[field] ?? fallback);
    if (!valores.length) return { valor: fallback, misto: false };
    const primeiro = valores[0]!;
    const misto = valores.some((item) => item !== primeiro);
    return { valor: misto ? '' : primeiro, misto };
  }

  const resumoCategoria = $derived(resumoRotuloGlobal('category'));
  const resumoRodape = $derived(resumoRotuloGlobal('footer'));
  const resumoCredito = $derived(resumoRotuloGlobal('credit'));
  let globalCategoryDraft = $state('');
  let globalFooterDraft = $state('');
  let globalCreditDraft = $state<string>(DEFAULT_SLIDE_CREDIT);
  let rotulosGlobaisChave = '';

  $effect(() => {
    const chave = JSON.stringify([resumoCategoria, resumoRodape, resumoCredito]);
    if (chave === rotulosGlobaisChave) return;
    rotulosGlobaisChave = chave;
    globalCategoryDraft = resumoCategoria.valor;
    globalFooterDraft = resumoRodape.valor;
    globalCreditDraft = resumoCredito.valor;
  });
</script>

<section id="global-blocks" class="project-settings-section" hidden={section !== 'blocks'}>
  <div class="settings-section-heading">
    <h3>{t('settings.tabBlocks')}</h3>
    <p>{t('settings.tabBlocksDesc')}</p>
  </div>
  <fieldset class="settings-subsection">
    <legend>{t('settings.blocksAppearance')}</legend>
    <SettingsSlider
      id="global-block-radius"
      label={t('settings.blockRadius')}
      help={t('settings.blockRadiusHelp')}
      min={0}
      max={RAIO_MAXIMO_DOS_BLOCOS}
      step={0.1}
      value={editor.raioBlocos}
      format={(value) => `${value.toFixed(1)}%`}
      oninput={(value) => (editor.raioBlocos = value)}
      onreset={() => (editor.raioBlocos = RAIO_PADRAO_DOS_BLOCOS)}
    />
    <SettingsSlider
      id="global-block-spacing"
      label={t('settings.blockSpacing')}
      help={t('settings.blockSpacingHelp')}
      min={0}
      max={ESPACO_MAXIMO_DOS_BLOCOS}
      step={0.1}
      value={editor.espacoBlocos}
      format={(value) => `${value.toFixed(1)}%`}
      oninput={(value) => editor.setGlobalBlockSpacing(value)}
      onreset={() => editor.setGlobalBlockSpacing(ESPACO_PADRAO_DOS_BLOCOS)}
    />
    <SettingsSlider
      id="global-slide-margin"
      label={t('settings.slideMargin')}
      help={t('settings.slideMarginHelp')}
      min={0}
      max={MARGEM_MAXIMA_DO_SLIDE}
      step={0.1}
      value={editor.margemSlide}
      format={(value) => `${value.toFixed(1)}%`}
      oninput={(value) => editor.setGlobalSlideMargin(value)}
      onreset={() => editor.setGlobalSlideMargin(MARGEM_PADRAO_DO_SLIDE)}
    />
  </fieldset>
</section>

<section id="global-labels" class="project-settings-section" hidden={section !== 'labels'}>
  <div class="settings-section-heading">
    <h3>{t('settings.tabLabels')}</h3>
    <p>{t('settings.tabLabelsDesc')}</p>
  </div>
  <fieldset class="settings-subsection">
    <legend>{t('settings.slideIdentification')}</legend>
    <div id="global-slide-counter-row" class="settings-row">
      <div>
        <b>{t('settings.slideCounter')}</b>
        <p>{t('settings.slideCounterHelp')}</p>
      </div>
      <button
        class="settings-switch"
        type="button"
        id="global-slide-counter"
        role="switch"
        aria-label={t('settings.slideCounter')}
        aria-checked={editor.showSlideCounter}
        onclick={() => (editor.showSlideCounter = !editor.showSlideCounter)}
      >
        <span></span>
      </button>
    </div>
    <div id="global-slide-labels-row" class="settings-row">
      <div>
        <b>{t('settings.slideLabels')}</b>
        <p>{t('settings.slideLabelsHelp')}</p>
      </div>
      <button
        class="settings-switch"
        type="button"
        id="global-slide-labels"
        role="switch"
        aria-label={t('settings.slideLabels')}
        aria-checked={editor.showSlideLabels}
        onclick={() => (editor.showSlideLabels = !editor.showSlideLabels)}
      >
        <span></span>
      </button>
    </div>
  </fieldset>
  <fieldset class="settings-subsection">
    <legend>{t('settings.globalLabelsTextTitle')}</legend>
    <p class="settings-card-help">{t('settings.globalLabelsTextHelp')}</p>
    <label class="global-field" for="global-label-category">
      <span>{t('slideSettings.category')}</span>
      <input
        id="global-label-category"
        type="text"
        maxlength="120"
        placeholder={resumoCategoria.misto ? t('settings.globalLabelsMixed') : ''}
        bind:value={globalCategoryDraft}
        onchange={() => editor.setGlobalSlideLabel('category', globalCategoryDraft)}
        onkeydown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
      />
      <small>{t('slideSettings.categoryHelp')}</small>
    </label>
    <label class="global-field" for="global-label-footer">
      <span>{t('slideSettings.footer')}</span>
      <input
        id="global-label-footer"
        type="text"
        maxlength="160"
        placeholder={resumoRodape.misto ? t('settings.globalLabelsMixed') : ''}
        bind:value={globalFooterDraft}
        onchange={() => editor.setGlobalSlideLabel('footer', globalFooterDraft)}
        onkeydown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
      />
      <small>{t('slideSettings.footerHelp')}</small>
    </label>
    <label class="global-field" for="global-label-credit">
      <span>{t('slideSettings.credit')}</span>
      <input
        id="global-label-credit"
        type="text"
        maxlength="100"
        placeholder={resumoCredito.misto ? t('settings.globalLabelsMixed') : ''}
        bind:value={globalCreditDraft}
        onchange={() => editor.setGlobalSlideLabel('credit', globalCreditDraft)}
        onkeydown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
      />
      <small>{t('slideSettings.creditHelp')}</small>
    </label>
  </fieldset>
</section>
