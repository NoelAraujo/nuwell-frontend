<script lang="ts">
  import { accent } from '../state/accent.svelte';
  import { tema } from '../state/tema.svelte';
  import { execucaoCodigo } from '../state/execucaoCodigo.svelte';
  import { autoEmbed } from '../state/autoEmbed.svelte';
  import { pdfPreferencias } from '../state/pdfPreferencias.svelte';
  import { ACENTO_OPCOES, MAX_TIMER_SECONDS } from '../state/editorViewPreferences';
  import { MAX_PRESENTATION_IMAGE_BYTES, presentationSurround } from '../state/presentationSurround.svelte';
  import { presentationProportion } from '../state/presentationProportion.svelte';
  import { editor } from '../state/editor.svelte';
  import { autossave } from '../projetos/autossave.svelte';
  import { contentScale } from '../zoom/contentScale.svelte';
  import { presentationNavigation } from '../presentation/presentationNavigation.svelte';
  import JanelaFlutuante from '../windows/JanelaFlutuante.svelte';
  import simboloNuwellNegativo from '../../assets/marca/nuwell-simbolo-negativo.svg';
  import type DeckMetadataDialogComponent from './DeckMetadataDialog.svelte';
  import { SobDemanda } from '../windows/sobDemanda.svelte';
  import { tick } from 'svelte';
  import MorphEquation from '../slides/equationMorph/MorphEquation.svelte';
  import { janela } from '../windows/janelas.svelte';
  import { centralizar } from '../windows/retangulo';
  import Icon from './Icon.svelte';
  import SettingsSlider from './SettingsSlider.svelte';
  import {
    ESPACO_MAXIMO_DOS_BLOCOS,
    ESPACO_PADRAO_DOS_BLOCOS,
    MARGEM_MAXIMA_DO_SLIDE,
    MARGEM_PADRAO_DO_SLIDE,
    RAIO_MAXIMO_DOS_BLOCOS,
    RAIO_PADRAO_DOS_BLOCOS,
  } from '../deck/ndjson';
  import { presentationMotion, TRANSITIONS } from '../slides/presentationMotion.svelte';
  import { idioma, t } from '../state/idioma.svelte';
  import { sessionStore } from '../backend/sessionStore.svelte';
  import { URL_CHANGELOG, URL_REPOSITORIO, URL_SITE, VERSAO_NUWELL } from '../state/versao';
  import { liveActivityStore } from '../backend/liveActivityStore.svelte';
  import { temBackend } from '../backend/configuracao';
  import { gerarCodigoAcessoSessao } from '../backend/codigoAcesso';
  import {
    disconnectLiveSessionStudents,
    fetchLiveSessionState,
    pauseLiveSession,
    restartLiveSession,
    resumeLiveSession,
  } from '../backend/liveSessionApi';
  import { garantirSessaoProfessor } from '../backend/teacherSession';
  import { presentationTimer } from '../state/presentationTimer.svelte';
  import { formatTimerClock } from '../presentation/formatTimerClock';
  import {
    DEFAULT_SLIDE_HEIGHT_PX,
    DEFAULT_SLIDE_WIDTH_PX,
    dimensaoEmPixels,
    dimensaoNaUnidade,
    rotuloPreset,
    segundosAteHorario,
    SLIDE_DIMENSION_PRESETS,
  } from '../presentation/slideDimensions';
  import { normalizeGlobalSettingsQuery, searchGlobalSettings } from '../settings/globalSettings';
  import { splitText } from '../slides/textFragments';
  import '../block-studio/estilos/controles.css';
  import '../../styles/global-settings.css';
  import {
    ANIMATION_MODES,
    ANIMATION_PAGE_HELP_KEYS,
    ANIMATION_PAGE_TITLE_KEYS,
    APPEAR_STYLES,
    BLOCK_GRANULARITIES,
    CATEGORY_LABEL_KEYS,
    CODE_GRANULARITIES,
    EQUATION_MORPH_COMPLETION,
    EQUATION_MORPH_STYLES,
    EQUATION_PREVIEW_LATEX,
    EQUATION_PREVIEW_ROWS,
    LIST_GRANULARITIES,
    PREVIEW_CATEGORY_LABEL_KEYS,
    PREVIEW_EQUATIONS_INTERVAL_MS,
    PREVIEW_EQUATION_ROW_COUNT,
    PREVIEW_STEPS_INTERVAL_MS,
    PREVIEW_TITLE_KEYS,
    SEARCH_HIT_HIGHLIGHT_MS,
    SECTIONS,
    SPOTLIGHT_STYLES,
    TABLE_GRANULARITIES,
    TEXT_GRANULARITIES,
    buildSearchIndex,
  } from './globalSettingsData';
  import type { AnimationPage, PreviewAnimationCategory, SearchEntry, Section } from './globalSettingsData';
  import { UNIDADES_DA_PREVIA, previewText } from './globalSettingsPreviaAnimacao';
  import { rotuloDaProporcao } from './globalSettingsDimensoes';
  import { readImageAsDataUrl, SURROUND_IMAGE_POSITIONS } from './globalSettingsMidia';
  import { FIRST_CONTROL_SELECTOR } from './globalSettingsFocoSecoes';

  const DeckMetadataDialog = new SobDemanda<typeof DeckMetadataDialogComponent>(
    () => import('./DeckMetadataDialog.svelte'),
  );
  let metadataDialog = $state<DeckMetadataDialogComponent>();

  async function editDeckMetadata() {
    try {
      await DeckMetadataDialog.pedir();
      await tick();
      void metadataDialog?.open();
    } catch {
      editor.announcement = 'Não foi possível carregar os metadados. Tente de novo.';
    }
  }
  let animationPage = $state<AnimationPage>('overview');
  let previewAnimationCategory = $state<PreviewAnimationCategory>('text');
  /**
   * Como a janela do slide, esta lembra posição, tamanho, aba e se estava
   * aberta (`docs/JANELAS.md`). `modal: true` preserva o recorte que ela sempre
   * teve — `showModal()` com backdrop. A memória muda o lugar, não o comportamento.
   */
  const memoria = janela<{ secao: Section }>('global-settings', {
    largura: 1120,
    altura: 680,
    minLargura: 760,
    minAltura: 480,
    modal: true,
    lembrarVisao: true,
  });
  if (
    typeof window !== 'undefined' &&
    memoria.geometria &&
    (memoria.geometria.largura < 960 || memoria.geometria.altura < 560)
  ) {
    memoria.lembrarGeometria(
      centralizar({ largura: 1120, altura: 680 }, { largura: window.innerWidth, altura: window.innerHeight }),
    );
  }

  /** Janela estreita: o menu de seções vira uma lista que substitui o conteúdo. */
  let categoriesOpen = $state(false);
  let settingsSearch = $state('');
  const searchIndex = $derived(
    buildSearchIndex({
      language: idioma.atual,
      animationMode: presentationMotion.animation.mode,
      equationMorph: presentationMotion.animation.equationMorph,
      timerMode: editor.timerMode,
    }),
  );
  const searchResults = $derived.by(() => {
    const query = normalizeGlobalSettingsQuery(settingsSearch);
    return query ? searchGlobalSettings(searchIndex, settingsSearch) : [];
  });
  const section = $derived.by((): Section => {
    const secao = memoria.visao.secao;
    return secao && SECTIONS.includes(secao) ? secao : 'project';
  });
  let previewAnimationStep = $state(0);
  $effect(() => {
    if (!memoria.aberta || section !== 'animation' || typeof window === 'undefined') return;
    if (
      presentationMotion.animation.mode === 'static' ||
      (typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches)
    ) {
      previewAnimationStep = 0;
      return;
    }
    const count = animationPage === 'steps' ? previewAnimationUnitCount : PREVIEW_EQUATION_ROW_COUNT;
    const intervalMs = animationPage === 'steps' ? PREVIEW_STEPS_INTERVAL_MS : PREVIEW_EQUATIONS_INTERVAL_MS;
    const interval = window.setInterval(() => {
      previewAnimationStep = (previewAnimationStep + 1) % count;
    }, intervalMs);
    return () => window.clearInterval(interval);
  });
  // As partes do texto de prévia podem repetir; a chave do {#each} é o índice posicional.
  const previewTextParts = $derived(
    presentationMotion.animation.granularity.text === 'block'
      ? [previewText]
      : splitText(previewText, presentationMotion.animation.granularity.text),
  );
  const previewAnimationUnitCount = $derived(
    presentationMotion.animation.mode === 'static'
      ? 1
      : UNIDADES_DA_PREVIA[previewAnimationCategory](presentationMotion.animation.granularity, previewTextParts.length),
  );
  $effect(() => {
    if (animationPage === 'steps' && previewAnimationStep >= previewAnimationUnitCount) previewAnimationStep = 0;
  });
  const previewTitle = $derived(t(PREVIEW_TITLE_KEYS[section]));
  const previewAccent = $derived(
    ACENTO_OPCOES.find((option) => option.value === accent.value)?.amostra ?? 'var(--accent)',
  );
  let presentationImageInput = $state<HTMLInputElement>();
  let presentationImageError = $state('');
  let presentationProportionError = $state('');
  const previewTransition = $derived(
    idioma.atual === 'pt-BR'
      ? (TRANSITIONS.find((option) => option.id === presentationMotion.transition)?.label ?? 'Dissolver')
      : t(`option.${presentationMotion.transition}`),
  );
  const selectedDimensionPreset = $derived(rotuloPreset(editor.slideWidthPx, editor.slideHeightPx));
  const slideRatio = $derived(editor.slideWidthPx / editor.slideHeightPx);
  const slideRatioLabel = $derived(rotuloDaProporcao(slideRatio, idioma.atual));
  const slideSizeLabel = $derived(
    `${dimensaoNaUnidade(editor.slideWidthPx, editor.slideUnit)} × ${dimensaoNaUnidade(editor.slideHeightPx, editor.slideUnit)} ${editor.slideUnit}`,
  );
  let slideWidthDraft = $state(String(dimensaoNaUnidade(editor.slideWidthPx, editor.slideUnit)));
  let slideHeightDraft = $state(String(dimensaoNaUnidade(editor.slideHeightPx, editor.slideUnit)));
  let slideWidthFocused = $state(false);
  let slideHeightFocused = $state(false);
  let slideWidthDirty = $state(false);
  let slideHeightDirty = $state(false);
  let timerClockNow = $state(Date.now());
  const timeUntilEnd = $derived(
    formatTimerClock(
      editor.timerMode === 'end-time'
        ? presentationTimer.snapshot.finished
          ? 0
          : segundosAteHorario(editor.timerEndTime, new Date(timerClockNow))
        : presentationTimer.snapshot.secondsLeft,
    ),
  );

  let livePaused = $state(false);
  let liveLoading = $state(false);
  let liveMessage = $state('');
  let liveError = $state('');
  let liveBusy = $state<'pause' | 'restart' | 'disconnect' | null>(null);
  let liveConfirmRestart = $state(false);
  let liveConfirmDisconnect = $state(false);
  let liveRequest = 0;
  const liveAvailable = $derived(temBackend() && Boolean(sessionStore.sessionId) && sessionStore.isSessionActive);
  const liveUnavailableReason = $derived(
    !temBackend()
      ? t('settings.liveSessionUnavailableBackend')
      : !sessionStore.sessionId || !sessionStore.isSessionActive
        ? t('settings.liveSessionUnavailableSession')
        : '',
  );

  function liveFailure(error: unknown, fallback: string) {
    return error instanceof Error && error.message ? error.message : fallback;
  }

  $effect(() => {
    if (!memoria.aberta || section !== 'live' || !liveAvailable) return;
    const sessionId = sessionStore.sessionId;
    const request = ++liveRequest;
    let cancelled = false;
    liveLoading = true;
    liveError = '';
    void (async () => {
      try {
        const estado = await fetchLiveSessionState(sessionId);
        if (!cancelled && request === liveRequest) livePaused = estado.paused;
      } catch (error) {
        if (!cancelled && request === liveRequest) {
          liveError = liveFailure(error, t('settings.liveSessionLoadFailed'));
        }
      } finally {
        if (!cancelled && request === liveRequest) liveLoading = false;
      }
    })();
    return () => {
      cancelled = true;
    };
  });

  async function toggleLivePause() {
    if (!liveAvailable || liveBusy) return;
    liveBusy = 'pause';
    liveError = '';
    liveMessage = '';
    try {
      const estado = livePaused
        ? await resumeLiveSession(sessionStore.sessionId)
        : await pauseLiveSession(sessionStore.sessionId);
      livePaused = estado.paused;
      liveMessage = estado.paused ? t('settings.liveSessionPausedMessage') : t('settings.liveSessionResumedMessage');
    } catch (error) {
      liveError = liveFailure(error, t('settings.liveSessionActionFailed'));
    } finally {
      liveBusy = null;
    }
  }

  async function restartLiveSessionWithNewCode() {
    liveConfirmRestart = false;
    if (!liveAvailable || liveBusy) return;
    liveBusy = 'restart';
    liveError = '';
    liveMessage = '';
    const oldSessionId = sessionStore.sessionId;
    const newSessionId = gerarCodigoAcessoSessao();
    try {
      const estado = await restartLiveSession(oldSessionId, newSessionId);
      livePaused = estado.paused;
      sessionStore.setSessionId(newSessionId);
      sessionStore.setAccessCode(newSessionId);
      sessionStore.setAuthToken(null);
      await garantirSessaoProfessor();
      await liveActivityStore.migrarAtividadeParaSessaoNova();
      liveMessage = t('settings.liveSessionRestartedMessage', { code: newSessionId });
    } catch (error) {
      liveError = liveFailure(error, t('settings.liveSessionActionFailed'));
    } finally {
      liveBusy = null;
    }
  }

  async function disconnectLiveStudents() {
    liveConfirmDisconnect = false;
    if (!liveAvailable || liveBusy) return;
    liveBusy = 'disconnect';
    liveError = '';
    liveMessage = '';
    try {
      const estado = await disconnectLiveSessionStudents(sessionStore.sessionId);
      liveMessage = t('settings.liveSessionDisconnectedMessage', {
        count: estado.disconnectedStudents ?? 0,
      });
    } catch (error) {
      liveError = liveFailure(error, t('settings.liveSessionActionFailed'));
    } finally {
      liveBusy = null;
    }
  }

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

  $effect(() => {
    const widthPx = editor.slideWidthPx;
    const heightPx = editor.slideHeightPx;
    const unit = editor.slideUnit;
    if (!slideWidthFocused || !slideWidthDirty) slideWidthDraft = String(dimensaoNaUnidade(widthPx, unit));
    if (!slideHeightFocused || !slideHeightDirty) slideHeightDraft = String(dimensaoNaUnidade(heightPx, unit));
  });

  $effect(() => {
    if (!memoria.aberta || section !== 'timer' || editor.timerMode !== 'end-time') return;
    const interval = window.setInterval(() => {
      timerClockNow = Date.now();
    }, 1000);
    return () => window.clearInterval(interval);
  });

  export function isOpen() {
    return memoria.aberta;
  }

  export function open() {
    animationPage = 'overview';
    categoriesOpen = false;
    memoria.abrir();
  }

  export function close() {
    memoria.fechar();
  }

  function chooseSection(next: Section) {
    animationPage = 'overview';
    categoriesOpen = false;
    memoria.definirVisao({ secao: next });
  }

  async function showAnimationPage(next: AnimationPage) {
    const previous = animationPage;
    animationPage = next;
    await tick();
    const target =
      next === 'overview'
        ? document.getElementById(`global-animation-${previous}-link`)
        : document.getElementById('global-animation-page-title');
    document.querySelector('.global-settings .settings-panels')?.scrollTo({ top: 0, behavior: 'instant' });
    target?.focus({ preventScroll: true });
  }

  function previewFragmentState(index: number): 'past' | 'current' | 'future' {
    return index < previewAnimationStep ? 'past' : index === previewAnimationStep ? 'current' : 'future';
  }

  function selectGranularityPreview(category: PreviewAnimationCategory) {
    previewAnimationCategory = category;
    previewAnimationStep = 0;
  }

  function openSearchEntry(entry: SearchEntry) {
    chooseSection(entry.section);
    animationPage = entry.animationPage ?? 'overview';
    settingsSearch = '';
    requestAnimationFrame(() => {
      if (!entry.target) return;
      const target =
        document.getElementById(entry.target) ??
        (entry.section === 'animation' ? document.getElementById('global-animation-options') : null);
      const control = target?.querySelector<HTMLElement>('select, input, button') ?? target;
      control?.focus({ preventScroll: true });
      target?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      const surface =
        target?.closest('.settings-row, .global-field, fieldset, .settings-choices') ??
        target?.querySelector('.global-field') ??
        target;
      surface?.classList.add('search-hit');
      window.setTimeout(() => surface?.classList.remove('search-hit'), SEARCH_HIT_HIGHLIGHT_MS);
    });
  }

  function categoryName(sectionKey: Section) {
    return t(CATEGORY_LABEL_KEYS[sectionKey]);
  }

  function handleSearchKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape' && settingsSearch) {
      settingsSearch = '';
      event.stopPropagation();
      return;
    }
    if (event.key === 'Enter' && searchResults[0]) {
      event.preventDefault();
      openSearchEntry(searchResults[0]);
      return;
    }
    if (event.key === 'ArrowDown' && searchResults.length) {
      const firstResult = document.querySelector<HTMLButtonElement>('.global-settings-search-result');
      if (firstResult) {
        event.preventDefault();
        firstResult.focus();
      }
    }
  }

  function handleWindowKeydown(event: KeyboardEvent) {
    if (!memoria.aberta || event.key !== '/') return;
    const target = event.target;
    if (target instanceof HTMLElement && target.closest('input, textarea, select, [contenteditable="true"]')) return;
    event.preventDefault();
    document.getElementById('global-settings-search')?.focus();
  }

  function setZoom(value: number) {
    editor.zoom = value;
  }

  function setTimerSeconds(value: number) {
    editor.timerSeconds = Math.max(0, Math.min(MAX_TIMER_SECONDS, Math.floor(value)));
  }

  function setTimerEndTime(value: string) {
    if (/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)) editor.timerEndTime = value;
  }

  /** Recebe o valor bruto do `<select>` e normaliza para a união suportada. */
  function setSlideUnit(value: string) {
    editor.slideUnit = value === 'cm' ? 'cm' : 'px';
  }

  let erroDetectarTela = $state(false);

  function usarMinhaTela() {
    // Use pixels CSS para manter a proporção sem depender do zoom do navegador.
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

  function resetTimer() {
    if (editor.timerMode === 'end-time') presentationTimer.setSeconds(segundosAteHorario(editor.timerEndTime));
    else presentationTimer.reset();
    if (editor.timerEnabled) presentationTimer.start();
  }

  function focusTitle(dialog: HTMLDialogElement) {
    dialog.querySelector<HTMLElement>(FIRST_CONTROL_SELECTOR[section])?.focus();
  }
</script>

{#snippet choiceMenu(
  label: string,
  items: readonly { id: string; label: string; labelEn?: string }[],
  current: string,
  onpick: (id: string) => void,
  id?: string,
)}
  <label class="global-field settings-choice-menu">
    <span>{label}</span>
    <select {id} value={current} onchange={(event) => onpick(event.currentTarget.value)}>
      {#each items as option (option.id)}
        <option value={option.id}>
          {idioma.atual === 'pt-BR' ? option.label : (option.labelEn ?? t(`option.${option.id}`))}
        </option>
      {/each}
    </select>
  </label>
{/snippet}

<svelte:window onkeydown={handleWindowKeydown} />

{#if DeckMetadataDialog.componente}{@const Dialog = DeckMetadataDialog.componente}<Dialog
    bind:this={metadataDialog}
  />{/if}

<JanelaFlutuante
  {memoria}
  titulo={t('settings.title')}
  className="global-settings"
  rotuloFechar={t('settings.close')}
  redimensionarPorBordas
  aoAbrir={focusTitle}
>
  {#snippet acoes()}
    <div class="global-settings-search-wrap" data-janela-sem-arrasto>
      <div class="global-settings-search">
        <Icon name="search" />
        <input
          id="global-settings-search"
          bind:value={settingsSearch}
          type="search"
          aria-label={t('settings.search')}
          aria-controls="global-settings-search-results"
          placeholder={t('settings.searchPlaceholder')}
          onkeydown={handleSearchKeydown}
        />
        {#if settingsSearch}<button
            type="button"
            class="global-settings-search-clear"
            aria-label={t('settings.clearSearch')}
            onclick={() => (settingsSearch = '')}
          >
            <Icon name="close" />
          </button>{/if}
        <kbd aria-hidden="true">/</kbd>
      </div>
      {#if settingsSearch.trim()}
        <div
          id="global-settings-search-results"
          class="global-settings-search-results"
          role="listbox"
          aria-label={t('settings.searchResults')}
        >
          {#each SECTIONS as resultSection (resultSection)}
            {@const entries = searchResults.filter((entry) => entry.section === resultSection)}
            {#if entries.length}
              <div class="global-settings-search-group" role="group" aria-label={categoryName(resultSection)}>
                <span>{categoryName(resultSection)}</span>
                {#each entries as entry (`${entry.section}-${entry.kind}-${entry.label}`)}
                  <button
                    type="button"
                    role="option"
                    aria-selected="false"
                    class="global-settings-search-result"
                    onclick={() => openSearchEntry(entry)}
                  >
                    <span>{entry.label}</span>
                    <small>
                      {entry.kind === 'category' ? t('settings.categoryResult') : t('settings.settingResult')}
                    </small>
                  </button>
                {/each}
              </div>
            {/if}
          {/each}
          {#if searchResults.length === 0}<p class="global-settings-search-empty">
              {t('settings.noSearchResults')}
            </p>{/if}
        </div>
      {/if}
    </div>
  {/snippet}
  <div class="global-settings-layout" class:categories-open={categoriesOpen}>
    <div class="composition-settings-body" class:categories-open={categoriesOpen}>
      <button
        type="button"
        class="settings-category-toggle"
        aria-expanded={categoriesOpen}
        aria-controls="global-settings-sections"
        onclick={() => (categoriesOpen = !categoriesOpen)}
      >
        <Icon name="settings" />{categoriesOpen ? t('settings.back') : t('settings.categories')}
      </button>
      <nav id="global-settings-sections" aria-label={t('settings.sections')}>
        <div class="settings-nav-group">
          <span>{t('settings.slideGroup')}</span>
          <button
            class="settings-nav-item"
            class:is-active={section === 'project'}
            type="button"
            data-global-section="project"
            aria-pressed={section === 'project'}
            onclick={() => chooseSection('project')}
          >
            <Icon name="settings" />{t('settings.general')}
          </button>
          <button
            class="settings-nav-item"
            class:is-active={section === 'dimensions'}
            type="button"
            data-global-section="dimensions"
            aria-pressed={section === 'dimensions'}
            onclick={() => chooseSection('dimensions')}
          >
            <Icon name="slide-size" />{t('settings.slideDimensions')}
          </button>
        </div>
        <div class="settings-nav-group">
          <span>{t('settings.presentation')}</span>
          <button
            class="settings-nav-item"
            class:is-active={section === 'transition'}
            type="button"
            data-global-section="transition"
            aria-pressed={section === 'transition'}
            onclick={() => chooseSection('transition')}
          >
            <Icon name="swap" />{t('settings.transition')}
          </button>
          <button
            class="settings-nav-item"
            class:is-active={section === 'animation'}
            type="button"
            data-global-section="animation"
            aria-pressed={section === 'animation'}
            onclick={() => chooseSection('animation')}
          >
            <Icon name="steps" />{t('settings.animation')}
          </button>
          <button
            class="settings-nav-item"
            class:is-active={section === 'timer'}
            type="button"
            data-global-section="timer"
            aria-pressed={section === 'timer'}
            onclick={() => chooseSection('timer')}
          >
            <Icon name="clock" />{t('settings.timer')}
          </button>
        </div>
        <div class="settings-nav-group">
          <span>{t('settings.liveSessionGroup')}</span>
          <button
            class="settings-nav-item"
            class:is-active={section === 'live'}
            type="button"
            data-global-section="live"
            aria-pressed={section === 'live'}
            onclick={() => chooseSection('live')}
          >
            <Icon name="play" />{t('settings.liveSession')}
          </button>
        </div>
        <div class="settings-nav-group">
          <span>{t('settings.workspaceGroup')}</span>
          <button
            class="settings-nav-item"
            class:is-active={section === 'workspace'}
            type="button"
            data-global-section="workspace"
            aria-pressed={section === 'workspace'}
            onclick={() => chooseSection('workspace')}
          >
            <Icon name="zoom-in" />{t('settings.view')}
          </button>
          <button
            class="settings-nav-item"
            class:is-active={section === 'accent'}
            type="button"
            data-global-section="accent"
            aria-pressed={section === 'accent'}
            onclick={() => chooseSection('accent')}
          >
            <Icon name="highlight" />{t('settings.accent')}
          </button>
          <button
            class="settings-nav-item"
            class:is-active={section === 'about'}
            type="button"
            data-global-section="about"
            aria-pressed={section === 'about'}
            onclick={() => chooseSection('about')}
          >
            <Icon name="bookmark" />{t('settings.about')}
          </button>
        </div>
      </nav>
      <div class="settings-panels">
        <section id="global-project" class="project-settings-section" hidden={section !== 'project'}>
          <div class="settings-section-heading">
            <h3>{t('settings.general')}</h3>
            <p>{t('settings.generalDescription')}</p>
          </div>

          <label class="global-field project-settings-title" for="project-title">
            {t('settings.presentationName')}
            <input id="project-title" type="text" bind:value={editor.title} />
          </label>

          <div class="project-settings-metadata">
            <div>
              <span>{idioma.atual === 'pt-BR' ? 'Metadados da apresentação' : 'Presentation metadata'}</span>
              <small>
                {idioma.atual === 'pt-BR'
                  ? 'Autor, instituição, assunto e referências.'
                  : 'Author, institution, subject, and references.'}
              </small>
            </div>
            <button type="button" class="settings-action" id="global-deck-metadata" onclick={editDeckMetadata}>
              {idioma.atual === 'pt-BR' ? 'Editar metadados' : 'Edit metadata'}
            </button>
          </div>

          <div id="global-language" class="global-field project-settings-language" tabindex="-1">
            <span>{t('language.label')}</span>
            <div class="settings-choices language-choices" role="radiogroup" aria-label={t('language.label')}>
              <button
                type="button"
                class="settings-choice"
                class:is-active={idioma.atual === 'pt-BR'}
                role="radio"
                aria-checked={idioma.atual === 'pt-BR'}
                onclick={() => idioma.definir('pt-BR')}
              >
                <span class="settings-choice-lead">
                  <svg class="language-flag" viewBox="0 0 28 20" aria-hidden="true">
                    <rect width="28" height="20" rx="2" fill="#009b3a" /><path
                      d="M14 2.5 25 10 14 17.5 3 10z"
                      fill="#ffdf00"
                    /><circle cx="14" cy="10" r="4.3" fill="#002776" /><path
                      d="M10.2 8.9c2.4-.9 5.3-.7 7.6.4"
                      fill="none"
                      stroke="#fff"
                      stroke-width=".7"
                    />
                  </svg>{t('language.portuguese')}
                </span>
                {#if idioma.atual === 'pt-BR'}<Icon name="check" />{/if}
              </button>
              <button
                type="button"
                class="settings-choice"
                class:is-active={idioma.atual === 'en-US'}
                role="radio"
                aria-checked={idioma.atual === 'en-US'}
                onclick={() => idioma.definir('en-US')}
              >
                <span class="settings-choice-lead">
                  <svg class="language-flag" viewBox="0 0 19 10" aria-hidden="true">
                    <rect width="19" height="10" rx="1" fill="#b22234" /><path
                      d="M0 1.1h19M0 2.7h19M0 4.3h19M0 5.9h19M0 7.5h19M0 9.1h19"
                      stroke="#fff"
                      stroke-width=".8"
                    /><path d="M0 0h8v5.5H0z" fill="#3c3b6e" />
                  </svg>{t('language.english')}
                </span>
                {#if idioma.atual === 'en-US'}<Icon name="check" />{/if}
              </button>
            </div>
            <small>{t('settings.languageHelp')}</small>
          </div>

          <div id="global-pdf-normalize-row" class="settings-row">
            <div>
              <b>
                {idioma.atual === 'pt-BR'
                  ? 'Normalizar zoom (100%) ao gerar PDF'
                  : 'Normalize zoom (100%) when exporting PDF'}
              </b>
              <p>
                {idioma.atual === 'pt-BR'
                  ? 'Imprime os slides na escala padrão (100%) para evitar barras de rolagem e cortes. Desative para imprimir exatamente no zoom atual do palco.'
                  : 'Prints slides at 100% content scale to avoid scrollbars and clipping. Disable to print at the current stage zoom.'}
              </p>
            </div>
            <button
              class="settings-switch"
              type="button"
              id="global-pdf-normalize"
              role="switch"
              aria-label={idioma.atual === 'pt-BR'
                ? 'Normalizar zoom (100%) ao gerar PDF'
                : 'Normalize zoom (100%) when exporting PDF'}
              aria-checked={pdfPreferencias.normalizarZoom}
              onclick={() => pdfPreferencias.alternarNormalizarZoom()}
            >
              <span></span>
            </button>
          </div>

          <div id="global-auto-embed-row" class="settings-row">
            <div>
              <b>{idioma.atual === 'pt-BR' ? 'Auto-embed de URLs soltas' : 'Auto-embed standalone URLs'}</b>
              <p>
                {idioma.atual === 'pt-BR'
                  ? 'Renderiza automaticamente links isolados de imagem, GIF ou vídeo (YouTube, Vimeo, Dailymotion, MP4) em blocos de texto.'
                  : 'Automatically renders standalone image, GIF, or video URLs (YouTube, Vimeo, Dailymotion, MP4) inside text blocks.'}
              </p>
            </div>
            <button
              class="settings-switch"
              type="button"
              id="global-auto-embed"
              role="switch"
              aria-label={idioma.atual === 'pt-BR' ? 'Auto-embed de URLs soltas' : 'Auto-embed standalone URLs'}
              aria-checked={autoEmbed.ativo}
              onclick={() => autoEmbed.alternar()}
            >
              <span></span>
            </button>
          </div>

          <div id="global-unkernel-code-row" class="settings-row">
            <div>
              <b>
                {idioma.atual === 'pt-BR'
                  ? 'Execução local via Linux no navegador (unkernel)'
                  : 'Local browser Linux runtime (unkernel)'}
              </b>
              <p>
                {idioma.atual === 'pt-BR'
                  ? 'Executa scripts Shell localmente no BusyBox embutido (WebAssembly) e permite compilar outras linguagens localmente usando uma imagem ARM64 (.erofs).'
                  : 'Runs Shell scripts locally via built-in BusyBox (WebAssembly) and compiles other languages locally when an ARM64 (.erofs) image is configured.'}
              </p>
            </div>
            <button
              class="settings-switch"
              type="button"
              id="global-unkernel-code"
              role="switch"
              aria-label={idioma.atual === 'pt-BR'
                ? 'Execução local via Linux no navegador (unkernel)'
                : 'Local browser Linux runtime (unkernel)'}
              aria-checked={execucaoCodigo.unkernelAtivo}
              onclick={() => execucaoCodigo.alternarUnkernel()}
            >
              <span></span>
            </button>
          </div>

          {#if execucaoCodigo.unkernelAtivo}
            <label class="global-field" for="global-unkernel-distro">
              <span>
                {idioma.atual === 'pt-BR'
                  ? 'Imagem Linux ARM64 (.erofs) opcional para compiladores'
                  : 'Optional ARM64 Linux image (.erofs) for compilers'}
              </span>
              <input
                id="global-unkernel-distro"
                type="text"
                placeholder="/distros/alpine.erofs"
                value={execucaoCodigo.unkernelDistroUrl}
                onchange={(event) => execucaoCodigo.setUnkernelDistroUrl(event.currentTarget.value)}
              />
              <small>
                {idioma.atual === 'pt-BR'
                  ? 'Deixe vazio para usar apenas o BusyBox embutido (sh/bash). Com uma imagem .erofs hospedada localmente, C++, Go, Rust, Ruby, PHP, Java, R, Fortran e MATLAB rodam sem sair do navegador.'
                  : 'Leave blank for built-in BusyBox (sh/bash) only. With a locally hosted .erofs image, C++, Go, Rust, Ruby, PHP, Java, R, Fortran, and MATLAB run locally in the browser.'}
              </small>
            </label>
          {/if}

          <div id="global-remote-code-row" class="settings-row">
            <div>
              <b>{idioma.atual === 'pt-BR' ? 'Execução remota de código' : 'Remote code execution'}</b>
              <p>
                {idioma.atual === 'pt-BR'
                  ? 'Fallback opcional para compilar linguagens sem imagem local via Judge0/Wandbox (JS, C, Python e Shell já rodam localmente).'
                  : 'Optional fallback to compile languages without a local image via Judge0/Wandbox (JS, C, Python, and Shell run locally).'}
              </p>
            </div>
            <button
              class="settings-switch"
              type="button"
              id="global-remote-code"
              role="switch"
              aria-label={idioma.atual === 'pt-BR' ? 'Execução remota de código' : 'Remote code execution'}
              aria-checked={execucaoCodigo.remotaPermitida}
              onclick={() => execucaoCodigo.alternarRemota()}
            >
              <span></span>
            </button>
          </div>
        </section>
        <section id="global-slide-dimensions" class="appearance-panel" hidden={section !== 'dimensions'}>
          <div class="settings-section-heading">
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
            <button
              id="global-use-screen"
              class="settings-action screen-size-action"
              type="button"
              onclick={usarMinhaTela}
            >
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
              oninput={(value) => (editor.espacoBlocos = value)}
              onreset={() => (editor.espacoBlocos = ESPACO_PADRAO_DOS_BLOCOS)}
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
              oninput={(value) => (editor.margemSlide = value)}
              onreset={() => (editor.margemSlide = MARGEM_PADRAO_DO_SLIDE)}
            />
          </fieldset>
        </section>
        <section id="global-workspace" class="appearance-panel" hidden={section !== 'workspace'}>
          <div class="settings-section-heading">
            <h3>{t('settings.view')}</h3>
            <p>{t('settings.viewDescription')}</p>
          </div>
          <fieldset class="settings-subsection">
            <legend>{t('settings.editingArea')}</legend>
            <SettingsSlider
              id="zoom"
              label={t('settings.slideZoom')}
              help={t('settings.zoomHelp')}
              min={60}
              max={100}
              step={1}
              value={editor.zoom}
              format={(value) => `${value}%`}
              oninput={setZoom}
              onreset={() => setZoom(100)}
            />
            <div id="global-filmstrip-row" class="settings-row">
              <div>
                <b>{t('settings.filmstrip')}</b>
                <p>{t('settings.filmstripHelp')}</p>
              </div>
              <button
                class="settings-switch"
                type="button"
                id="global-filmstrip"
                role="switch"
                aria-label={t('settings.filmstrip')}
                aria-checked={!editor.filmstripCollapsed}
                onclick={() => (editor.filmstripCollapsed = !editor.filmstripCollapsed)}
              >
                <span></span>
              </button>
            </div>
            <div id="global-entropy-alerts-row" class="settings-row">
              <div>
                <b>{t('settings.entropyAlerts')}</b>
                <p>{t('settings.entropyAlertsHelp')}</p>
              </div>
              <button
                class="settings-switch"
                type="button"
                id="global-entropy-alerts"
                role="switch"
                aria-label={t('settings.entropyAlerts')}
                aria-checked={editor.entropyEnabled}
                onclick={() => (editor.entropyEnabled = !editor.entropyEnabled)}
              >
                <span></span>
              </button>
            </div>
          </fieldset>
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
        <section id="global-about" class="appearance-panel" hidden={section !== 'about'}>
          <div class="settings-section-heading">
            <h3>{t('settings.about')}</h3>
            <p>{t('settings.aboutDescription')}</p>
          </div>
          <dl class="about-list">
            <div>
              <dt>{t('settings.aboutVersion')}</dt>
              <dd data-about-version>{VERSAO_NUWELL}</dd>
            </div>
            <div>
              <dt>{t('settings.aboutLicense')}</dt>
              <dd>AGPL-3.0-or-later</dd>
            </div>
            <div>
              <dt>{t('settings.aboutSite')}</dt>
              <dd><a href={URL_SITE} target="_blank" rel="noopener noreferrer">nuwell.studio</a></dd>
            </div>
          </dl>
          <p class="about-links">
            <a id="global-about-changelog" href={URL_CHANGELOG} target="_blank" rel="noopener noreferrer">
              {t('settings.aboutChangelog')}
            </a>
            ·
            <a href={URL_REPOSITORIO} target="_blank" rel="noopener noreferrer">{t('settings.aboutRepository')}</a>
          </p>
        </section>
        <section id="global-accent" class="appearance-panel" hidden={section !== 'accent'}>
          <div class="settings-section-heading">
            <h3>{t('settings.accent')}</h3>
            <p>{t('settings.accentDescription')}</p>
          </div>
          <fieldset class="settings-subsection" id="global-theme">
            <legend>{idioma.atual === 'pt-BR' ? 'Tema claro / escuro' : 'Light / dark theme'}</legend>
            <div
              id="global-theme-options"
              class="settings-choices"
              role="radiogroup"
              aria-label={idioma.atual === 'pt-BR' ? 'Tema da interface e dos slides' : 'Interface and slide theme'}
            >
              <button
                id="global-theme-light"
                type="button"
                class="settings-choice"
                class:is-active={tema.value === 'light'}
                role="radio"
                aria-checked={tema.value === 'light'}
                onclick={() => tema.set('light')}
              >
                <span class="settings-choice-lead">
                  <span class="settings-choice-dot" style="--swatch:#f8fafb" aria-hidden="true"></span>{idioma.atual ===
                  'pt-BR'
                    ? 'Claro'
                    : 'Light'}
                </span>
                {#if tema.value === 'light'}<Icon name="check" />{/if}
              </button>
              <button
                id="global-theme-dark"
                type="button"
                class="settings-choice"
                class:is-active={tema.value === 'dark'}
                role="radio"
                aria-checked={tema.value === 'dark'}
                onclick={() => tema.set('dark')}
              >
                <span class="settings-choice-lead">
                  <span class="settings-choice-dot" style="--swatch:#161f24" aria-hidden="true"></span>{idioma.atual ===
                  'pt-BR'
                    ? 'Escuro'
                    : 'Dark'}
                </span>
                {#if tema.value === 'dark'}<Icon name="check" />{/if}
              </button>
            </div>
          </fieldset>
          <div
            id="global-accent-options"
            class="settings-choices"
            role="radiogroup"
            aria-label={t('settings.accent')}
            tabindex="-1"
          >
            {#each ACENTO_OPCOES as opcao (opcao.value)}
              <button
                id={`global-accent-${opcao.value}`}
                type="button"
                class="settings-choice"
                class:is-active={accent.value === opcao.value}
                role="radio"
                aria-checked={accent.value === opcao.value}
                onclick={() => accent.set(opcao.value)}
              >
                <span class="settings-choice-lead">
                  <span class="settings-choice-dot" style={`--swatch:${opcao.amostra}`} aria-hidden="true"
                  ></span>{idioma.atual === 'pt-BR' ? opcao.rotulo : t(`accent.${opcao.value}`)}
                </span>
                {#if accent.value === opcao.value}<Icon name="check" />{/if}
              </button>
            {/each}
          </div>
          <fieldset class="settings-subsection" id="global-presentation-proportion">
            <legend>{t('settings.projection')}</legend>
            {@render choiceMenu(
              t('settings.proportion'),
              [
                { id: 'tela', label: t('settings.proportionTela'), labelEn: t('settings.proportionTela') },
                { id: 'slide', label: t('settings.proportionSlide'), labelEn: t('settings.proportionSlide') },
              ],
              presentationProportion.mode,
              (value) => updatePresentationProportion(() => presentationProportion.setMode(value)),
              'presentation-proportion',
            )}
            {#if presentationProportionError}<p class="settings-surround-error" role="alert">
                {presentationProportionError}
              </p>{/if}
          </fieldset>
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
            {@render choiceMenu(
              t('settings.surroundImagePosition'),
              SURROUND_IMAGE_POSITIONS,
              presentationSurround.imagePosition,
              (value) => updatePresentationSurround(() => presentationSurround.setImagePosition(value)),
              'presentation-surround-image-position',
            )}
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
        <section id="global-transition" class="appearance-panel" hidden={section !== 'transition'}>
          <div class="settings-section-heading">
            <h3>{t('settings.transition')}</h3>
            <p>{t('settings.transitionDescription')}</p>
          </div>
          <div id="global-transition-options" tabindex="-1">
            {@render choiceMenu(t('settings.transitionBetween'), TRANSITIONS, presentationMotion.transition, (id) =>
              presentationMotion.setTransition(id as typeof presentationMotion.transition),
            )}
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
        </section>
        <section id="global-animation" class="appearance-panel" hidden={section !== 'animation'}>
          {#if animationPage !== 'overview'}
            <button type="button" class="settings-subpage-back" onclick={() => showAnimationPage('overview')}>
              <Icon name="chevron-left" />{t('settings.animation')}
            </button>
          {/if}
          <div class="settings-section-heading">
            <h3 id="global-animation-page-title" tabindex="-1">{t(ANIMATION_PAGE_TITLE_KEYS[animationPage])}</h3>
            <p>{t(ANIMATION_PAGE_HELP_KEYS[animationPage])}</p>
          </div>
          {#if animationPage === 'overview'}
            <div id="global-animation-options" tabindex="-1">
              {@render choiceMenu(
                t('settings.animationContent'),
                ANIMATION_MODES,
                presentationMotion.animation.mode,
                (id) => presentationMotion.updateAnimation('mode', id as typeof presentationMotion.animation.mode),
              )}
            </div>
            {#if presentationMotion.animation.mode !== 'static'}
              {#if presentationMotion.animation.mode === 'reveal'}
                <div id="global-animation-appear-style">
                  {@render choiceMenu(
                    t('settings.fragments'),
                    APPEAR_STYLES,
                    presentationMotion.animation.appearStyle,
                    (id) =>
                      presentationMotion.updateAnimation(
                        'appearStyle',
                        id as typeof presentationMotion.animation.appearStyle,
                      ),
                  )}
                </div>
              {:else}
                <div id="global-animation-spotlight-style">
                  {@render choiceMenu(
                    t('settings.highlightStyle'),
                    SPOTLIGHT_STYLES,
                    presentationMotion.animation.spotlightStyle,
                    (id) =>
                      presentationMotion.updateAnimation(
                        'spotlightStyle',
                        id as typeof presentationMotion.animation.spotlightStyle,
                      ),
                  )}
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
              <nav class="settings-subpages" aria-label={t('settings.animationDetails')}>
                <button
                  id="global-animation-steps-link"
                  class="settings-subpage-link"
                  type="button"
                  onclick={() => showAnimationPage('steps')}
                >
                  <span>
                    <b>{t('settings.animationSteps')}</b><small>{t('settings.animationStepsSummary')}</small>
                  </span><Icon name="chevron-right" />
                </button>
                <button
                  id="global-animation-equations-link"
                  class="settings-subpage-link"
                  type="button"
                  onclick={() => showAnimationPage('equations')}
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
            {/if}
          {:else if animationPage === 'steps'}
            <div id="global-animation-text" role="group" aria-label={t('settings.longText')} tabindex="-1">
              {@render choiceMenu(
                t('settings.longText'),
                TEXT_GRANULARITIES,
                presentationMotion.animation.granularity.text,
                (id) => {
                  selectGranularityPreview('text');
                  presentationMotion.updateGranularity(
                    'text',
                    id as typeof presentationMotion.animation.granularity.text,
                  );
                },
              )}
            </div>
            <div id="global-animation-list" role="group" aria-label={t('settings.lists')} tabindex="-1">
              {@render choiceMenu(
                t('settings.lists'),
                LIST_GRANULARITIES,
                presentationMotion.animation.granularity.list,
                (id) => {
                  selectGranularityPreview('list');
                  presentationMotion.updateGranularity(
                    'list',
                    id as typeof presentationMotion.animation.granularity.list,
                  );
                },
              )}
            </div>
            <div id="global-animation-table" role="group" aria-label={t('settings.tableGranularity')} tabindex="-1">
              {@render choiceMenu(
                t('settings.tableGranularity'),
                TABLE_GRANULARITIES,
                presentationMotion.animation.granularity.table,
                (id) => {
                  selectGranularityPreview('table');
                  presentationMotion.updateGranularity(
                    'table',
                    id as typeof presentationMotion.animation.granularity.table,
                  );
                },
              )}
            </div>
            <div id="global-animation-code" role="group" aria-label={t('settings.codeGranularity')} tabindex="-1">
              {@render choiceMenu(
                t('settings.codeGranularity'),
                CODE_GRANULARITIES,
                presentationMotion.animation.granularity.code,
                (id) => {
                  selectGranularityPreview('code');
                  presentationMotion.updateGranularity(
                    'code',
                    id as typeof presentationMotion.animation.granularity.code,
                  );
                },
              )}
            </div>
            <div id="global-animation-blocks" role="group" aria-label={t('settings.complexBlocks')} tabindex="-1">
              {@render choiceMenu(
                t('settings.complexBlocks'),
                BLOCK_GRANULARITIES,
                presentationMotion.animation.granularity.block,
                (id) => {
                  selectGranularityPreview('block');
                  presentationMotion.updateGranularity(
                    'block',
                    id as typeof presentationMotion.animation.granularity.block,
                  );
                },
              )}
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
                {@render choiceMenu(
                  t('settings.equationMorphStyle'),
                  EQUATION_MORPH_STYLES,
                  presentationMotion.animation.equationMorphStyle,
                  (id) =>
                    presentationMotion.updateAnimation(
                      'equationMorphStyle',
                      id as typeof presentationMotion.animation.equationMorphStyle,
                    ),
                )}
              </div>
              <div id="global-equation-morph-completion" tabindex="-1">
                {@render choiceMenu(
                  t('settings.equationMorphCompletion'),
                  EQUATION_MORPH_COMPLETION,
                  presentationMotion.animation.equationMorphCompletionView,
                  (id) =>
                    presentationMotion.updateAnimation(
                      'equationMorphCompletionView',
                      id as typeof presentationMotion.animation.equationMorphCompletionView,
                    ),
                )}
              </div>
            {/if}
          {/if}
        </section>
        <section id="global-timer" class="appearance-panel" hidden={section !== 'timer'}>
          <div class="settings-section-heading">
            <h3>{t('settings.timer')}</h3>
            <p>{t('settings.timerDescription')}</p>
          </div>
          <div class="settings-row" id="global-timer-enabled-row">
            <div>
              <b>{t('settings.timerEnabled')}</b>
              <p>{t('settings.timerEnabledHelp')}</p>
            </div>
            <button
              class="settings-switch"
              type="button"
              id="global-timer-enabled"
              role="switch"
              aria-label={t('settings.timerEnabled')}
              aria-checked={editor.timerEnabled}
              onclick={() => (editor.timerEnabled = !editor.timerEnabled)}
            >
              <span></span>
            </button>
          </div>
          <div class="settings-row" id="global-timer-auto-advance-row">
            <div>
              <b>{t('settings.timerAutoAdvance')}</b>
              <p>{t('settings.timerAutoAdvanceHelp')}</p>
            </div>
            <button
              class="settings-switch"
              type="button"
              id="global-timer-auto-advance"
              disabled={!editor.timerEnabled}
              role="switch"
              aria-label={t('settings.timerAutoAdvance')}
              aria-checked={editor.timerAutoAdvance}
              onclick={() => {
                if (editor.timerEnabled) editor.timerAutoAdvance = !editor.timerAutoAdvance;
              }}
            >
              <span></span>
            </button>
          </div>
          <div
            id="global-timer-mode"
            class="settings-choices timer-mode-choices"
            role="radiogroup"
            aria-label={t('settings.timerMode')}
            tabindex="-1"
          >
            <button
              type="button"
              class="settings-choice"
              class:is-active={editor.timerMode === 'duration'}
              id="global-timer-duration-mode"
              role="radio"
              aria-checked={editor.timerMode === 'duration'}
              onclick={() => (editor.timerMode = 'duration')}
            >
              {t('settings.timerDurationMode')}{#if editor.timerMode === 'duration'}<Icon name="check" />{/if}
            </button>
            <button
              type="button"
              class="settings-choice"
              class:is-active={editor.timerMode === 'end-time'}
              id="global-timer-end-time-mode"
              role="radio"
              aria-checked={editor.timerMode === 'end-time'}
              onclick={() => (editor.timerMode = 'end-time')}
            >
              {t('settings.timerEndTimeMode')}{#if editor.timerMode === 'end-time'}<Icon name="check" />{/if}
            </button>
          </div>
          {#if editor.timerMode === 'duration'}
            <SettingsSlider
              id="global-timer-seconds"
              label={t('settings.timerDuration')}
              help={t('settings.timerDurationHelp')}
              min={0}
              max={MAX_TIMER_SECONDS}
              step={30}
              value={editor.timerSeconds}
              format={formatTimerClock}
              minLabel="0s"
              maxLabel="2h"
              oninput={setTimerSeconds}
            />
          {:else}
            <div class="settings-row timer-end-time-row">
              <div>
                <label for="global-timer-end-time"><b>{t('settings.timerEndTime')}</b></label>
                <p id="global-timer-end-time-help">{t('settings.timerEndTimeHelp')}</p>
              </div>
              <input
                id="global-timer-end-time"
                type="time"
                step="60"
                value={editor.timerEndTime}
                aria-describedby="global-timer-end-time-help"
                oninput={(event) => setTimerEndTime(event.currentTarget.value)}
              />
            </div>
            <div class="settings-row timer-countdown-row">
              <div>
                <b>{t('settings.timerEndCountdown')}</b>
                <p>{t('settings.timerEndCountdownHelp')}</p>
              </div>
              <output aria-live="off">{timeUntilEnd}</output>
            </div>
          {/if}
          <div class="settings-row timer-reset-row">
            <div>
              <b>{t('settings.timerReset')}</b>
              <p>{t('settings.timerResetHelp')}</p>
            </div>
            <button
              class="settings-action timer-reset-action"
              type="button"
              id="global-timer-reset"
              onclick={resetTimer}
            >
              <Icon name="reset" />{t('settings.timerReset')}
            </button>
          </div>
        </section>
        <section id="global-live-session" class="appearance-panel" hidden={section !== 'live'}>
          <div class="settings-section-heading">
            <h3>{t('settings.liveSession')}</h3>
            <p>{t('settings.liveSessionDescription')}</p>
          </div>
          {#if !liveAvailable}
            <p id="global-live-session-unavailable" class="live-session-unavailable">
              {liveUnavailableReason}
            </p>
          {/if}
          <fieldset
            class="settings-subsection live-session-controls"
            disabled={!liveAvailable}
            aria-describedby={!liveAvailable ? 'global-live-session-unavailable' : undefined}
          >
            <legend>{t('settings.liveSessionState')}</legend>
            <div class="settings-row live-session-state">
              <div>
                <b data-live-session-state={livePaused ? 'paused' : 'active'}>
                  {livePaused ? t('settings.liveSessionPaused') : t('settings.liveSessionActive')}
                </b>
                <p>
                  {t('settings.liveSessionCode')}:
                  <code id="global-live-session-code" class="live-session-code">
                    {sessionStore.accessCode || sessionStore.sessionId || '------'}
                  </code>
                </p>
              </div>
              {#if liveLoading}<small>{t('settings.liveSessionLoading')}</small>{/if}
            </div>
            <div class="settings-row">
              <div>
                <b>{livePaused ? t('settings.liveSessionResume') : t('settings.liveSessionPause')}</b>
                <p>{t('settings.liveSessionPauseHelp')}</p>
              </div>
              <button
                type="button"
                class="settings-action"
                id="global-live-session-pause"
                aria-pressed={livePaused}
                disabled={liveBusy !== null}
                onclick={toggleLivePause}
              >
                {livePaused ? t('settings.liveSessionResume') : t('settings.liveSessionPause')}
              </button>
            </div>
            <div class="settings-row live-session-destructive">
              <div>
                <b>{t('settings.liveSessionRestart')}</b>
                <p>{t('settings.liveSessionRestartHelp')}</p>
              </div>
              {#if liveConfirmRestart}
                <div class="live-session-confirm" role="group" aria-label={t('settings.liveSessionRestartConfirm')}>
                  <p>{t('settings.liveSessionRestartConfirm')}</p>
                  <div class="live-session-confirm-actions">
                    <button
                      type="button"
                      class="settings-action is-danger"
                      disabled={liveBusy !== null}
                      onclick={restartLiveSessionWithNewCode}
                    >
                      {t('settings.liveSessionConfirm')}
                    </button>
                    <button
                      type="button"
                      class="settings-action is-secondary"
                      onclick={() => (liveConfirmRestart = false)}
                    >
                      {t('settings.liveSessionCancel')}
                    </button>
                  </div>
                </div>
              {:else}
                <button
                  type="button"
                  class="settings-action is-danger"
                  id="global-live-session-restart"
                  disabled={liveBusy !== null}
                  onclick={() => (liveConfirmRestart = true)}
                >
                  {t('settings.liveSessionRestart')}
                </button>
              {/if}
            </div>
            <div class="settings-row live-session-destructive">
              <div>
                <b>{t('settings.liveSessionDisconnect')}</b>
                <p>{t('settings.liveSessionDisconnectHelp')}</p>
              </div>
              {#if liveConfirmDisconnect}
                <div class="live-session-confirm" role="group" aria-label={t('settings.liveSessionDisconnectConfirm')}>
                  <p>{t('settings.liveSessionDisconnectConfirm')}</p>
                  <div class="live-session-confirm-actions">
                    <button
                      type="button"
                      class="settings-action is-danger"
                      disabled={liveBusy !== null}
                      onclick={disconnectLiveStudents}
                    >
                      {t('settings.liveSessionConfirm')}
                    </button>
                    <button
                      type="button"
                      class="settings-action is-secondary"
                      onclick={() => (liveConfirmDisconnect = false)}
                    >
                      {t('settings.liveSessionCancel')}
                    </button>
                  </div>
                </div>
              {:else}
                <button
                  type="button"
                  class="settings-action is-danger"
                  id="global-live-session-disconnect"
                  disabled={liveBusy !== null}
                  onclick={() => (liveConfirmDisconnect = true)}
                >
                  {t('settings.liveSessionDisconnect')}
                </button>
              {/if}
            </div>
          </fieldset>
          {#if liveError}<p class="live-session-feedback is-error" role="status">{liveError}</p>{/if}
          {#if liveMessage}<p class="live-session-feedback" role="status" data-live-session-message>
              {liveMessage}
            </p>{/if}
        </section>
      </div>
      <aside class="global-settings-preview" aria-label={t('settings.contextPreview')}>
        <div class="global-settings-preview-heading">
          <div><span>{previewTitle}</span><small>{t('settings.previewLive')}</small></div>
          <span class="preview-live-dot" aria-hidden="true"></span>
        </div>
        {#if section === 'project'}
          <div class="preview-library-card">
            <div class="preview-library-art" style:--preview-accent={previewAccent}>
              <img src={simboloNuwellNegativo} alt="" width="64" height="64" /><i></i><b></b>
            </div>
            <div class="preview-library-copy">
              <small>{t('settings.previewLibraryType')}</small><strong>
                {editor.title || t('settings.untitled')}
              </strong><span>{t('settings.previewLibraryMeta')}</span>
            </div>
          </div>
          <p class="preview-caption">{t('settings.previewLibraryCaption')}</p>
        {:else if section === 'dimensions'}
          <div class="preview-dimensions-stage">
            <div class="preview-dimensions-sheet" style:--preview-slide-ratio={slideRatio}>
              <small>nuwell.studio</small><strong>Aa</strong><i></i><i></i>
            </div>
          </div>
          <div class="preview-dimensions-summary">
            <span>{t('settings.dimensionFormat')}</span><strong>
              {t(
                SLIDE_DIMENSION_PRESETS.find((preset) => preset.id === selectedDimensionPreset)?.labelKey ??
                  'settings.presetCustom',
              )}
            </strong><small>{slideSizeLabel} · {t('settings.previewAspectRatio', { ratio: slideRatioLabel })}</small>
          </div>
          <p class="preview-caption">{t('settings.previewSlideDimensionsCaption')}</p>
        {:else if section === 'transition'}
          <div
            class="preview-transition-stage"
            data-transition={presentationMotion.transition}
            style={`--preview-speed:${presentationMotion.transitionSpeed}`}
          >
            <div class="preview-transition-canvas">
              {#if presentationMotion.transition === 'cube'}
                <div class="preview-cube-turntable">
                  <div class="preview-slide-sample preview-cube-face front">
                    <small>01</small><b>∑ F = 0</b><i></i><i></i>
                  </div>
                  <div class="preview-slide-sample preview-cube-face next">
                    <small>02</small><b>F = m · a</b><i></i><i></i>
                  </div>
                </div>
              {:else}
                <div class="preview-slide-sample preview-transition-outgoing">
                  <small>01</small><b>∑ F = 0</b><i></i><i></i>
                </div>
                <div class="preview-slide-sample preview-transition-incoming">
                  <small>02</small><b>F = m · a</b><i></i><i></i>
                </div>
                {#if presentationMotion.transition === 'burn'}
                  <div class="preview-burn-edge" aria-hidden="true">
                    <svg viewBox="0 0 220 44" preserveAspectRatio="none">
                      <defs>
                        <linearGradient id="preview-flame-gradient" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0" stop-color="#fff6b0" /><stop offset=".28" stop-color="#ffb52e" /><stop
                            offset=".67"
                            stop-color="#f04b20"
                          /><stop offset="1" stop-color="#57251c" />
                        </linearGradient>
                        <filter id="preview-flame-distortion" x="-10%" y="-50%" width="120%" height="200%">
                          <feTurbulence
                            baseFrequency=".025 .12"
                            numOctaves="2"
                            seed="7"
                            result="noise"
                          /><feDisplacementMap
                            in="SourceGraphic"
                            in2="noise"
                            scale="7"
                            xChannelSelector="R"
                            yChannelSelector="G"
                          />
                        </filter>
                      </defs>
                      <path
                        class="preview-flame-glow"
                        d="M0 34 Q10 28 15 14 Q20 26 27 33 Q36 27 40 8 Q47 24 53 33 Q63 27 68 12 Q75 25 81 34 Q90 27 96 5 Q104 24 110 34 Q120 28 125 13 Q132 25 139 34 Q149 27 154 7 Q162 24 168 33 Q177 27 183 12 Q190 25 197 34 Q207 28 220 31 L220 44 L0 44Z"
                        fill="url(#preview-flame-gradient)"
                        filter="url(#preview-flame-distortion)"
                      />
                      <path
                        class="preview-ember-line"
                        d="M0 35 Q12 31 20 35 T44 35 T68 35 T92 35 T116 35 T140 35 T164 35 T188 35 T220 35"
                        fill="none"
                      />
                    </svg>
                    <i></i><i></i><i></i><i></i>
                  </div>
                {/if}
              {/if}
            </div>
          </div>
          <div class="preview-state">
            <span>{previewTransition}</span><span>{presentationMotion.transitionSpeed.toFixed(1)}×</span>
          </div>
          <p class="preview-caption">{t('settings.previewTransitionCaption')}</p>
        {:else if section === 'animation'}
          {#if animationPage === 'steps'}
            <div
              class="preview-animation-stage preview-animation-stage--detail"
              data-mode={presentationMotion.animation.mode}
              data-appear={presentationMotion.animation.appearStyle}
              data-spotlight={presentationMotion.animation.spotlightStyle}
              style={`--preview-fragment-duration:${220 / presentationMotion.animation.speed}ms;--preview-flash-duration:${900 / presentationMotion.animation.speed}ms`}
            >
              <div class="preview-animation-demo-head">
                <small>{t(PREVIEW_CATEGORY_LABEL_KEYS[previewAnimationCategory])}</small><span>
                  {presentationMotion.animation.mode === 'static'
                    ? t('settings.previewAllAtOnce')
                    : `${Math.min(previewAnimationStep + 1, previewAnimationUnitCount)} / ${previewAnimationUnitCount}`}
                </span>
              </div>
              {#if previewAnimationCategory === 'text'}
                <p class="preview-text-units">
                  {#each previewTextParts as part, index (index)}<span
                      class="preview-animation-fragment"
                      data-fragment
                      data-fragment-state={previewFragmentState(index)}
                    >
                      {part}
                    </span>{/each}
                </p>
              {:else if previewAnimationCategory === 'list'}
                {#if presentationMotion.animation.granularity.list === 'block'}<ul
                    class="preview-list-units preview-animation-fragment"
                    data-fragment
                    data-fragment-state={previewFragmentState(0)}
                  >
                    <li>Definir a pergunta</li>
                    <li>Organizar os dados</li>
                    <li>Comparar os resultados</li>
                  </ul>
                {:else}<ul class="preview-list-units">
                    {#each ['Definir a pergunta', 'Organizar os dados', 'Comparar os resultados'] as item, index (item)}<li
                        class="preview-animation-fragment"
                        data-fragment
                        data-fragment-state={previewFragmentState(index)}
                      >
                        {item}
                      </li>{/each}
                  </ul>{/if}
              {:else if previewAnimationCategory === 'table'}
                <table
                  class="preview-table"
                  class:preview-animation-fragment={presentationMotion.animation.granularity.table === 'table'}
                  data-fragment={presentationMotion.animation.granularity.table === 'table' ? '' : undefined}
                  data-fragment-state={presentationMotion.animation.granularity.table === 'table'
                    ? previewFragmentState(0)
                    : undefined}
                >
                  <thead>
                    <tr
                      class:preview-animation-fragment={presentationMotion.animation.granularity.table === 'row'}
                      data-fragment={presentationMotion.animation.granularity.table === 'row' ? '' : undefined}
                      data-fragment-state={presentationMotion.animation.granularity.table === 'row'
                        ? previewFragmentState(0)
                        : undefined}
                    >
                      {#each ['Item', 'Antes', 'Depois'] as cell, cellIndex (cell)}<th
                          scope="col"
                          class:preview-animation-fragment={presentationMotion.animation.granularity.table === 'cell'}
                          data-fragment={presentationMotion.animation.granularity.table === 'cell' ? '' : undefined}
                          data-fragment-state={presentationMotion.animation.granularity.table === 'cell'
                            ? previewFragmentState(cellIndex)
                            : undefined}
                        >
                          {cell}
                        </th>{/each}
                    </tr>
                  </thead><tbody>
                    {#each [['A', '12', '18'], ['B', '9', '14']] as row, rowIndex (row[0])}<tr
                        class:preview-animation-fragment={presentationMotion.animation.granularity.table === 'row'}
                        data-fragment={presentationMotion.animation.granularity.table === 'row' ? '' : undefined}
                        data-fragment-state={presentationMotion.animation.granularity.table === 'row'
                          ? previewFragmentState(rowIndex + 1)
                          : undefined}
                      >
                        {#each row as cell, cellIndex (cell)}<td
                            class:preview-animation-fragment={presentationMotion.animation.granularity.table === 'cell'}
                            data-fragment={presentationMotion.animation.granularity.table === 'cell' ? '' : undefined}
                            data-fragment-state={presentationMotion.animation.granularity.table === 'cell'
                              ? previewFragmentState((rowIndex + 1) * 3 + cellIndex)
                              : undefined}
                          >
                            {cell}
                          </td>{/each}
                      </tr>{/each}
                  </tbody>
                </table>
              {:else if previewAnimationCategory === 'code'}
                <pre
                  class="preview-code-units"
                  class:preview-animation-fragment={presentationMotion.animation.granularity.code === 'block'}
                  data-fragment={presentationMotion.animation.granularity.code === 'block' ? '' : undefined}
                  data-fragment-state={presentationMotion.animation.granularity.code === 'block'
                    ? previewFragmentState(0)
                    : undefined}>{#each ['// calcula a força', 'const f = m * a', '// retorna o resultado', 'return f'] as line, index (line)}<span
                      class:preview-animation-fragment={presentationMotion.animation.granularity.code !== 'block'}
                      data-fragment={presentationMotion.animation.granularity.code !== 'block' ? '' : undefined}
                      data-fragment-state={presentationMotion.animation.granularity.code === 'line'
                        ? previewFragmentState(index)
                        : presentationMotion.animation.granularity.code === 'group'
                          ? previewFragmentState(Math.floor(index / 2))
                          : undefined}>{line}</span
                    >{/each}</pre>
              {:else if presentationMotion.animation.granularity.block === 'parts'}
                <div class="preview-complex-block">
                  <strong
                    class="preview-animation-fragment"
                    data-fragment
                    data-fragment-state={previewFragmentState(0)}
                  >
                    Teorema
                  </strong>
                  <p class="preview-animation-fragment" data-fragment data-fragment-state={previewFragmentState(1)}>
                    A relação entre os lados do triângulo retângulo.
                  </p>
                  <b class="preview-animation-fragment" data-fragment data-fragment-state={previewFragmentState(2)}>
                    a² + b² = c²
                  </b>
                </div>
              {:else}
                <div
                  class="preview-complex-block preview-animation-fragment"
                  data-fragment
                  data-fragment-state={previewFragmentState(0)}
                >
                  <strong>Teorema</strong>
                  <p>A relação entre os lados do triângulo retângulo.</p>
                  <b>a² + b² = c²</b>
                </div>
              {/if}
              <span>
                {presentationMotion.animation.mode === 'static'
                  ? t('settings.previewAllAtOnce')
                  : presentationMotion.animation.mode === 'spotlight'
                    ? t('settings.previewSpotlightStep')
                    : t('settings.previewStepByStep')}
              </span>
            </div>
          {:else if animationPage === 'overview'}
            <div
              class="preview-animation-stage"
              data-mode={presentationMotion.animation.mode}
              data-appear={presentationMotion.animation.appearStyle}
              data-spotlight={presentationMotion.animation.spotlightStyle}
              style={`--preview-fragment-duration:${220 / presentationMotion.animation.speed}ms;--preview-flash-duration:${900 / presentationMotion.animation.speed}ms`}
            >
              <small>01 · 03</small><strong>F = m · a</strong>
              <div class="preview-animation-steps">
                <div class="preview-animation-fragment first" data-fragment-state={previewFragmentState(0)}>
                  <i></i><i></i>
                </div>
                <div class="preview-animation-fragment current" data-fragment-state={previewFragmentState(1)}>
                  <i></i><i></i>
                </div>
                <div class="preview-animation-fragment last" data-fragment-state={previewFragmentState(2)}>
                  <i></i><i></i>
                </div>
              </div>
              <span>
                {presentationMotion.animation.mode === 'static'
                  ? t('settings.previewAllAtOnce')
                  : presentationMotion.animation.mode === 'spotlight'
                    ? t('settings.previewSpotlightStep')
                    : t('settings.previewStepByStep')}
              </span>
            </div>
          {/if}
          {#if animationPage === 'equations'}
            <div class="preview-equation-morph">
              <small>{t('settings.previewEquationMorph')}</small><MorphEquation
                rows={EQUATION_PREVIEW_ROWS}
                staticLatex={EQUATION_PREVIEW_LATEX}
                startStep={0}
                currentStep={previewAnimationStep}
                mode={presentationMotion.animation.equationMorph ? 'reveal' : 'static'}
                style={presentationMotion.animation.equationMorphStyle}
                completionView={presentationMotion.animation.equationMorphCompletionView}
                speedFactor={1 / presentationMotion.animation.speed}
              />
            </div>
          {/if}
          <p class="preview-caption">{t('settings.previewAnimationCaption')}</p>
        {:else if section === 'timer'}
          <div
            class="preview-timer-stage"
            data-enabled={editor.timerEnabled}
            data-state={presentationTimer.snapshot.finished || presentationTimer.snapshot.secondsLeft <= 0
              ? 'finished'
              : presentationTimer.snapshot.running
                ? 'running'
                : 'paused'}
          >
            <div class="preview-timer-slide"><small>01</small><strong>Aa</strong><i></i><i></i></div>
            <div class="preview-timer-readout">
              <span>
                {presentationTimer.snapshot.finished || presentationTimer.snapshot.secondsLeft <= 0
                  ? t('timer.finished')
                  : presentationTimer.snapshot.running
                    ? t('timer.remaining')
                    : t('timer.paused')}
              </span><strong><Icon name="clock" />{formatTimerClock(presentationTimer.snapshot.secondsLeft)}</strong>
            </div>
          </div>
          <p class="preview-caption">{t('settings.previewTimerCaption')}</p>
        {:else if section === 'live'}
          <div class="preview-live-session" data-state={livePaused ? 'paused' : 'active'}>
            <small>{t('settings.liveSession')}</small>
            <strong class="preview-live-session-code">
              {sessionStore.accessCode || sessionStore.sessionId || '------'}
            </strong>
            <div class="preview-state">
              <span>{livePaused ? t('settings.liveSessionPaused') : t('settings.liveSessionActive')}</span>
              <span>{t('settings.liveSessionCode')}</span>
            </div>
          </div>
          <p class="preview-caption">{t('settings.liveSessionDescription')}</p>
        {:else if section === 'workspace'}
          <div class="preview-workspace-stage">
            <div class="preview-workspace-toolbar"><i></i><span>{editor.zoom}%</span><i></i></div>
            <div class="preview-workspace-body">
              <div class="preview-workspace-rail"><i></i><i></i><i class="active"></i><i></i></div>
              <div class="preview-workspace-slide" style:transform={`scale(${editor.zoom / 100})`}>
                {#if editor.showSlideLabels}<small>CATEGORIA · 03</small>{/if}<strong>Aa</strong><i></i><i
                ></i>{#if editor.showSlideLabels}<span class="preview-workspace-slide-footer">
                    RODAPÉ · CRÉDITO
                  </span>{/if}{#if editor.showSlideCounter}<span class="preview-workspace-slide-counter">
                    3 / 16
                  </span>{/if}
              </div>
            </div>
            <div class="preview-workspace-filmstrip" class:collapsed={editor.filmstripCollapsed}>
              <i></i><i></i><i></i>
            </div>
          </div>
          <p class="preview-caption">{t('settings.previewWorkspaceCaption')}</p>
        {:else if section === 'about'}
          <div class="preview-about"><strong>Nuwell</strong><small>v{VERSAO_NUWELL}</small></div>
          <p class="preview-caption">{t('settings.aboutDescription')}</p>
        {:else}
          <div
            class="preview-surround-stage"
            style:--presentation-surround-intensity={`${presentationSurround.intensity}%`}
            data-position={presentationSurround.imagePosition}
          >
            <div class="preview-surround-sheet"><small>01</small><strong>Aa</strong><i></i><i></i></div>
            {#if presentationSurround.image}<img
                class="surround-image-mark"
                src={presentationSurround.image}
                alt=""
                style:--presentation-image-size={`${presentationSurround.imageSize}%`}
                style:--presentation-image-opacity={String(presentationSurround.imageOpacity / 100)}
                data-position={presentationSurround.imagePosition}
              />{/if}
          </div>
          <p class="preview-caption">{t('settings.previewAccentCaption')}</p>
        {/if}
      </aside>
    </div>
  </div>
</JanelaFlutuante>
