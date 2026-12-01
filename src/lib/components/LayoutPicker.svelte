<script lang="ts">
  import { FAMILIES, GOAL_COUNTS, GOAL_LABELS, GOAL_ORDER, LAYOUTS, matchesSearch, shortName } from '../data/layouts';
  import { CHAVE_I18N_DO_TIPO } from '../deck/catalogo';
  import type { DiagramRect, LayoutDefinition, LayoutGoal, LayoutKey, Measurement, Slide } from '../types';
  import Icon, { type IconName } from './Icon.svelte';
  import { idioma, t } from '../state/idioma.svelte';

  interface Props {
    slide: Slide;
    measurement: Measurement | null;
    hidden: boolean;
    onapply: (layout: LayoutKey) => void;
    /** Liga/desliga "manter áreas vazias" no slide. */
    onkeepslots: (manter: boolean) => void;
  }
  let { slide, measurement, hidden, onapply, onkeepslots }: Props = $props();
  /** Nome traduzido do tipo que ficaria de fora da composição. */
  const nomeDoBloco = (tipo: string) => {
    const chave = CHAVE_I18N_DO_TIPO[tipo as keyof typeof CHAVE_I18N_DO_TIPO];
    return chave ? t(`structure.type.${chave}`) : t('structure.block');
  };
  /** As áreas sem bloco ficam reservadas no slide. O "Uma coluna" não tem áreas fixas. */
  const keepSlots = $derived(slide.grid.vagas !== undefined);
  const hasFixedAreas = $derived(slide.layout !== 'coluna');

  const GOAL_ICONS: Record<LayoutGoal, IconName> = {
    highlight: 'highlight',
    compare: 'compare',
    steps: 'steps',
    organize: 'organize',
    layers: 'layers',
  };

  /**
   * `null` = todas as composições. O objetivo é um FILTRO, não um modo que
   * esconde o resto: mostrar 3 e esconder os outros atrás de um
   * link no rodapé era o que fazia "existir opção que eu não achava".
   */
  let goal = $state<LayoutGoal | null>(null);
  let hideBlocked = $state(false);
  let query = $state('');
  let extraOptionsOpen = $state(false);
  let searchInput: HTMLInputElement;

  /**
   * Clicar num card APLICA o layout: não existe mais o passo "selecionar e
   * depois Aplicar". Sem esse passo não há candidato para previsualizar — o
   * slide no palco JÁ é o resultado —, então a prévia saiu e a largura dela
   * ficou para os próprios cards. O card aceso é o que está no slide.
   */
  const currentKey = $derived(slide.layout);
  const currentMeasure = $derived(measurement?.layouts.get(currentKey) ?? null);
  const fits = (layout: LayoutDefinition) => measurement?.layouts.get(layout.key)?.fits ?? false;
  const filtering = $derived(goal !== null || query.trim() !== '');
  const shown = $derived(
    measurement
      ? LAYOUTS.filter(
          (layout) =>
            (goal === null || layout.goals.includes(goal)) &&
            (!hideBlocked || fits(layout)) &&
            matchesSearch(layout, query),
        )
      : [],
  );
  /**
   * A lista sai agrupada pela FORMA da composição ("duas partes", "faixas",
   * "uma coluna") porque é por aí que se procura um layout — pelo desenho, não
   * pelo nome do objetivo. Com filtro ligado os grupos continuam: a categoria é
   * a mesma referência nos dois estados.
   */
  const groups = $derived(
    FAMILIES.map((family) => ({ family, layouts: shown.filter((layout) => layout.family === family.key) })).filter(
      (group) => group.layouts.length,
    ),
  );
  const total = LAYOUTS.length;
  const localizedName = (layout: LayoutDefinition) =>
    idioma.atual === 'pt-BR' ? shortName(layout) : t(`layout.name.${layout.key}`);
  const localizedDetail = (layout: LayoutDefinition) =>
    idioma.atual === 'pt-BR' ? layout.detail : t(`layout.detail.${layout.key}`);
  const localizedFamily = (key: string, fallback: string, part: 'name' | 'detail') => {
    const ids: Record<string, string> = {
      simples: 'simple',
      grades: 'grids',
      proporcoes: 'proportions',
      mosaico: 'mosaic',
    };
    const id = ids[key] ?? key;
    return idioma.atual === 'pt-BR' ? fallback : t(part === 'name' ? `layout.group.${id}` : `layout.group.${id}Detail`);
  };
  const goalName = (id: LayoutGoal) => (idioma.atual === 'pt-BR' ? GOAL_LABELS[id] : t(`layout.goal.${id}`));

  function emphasisIndex(rects: DiagramRect[]) {
    const largest = Math.max(...rects.filter((rect) => !rect.vaga).map((rect) => rect.w * rect.h));
    return rects.findIndex((rect) => !rect.vaga && rect.w * rect.h === largest);
  }

  /** Clicar no objetivo já ativo volta para "Todos". */
  function chooseGoal(next: LayoutGoal) {
    goal = goal === next ? null : next;
  }

  function clearFilters() {
    goal = null;
    query = '';
    searchInput?.focus();
  }
