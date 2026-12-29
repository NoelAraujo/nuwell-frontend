<script lang="ts">
  import { presentationNavigation } from '../../presentation/presentationNavigation.svelte';
  import { t } from '../../state/idioma.svelte';
  import { presentationProportion } from '../../state/presentationProportion.svelte';
  import { MAX_PRESENTATION_IMAGE_BYTES, presentationSurround } from '../../state/presentationSurround.svelte';
  import { contentScale } from '../../zoom/contentScale.svelte';
  import type { Section } from '../globalSettingsData';
  import { readImageAsDataUrl, SURROUND_IMAGE_POSITIONS } from '../globalSettingsMidia';
  import Icon from '../Icon.svelte';
  import SettingsSlider from '../SettingsSlider.svelte';
  import SettingsChoiceMenu from './SettingsChoiceMenu.svelte';

  let { section }: { section: Section } = $props();

  let presentationImageInput = $state<HTMLInputElement>();
  let presentationImageError = $state('');
  let presentationProportionError = $state('');

  function updatePresentationSurround(update: () => void) {
    presentationImageError = '';
    try {
      update();
    } catch {
      presentationImageError = t('settings.surroundSaveFailed');
    }
  }

  function updatePresentationProportion(update: () => void) {
    presentationProportionError = '';
    try {
      update();
    } catch {
      presentationProportionError = t('settings.surroundSaveFailed');
    }
  }

  async function choosePresentationImage(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    presentationImageError = '';
    if (
      !['image/png', 'image/jpeg', 'image/webp'].includes(file.type) ||
      file.size < 1 ||
      file.size > MAX_PRESENTATION_IMAGE_BYTES
    ) {
      presentationImageError = t('settings.surroundImageInvalid');
      return;
    }
    try {
      presentationSurround.setImage(await readImageAsDataUrl(file));
    } catch {
      presentationImageError = t('settings.surroundImageSaveFailed');
    }
  }

  function removePresentationImage() {
    updatePresentationSurround(() => presentationSurround.setImage(null));
  }
</script>

