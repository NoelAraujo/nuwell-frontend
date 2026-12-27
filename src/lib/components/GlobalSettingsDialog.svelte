<script lang="ts">
  import { DEFAULT_SLIDE_CREDIT } from '../types';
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
  import type DeckMetadataDialogComponent from './DeckMetadataDialog.svelte';
  import { SobDemanda } from '../windows/sobDemanda.svelte';
  import { tick } from 'svelte';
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
  import { codeActivityStore } from '../backend/codeActivityStore.svelte';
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
    LIST_GRANULARITIES,
    SEARCH_HIT_HIGHLIGHT_MS,
    SECTIONS,
    SPOTLIGHT_STYLES,
    TABLE_GRANULARITIES,
    TEXT_GRANULARITIES,
    buildSearchIndex,
    resolveSection,
  } from './globalSettingsData';
  import type { AnimationPage, SearchEntry, Section } from './globalSettingsData';
  import { AULA_PRESETS, aplicarPresetDeAula, type AulaPresetId } from './globalSettingsPresets';
  import { readImageAsDataUrl, SURROUND_IMAGE_POSITIONS } from './globalSettingsMidia';
  import { FIRST_CONTROL_SELECTOR } from './globalSettingsFocoSecoes';

  const DeckMetadataDialog = new SobDemanda<typeof DeckMetadataDialogComponent>(
    () => import('./DeckMetadataDialog.svelte'),
  );
  let metadataDialog = $state<DeckMetadataDialogComponent>();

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
  let presetNotice = $state('');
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
  const section = $derived.by((): Section => resolveSection(memoria.visao.secao) ?? 'dimensions');
  let presentationImageInput = $state<HTMLInputElement>();
  let presentationImageError = $state('');
  let presentationProportionError = $state('');
  const selectedDimensionPreset = $derived(rotuloPreset(editor.slideWidthPx, editor.slideHeightPx));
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
      await codeActivityStore.migrarAtividadeParaSessaoNova();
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

  /**
   * Abre a janela numa das seis seções. Aceita os nomes antigos (`project`,
   * `dimensions`, `accent`, `workspace`, `transition`, `animation`, `about`)
   * para não quebrar chamadas existentes.
   */
  export function open(next?: string) {
    animationPage = 'overview';
    categoriesOpen = false;
    presetNotice = '';
    const secao = resolveSection(next) ?? resolveSection(memoria.visao.secao);
    memoria.abrir(secao ? { secao } : undefined);
  }

  /** Abre já no diálogo de metadados, usado pelo menu Arquivo do editor. */
  export async function openMetadata() {
    open('presentation');
    await editDeckMetadata();
  }

  export function close() {
    memoria.fechar();
  }

  function chooseSection(next: Section) {
    animationPage = 'overview';
    categoriesOpen = false;
    presetNotice = '';
    memoria.definirVisao({ secao: next });
  }

  function aplicarPreset(id: AulaPresetId) {
    aplicarPresetDeAula(id);
    const preset = AULA_PRESETS.find((item) => item.id === id);
    presetNotice = t('settings.presetApplied', { name: preset ? t(preset.labelKey) : '' });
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
      // Controle dentro de uma seção recolhida não recebe foco sem abri-la.
      const recolhida = target?.closest('details');
      if (recolhida) recolhida.open = true;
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

  function escolherTema(modo: 'light' | 'dark' | 'system') {
    tema.set(modo);
    void autossave.forcarSalvar();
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
          <span>{t('settings.scopePresentation')}</span>
          <button
            class="settings-nav-item"
            class:is-active={section === 'dimensions'}
            type="button"
            data-global-section="dimensions"
            aria-pressed={section === 'dimensions'}
            onclick={() => chooseSection('dimensions')}
          >
            <span class="settings-nav-label"><Icon name="presentation" />{t('settings.tabDimensions')}</span>
            <span class="settings-nav-count" aria-hidden="true">4</span>
          </button>
          <button
            class="settings-nav-item"
            class:is-active={section === 'blocks'}
            type="button"
            data-global-section="blocks"
            aria-pressed={section === 'blocks'}
            onclick={() => chooseSection('blocks')}
          >
            <span class="settings-nav-label"><Icon name="grid" />{t('settings.tabBlocks')}</span>
            <span class="settings-nav-count" aria-hidden="true">3</span>
          </button>
          <button
            class="settings-nav-item"
            class:is-active={section === 'labels'}
            type="button"
            data-global-section="labels"
            aria-pressed={section === 'labels'}
            onclick={() => chooseSection('labels')}
          >
            <span class="settings-nav-label"><Icon name="layers" />{t('settings.tabLabels')}</span>
            <span class="settings-nav-count" aria-hidden="true">5</span>
          </button>
          <button
            class="settings-nav-item"
            class:is-active={section === 'projection'}
            type="button"
            data-global-section="projection"
            aria-pressed={section === 'projection'}
            onclick={() => chooseSection('projection')}
          >
            <span class="settings-nav-label"><Icon name="fit" />{t('settings.tabProjection')}</span>
            <span class="settings-nav-count" aria-hidden="true">3</span>
          </button>
          <button
            class="settings-nav-item"
            class:is-active={section === 'surround'}
            type="button"
            data-global-section="surround"
            aria-pressed={section === 'surround'}
            onclick={() => chooseSection('surround')}
          >
            <span class="settings-nav-label"><Icon name="image" />{t('settings.tabSurround')}</span>
            <span class="settings-nav-count" aria-hidden="true">5</span>
          </button>
          <button
            class="settings-nav-item"
            class:is-active={section === 'transition'}
            type="button"
            data-global-section="transition"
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
            data-global-section="animation"
            aria-pressed={section === 'animation'}
            onclick={() => chooseSection('animation')}
          >
            <span class="settings-nav-label"><Icon name="steps" />{t('settings.tabAnimation')}</span>
            <span class="settings-nav-count" aria-hidden="true">3</span>
          </button>
        </div>
        <div class="settings-nav-group">
          <span>{t('settings.scopeLiveAndTime')}</span>
          <button
            class="settings-nav-item"
            class:is-active={section === 'timer'}
            type="button"
            data-global-section="timer"
            aria-pressed={section === 'timer'}
            onclick={() => chooseSection('timer')}
          >
            <span class="settings-nav-label"><Icon name="clock" />{t('settings.tabTimer')}</span>
            <span class="settings-nav-count" aria-hidden="true">4</span>
          </button>
          <button
            class="settings-nav-item"
            class:is-active={section === 'live'}
            type="button"
            data-global-section="live"
            aria-pressed={section === 'live'}
            onclick={() => chooseSection('live')}
          >
            <span class="settings-nav-label"><Icon name="play" />{t('settings.liveSession')}</span>
            <span class="settings-nav-count" aria-hidden="true">3</span>
          </button>
        </div>
        <div class="settings-nav-group">
          <span>{t('settings.scopePreferences')}</span>
          <button
            class="settings-nav-item"
            class:is-active={section === 'theme'}
            type="button"
            data-global-section="theme"
            aria-pressed={section === 'theme'}
            onclick={() => chooseSection('theme')}
          >
            <span class="settings-nav-label"><Icon name="highlight" />{t('settings.tabTheme')}</span>
            <span class="settings-nav-count" aria-hidden="true">3</span>
          </button>
          <button
            class="settings-nav-item"
            class:is-active={section === 'workspace'}
            type="button"
            data-global-section="workspace"
            aria-pressed={section === 'workspace'}
            onclick={() => chooseSection('workspace')}
          >
            <span class="settings-nav-label"><Icon name="sliders" />{t('settings.tabWorkspace')}</span>
            <span class="settings-nav-count" aria-hidden="true">3</span>
          </button>
          <button
            class="settings-nav-item"
            class:is-active={section === 'advanced'}
            type="button"
            data-global-section="advanced"
            aria-pressed={section === 'advanced'}
            onclick={() => chooseSection('advanced')}
          >
            <span class="settings-nav-label"><Icon name="settings" />{t('settings.advancedAndAbout')}</span>
            <span class="settings-nav-count" aria-hidden="true">3</span>
          </button>
        </div>
      </nav>
      <div class="settings-panels">
        <section id="global-presentation" class="project-settings-section" hidden={section !== 'dimensions'}>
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
            <button type="button" class="settings-action" id="global-deck-metadata" onclick={editDeckMetadata}>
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
        </section>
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
        <section id="global-projection" class="project-settings-section" hidden={section !== 'projection'}>
          <div class="settings-section-heading">
            <h3>{t('settings.tabProjection')}</h3>
            <p>{t('settings.tabProjectionDesc')}</p>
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
        <section id="global-appearance" class="appearance-panel" hidden={section !== 'theme'}>
          <div class="settings-section-heading">
            <h3>{t('settings.tabTheme')}</h3>
            <p>{t('settings.tabThemeDesc')}</p>
          </div>
          <fieldset class="settings-subsection" id="global-theme">
            <legend>{t('settings.theme')}</legend>
            <div
              id="global-theme-options"
              class="settings-choices settings-choices--segmented settings-choices--segmented-3"
              role="radiogroup"
              aria-label={t('settings.theme')}
            >
              <button
                id="global-theme-light"
                type="button"
                class="settings-choice"
                class:is-active={tema.modo === 'light'}
                role="radio"
                aria-checked={tema.modo === 'light'}
                onclick={() => escolherTema('light')}
              >
                <span class="settings-choice-lead">
                  <span class="settings-choice-dot" style="--swatch:#f8fafb" aria-hidden="true"></span>{idioma.atual ===
                  'pt-BR'
                    ? 'Claro'
                    : 'Light'}
                </span>
              </button>
              <button
                id="global-theme-dark"
                type="button"
                class="settings-choice"
                class:is-active={tema.modo === 'dark'}
                role="radio"
                aria-checked={tema.modo === 'dark'}
                onclick={() => escolherTema('dark')}
              >
                <span class="settings-choice-lead">
                  <span class="settings-choice-dot" style="--swatch:#161f24" aria-hidden="true"></span>{idioma.atual ===
                  'pt-BR'
                    ? 'Escuro'
                    : 'Dark'}
                </span>
              </button>
              <button
                id="global-theme-system"
                type="button"
                class="settings-choice"
                class:is-active={tema.modo === 'system'}
                role="radio"
                aria-checked={tema.modo === 'system'}
                onclick={() => escolherTema('system')}
              >
                <span class="settings-choice-lead">
                  <span
                    class="settings-choice-dot"
                    style="--swatch:linear-gradient(135deg, #f8fafb 50%, #161f24 50%)"
                    aria-hidden="true"
                  ></span>{idioma.atual === 'pt-BR' ? 'Sistema' : 'System'}
                </span>
              </button>
            </div>
          </fieldset>
          <fieldset class="settings-subsection">
            <legend>{t('settings.accent')}</legend>
            <div
              id="global-accent-options"
              class="settings-choices settings-choices--swatches"
              role="radiogroup"
              aria-label={t('settings.accent')}
            >
              {#each ACENTO_OPCOES.filter((o) => o.value !== 'petroleo') as opcao (opcao.value)}
                {@const nomeCor = idioma.atual === 'pt-BR' ? opcao.rotulo : t(`accent.${opcao.value}`)}
                {@const ativo = accent.value === opcao.value || (opcao.value === 'blue' && accent.value === 'petroleo')}
                <button
                  id={`global-accent-${opcao.value}`}
                  type="button"
                  class="settings-accent-swatch"
                  class:is-active={ativo}
                  style={`--swatch:${opcao.amostra}`}
                  role="radio"
                  aria-checked={ativo}
                  aria-label={nomeCor}
                  title={nomeCor}
                  data-tooltip={nomeCor}
                  onclick={() => accent.set(opcao.value)}
                ></button>
              {/each}
            </div>
            <small class="settings-card-help">{t('settings.accentDescription')}</small>
          </fieldset>
          <fieldset id="global-language" class="settings-subsection project-settings-language" tabindex="-1">
            <legend>{t('language.label')}</legend>
            <div
              class="settings-choices settings-choices--segmented language-choices"
              role="radiogroup"
              aria-label={t('language.label')}
            >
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
              </button>
            </div>
            <small class="settings-card-help">{t('settings.languageHelp')}</small>
          </fieldset>
        </section>
        <section id="global-workspace-section" class="appearance-panel" hidden={section !== 'workspace'}>
          <div class="settings-section-heading">
            <h3>{t('settings.tabWorkspace')}</h3>
            <p>{t('settings.tabWorkspaceDesc')}</p>
          </div>
          <fieldset class="settings-subsection" id="global-workspace">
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
        <section id="global-advanced" class="appearance-panel" hidden={section !== 'advanced'}>
          <div class="settings-section-heading">
            <h3>{t('settings.advancedAndAbout')}</h3>
            <p>{t('settings.advancedDescription')}</p>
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

          <details class="settings-collapsible" id="global-code-execution">
            <summary>
              <span><Icon name="code" /><b>{t('settings.executionCode')}</b></span>
              <small>{t('settings.executionCodeHelp')}</small>
            </summary>
            <div class="settings-collapsible-body">
              <div id="global-remote-code-row" class="settings-row">
                <div>
                  <b>{idioma.atual === 'pt-BR' ? 'Execução remota de código' : 'Remote code execution'}</b>
                  <p>
                    {idioma.atual === 'pt-BR'
                      ? 'Permite compilar outras linguagens via serviço externo (Python, JavaScript e C já rodam localmente no navegador).'
                      : 'Allows compiling other languages via an external service (Python, JavaScript, and C already run locally in the browser).'}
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
            </div>
          </details>

          <div id="global-about" class="settings-section-heading settings-subheading">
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
        <section id="global-transition" class="appearance-panel" hidden={section !== 'transition'}>
          <div class="settings-section-heading">
            <h3>{t('settings.tabTransition')}</h3>
            <p>{t('settings.tabTransitionDesc')}</p>
          </div>
          <div class="settings-subsection settings-motion-block">
            <h4>{t('settings.transition')}</h4>
            <p class="settings-inline-help">{t('settings.transitionDescription')}</p>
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
                <button type="button" class="settings-subpage-back" onclick={() => showAnimationPage('overview')}>
                  <Icon name="chevron-left" />{t('settings.tabAnimation')}
                </button>
              {/if}
              <h4 id="global-animation-page-title" tabindex="-1">{t(ANIMATION_PAGE_TITLE_KEYS[animationPage])}</h4>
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
                {#if presentationMotion.animation.mode === 'reveal' || presentationMotion.animation.mode === 'grow'}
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
              {/if}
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
            {:else if animationPage === 'steps'}
              <div id="global-animation-text" role="group" aria-label={t('settings.longText')} tabindex="-1">
                {@render choiceMenu(
                  t('settings.longText'),
                  TEXT_GRANULARITIES,
                  presentationMotion.animation.granularity.text,
                  (id) => {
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
          </div>
        </section>
        <section id="global-timer" class="appearance-panel" hidden={section !== 'timer'}>
          <div class="settings-section-heading">
            <h3>{t('settings.tabTimer')}</h3>
            <p>{t('settings.tabTimerDesc')}</p>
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
                    {sessionStore.accessCode || sessionStore.sessionId || '---- ----'}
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
    </div>
  </div>
</JanelaFlutuante>