</script>

{#snippet candidate(layout: LayoutDefinition)}
  {@const measure = measurement!.layouts.get(layout.key)!}
  {@const isCurrent = layout.key === currentKey}
  {@const emphasis = emphasisIndex(measure.rects)}
  <button
    type="button"
    class="layout-candidate"
    class:selected={isCurrent}
    class:blocked={!measure.fits}
    data-layout={layout.key}
    data-fits={String(measure.fits)}
    data-current={String(isCurrent)}
    aria-pressed={isCurrent}
    aria-label={`${localizedName(layout)}${isCurrent ? `, ${t('layout.current').toLowerCase()}` : ''}${measure.fits ? '' : `, ${t('layout.incompatible')}`}`}
    onclick={() => onapply(layout.key)}
  >
    <span class="layout-candidate-diagram">
      <svg class="layout-diagram" viewBox="0 0 160 90" aria-hidden="true">
        {#each measure.rects as rect, index (index)}<rect
            x={rect.x.toFixed(1)}
            y={rect.y.toFixed(1)}
            width={Math.max(rect.w - 2, 1).toFixed(1)}
            height={Math.max(rect.h - 2, 1).toFixed(1)}
            rx="1.5"
            class={rect.vaga ? 'diagram-ghost' : index === emphasis ? 'diagram-emphasis' : undefined}
          />{/each}
      </svg>{#if isCurrent}<span class="layout-candidate-check"><Icon name="check" /></span>{/if}
    </span>
    <span class="layout-candidate-label">
      <strong>{localizedName(layout)}</strong><small>
        {isCurrent
          ? t('layout.current')
          : measure.fits
            ? localizedDetail(layout)
            : idioma.atual === 'pt-BR'
              ? 'Ver incompatibilidade'
              : 'View incompatibility'}
      </small>
    </span>
  </button>
{/snippet}

<section class="panel-section goal-picker" id="settings-layouts" {hidden}>
  <nav class="layout-goals" aria-label={t('layout.goal')}>
    <button
      type="button"
      data-goal="all"
      class:active={goal === null}
      aria-pressed={goal === null}
      onclick={() => (goal = null)}
    >
      <Icon name="grid" /><span>{t('layout.all')}</span><small class="goal-count">{total}</small>
    </button>
    {#each GOAL_ORDER as id (id)}
      {@const active = goal === id}
      {@const n = GOAL_COUNTS[id]}
      <button
        type="button"
        data-goal={id}
        class:active
        aria-pressed={active}
        disabled={n === 0}
        title={n === 0 ? t('layout.noneGoal') : t('layout.viewGoal', { count: n, goal: goalName(id) })}
        onclick={() => chooseGoal(id)}
      >
        <Icon name={GOAL_ICONS[id]} /><span>{goalName(id)}</span><small class="goal-count">{n}</small>
      </button>
    {/each}
  </nav>
  <div class="layout-library-tools">
    <div class="layout-search">
      <Icon name="search" /><input
        bind:this={searchInput}
        bind:value={query}
        id="layout-search"
        type="search"
        placeholder={t('layout.search')}
        aria-label={t('layout.goal')}
      />{#if filtering}<button
          type="button"
          class="layout-search-clear"
          onclick={clearFilters}
          aria-label={t('layout.clearSearch')}
          title={t('layout.clearSearch')}
        >
          <Icon name="close" />
        </button>{/if}
    </div>
  </div>
  <div class="settings-row layout-keep-slots">
    <div>
      <b>{t('layout.keepSlots')}</b>
      <p>{hasFixedAreas || !keepSlots ? t('layout.keepSlotsHelp') : t('layout.keepSlotsUnavailable')}</p>
    </div>
    <button
      type="button"
      id="layout-keep-slots"
      class="settings-switch"
      role="switch"
      aria-checked={keepSlots}
      aria-label={t('layout.keepSlots')}
      onclick={() => onkeepslots(!keepSlots)}
    >
      <span></span>
    </button>
  </div>
  <div class="goal-picker-body">
    <!-- A prévia saiu, mas o aviso dela não podia sair junto: é o que diz QUAIS
         blocos ficariam fora do slide. Ele vale para a composição aplicada. -->
    {#if currentMeasure && !currentMeasure.fits}
      <div class="layout-notice" id="layout-notice" role="status">
        <strong>{t('layout.doesNotFit')}</strong>
        <ul>
          {#each currentMeasure.missing as name, index (index)}<li>
              {nomeDoBloco(name)}
              {t('layout.wouldBeLeftOut')}
            </li>{/each}
        </ul>
      </div>
    {/if}
    <div class="layout-results">
      <div class="layout-options" id="layout-options" aria-label={t('layout.all')}>
        {#each groups as group (group.family.key)}
          <section class="layout-group">
            <div class="layout-group-heading">
              <h5>{localizedFamily(group.family.key, group.family.name, 'name')}</h5>
              <span>{localizedFamily(group.family.key, group.family.detail, 'detail')}</span>
            </div>
            <div class="layout-group-cards">
              {#each group.layouts as layout (layout.key)}{@render candidate(layout)}{/each}
            </div>
          </section>
        {/each}
        {#if !shown.length}
          <div class="layout-empty">
            <p>{t('layout.noMatch')}</p>
            <p>{query.trim() ? t('layout.tryOther') : t('layout.noGoal')}</p>
            {#if filtering}<button type="button" class="layout-clear" onclick={clearFilters}>
                {t('layout.viewAll')}
              </button>{/if}
          </div>
        {/if}
      </div>
    </div>
  </div>
  <div class="layout-extra-options" id="layout-extra-options" hidden={!extraOptionsOpen}>
    <div class="settings-row">
      <div>
        <b>{t('layout.hideIncompatible')}</b>
        <p>{t('layout.hideIncompatibleHelp')}</p>
      </div>
      <button
        type="button"
        id="layout-hide-blocked"
        class="settings-switch"
        role="switch"
        aria-checked={hideBlocked}
        aria-label={t('layout.hideIncompatible')}
        onclick={() => (hideBlocked = !hideBlocked)}
      >
        <span></span>
      </button>
    </div>
  </div>
  <footer class="goal-picker-footer">
    <span id="layout-footer-note">{hideBlocked ? t('layout.fitContent') : t('layout.groupByShape')}</span><button
      type="button"
      class="layout-options-toggle"
      id="layout-options-toggle"
      aria-expanded={extraOptionsOpen}
      aria-controls="layout-extra-options"
      onclick={() => (extraOptionsOpen = !extraOptionsOpen)}
    >
      {t('layout.moreOptions')}
      <Icon name="down" />
    </button>
  </footer>
</section>

<style>
  .goal-count {
    font-variant-numeric: tabular-nums;
  }
</style>
