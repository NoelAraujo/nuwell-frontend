<script lang="ts">
  import { presentationMotion, TRANSITIONS } from '../../slides/presentationMotion.svelte';
  import { t } from '../../state/idioma.svelte';
  import {
    ANIMATION_MODES,
    ANIMATION_PAGE_HELP_KEYS,
    ANIMATION_PAGE_TITLE_KEYS,
    APPEAR_STYLES,
    BLOCK_GRANULARITIES,
    CODE_GRANULARITIES,
    EQUATION_MORPH_COMPLETION,
    EQUATION_MORPH_STYLES,
    LIST_GRANULARITIES,
    SPOTLIGHT_STYLES,
    TABLE_GRANULARITIES,
    TEXT_GRANULARITIES,
    type AnimationPage,
    type Section,
  } from '../globalSettingsData';
  import Icon from '../Icon.svelte';
  import SettingsSlider from '../SettingsSlider.svelte';
  import SettingsChoiceMenu from './SettingsChoiceMenu.svelte';

  interface Props {
    section: Section;
    animationPage: AnimationPage;
    onshowanimationpage: (page: AnimationPage) => void;
  }

  let { section, animationPage, onshowanimationpage }: Props = $props();
</script>

<section id="global-transition" class="appearance-panel" hidden={section !== 'transition'}>
  <div class="settings-section-heading">
    <h3>{t('settings.tabTransition')}</h3>
    <p>{t('settings.tabTransitionDesc')}</p>
  </div>
  <div class="settings-subsection settings-motion-block">
    <h4>{t('settings.transition')}</h4>
    <p class="settings-inline-help">{t('settings.transitionDescription')}</p>
    <div id="global-transition-options" tabindex="-1">
      <SettingsChoiceMenu
        label={t('settings.transitionBetween')}
        items={TRANSITIONS}
        current={presentationMotion.transition}
        onpick={(id) => presentationMotion.setTransition(id as typeof presentationMotion.transition)}
      />
    </div>
    <SettingsSlider
      id="slide-transition-speed"
      label={t('settings.speed')}
      min={0.5}
      max={2}
      step={0.1}
      value={presentationMotion.transitionSpeed}
      format={(value) => `${value.toFixed(1)}×`}
      oninput={(value) => presentationMotion.setTransitionSpeed(value)}
    />
  </div>
</section>

