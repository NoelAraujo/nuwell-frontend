<script lang="ts">
  import type { LayoutKey, Measurement, Slide, Spacing } from '../types';
  import { DEFAULT_SLIDE_CREDIT } from '../types';
  import { ESPACO_MAXIMO_DOS_BLOCOS, MARGEM_MAXIMA_DO_SLIDE } from '../deck/ndjson';
  import { editor } from '../state/editor.svelte';
  import {
    presentationMotion,
    resolveSlideAnimation,
    resolveSlideTransition,
    TRANSITIONS,
    type AppearStyle,
    type BlockGranularity,
    type CodeGranularity,
    type EquationMorphStyle,
    type ListGranularity,
    type PresentationMode,
    type SlideTransition,
    type SpotlightStyle,
    type TableGranularity,
    type TextGranularity,
  } from '../slides/presentationMotion.svelte';
  import {
    ANIMATION_MODES,
    APPEAR_STYLES,
    BLOCK_GRANULARITIES,
    CODE_GRANULARITIES,
    EQUATION_MORPH_COMPLETION,
    EQUATION_MORPH_STYLES,
    LIST_GRANULARITIES,
    SPOTLIGHT_STYLES,
    TABLE_GRANULARITIES,
    TEXT_GRANULARITIES,
  } from './globalSettingsData';
  import JanelaFlutuante from '../windows/JanelaFlutuante.svelte';
  import { janela } from '../windows/janelas.svelte';
  import type { Grade } from '../deck/grade';
  import type { SelecaoDeComposicao } from '../deck/composicaoExperimental';
  import SlideExperimentalPanel from './SlideExperimentalPanel.svelte';
  import SlideGruposRevelacao from './SlideGruposRevelacao.svelte';
  import LayoutPicker from './LayoutPicker.svelte';
  import SlideBackgroundPanel from './SlideBackgroundPanel.svelte';
  import SettingsSlider from './SettingsSlider.svelte';
  import Icon from './Icon.svelte';
  import { idioma, t } from '../state/idioma.svelte';

  type Section = 'composition' | 'blocks' | 'background' | 'labels' | 'transition' | 'animation' | 'experimental';
  const SECOES: readonly Section[] = [
    'composition',
    'blocks',
    'background',
    'labels',
    'transition',
    'animation',
    'experimental',
  ];
  function resolverSecaoSlide(valor: unknown): Section {
    if (valor === 'motion') return 'transition';
    return typeof valor === 'string' && (SECOES as readonly string[]).includes(valor)
      ? (valor as Section)
      : 'composition';
  }

  interface Props {
    slide: Slide;
    measurement: Measurement | null;
    onapply: (layout: LayoutKey) => void;
    onpreview: (preview: { slideId: number; grade: Grade } | null) => void;
    onselecao: (selecao: SelecaoDeComposicao | null) => void;
    onajustardivisorias: () => void;
    onkeepslots: (manter: boolean) => void;
    /** Abre as configurações globais direto na seção de movimento. */
    onopenglobalmotion?: () => void;
  }
  let {
    slide,
    measurement,
    onapply,
    onkeepslots,
    onpreview,
    onselecao,
    onajustardivisorias,
    onopenglobalmotion,
  }: Props = $props();

  let section = $state<Section>('composition');
  let categoriesOpen = $state(false);
  let categoryDraft = $state('');
  let footerDraft = $state('');
  let creditDraft = $state('');
  const pt = $derived(idioma.atual === 'pt-BR');
  const espacamentoPersonalizado = $derived(
    slide.aparencia?.espaco !== undefined || slide.spacing !== undefined,
  );
  const margemPersonalizada = $derived(slide.aparencia?.margem !== undefined);
  const espacamentoEfetivo = $derived.by(() => {
    if (slide.aparencia?.espaco !== undefined) return slide.aparencia.espaco;
    const antigo: Record<Spacing, number> = { compact: 0.6, normal: 0.7, airy: 1.6 };
    return slide.spacing ? antigo[slide.spacing] : editor.espacoBlocos;
  });
  const margemEfetiva = $derived(slide.aparencia?.margem ?? editor.margemSlide);
  const transicaoResolvida = $derived(resolveSlideTransition(slide, presentationMotion));
  const animacaoResolvida = $derived(resolveSlideAnimation(slide, presentationMotion.animation));
  const optionLabel = (item: { id: string; label: string; labelEn?: string }) =>
    pt ? item.label : (item.labelEn ?? t(`option.${item.id}`));

  const memoria = janela<{ secao: Section }>('slide-settings', {
    largura: 850,
    altura: 720,
    minLargura: 320,
    minAltura: 480,
    lembrarVisao: true,
  });

  // Só relê os rascunhos quando o VALOR do slide muda. Um objeto-slide novo com os mesmos
  // rótulos (documento remoto, autosave) não pode apagar o que o usuário está digitando.
  let rotulosSincronizados = '';
  $effect(() => {
    const category = slide.category;
    const footer = slide.footer;
    const credit = slide.credit ?? DEFAULT_SLIDE_CREDIT;
    const chave = JSON.stringify([slide.id, category, footer, credit]);
    if (chave === rotulosSincronizados) return;
    rotulosSincronizados = chave;
    categoryDraft = category;
    footerDraft = footer;
    creditDraft = credit;
  });

  export function isOpen() {
    return memoria.aberta;
  }

  export function open() {
    // Reabre na última aba usada; Composição continua sendo o padrão do primeiro uso.
    section = resolverSecaoSlide(memoria.visao.secao);
    categoriesOpen = false;
    memoria.abrir({ secao: section });
  }

  export function close() {
    memoria.fechar();
  }

  function chooseSection(next: Section) {
    section = next;
    categoriesOpen = false;
    memoria.visao = { secao: next };
  }

  function focusComposition(dialog: HTMLDialogElement) {
    dialog.querySelector<HTMLElement>('#section-title')?.focus();
  }