<section id="global-projection" class="project-settings-section" hidden={section !== 'projection'}>
  <div class="settings-section-heading">
    <h3>{t('settings.tabProjection')}</h3>
    <p>{t('settings.tabProjectionDesc')}</p>
  </div>
  <fieldset class="settings-subsection" id="global-presentation-proportion">
    <legend>{t('settings.projection')}</legend>
    <SettingsChoiceMenu
      label={t('settings.proportion')}
      items={[
        { id: 'tela', label: t('settings.proportionTela'), labelEn: t('settings.proportionTela') },
        { id: 'slide', label: t('settings.proportionSlide'), labelEn: t('settings.proportionSlide') },
      ]}
      current={presentationProportion.mode}
      onpick={(value) => updatePresentationProportion(() => presentationProportion.setMode(value))}
      id="presentation-proportion"
    />
    {#if presentationProportionError}<p class="settings-surround-error" role="alert">
        {presentationProportionError}
      </p>{/if}
  </fieldset>
  <fieldset class="settings-subsection">
    <legend>{t('settings.contentNavigation')}</legend>
    <div id="global-text-height-row" class="settings-row">
      <div>
        <b>{t('settings.textHeight')}</b>
        <p>{t('settings.textHeightHelp')}</p>
      </div>
      <button
        class="settings-switch"
        type="button"
        id="global-altura-acompanha"
        role="switch"
        aria-label={t('settings.textHeight')}
        aria-checked={contentScale.alturaAcompanha}
        onclick={() => contentScale.toggleAltura()}
      >
        <span></span>
      </button>
    </div>
    <div id="global-content-overflow-row" class="settings-row">
      <div>
        <b>{t('settings.contentMayOverflow')}</b>
        <p>{t('settings.contentMayOverflowHelp')}</p>
      </div>
      <button
        class="settings-switch"
        type="button"
        id="global-conteudo-pode-passar"
        role="switch"
        aria-label={t('settings.contentMayOverflow')}
        aria-checked={contentScale.conteudoPodePassar}
        onclick={() => contentScale.toggleConteudoPodePassar()}
      >
        <span></span>
      </button>
    </div>
    <div id="global-scroll-before-advance-row" class="settings-row">
      <div>
        <b>{t('settings.scrollBeforeAdvance')}</b>
        <p>{t('settings.scrollBeforeAdvanceHelp')}</p>
      </div>
      <button
        class="settings-switch"
        type="button"
        id="global-scroll-before-advance"
        role="switch"
        aria-label={t('settings.scrollBeforeAdvance')}
        aria-checked={presentationNavigation.scrollBeforeAdvance}
        onclick={() => presentationNavigation.toggleScrollBeforeAdvance()}
      >
        <span></span>
      </button>
    </div>
  </fieldset>
</section>

<section id="global-surround" class="appearance-panel" hidden={section !== 'surround'}>
  <div class="settings-section-heading">
    <h3>{t('settings.tabSurround')}</h3>
    <p>{t('settings.tabSurroundDesc')}</p>
  </div>
  <fieldset class="settings-subsection" id="global-presentation-surround">
    <legend>{t('settings.surroundTitle')}</legend>
    <SettingsSlider
      id="presentation-surround-intensity"
      label={t('settings.surroundIntensity')}
      help={t('settings.surroundIntensityHelp')}
      min={0}
      max={100}
      step={5}
      value={presentationSurround.intensity}
      format={(value) => `${value}%`}
      oninput={(value) => updatePresentationSurround(() => presentationSurround.setIntensity(value))}
    />
    <div class="studio-controls">
      <div class="studio-control-field">
        <b>{t('settings.surroundImage')}</b>
        <div class="studio-control-actions">
          <button
            id="presentation-surround-image-button"
            type="button"
            aria-controls="presentation-surround-image-file"
            onclick={() => presentationImageInput?.click()}
          >
            <Icon name="upload" />{t(
              presentationSurround.image ? 'settings.surroundImageReplace' : 'settings.surroundImageChoose',
            )}
          </button>
          <input
            id="presentation-surround-image-file"
            bind:this={presentationImageInput}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            hidden
            aria-label={t('settings.surroundImage')}
            aria-describedby="presentation-surround-image-help"
            onchange={choosePresentationImage}
          />
        </div>
        <small class="studio-control-note" id="presentation-surround-image-help">
          {t('settings.surroundImageHelp')}
        </small>
      </div>
    </div>
    {#if presentationSurround.image}<button
        id="presentation-surround-image-remove"
        class="settings-action"
        type="button"
        onclick={removePresentationImage}
      >
        {t('settings.surroundImageRemove')}
      </button>{/if}
    {#if presentationImageError}<p class="settings-surround-error" role="alert">
        {presentationImageError}
      </p>{/if}
    <SettingsChoiceMenu
      label={t('settings.surroundImagePosition')}
      items={SURROUND_IMAGE_POSITIONS}
      current={presentationSurround.imagePosition}
      onpick={(value) => updatePresentationSurround(() => presentationSurround.setImagePosition(value))}
      id="presentation-surround-image-position"
    />
    <SettingsSlider
      id="presentation-surround-image-size"
      label={t('settings.surroundImageSize')}
      min={4}
      max={30}
      step={1}
      value={presentationSurround.imageSize}
      format={(value) => `${value}%`}
      oninput={(value) => updatePresentationSurround(() => presentationSurround.setImageSize(value))}
    />
    <SettingsSlider
      id="presentation-surround-image-opacity"
      label={t('settings.surroundImageOpacity')}
      min={0}
      max={100}
      step={5}
      value={presentationSurround.imageOpacity}
      format={(value) => `${value}%`}
      oninput={(value) => updatePresentationSurround(() => presentationSurround.setImageOpacity(value))}
    />
  </fieldset>
</section>
