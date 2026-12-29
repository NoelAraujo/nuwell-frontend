<script lang="ts">
  import { tick, type ComponentProps } from 'svelte';
  import { editor } from '../state/editor.svelte';
  import { idioma, t } from '../state/idioma.svelte';
  import { presentationMotion } from '../slides/presentationMotion.svelte';
  import { normalizeGlobalSettingsQuery, searchGlobalSettings } from '../settings/globalSettings';
  import JanelaFlutuante from '../windows/JanelaFlutuante.svelte';
  import { janela } from '../windows/janelas.svelte';
  import { centralizar } from '../windows/retangulo';
  import { SobDemanda } from '../windows/sobDemanda.svelte';
  import type DeckMetadataDialogComponent from './DeckMetadataDialog.svelte';
  import Icon from './Icon.svelte';
  import {
    CATEGORY_LABEL_KEYS,
    SEARCH_HIT_HIGHLIGHT_MS,
    SECTIONS,
    buildSearchIndex,
    resolveSection,
    type AnimationPage,
    type SearchEntry,
    type Section,
  } from './globalSettingsData';
  import { FIRST_CONTROL_SELECTOR } from './globalSettingsFocoSecoes';
  import SettingsDimensionsSection from './settings/SettingsDimensionsSection.svelte';
  import SettingsBlocksLabelsSection from './settings/SettingsBlocksLabelsSection.svelte';
  import SettingsProjectionSurroundSection from './settings/SettingsProjectionSurroundSection.svelte';
  import SettingsMotionSection from './settings/SettingsMotionSection.svelte';
  import SettingsTimerSection from './settings/SettingsTimerSection.svelte';
  import SettingsLiveSection from './settings/SettingsLiveSection.svelte';
  import SettingsThemeWorkspaceSection from './settings/SettingsThemeWorkspaceSection.svelte';
  import SettingsAdvancedSection from './settings/SettingsAdvancedSection.svelte';
  import '../block-studio/estilos/controles.css';
  import '../../styles/global-settings.css';

  const DeckMetadataDialog = new SobDemanda<typeof DeckMetadataDialogComponent>(
    () => import('./DeckMetadataDialog.svelte'),
  );
  let metadataDialog = $state<DeckMetadataDialogComponent>();
  let dimensionsSection = $state<SettingsDimensionsSection>();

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

  export function isOpen() {
    return memoria.aberta;
  }

  /**
   * Abre a janela numa das seções. Aceita os nomes antigos (`project`,
   * `dimensions`, `accent`, `workspace`, `transition`, `animation`, `about`)
   * para não quebrar chamadas existentes.
   */
  export function open(next?: string) {
    animationPage = 'overview';
    categoriesOpen = false;
    dimensionsSection?.limparAvisoPreset();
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
    dimensionsSection?.limparAvisoPreset();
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

  function focusTitle(dialog: HTMLDialogElement) {
    dialog.querySelector<HTMLElement>(FIRST_CONTROL_SELECTOR[section])?.focus();
  }

  interface NavItem {
    id: Section;
    icon: ComponentProps<typeof Icon>['name'];
    labelKey: string;
    count: number;
  }

  const NAV_GROUPS: readonly { scopeKey: string; items: readonly NavItem[] }[] = [
    {
      scopeKey: 'settings.scopePresentation',
      items: [
        { id: 'dimensions', icon: 'presentation', labelKey: 'settings.tabDimensions', count: 4 },
        { id: 'blocks', icon: 'grid', labelKey: 'settings.tabBlocks', count: 3 },
        { id: 'labels', icon: 'layers', labelKey: 'settings.tabLabels', count: 5 },
        { id: 'projection', icon: 'fit', labelKey: 'settings.tabProjection', count: 3 },
        { id: 'surround', icon: 'image', labelKey: 'settings.tabSurround', count: 5 },
        { id: 'transition', icon: 'swap', labelKey: 'settings.tabTransition', count: 2 },
        { id: 'animation', icon: 'steps', labelKey: 'settings.tabAnimation', count: 3 },
      ],
    },
    {
      scopeKey: 'settings.scopeLiveAndTime',
      items: [
        { id: 'timer', icon: 'clock', labelKey: 'settings.tabTimer', count: 4 },
        { id: 'live', icon: 'play', labelKey: 'settings.liveSession', count: 3 },
      ],
    },
    {
      scopeKey: 'settings.scopePreferences',
      items: [
        { id: 'theme', icon: 'highlight', labelKey: 'settings.tabTheme', count: 3 },
        { id: 'workspace', icon: 'sliders', labelKey: 'settings.tabWorkspace', count: 3 },
        { id: 'advanced', icon: 'settings', labelKey: 'settings.advancedAndAbout', count: 3 },
      ],
    },
  ];
</script>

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
        {#each NAV_GROUPS as group (group.scopeKey)}
          <div class="settings-nav-group">
            <span>{t(group.scopeKey)}</span>
            {#each group.items as item (item.id)}
              <button
                class="settings-nav-item"
                class:is-active={section === item.id}
                type="button"
                data-global-section={item.id}
                aria-pressed={section === item.id}
                onclick={() => chooseSection(item.id)}
              >
                <span class="settings-nav-label"><Icon name={item.icon} />{t(item.labelKey)}</span>
                <span class="settings-nav-count" aria-hidden="true">{item.count}</span>
              </button>
            {/each}
          </div>
        {/each}
      </nav>
      <div class="settings-panels">
        <SettingsDimensionsSection
          bind:this={dimensionsSection}
          active={section === 'dimensions'}
          oneditmetadata={editDeckMetadata}
        />
        <SettingsBlocksLabelsSection {section} />
        <SettingsProjectionSurroundSection {section} />
        <SettingsThemeWorkspaceSection {section} />
        <SettingsAdvancedSection active={section === 'advanced'} />
        <SettingsMotionSection {section} {animationPage} onshowanimationpage={showAnimationPage} />
        <SettingsTimerSection active={section === 'timer'} dialogOpen={memoria.aberta} />
        <SettingsLiveSection active={section === 'live'} dialogOpen={memoria.aberta} />
      </div>
    </div>
  </div>
</JanelaFlutuante>