<section id="global-motion" class="appearance-panel" hidden={section !== 'animation'}>
  <div class="settings-section-heading">
    <h3>{t('settings.tabAnimation')}</h3>
    <p>{t('settings.tabAnimationDesc')}</p>
  </div>
  <div class="settings-subsection settings-motion-block">
    <div class="settings-section-heading settings-subheading">
      {#if animationPage !== 'overview'}
        <button type="button" class="settings-subpage-back" onclick={() => onshowanimationpage('overview')}>
          <Icon name="chevron-left" />{t('settings.tabAnimation')}
        </button>
      {/if}
      <h4 id="global-animation-page-title" tabindex="-1">{t(ANIMATION_PAGE_TITLE_KEYS[animationPage])}</h4>
      <p>{t(ANIMATION_PAGE_HELP_KEYS[animationPage])}</p>
    </div>
    {#if animationPage === 'overview'}
      <div id="global-animation-options" tabindex="-1">
        <SettingsChoiceMenu
          label={t('settings.animationContent')}
          items={ANIMATION_MODES}
          current={presentationMotion.animation.mode}
          onpick={(id) => presentationMotion.updateAnimation('mode', id as typeof presentationMotion.animation.mode)}
        />
      </div>
      {#if presentationMotion.animation.mode !== 'static'}
        {#if presentationMotion.animation.mode === 'reveal' || presentationMotion.animation.mode === 'grow'}
          <div id="global-animation-appear-style">
            <SettingsChoiceMenu
              label={t('settings.fragments')}
              items={APPEAR_STYLES}
              current={presentationMotion.animation.appearStyle}
              onpick={(id) =>
                presentationMotion.updateAnimation('appearStyle', id as typeof presentationMotion.animation.appearStyle)}
            />
          </div>
        {:else}
          <div id="global-animation-spotlight-style">
            <SettingsChoiceMenu
              label={t('settings.highlightStyle')}
              items={SPOTLIGHT_STYLES}
              current={presentationMotion.animation.spotlightStyle}
              onpick={(id) =>
                presentationMotion.updateAnimation(
                  'spotlightStyle',
                  id as typeof presentationMotion.animation.spotlightStyle,
                )}
            />
          </div>
        {/if}
        <SettingsSlider
          id="fragment-speed"
          label={t('settings.appearSpeed')}
          min={0.5}
          max={2}
          step={0.1}
          value={presentationMotion.animation.speed}
          format={(value) => `${value.toFixed(1)}×`}
          oninput={(value) => presentationMotion.updateAnimation('speed', value)}
        />
      {/if}
      <nav class="settings-subpages" aria-label={t('settings.animationDetails')}>
        <button
          id="global-animation-steps-link"
          class="settings-subpage-link"
          type="button"
          onclick={() => onshowanimationpage('steps')}
        >
          <span>
            <b>{t('settings.animationSteps')}</b><small>{t('settings.animationStepsSummary')}</small>
          </span><Icon name="chevron-right" />
        </button>
        <button
          id="global-animation-equations-link"
          class="settings-subpage-link"
          type="button"
          onclick={() => onshowanimationpage('equations')}
        >
          <span>
            <b>{t('settings.animationEquations')}</b><small>
              {t(
                presentationMotion.animation.equationMorph
                  ? 'settings.animationMorphEnabled'
                  : 'settings.animationMorphDisabled',
              )}
            </small>
          </span><Icon name="chevron-right" />
        </button>
      </nav>
    {:else if animationPage === 'steps'}
      <div id="global-animation-text" role="group" aria-label={t('settings.longText')} tabindex="-1">
        <SettingsChoiceMenu
          label={t('settings.longText')}
          items={TEXT_GRANULARITIES}
          current={presentationMotion.animation.granularity.text}
          onpick={(id) =>
            presentationMotion.updateGranularity('text', id as typeof presentationMotion.animation.granularity.text)}
        />
      </div>
      <div id="global-animation-list" role="group" aria-label={t('settings.lists')} tabindex="-1">
        <SettingsChoiceMenu
          label={t('settings.lists')}
          items={LIST_GRANULARITIES}
          current={presentationMotion.animation.granularity.list}
          onpick={(id) =>
            presentationMotion.updateGranularity('list', id as typeof presentationMotion.animation.granularity.list)}
        />
      </div>
      <div id="global-animation-table" role="group" aria-label={t('settings.tableGranularity')} tabindex="-1">
        <SettingsChoiceMenu
          label={t('settings.tableGranularity')}
          items={TABLE_GRANULARITIES}
          current={presentationMotion.animation.granularity.table}
          onpick={(id) =>
            presentationMotion.updateGranularity('table', id as typeof presentationMotion.animation.granularity.table)}
        />
      </div>
      <div id="global-animation-code" role="group" aria-label={t('settings.codeGranularity')} tabindex="-1">
        <SettingsChoiceMenu
          label={t('settings.codeGranularity')}
          items={CODE_GRANULARITIES}
          current={presentationMotion.animation.granularity.code}
          onpick={(id) =>
            presentationMotion.updateGranularity('code', id as typeof presentationMotion.animation.granularity.code)}
        />
      </div>
      <div id="global-animation-blocks" role="group" aria-label={t('settings.complexBlocks')} tabindex="-1">
        <SettingsChoiceMenu
          label={t('settings.complexBlocks')}
          items={BLOCK_GRANULARITIES}
          current={presentationMotion.animation.granularity.block}
          onpick={(id) =>
            presentationMotion.updateGranularity('block', id as typeof presentationMotion.animation.granularity.block)}
        />
      </div>
    {:else}
      <div class="settings-row" id="global-equation-morph-row">
        <div>
          <b>{t('settings.equationMorph')}</b>
          <p>{t('settings.equationMorphHelp')}</p>
        </div>
        <button
          class="settings-switch"
          type="button"
          id="global-equation-morph"
          role="switch"
          aria-label={t('settings.equationMorph')}
          aria-checked={presentationMotion.animation.equationMorph}
          onclick={() =>
            presentationMotion.updateAnimation('equationMorph', !presentationMotion.animation.equationMorph)}
        >
          <span></span>
        </button>
      </div>
      {#if presentationMotion.animation.equationMorph}
        <div id="global-equation-morph-style" tabindex="-1">
          <SettingsChoiceMenu
            label={t('settings.equationMorphStyle')}
            items={EQUATION_MORPH_STYLES}
            current={presentationMotion.animation.equationMorphStyle}
            onpick={(id) =>
              presentationMotion.updateAnimation(
                'equationMorphStyle',
                id as typeof presentationMotion.animation.equationMorphStyle,
              )}
          />
        </div>
        <div id="global-equation-morph-completion" tabindex="-1">
          <SettingsChoiceMenu
            label={t('settings.equationMorphCompletion')}
            items={EQUATION_MORPH_COMPLETION}
            current={presentationMotion.animation.equationMorphCompletionView}
            onpick={(id) =>
              presentationMotion.updateAnimation(
                'equationMorphCompletionView',
                id as typeof presentationMotion.animation.equationMorphCompletionView,
              )}
          />
        </div>
      {/if}
    {/if}
  </div>
</section>
