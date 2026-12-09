<script lang="ts">
  import type { Snippet } from 'svelte';
  import { SvelteSet } from 'svelte/reactivity';
  import type { BlockId, DadosTabela } from '../../types';
  import MathText from '../../components/MathText.svelte';
  import {
    calcularLinhaResumo,
    detectarColunasNumericas,
    filtrarEOrdenarCorpo,
    numerico,
    proximoEstadoOrdenacao,
  } from './dados';
  import { alinhamentoDaColuna, PADROES_TABELA, type AlinhamentoTabela, type VisaoGraficoTabela } from './modelo';
  import {
    calcularIntervalosCalor,
    estiloCelulaMapaCalor,
    intervaloDaCelula,
    legendaMapaCalor,
    resolverColunasCalor,
    resolverStopsPaleta,
  } from './heatmap';
  import { gerarGraficoTabelaSvg } from './grafico';
  import { idioma } from '../../state/idioma.svelte';
  import { estadoVisualTabela } from '../../deck/entropia/estadoVisualLocal.svelte';

  let {
    dados,
    slideId,
    blockId,
    publicarEstadoVisual = false,
    blockEditing = false,
    interactive = true,
    blockGranularity,
    fragmentAttributes,
    textField,
  }: {
    dados: DadosTabela;
    slideId?: number;
    blockId: BlockId;
    publicarEstadoVisual?: boolean;
    blockEditing?: boolean;
    interactive?: boolean;
    blockGranularity?: { table?: string };
    fragmentAttributes: (alvo: string) => Record<string, string | number | boolean | undefined>;
    textField: Snippet<[BlockId, string, string, boolean?]>;
  } = $props();

  const cabecalhos = $derived(dados.cabecalhos ?? []);
  const linhas = $derived(dados.linhas ?? []);
  const estilo = $derived(dados.estilo ?? {});
  const calor = $derived(dados.mapaCalor);
  const grafico = $derived(dados.grafico);

  // Estado interativo local da visualização (não muta o deck): clique no cabeçalho para ordenar,
  // destaques temporários e menu contextual com botão direito.
  let ordenacaoLocal = $state<{ coluna: number; direcao: 1 | -1 } | null>(null);
  let calorLocalOverride = $state<boolean | null>(null);
  let visaoLocalOverride = $state<VisaoGraficoTabela | null>(null);
  let destaquesLocais = $state<Set<number> | null>(null);
  let menuContextual = $state<{ x: number; y: number; rowIndex?: number; colIndex?: number } | null>(null);

  // Quando os dados persistidos mudam (ex.: ao clicar em Aplicar no estúdio),
  // limpa overrides locais temporários para refletir exatamente o estado salvo.
  $effect(() => {
    void dados.grafico;
    void dados.mapaCalor;
    void dados.destaques;
    void dados.cabecalhos.length;
    calorLocalOverride = null;
    visaoLocalOverride = null;
    destaquesLocais = null;
    if (ordenacaoLocal && ordenacaoLocal.coluna >= dados.cabecalhos.length) {
      ordenacaoLocal = null;
    }
  });

  // Publica overrides visuais locais (gráfico / mapa de calor) apenas do palco principal
  // para que miniaturas do filmstrip nunca sobrescrevam o estado usado pela `nuwell-entropy`.
  $effect(() => {
    if (!publicarEstadoVisual || slideId === undefined || !blockId) return;
    const visao = visaoLocalOverride ?? undefined;
    const calorOvr = calorLocalOverride ?? undefined;
    estadoVisualTabela.definir(
      slideId,
      blockId,
      visao !== undefined || calorOvr !== undefined ? { visao, calor: calorOvr } : null,
    );
  });

  // Limpa o registro apenas quando o bloco desmonta ou troca de slide/id.
  $effect(() => {
    if (!publicarEstadoVisual || slideId === undefined || !blockId) return;
    const sId = slideId;
    const bId = blockId;
    return () => {
      estadoVisualTabela.definir(sId, bId, null);
    };
  });

  const destaques = $derived(destaquesLocais ?? new Set(dados.destaques ?? []));
  const calorAtivo = $derived(calorLocalOverride !== null ? calorLocalOverride : calor?.ativo === true);
  const calorEfetivo = $derived(calor ? { ...calor, ativo: calorAtivo } : calorAtivo ? { ativo: true } : undefined);

  const colunasNumericas = $derived(detectarColunasNumericas(cabecalhos, linhas));
  const linhasVisiveis = $derived(
    filtrarEOrdenarCorpo({
      linhas,
      colunasNumericas,
      ordenacao: ordenacaoLocal,
    }),
  );

  const colunasCalor = $derived(resolverColunasCalor(calorEfetivo, colunasNumericas, cabecalhos.length));
  const colunasCalorSet = $derived(new Set(colunasCalor));
  const stopsCalor = $derived(calorAtivo ? resolverStopsPaleta(calorEfetivo?.paleta, calorEfetivo?.cor) : undefined);

  const intervalosCalor = $derived.by(() => {
    if (!calorAtivo || !colunasCalor.length) return null;
    return calcularIntervalosCalor(linhas, colunasCalor, numerico);
  });

  const legendaCalor = $derived.by(() => {
    if (!calorAtivo || !calorEfetivo?.legenda || !intervalosCalor?.global) return null;
    return legendaMapaCalor(intervalosCalor.global, calorEfetivo, idioma.atual);
  });

  const resumoLinha = $derived.by(() => {
    if (!estilo.resumo?.ativo) return null;
    return calcularLinhaResumo(
      cabecalhos,
      linhasVisiveis.map((v) => v.linha),
      estilo.resumo.operacao,
      colunasNumericas,
      idioma.atual,
    );
  });

  const visaoEfetiva = $derived.by(() => {
    if (blockEditing) return 'tabela';
    if (visaoLocalOverride) return visaoLocalOverride;
    if (!grafico?.ativo) return 'tabela';
    return grafico.visao ?? 'tabela';
  });

  const resultadoGrafico = $derived.by(() => {
    if (visaoEfetiva === 'tabela') return null;
    const g = grafico ?? { tipo: PADROES_TABELA.tipoGrafico, colunaX: 0, legenda: true, eixos: true };
    return gerarGraficoTabelaSvg({
      locale: idioma.atual,
      cabecalhos,
      linhas,
      grafico: g,
      colunasNumericas,
      destaques: [...destaques],
      indicesVisiveis: linhasVisiveis.map((v) => v.indice),
      parseNumero: numerico,
    });
  });

  function alternarOrdenacao(colIndex: number) {
    if (!interactive || blockEditing) return;
    ordenacaoLocal = proximoEstadoOrdenacao(ordenacaoLocal, colIndex);
  }

  function indicadorOrdem(colIndex: number): string {
    if (!ordenacaoLocal || ordenacaoLocal.coluna !== colIndex) return '';
    return ordenacaoLocal.direcao === 1 ? ' ↑' : ' ↓';
  }

  function abrirMenuContextual(event: MouseEvent, opts: { rowIndex?: number; colIndex?: number }) {
    if (!interactive || blockEditing) return;
    event.preventDefault();
    event.stopPropagation();
    menuContextual = {
      x: Math.min(window.innerWidth - 210, Math.max(8, event.clientX)),
      y: Math.min(window.innerHeight - 220, Math.max(8, event.clientY)),
      ...opts,
    };
  }

  function alternarDestaqueLinha(rowIndex: number) {
    const prox = new SvelteSet(destaques);
    if (prox.has(rowIndex)) prox.delete(rowIndex);
    else prox.add(rowIndex);
    destaquesLocais = prox;
    menuContextual = null;
  }

  function resetarVisualizacaoLocal() {
    ordenacaoLocal = null;
    calorLocalOverride = null;
    visaoLocalOverride = null;
    destaquesLocais = null;
    menuContextual = null;
  }

  function justifyDoAlinhamento(align: AlinhamentoTabela): string {
    return align === 'right' ? 'flex-end' : align === 'center' ? 'center' : 'flex-start';
  }