</script>

<JanelaFlutuante
  {memoria}
  titulo={t('slideSettings.title')}
  className="composition-settings"
  redimensionarPorBordas
  rotuloFechar={t('slideSettings.close')}
  aoAbrir={focusComposition}
>
  <div class="composition-settings-body" class:categories-open={categoriesOpen}>
    <button
      type="button"
      class="settings-category-toggle"
      aria-expanded={categoriesOpen}
      aria-controls="slide-settings-sections"
      onclick={() => (categoriesOpen = !categoriesOpen)}
    >
      <Icon name="settings" />{categoriesOpen ? t('settings.back') : t('settings.categories')}
    </button>
    <nav id="slide-settings-sections" aria-label={t('slideSettings.title')}>
      <div class="settings-nav-group">
        <span>{pt ? 'Layout e visual' : 'Layout & visual'}</span>
        <button
          class="settings-nav-item"
          class:is-active={section === 'composition'}
          type="button"
          data-slide-section="composition"
          aria-pressed={section === 'composition'}
          onclick={() => chooseSection('composition')}
        >
          <span class="settings-nav-label"><Icon name="grid" />{t('slideSettings.composition')}</span>
          <span class="settings-nav-count" aria-hidden="true">2</span>
        </button>
        <button
          class="settings-nav-item"
          class:is-active={section === 'background'}
          type="button"
          data-slide-section="background"
          aria-pressed={section === 'background'}
          onclick={() => chooseSection('background')}
        >
          <span class="settings-nav-label"><Icon name="image" />{pt ? 'Fundo' : 'Background'}</span>
          <span class="settings-nav-count" aria-hidden="true">3</span>
        </button>
        <button
          class="settings-nav-item"
          class:is-active={section === 'blocks'}
          type="button"
          data-slide-section="blocks"
          aria-pressed={section === 'blocks'}
          onclick={() => chooseSection('blocks')}
        >
          <span class="settings-nav-label"><Icon name="sliders" />{t('settings.tabBlocks')}</span>
        </button>
        <button
          class="settings-nav-item"
          class:is-active={section === 'labels'}
          type="button"
          data-slide-section="labels"
          aria-pressed={section === 'labels'}
          onclick={() => chooseSection('labels')}
        >
          <span class="settings-nav-label"><Icon name="layers" />{t('slideSettings.labels')}</span>
          <span class="settings-nav-count" aria-hidden="true">4</span>
        </button>
      </div>
      <div class="settings-nav-group">
        <span>{pt ? 'Movimento do slide' : 'Slide motion'}</span>
        <button
          class="settings-nav-item"
          class:is-active={section === 'transition'}
          type="button"
          data-slide-section="transition"
          aria-pressed={section === 'transition'}
          onclick={() => chooseSection('transition')}
        >
          <span class="settings-nav-label"><Icon name="swap" />{t('settings.tabTransition')}</span>
          <span class="settings-nav-count" aria-hidden="true">2</span>
        </button>
        <button
          class="settings-nav-item"
          class:is-active={section === 'animation'}
          type="button"
          data-slide-section="animation"
          aria-pressed={section === 'animation'}
          onclick={() => chooseSection('animation')}
        >
          <span class="settings-nav-label"><Icon name="steps" />{t('settings.tabAnimation')}</span>
          <span class="settings-nav-count" aria-hidden="true">3</span>
        </button>
      </div>
      <div class="settings-nav-group">
        <span>{pt ? 'Avançado' : 'Advanced'}</span>
        <button
          class="settings-nav-item"
          class:is-active={section === 'experimental'}
          type="button"
          data-slide-section="experimental"
          aria-pressed={section === 'experimental'}
          onclick={() => chooseSection('experimental')}
        >
          <span class="settings-nav-label"><Icon name="sliders" />Experimental</span>
        </button>
      </div>
    </nav>
    <div class="settings-panels">
      <div class="slide-settings-rail">
        <div class="settings-section-heading">
          <h3 id="section-title" tabindex="-1">
            {section === 'composition'
              ? t('slideSettings.composition')
              : section === 'blocks'
                ? t('settings.tabBlocks')
              : section === 'background'
                ? pt
                  ? 'Fundo do slide'
                  : 'Slide background'
                : section === 'transition'
                  ? t('settings.tabTransition')
                  : section === 'animation'
                    ? t('settings.tabAnimation')
                    : section === 'experimental'
                      ? 'Experimental'
                      : t('slideSettings.labels')}
          </h3>
          {#if section !== 'experimental'}
            <p>
              {section === 'composition'
                ? t('slideSettings.compositionHelp')
                : section === 'blocks'
                  ? t('slideSettings.blocksHelp')
                : section === 'background'
                  ? pt
                    ? 'Defina uma cor harmônica ou imagem de fundo com véu de legibilidade para este slide ou para toda a apresentação.'
                    : 'Set a harmonic color or background image with a readability scrim for this slide or the entire deck.'
                  : section === 'transition'
                    ? pt
                      ? 'Personalize a transição só deste slide. Mudar o padrão global não altera este slide.'
                      : 'Customize the transition for this slide only. Changing global settings does not affect it.'
                    : section === 'animation'
                      ? pt
                        ? 'Personalize a revelação, granularidade e morph de equações só deste slide.'
                        : 'Customize reveal, granularity, and equation morph for this slide only.'
                      : t('slideSettings.labelsHelp')}
            </p>
          {/if}
        </div>
        {#if section === 'composition'}
          <LayoutPicker {slide} {measurement} {onapply} {onkeepslots} hidden={false} />
          <div class="settings-row slide-highlight-row">
            <div>
              <b>{pt ? 'Destacar o bloco selecionado' : 'Highlight the selected block'}</b>
              <p>
                {pt
                  ? 'Mostra o contorno do bloco escolhido no palco. O mesmo ajuste fica nas preferências do editor.'
                  : 'Shows the outline of the selected block on the stage. The same setting lives in the editor preferences.'}
              </p>
            </div>
            <button
              type="button"
              class="settings-switch"
              id="slide-highlight-trigger"
              role="switch"
              aria-label={pt ? 'Destacar o bloco selecionado' : 'Highlight the selected block'}
              aria-checked={editor.selectionHighlight}
              onclick={() => (editor.selectionHighlight = !editor.selectionHighlight)}
            >
              <span></span>
            </button>
          </div>
        {:else if section === 'blocks'}
          <section class="slide-motion-card slide-blocks-card">
            <header class="slide-motion-head">
              <div>
                <h4>{t('settings.tabBlocks')}</h4>
                <small>
                  {espacamentoPersonalizado || margemPersonalizada
                    ? t('slideSettings.custom')
                    : t('slideSettings.followingGlobal')}
                </small>
              </div>
            </header>
            <SettingsSlider
              id="slide-block-spacing"
              label={t('settings.blockSpacing')}
              help={espacamentoPersonalizado
                ? t('slideSettings.spacingLocalHelp')
                : t('slideSettings.spacingGlobalHelp')}
              min={0}
              max={ESPACO_MAXIMO_DOS_BLOCOS}
              step={0.1}
              value={espacamentoEfetivo}
              format={(value) => `${value.toFixed(1)}%`}
              oninput={(value) => editor.setSlideBlockSpacing(slide.id, value)}
              onreset={espacamentoPersonalizado ? () => editor.clearSlideBlockSpacing(slide.id) : undefined}
              resetLabel={t('slideSettings.useGlobal')}
            />
            <SettingsSlider
              id="slide-margin"
              label={t('settings.slideMargin')}
              help={margemPersonalizada ? t('slideSettings.marginLocalHelp') : t('slideSettings.marginGlobalHelp')}
              min={0}
              max={MARGEM_MAXIMA_DO_SLIDE}
              step={0.1}
              value={margemEfetiva}
              format={(value) => `${value.toFixed(1)}%`}
              oninput={(value) => editor.setSlideMargin(slide.id, value)}
              onreset={margemPersonalizada ? () => editor.clearSlideMargin(slide.id) : undefined}
              resetLabel={t('slideSettings.useGlobal')}
            />
          </section>
        {:else if section === 'experimental'}
          {#if memoria.aberta}
            {#key slide.id}
              <SlideExperimentalPanel {slide} {onpreview} {onselecao} {onajustardivisorias} />
            {/key}
          {/if}
        {:else if section === 'background'}
          <SlideBackgroundPanel {slide} />
        {:else if section === 'transition'}
          <div class="slide-motion-panel">
            <button type="button" class="slide-motion-global-link" onclick={() => onopenglobalmotion?.()}>
              <span>{t('slideSettings.editGlobalMotion')}</span><Icon name="chevron-right" />
            </button>
            <section class="slide-motion-card">
              <header class="slide-motion-head">
                <div>
                  <h4>{t('settings.transition')}</h4>
                  <small>
                    {transicaoResolvida.overridden
                      ? pt
                        ? 'Personalizado neste slide'
                        : 'Custom on this slide'
                      : pt
                        ? 'Seguindo o padrão global'
                        : 'Following global default'}
                  </small>
                </div>
                {#if transicaoResolvida.overridden}
                  <button
                    type="button"
                    class="slide-motion-reset"
                    onclick={() => editor.clearSlideMotion(slide.id, 'transition')}
                  >
                    {pt ? 'Voltar ao global' : 'Reset to global'}
                  </button>
                {/if}
              </header>

              <label class="global-field" for="slide-motion-transition">
                <span>{t('settings.transitionBetween')}</span>
                <select
                  id="slide-motion-transition"
                  value={transicaoResolvida.transition}
                  onchange={(event) =>
                    editor.setSlideTransition(slide.id, { transition: event.currentTarget.value as SlideTransition })}
                >
                  {#each TRANSITIONS as item (item.id)}
                    <option value={item.id}>{optionLabel(item)}</option>
                  {/each}
                </select>
              </label>

              <SettingsSlider
                id="slide-motion-transition-speed"
                label={t('settings.speed')}
                min={0.5}
                max={2}
                step={0.1}
                value={transicaoResolvida.speed}
                format={(value) => `${value.toFixed(1)}×`}
                oninput={(value) => editor.setSlideTransition(slide.id, { speed: value })}
              />
            </section>
          </div>
        {:else if section === 'animation'}
          <div class="slide-motion-panel">
            <button type="button" class="slide-motion-global-link" onclick={() => onopenglobalmotion?.()}>
              <span>{t('slideSettings.editGlobalMotion')}</span><Icon name="chevron-right" />
            </button>
            <section class="slide-motion-card">
              <header class="slide-motion-head">
                <div>
                  <h4>{t('settings.animation')}</h4>
                  <small>
                    {animacaoResolvida.overridden
                      ? pt
                        ? 'Personalizado neste slide'
                        : 'Custom on this slide'
                      : pt
                        ? 'Seguindo o padrão global'
                        : 'Following global default'}
                  </small>
                </div>
                {#if animacaoResolvida.overridden}
                  <button
                    type="button"
                    class="slide-motion-reset"
                    onclick={() => editor.clearSlideMotion(slide.id, 'animation')}
                  >
                    {pt ? 'Voltar ao global' : 'Reset to global'}
                  </button>
                {/if}
              </header>

              <label class="global-field" for="slide-motion-mode">
                <span>{t('settings.animationContent')}</span>
                <select
                  id="slide-motion-mode"
                  value={animacaoResolvida.animation.mode}
                  onchange={(event) =>
                    editor.setSlideAnimation(slide.id, { mode: event.currentTarget.value as PresentationMode })}
                >
                  {#each ANIMATION_MODES as item (item.id)}
                    <option value={item.id}>{optionLabel(item)}</option>
                  {/each}
                </select>
              </label>

              {#if animacaoResolvida.animation.mode === 'reveal' || animacaoResolvida.animation.mode === 'grow'}
                <label class="global-field" for="slide-motion-appear">
                  <span>{t('settings.fragments')}</span>
                  <select
                    id="slide-motion-appear"
                    value={animacaoResolvida.animation.appearStyle}
                    onchange={(event) =>
                      editor.setSlideAnimation(slide.id, { appearStyle: event.currentTarget.value as AppearStyle })}
                  >
                    {#each APPEAR_STYLES as item (item.id)}
                      <option value={item.id}>{optionLabel(item)}</option>
                    {/each}
                  </select>
                </label>
              {:else if animacaoResolvida.animation.mode === 'spotlight'}
                <label class="global-field" for="slide-motion-spotlight">
                  <span>{t('settings.highlightStyle')}</span>
                  <select
                    id="slide-motion-spotlight"
                    value={animacaoResolvida.animation.spotlightStyle}
                    onchange={(event) =>
                      editor.setSlideAnimation(slide.id, {
                        spotlightStyle: event.currentTarget.value as SpotlightStyle,
                      })}
                  >
                    {#each SPOTLIGHT_STYLES as item (item.id)}
                      <option value={item.id}>{optionLabel(item)}</option>
                    {/each}
                  </select>
                </label>
              {/if}

              {#if animacaoResolvida.animation.mode !== 'static'}
                <SettingsSlider
                  id="slide-motion-anim-speed"
                  label={t('settings.appearSpeed')}
                  min={0.5}
                  max={2}
                  step={0.1}
                  value={animacaoResolvida.animation.speed}
                  format={(value) => `${value.toFixed(1)}×`}
                  oninput={(value) => editor.setSlideAnimation(slide.id, { speed: value })}
                />

                <div class="slide-motion-granularity">
                  <label class="global-field" for="slide-motion-gran-list">
                    <span>{t('settings.lists')}</span>
                    <select
                      id="slide-motion-gran-list"
                      value={animacaoResolvida.animation.granularity.list}
                      onchange={(event) =>
                        editor.setSlideAnimationGranularity(
                          slide.id,
                          'list',
                          event.currentTarget.value as ListGranularity,
                        )}
                    >
                      {#each LIST_GRANULARITIES as item (item.id)}
                        <option value={item.id}>{optionLabel(item)}</option>
                      {/each}
                    </select>
                  </label>

                  <label class="global-field" for="slide-motion-gran-text">
                    <span>{t('settings.longText')}</span>
                    <select
                      id="slide-motion-gran-text"
                      value={animacaoResolvida.animation.granularity.text}
                      onchange={(event) =>
                        editor.setSlideAnimationGranularity(
                          slide.id,
                          'text',
                          event.currentTarget.value as TextGranularity,
                        )}
                    >
                      {#each TEXT_GRANULARITIES as item (item.id)}
                        <option value={item.id}>{optionLabel(item)}</option>
                      {/each}
                    </select>
                  </label>

                  <label class="global-field" for="slide-motion-gran-table">
                    <span>{t('settings.tableGranularity')}</span>
                    <select
                      id="slide-motion-gran-table"
                      value={animacaoResolvida.animation.granularity.table}
                      onchange={(event) =>
                        editor.setSlideAnimationGranularity(
                          slide.id,
                          'table',
                          event.currentTarget.value as TableGranularity,
                        )}
                    >
                      {#each TABLE_GRANULARITIES as item (item.id)}
                        <option value={item.id}>{optionLabel(item)}</option>
                      {/each}
                    </select>
                  </label>

                  <label class="global-field" for="slide-motion-gran-code">
                    <span>{t('settings.codeGranularity')}</span>
                    <select
                      id="slide-motion-gran-code"
                      value={animacaoResolvida.animation.granularity.code}
                      onchange={(event) =>
                        editor.setSlideAnimationGranularity(
                          slide.id,
                          'code',
                          event.currentTarget.value as CodeGranularity,
                        )}
                    >
                      {#each CODE_GRANULARITIES as item (item.id)}
                        <option value={item.id}>{optionLabel(item)}</option>
                      {/each}
                    </select>
                  </label>

                  <label class="global-field" for="slide-motion-gran-block">
                    <span>{t('settings.complexBlocks')}</span>
                    <select
                      id="slide-motion-gran-block"
                      value={animacaoResolvida.animation.granularity.block}
                      onchange={(event) =>
                        editor.setSlideAnimationGranularity(
                          slide.id,
                          'block',
                          event.currentTarget.value as BlockGranularity,
                        )}
                    >
                      {#each BLOCK_GRANULARITIES as item (item.id)}
                        <option value={item.id}>{optionLabel(item)}</option>
                      {/each}
                    </select>
                  </label>
                </div>

                <div class="settings-row">
                  <div>
                    <b>{t('settings.equationMorph')}</b>
                    <p>{t('settings.equationMorphHelp')}</p>
                  </div>
                  <button
                    type="button"
                    class="settings-switch"
                    role="switch"
                    aria-label={t('settings.equationMorph')}
                    aria-checked={animacaoResolvida.animation.equationMorph}
                    onclick={() =>
                      editor.setSlideAnimation(slide.id, { equationMorph: !animacaoResolvida.animation.equationMorph })}
                  >
                    <span></span>
                  </button>
                </div>

                {#if animacaoResolvida.animation.equationMorph}
                  <div class="slide-motion-granularity">
                    <label class="global-field" for="slide-motion-eq-style">
                      <span>{t('settings.equationMorphStyle')}</span>
                      <select
                        id="slide-motion-eq-style"
                        value={animacaoResolvida.animation.equationMorphStyle}
                        onchange={(event) =>
                          editor.setSlideAnimation(slide.id, {
                            equationMorphStyle: event.currentTarget.value as EquationMorphStyle,
                          })}
                      >
                        {#each EQUATION_MORPH_STYLES as item (item.id)}
                          <option value={item.id}>{optionLabel(item)}</option>
                        {/each}
                      </select>
                    </label>

                    <label class="global-field" for="slide-motion-eq-completion">
                      <span>{t('settings.equationMorphCompletion')}</span>
                      <select
                        id="slide-motion-eq-completion"
                        value={animacaoResolvida.animation.equationMorphCompletionView}
                        onchange={(event) =>
                          editor.setSlideAnimation(slide.id, {
                            equationMorphCompletionView: event.currentTarget.value as 'all' | 'last',
                          })}
                      >
                        {#each EQUATION_MORPH_COMPLETION as item (item.id)}
                          <option value={item.id}>{optionLabel(item)}</option>
                        {/each}
                      </select>
                    </label>
                  </div>
                {/if}
              {/if}
            </section>
            {#if animacaoResolvida.animation.mode !== 'static'}
              <SlideGruposRevelacao {slide} animation={animacaoResolvida.animation} />
            {/if}
          </div>
        {:else}
          <div class="slide-label-fields">
            {#if !editor.showSlideLabels}
              <div class="slide-labels-hidden-banner" role="status">
                <span>{t('slideSettings.labelsHiddenBanner')}</span>
                <button type="button" onclick={() => (editor.showSlideLabels = true)}>
                  {t('slideSettings.labelsHiddenAction')}
                </button>
              </div>
            {/if}
            <div class="slide-label-field">
              <label for="slide-label-category">{t('slideSettings.category')}</label>
              <input
                id="slide-label-category"
                type="text"
                maxlength="120"
                aria-describedby="slide-label-category-help"
                bind:value={categoryDraft}
                onchange={() => editor.setSlideLabel(slide.id, 'category', categoryDraft)}
                onkeydown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
              />
              <small id="slide-label-category-help">{t('slideSettings.categoryHelp')}</small>
            </div>
            <div class="slide-label-field">
              <label for="slide-label-footer">{t('slideSettings.footer')}</label>
              <input
                id="slide-label-footer"
                type="text"
                maxlength="160"
                aria-describedby="slide-label-footer-help"
                bind:value={footerDraft}
                onchange={() => editor.setSlideLabel(slide.id, 'footer', footerDraft)}
                onkeydown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
              />
              <small id="slide-label-footer-help">{t('slideSettings.footerHelp')}</small>
            </div>
            <div class="slide-label-field">
              <label for="slide-label-credit">{t('slideSettings.credit')}</label>
              <input
                id="slide-label-credit"
                type="text"
                maxlength="100"
                aria-describedby="slide-label-credit-help"
                bind:value={creditDraft}
                onchange={() => editor.setSlideLabel(slide.id, 'credit', creditDraft)}
                onkeydown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
              />
              <small id="slide-label-credit-help">{t('slideSettings.creditHelp')}</small>
            </div>
          </div>
          <div class="settings-row slide-label-number">
            <div>
              <b>{t('slideSettings.number')}</b>
              <p>{t('slideSettings.numberHelp')}</p>
            </div>
            <output>{slide.number}</output>
          </div>
        {/if}
      </div>
    </div>
  </div>
</JanelaFlutuante>

<style>
  .slide-motion-panel {
    display: flex;
    flex-direction: column;
    gap: 14px;
    padding-bottom: 16px;
  }
  .slide-motion-card {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 14px 16px;
    border: 1px solid var(--line);
    border-radius: 12px;
    background: var(--panel);
    box-shadow: 0 1px 2px rgba(15, 23, 42, 0.04);
  }
  .slide-motion-card :global(.settings-slider-row) {
    margin: 0;
    padding: 0;
    border: 0;
    border-radius: 0;
    background: transparent;
  }
  .slide-motion-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px;
  }
  .slide-motion-head h4 {
    margin: 0;
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.05em;
    text-transform: uppercase;
    color: var(--muted);
  }
  .slide-motion-head small {
    display: block;
    margin-top: 3px;
    font-size: 12px;
    color: var(--muted);
  }
  .slide-motion-reset {
    min-height: 28px;
    padding: 4px 10px;
    font-size: 12px;
    font-weight: 600;
    border: 1px solid var(--line-strong);
    border-radius: 7px;
    background: var(--panel);
    color: var(--ink);
    white-space: nowrap;
  }
  .slide-motion-panel .global-field {
    margin: 0;
    gap: 6px;
  }
  .slide-motion-panel .global-field select {
    width: 100%;
    min-height: 36px;
    padding: 7px 10px;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-sm);
    background: var(--panel);
    color: var(--ink);
    font-size: var(--font-size-md);
  }
  .slide-motion-panel .settings-row {
    margin: 2px 0 0;
    padding: 12px 0 0;
    border: 0;
    border-top: 1px solid var(--line);
    border-radius: 0;
    background: transparent;
  }
  .slide-motion-global-link {
    align-self: flex-start;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 4px 2px;
    border: 0;
    background: transparent;
    color: var(--accent);
    font-size: var(--font-size-sm);
    font-weight: 600;
  }
  .slide-motion-global-link:hover {
    text-decoration: underline;
  }
  .slide-motion-global-link :global(svg) {
    width: 14px;
    height: 14px;
  }
  .slide-labels-hidden-banner {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-bottom: 14px;
    padding: 9px 12px;
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    background: var(--surface-sunken, var(--panel));
    color: var(--muted);
    font-size: var(--font-size-sm);
  }
  .slide-labels-hidden-banner button {
    flex: none;
    padding: 4px 9px;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-sm);
    background: var(--panel);
    color: var(--accent);
    font-size: var(--font-size-sm);
    font-weight: 600;
  }
  .slide-labels-hidden-banner button:hover {
    border-color: var(--accent);
  }
  .slide-motion-granularity {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
    gap: 10px 12px;
  }
  .slide-label-number output {
    font-variant-numeric: tabular-nums;
  }
</style>
