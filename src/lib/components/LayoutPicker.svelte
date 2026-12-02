<script lang="ts">
  import { FAMILIES, GOAL_COUNTS, GOAL_LABELS, GOAL_ORDER, LAYOUTS, matchesSearch, shortName } from '../data/layouts';
  import { CHAVE_I18N_DO_TIPO } from '../deck/catalogo';
  import { DENSIDADES_DO_SLIDE } from '../deck/presets';
  import type { DiagramRect, LayoutDefinition, LayoutGoal, LayoutKey, Measurement, Slide } from '../types';
  import Icon, { type IconName } from './Icon.svelte';
  import { idioma, t } from '../state/idioma.svelte';
  import { editor } from '../state/editor.svelte';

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
  const filtering = $derived(goal !== null || query.trim() !== '' || hideBlocked);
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

  /**
   * Barra rápida de arquétipos elásticos: aplica direto a forma mais comum, sem
   * passar pela lista inteira. "Grade auto" recomposição automática pelos pesos
   * intrínsecos dos blocos.
   */
  const ARQUETIPOS: readonly { id: string; layout?: LayoutKey }[] = [
    { id: 'stack', layout: 'stack' },
    { id: 'columns', layout: 'columns' },
    { id: 'left', layout: 'photo' },
    { id: 'right', layout: 'split' },
    { id: 'auto' },
  ];
  const arquetipoAtivo = (arquetipo: { layout?: LayoutKey }) => !!arquetipo.layout && slide.layout === arquetipo.layout;
  function aplicarArquetipo(arquetipo: { layout?: LayoutKey }) {
    if (arquetipo.layout) onapply(arquetipo.layout);
    else editor.applyAutomaticLayout();
  }

  /** Pills de proporção: só valem com DUAS colunas, que é onde a razão tem sentido. */
  const proporcoes = [
    { a: 5, b: 5 },
    { a: 6, b: 4 },
    { a: 7, b: 3 },
    { a: 4, b: 6 },
    { a: 3, b: 7 },
  ] as const;
  const duasColunas = $derived(slide.grid.colunas.length === 2);
  const proporcaoAtiva = (proporcao: { a: number; b: number }) => {
    const [primeira, segunda] = slide.grid.colunas;
    if (primeira === undefined || segunda === undefined) return false;
    const total = primeira + segunda;
    if (!(total > 0)) return false;
    return Math.abs(primeira / total - proporcao.a / (proporcao.a + proporcao.b)) < 0.01;
  };
  function aplicarProporcao(proporcao: { a: number; b: number }) {
    editor.setColumnWeights([proporcao.a / 10, proporcao.b / 10]);
  }

  const densidadeAtual = $derived(
    DENSIDADES_DO_SLIDE.reduce((melhor, item) =>
      Math.abs(item.escala - (slide.contentScale ?? 1)) < Math.abs(melhor.escala - (slide.contentScale ?? 1))
        ? item
        : melhor,
    ),
  );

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
    hideBlocked = false;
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
  <div class="layout-quick" role="group" aria-label={t('layout.quick')}>
    {#each ARQUETIPOS as arquetipo (arquetipo.id)}
      <button
        type="button"
        class="layout-quick-chip"
        class:active={arquetipoAtivo(arquetipo)}
        aria-pressed={arquetipoAtivo(arquetipo)}
        data-archetype={arquetipo.id}
        onclick={() => aplicarArquetipo(arquetipo)}
      >
        {t(`layout.archetype.${arquetipo.id}`)}
      </button>
    {/each}
  </div>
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
    <button
      type="button"
      class="layout-tool-chip"
      class:active={hideBlocked}
      aria-pressed={hideBlocked}
      title={t('layout.hideIncompatibleHelp')}
      onclick={() => (hideBlocked = !hideBlocked)}
    >
      <Icon name="eye-off" /><span>{t('layout.hideIncompatible')}</span>
    </button>
  </div>
  {#if duasColunas}
    <div class="layout-proportions" role="group" aria-label={t('layout.proportions')}>
      <span>{t('layout.proportions')}</span>
      {#each proporcoes as proporcao (proporcao.a + '-' + proporcao.b)}
        <button
          type="button"
          class="layout-proportion"
          class:active={proporcaoAtiva(proporcao)}
          aria-pressed={proporcaoAtiva(proporcao)}
          data-proportion={`${proporcao.a}/${proporcao.b}`}
          onclick={() => aplicarProporcao(proporcao)}
        >
          {proporcao.a * 10}/{proporcao.b * 10}
        </button>
      {/each}
    </div>
  {/if}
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
        <div class="layout-notice-actions">
          <button type="button" onclick={() => editor.moveHiddenBlocksToNewSlide()}>
            {t('layout.moveMissing')}
          </button>
          <button type="button" onclick={() => editor.desfazer()}>{t('layout.undoLayout')}</button>
        </div>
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
    <div class="settings-row layout-density-row">
      <div>
        <b>{t('layout.density')}</b>
        <p>{t('layout.densityHelp')}</p>
      </div>
      <div class="layout-density" role="group" aria-label={t('layout.density')}>
        {#each DENSIDADES_DO_SLIDE as densidade (densidade.id)}
          <button
            type="button"
            class="layout-density-option"
            class:active={densidadeAtual.id === densidade.id}
            aria-pressed={densidadeAtual.id === densidade.id}
            data-density={densidade.id}
            onclick={() => editor.setSlideContentScale(densidade.escala)}
          >
            {t(`layout.density.${densidade.id}`)}
          </button>
        {/each}
      </div>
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