</script>

<svelte:window
  onclick={() => {
    if (menuContextual) menuContextual = null;
  }}
  onkeydown={(e) => {
    if (e.key === 'Escape' && menuContextual) menuContextual = null;
  }}
/>

{#snippet blocoTabela()}
  {#if cabecalhos.length === 0 && linhas.length === 0}
    <div class="tbl-slide-empty" aria-label="Tabela vazia">
      <div class="tbl-slide-empty-ghost" aria-hidden="true">
        <span></span><span></span><span></span>
        <span></span><span></span><span></span>
      </div>
      <strong>Tabela vazia</strong>
      <small>Abra as ferramentas do bloco para escolher dimensões, colar do Excel/CSV ou aplicar um modelo.</small>
    </div>
  {:else}
    <div class="tbl-slide-table-wrap">
      <table
        class="tbl-slide-table"
        class:tbl-zebra={estilo.zebra !== false}
        class:tbl-bordas={estilo.bordas !== false}
        class:tbl-compacta={estilo.compacta === true}
        class:tbl-has-heat={calorAtivo}
        class:has-highlights={destaques.size > 0}
      >
        {#if cabecalhos.length}
          <thead>
            <tr {...blockGranularity?.table === 'row' ? fragmentAttributes('table-row:header') : {}}>
              {#each cabecalhos as cell, index (index)}
                {@const align = alinhamentoDaColuna(estilo, index)}
                <th
                  scope="col"
                  style:text-align={align}
                  oncontextmenu={(e) => abrirMenuContextual(e, { colIndex: index })}
                  {...blockGranularity?.table === 'cell' ? fragmentAttributes(`header:${index}`) : {}}
                >
                  {#if blockEditing}
                    {@render textField(blockId, `cabecalhos.${index}`, cell, false)}
                  {:else if interactive}
                    <button
                      type="button"
                      class="tbl-slide-sort-btn"
                      style:text-align={align}
                      style:justify-content={justifyDoAlinhamento(align)}
                      title="Clique para ordenar por esta coluna"
                      onclick={() => alternarOrdenacao(index)}
                    >
                      <MathText text={cell} />{indicadorOrdem(index)}
                    </button>
                  {:else}
                    <MathText text={cell} />
                  {/if}
                </th>
              {/each}
            </tr>
          </thead>
        {/if}
        <tbody>
          {#each linhasVisiveis as item (item.indice)}
            {@const rowIndex = item.indice}
            {@const row = item.linha}
            <tr
              class:is-highlighted={destaques.has(rowIndex)}
              oncontextmenu={(e) => abrirMenuContextual(e, { rowIndex })}
              {...blockGranularity?.table === 'row' ? fragmentAttributes(`table-row:${rowIndex}`) : {}}
            >
              {#each row as cell, columnIndex (columnIndex)}
                {@const align = alinhamentoDaColuna(estilo, columnIndex)}
                {@const cellHeat = !blockEditing
                  ? estiloCelulaMapaCalor(
                      cell,
                      intervaloDaCelula(intervalosCalor, colunasCalorSet, calor?.escala, rowIndex, columnIndex),
                      calorEfetivo,
                      numerico,
                      stopsCalor,
                    )
                  : null}
                <td
                  class:tbl-cell-heat={Boolean(cellHeat)}
                  style:text-align={align}
                  style:background={cellHeat?.background}
                  style:color={cellHeat?.color}
                  {...blockGranularity?.table === 'cell' ? fragmentAttributes(`cell:${rowIndex}:${columnIndex}`) : {}}
                >
                  {#if blockEditing}
                    {@render textField(blockId, `linhas.${rowIndex}.${columnIndex}`, cell, false)}
                  {:else if cellHeat && calor?.ocultarValores}
                    <span class="tbl-heat-hidden" title={cell}>·</span>
                  {:else}
                    <MathText text={cell} />
                  {/if}
                </td>
              {/each}
            </tr>
          {/each}
        </tbody>
        {#if resumoLinha}
          <tfoot>
            <tr class="tbl-summary-row">
              {#each resumoLinha as cel, colIdx (colIdx)}
                <td style:text-align={alinhamentoDaColuna(estilo, colIdx)}>{cel}</td>
              {/each}
            </tr>
          </tfoot>
        {/if}
      </table>
      {#if legendaCalor && !blockEditing}
        <div class="tbl-slide-heat-legend" aria-label="Legenda do mapa de calor">
          <span>{legendaCalor.minFormatado}</span>
          <i style:background={legendaCalor.gradienteCss}></i>
          <span>{legendaCalor.maxFormatado}</span>
        </div>
      {/if}
    </div>
  {/if}
{/snippet}

{#snippet blocoGrafico()}
  {#if resultadoGrafico}
    <div
      class="tbl-slide-chart"
      role="region"
      aria-label="Gráfico da tabela"
      oncontextmenu={(e) => abrirMenuContextual(e, {})}
    >
      {#if grafico?.titulo?.trim()}
        <div class="tbl-slide-chart-title">{grafico.titulo}</div>
      {/if}
      <div class="tbl-slide-chart-svg">
        <!-- eslint-disable-next-line svelte/no-at-html-tags -- SVG gerado por gerarGraficoTabelaSvg, que escapa os textos. -->
        {@html resultadoGrafico.svg}
      </div>
      {#if grafico?.legenda !== false && grafico?.tipo !== 'pizza' && resultadoGrafico.series.length > 0}
        <div class="tbl-slide-chart-legend">
          {#each resultadoGrafico.series as serie (serie.coluna)}
            <span><i style:background={serie.cor}></i>{serie.nome}</span>
          {/each}
        </div>
      {/if}
      {#if grafico?.fonte?.trim()}
        <div class="tbl-slide-chart-source">Fonte: {grafico.fonte}</div>
      {/if}
    </div>
  {/if}
{/snippet}

{#if visaoEfetiva === 'grafico'}
  {@render blocoGrafico()}
{:else if visaoEfetiva === 'ambos'}
  {@const pctGrafico = grafico?.proporcaoPainel ?? 50}
  <div
    class="tbl-slide-split"
    style:--tbl-chart-ratio={`${pctGrafico}%`}
    style:--tbl-table-ratio={`${100 - pctGrafico}%`}
  >
    <div class="tbl-slide-split-table">{@render blocoTabela()}</div>
    <div class="tbl-slide-split-chart">{@render blocoGrafico()}</div>
  </div>
{:else}
  {@render blocoTabela()}
{/if}

{#if menuContextual}
  <div
    class="tbl-context-menu"
    role="menu"
    tabindex="-1"
    style:left={`${menuContextual.x}px`}
    style:top={`${menuContextual.y}px`}
    onclick={(e) => e.stopPropagation()}
    onkeydown={(e) => {
      if (e.key === 'Escape') menuContextual = null;
    }}
  >
    {#if menuContextual.colIndex !== undefined}
      {@const colIndex = menuContextual.colIndex}
      <button
        type="button"
        role="menuitem"
        onclick={() => {
          alternarOrdenacao(colIndex);
          menuContextual = null;
        }}
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.8"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="m7 15 5 5 5-5" /><path d="m7 9 5-5 5 5" />
        </svg>
        <span>Ordenar coluna ({cabecalhos[colIndex] || `Col ${colIndex + 1}`})</span>
      </button>
    {/if}
    {#if menuContextual.rowIndex !== undefined}
      {@const rowIndex = menuContextual.rowIndex}
      <button type="button" role="menuitem" onclick={() => alternarDestaqueLinha(rowIndex)}>
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.8"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M12 20h9" /><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
        </svg>
        <span>{destaques.has(rowIndex) ? 'Remover destaque da linha' : 'Destacar esta linha'}</span>
      </button>
    {/if}
    {#if menuContextual.colIndex !== undefined || menuContextual.rowIndex !== undefined}
      <div class="tbl-context-divider" role="separator"></div>
    {/if}
    {#if visaoEfetiva !== 'grafico'}
      <button
        type="button"
        role="menuitem"
        onclick={() => {
          calorLocalOverride = !calorAtivo;
          menuContextual = null;
        }}
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.8"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <rect x="3" y="3" width="18" height="18" rx="2" /><path d="M3 9h18M9 21V9" />
        </svg>
        <span>{calorAtivo ? 'Desativar mapa de calor' : 'Ativar mapa de calor'}</span>
      </button>
    {/if}
    {#if colunasNumericas.length > 0}
      {#if visaoEfetiva !== 'ambos'}
        <button
          type="button"
          role="menuitem"
          onclick={() => {
            visaoLocalOverride = 'ambos';
            menuContextual = null;
          }}
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <rect x="3" y="4" width="18" height="16" rx="2" /><path d="M12 4v16" />
          </svg>
          <span>Mostrar tabela + gráfico</span>
        </button>
      {/if}
      {#if visaoEfetiva !== 'tabela'}
        <button
          type="button"
          role="menuitem"
          onclick={() => {
            visaoLocalOverride = 'tabela';
            menuContextual = null;
          }}
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <rect x="3" y="4" width="18" height="16" rx="2" /><path d="M3 10h18M9 10v10" />
          </svg>
          <span>Mostrar somente tabela</span>
        </button>
      {/if}
      {#if visaoEfetiva !== 'grafico'}
        <button
          type="button"
          role="menuitem"
          onclick={() => {
            visaoLocalOverride = 'grafico';
            menuContextual = null;
          }}
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d="M3 3v18h18" /><path d="m7 14 4-4 4 3 5-6" />
          </svg>
          <span>Mostrar somente gráfico</span>
        </button>
      {/if}
    {/if}
    {#if ordenacaoLocal || calorLocalOverride !== null || visaoLocalOverride !== null || destaquesLocais !== null}
      <div class="tbl-context-divider" role="separator"></div>
      <button type="button" role="menuitem" class="is-reset" onclick={resetarVisualizacaoLocal}>
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.8"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5" />
        </svg>
        <span>Restaurar visualização original</span>
      </button>
    {/if}
  </div>
{/if}

<style>
  .tbl-slide-table-wrap {
    width: 100%;
    min-width: 0;
    overflow: auto;
  }
  .tbl-slide-table {
    width: 100%;
    border-collapse: collapse;
    font-variant-numeric: tabular-nums;
    overflow-wrap: normal;
    word-break: normal;
    hyphens: none;
  }
  .tbl-slide-table th,
  .tbl-slide-table td {
    padding: 0.42em 0.6em;
    border-bottom: 1px solid color-mix(in srgb, currentColor 20%, transparent);
    text-align: start;
    vertical-align: middle;
    white-space: nowrap;
  }
  .tbl-slide-table td:first-child {
    white-space: normal;
    min-width: 5.5em;
  }
  .tbl-slide-sort-btn {
    width: 100%;
    border: 0;
    padding: 0;
    margin: 0;
    background: transparent;
    color: inherit;
    font: inherit;
    font-weight: inherit;
    white-space: nowrap;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    gap: 0.25em;
  }
  .tbl-slide-sort-btn:hover {
    color: var(--accent);
  }
  .tbl-slide-table.tbl-compacta th,
  .tbl-slide-table.tbl-compacta td {
    padding: 0.28em 0.48em;
    font-size: 0.92em;
  }
  .tbl-slide-table.tbl-bordas th + th,
  .tbl-slide-table.tbl-bordas td + td {
    border-left: 1px solid color-mix(in srgb, currentColor 14%, transparent);
  }
  .tbl-slide-table.tbl-zebra tbody tr:nth-child(even) {
    background: color-mix(in srgb, currentColor 4%, transparent);
  }
  .tbl-slide-table th {
    font-weight: 700;
    background: color-mix(in srgb, currentColor 7%, transparent);
  }
  .tbl-slide-table tbody tr {
    transition: opacity 0.18s ease;
  }
  .tbl-slide-table.has-highlights tbody tr:not(.is-highlighted) {
    opacity: 0.34;
  }
  .tbl-slide-table tbody tr.is-highlighted {
    opacity: 1;
    box-shadow: inset 3px 0 0 var(--accent);
    background: color-mix(in srgb, var(--accent) 8%, transparent);
  }
  .tbl-slide-table tbody tr.is-highlighted td:first-child {
    font-weight: 700;
    color: var(--accent);
  }
  .tbl-summary-row td {
    font-weight: 700;
    border-top: 2px solid color-mix(in srgb, currentColor 28%, transparent);
    border-bottom: none;
    background: color-mix(in srgb, currentColor 5%, transparent);
  }
  .tbl-heat-hidden {
    opacity: 0.35;
  }
  .tbl-slide-heat-legend {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 0.5em;
    margin-top: 0.45em;
    font-size: 0.72em;
    opacity: 0.85;
  }
  .tbl-slide-heat-legend i {
    display: inline-block;
    width: 6.5em;
    height: 0.55em;
    border-radius: 999px;
  }
  .tbl-slide-split {
    display: grid;
    grid-template-columns: minmax(0, var(--tbl-table-ratio, 50%)) minmax(0, var(--tbl-chart-ratio, 50%));
    gap: 1.1em;
    align-items: center;
    width: 100%;
    height: 100%;
    min-width: 0;
  }
  .tbl-slide-split .tbl-slide-table {
    font-size: 0.82em;
  }
  .tbl-slide-split .tbl-slide-table th,
  .tbl-slide-split .tbl-slide-table td {
    padding: 0.34em 0.5em;
  }
  .tbl-slide-split-table,
  .tbl-slide-split-chart {
    min-width: 0;
    min-height: 0;
    width: 100%;
    height: 100%;
    display: flex;
    flex-direction: column;
    justify-content: center;
  }
  .tbl-slide-chart {
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 0.55em;
    width: 100%;
    height: 100%;
    min-width: 0;
    min-height: 0;
  }
  .tbl-slide-chart-title {
    font-weight: 700;
    font-size: 0.95em;
    text-align: center;
    flex-shrink: 0;
  }
  .tbl-slide-chart-svg {
    width: 100%;
    flex: 0 1 auto;
    min-height: 0;
    display: grid;
    place-items: center;
  }
  .tbl-slide-chart-svg :global(svg) {
    width: 100%;
    height: auto;
    max-width: 100%;
    max-height: 100%;
    display: block;
  }
  .tbl-slide-chart-legend {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 0.8em;
    font-size: 0.75em;
  }
  .tbl-slide-chart-legend span {
    display: inline-flex;
    align-items: center;
    gap: 0.35em;
  }
  .tbl-slide-chart-legend i {
    width: 0.7em;
    height: 0.7em;
    border-radius: 2px;
    display: inline-block;
  }
  .tbl-slide-chart-source {
    font-size: 0.68em;
    opacity: 0.72;
    text-align: right;
  }
  .tbl-slide-empty {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 0.35em;
    padding: 1.4em 1em;
    border: 1.5px dashed color-mix(in srgb, currentColor 25%, transparent);
    border-radius: 0.45em;
    text-align: center;
    opacity: 0.85;
  }
  .tbl-slide-empty strong {
    font-size: 0.95em;
  }
  .tbl-slide-empty small {
    font-size: 0.78em;
    opacity: 0.75;
    max-width: 28em;
  }
  .tbl-slide-empty-ghost {
    display: grid;
    grid-template-columns: repeat(3, 2.2em);
    gap: 0.25em;
    margin-bottom: 0.3em;
  }
  .tbl-slide-empty-ghost span {
    height: 0.65em;
    border-radius: 0.15em;
    background: color-mix(in srgb, currentColor 14%, transparent);
  }
  .tbl-context-menu {
    position: fixed;
    z-index: var(--layer-menu-inline);
    min-width: 215px;
    padding: 5px;
    border-radius: var(--radius-xs);
    background: var(--panel);
    border: 1px solid var(--line);
    box-shadow: var(--shadow-preview);
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: 2px;
    font-size: 12px;
    text-align: left;
  }
  .tbl-context-menu button {
    width: 100%;
    border: 0;
    background: transparent;
    color: var(--ink);
    font: inherit;
    display: flex;
    align-items: center;
    justify-content: flex-start;
    gap: 8px;
    text-align: left;
    padding: 7px 10px;
    border-radius: var(--radius-2xs);
    cursor: pointer;
  }
  .tbl-context-menu button svg {
    width: 15px;
    height: 15px;
    flex-shrink: 0;
    opacity: 0.78;
  }
  .tbl-context-menu button span {
    flex: 1;
    text-align: left;
  }
  .tbl-context-menu button:hover {
    background: var(--accent-soft);
    color: var(--accent);
  }
  .tbl-context-divider {
    height: 1px;
    background: var(--line-soft);
    margin: 3px 4px;
  }
  .tbl-context-menu button.is-reset {
    color: var(--muted);
  }
</style>
