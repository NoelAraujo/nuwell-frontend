<script lang="ts">
  import { onDestroy, untrack } from 'svelte';
  import {
    alinhamentoDaColuna,
    PADROES_TABELA,
    type DadosTabela,
    type GraficoTabela,
    type MapaCalorTabela,
  } from '../../blocos/tabela/modelo';
  import {
    calcularIntervalosCalor,
    estiloCelulaMapaCalor,
    intervaloDaCelula,
    legendaMapaCalor,
    resolverColunasCalor,
    resolverStopsPaleta,
  } from '../../blocos/tabela/heatmap';
  import { gerarGraficoTabelaSvg } from '../../blocos/tabela/grafico';
  import { idioma } from '../../state/idioma.svelte';
  import {
    calcularLinhaResumo,
    clonarLinhas,
    detectarColunasNumericas,
    filtrarEOrdenarCorpo,
    numerico,
    parseTextoTabular,
    proximoEstadoOrdenacao,
  } from '../../blocos/tabela/dados';
  import {
    adicionarColunaTabela,
    adicionarLinhaTabela,
    alternarDestaqueTabela,
    duplicarLinhaTabela,
    limparColunaTabela,
    moverColunaTabela,
    moverLinhaTabela,
    aplicarOrdenacaoTabela,
    removerColunaTabela,
    removerLinhaTabela,
    substituirDadosTabular,
  } from '../../blocos/tabela/operacoes';
  import { sessaoEstudio } from '../sessao.svelte';
  import SettingsDisclosure from '../SettingsDisclosure.svelte';
  import { accent } from '../cores';
  import { tabelaUi } from './ui.svelte';
  import { letraColuna, MAX_ARQUIVO_BYTES, MODELOS_RAPIDOS, type TipoAlvoGrade } from './tabelaEstudioModelos';
  import './tabela.css';

  let {
    modo = 'editTable',
  }: {
    /** `editTable` | `structure` | `sort` | `filter` | `highlight` | `tableStyle` | `chart` | `heatmap` */
    modo?: string;
  } = $props();

  const dados = $derived(
    sessaoEstudio.rascunho?.type === 'tabela' ? (sessaoEstudio.rascunho.data as DadosTabela) : null,
  );
  const blocoIdAtual = $derived(sessaoEstudio.rascunho?.id ?? null);

  let ultimoBlocoReiniciado: string | null = null;
  $effect(() => {
    const id = blocoIdAtual;
    if (id !== ultimoBlocoReiniciado) {
      ultimoBlocoReiniciado = id;
      untrack(() => tabelaUi.reiniciar());
    }
  });

  const linhas = $derived(dados?.linhas ?? []);
  const cabecalhos = $derived(dados?.cabecalhos ?? []);
  const estilo = $derived(dados?.estilo ?? { zebra: true, bordas: true });
  const calor = $derived<MapaCalorTabela | null>(dados?.mapaCalor ?? null);
  const grafico = $derived<GraficoTabela>(
    dados?.grafico ?? { tipo: PADROES_TABELA.tipoGrafico, colunaX: 0, legenda: true, eixos: true },
  );
  const destaques = $derived(new Set(dados?.destaques ?? []));
  const tabelaVazia = $derived(cabecalhos.length === 0 && linhas.length === 0);

  let tableWrapEl = $state<HTMLDivElement>();
  let hoverCols = $state(3);
  let hoverRows = $state(3);
  let arrastandoArquivo = $state(false);
  let menuGrade = $state<{ tipo: TipoAlvoGrade; linha: number; coluna: number; x: number; y: number } | null>(null);
  let desfazerAcao = $state<{ texto: string; snapshot: DadosTabela } | null>(null);
  let timerDesfazer: ReturnType<typeof setTimeout> | null = null;
  let montado = true;

  onDestroy(() => {
    montado = false;
    if (timerDesfazer) {
      clearTimeout(timerDesfazer);
      timerDesfazer = null;
    }
  });

  const colunasNumericas = $derived(detectarColunasNumericas(cabecalhos, linhas));
  const visiveis = $derived(
    dados
      ? filtrarEOrdenarCorpo({
          linhas,
          buscaGlobal: tabelaUi.buscaGlobal,
          filtrosColuna: tabelaUi.filtrosColuna,
          colunasNumericas,
          ordenacao: tabelaUi.ordenacao,
        })
      : [],
  );

  const colunasCalor = $derived(resolverColunasCalor(calor, colunasNumericas, cabecalhos.length));
  const colunasCalorSet = $derived(new Set(colunasCalor));
  const stopsCalor = $derived(calor?.ativo ? resolverStopsPaleta(calor.paleta, calor.cor) : undefined);
  const intervalosCalor = $derived.by(() => {
    if (!calor?.ativo || !colunasCalor.length) return null;
    return calcularIntervalosCalor(linhas, colunasCalor, numerico);
  });
  const legendaCalor = $derived.by(() => {
    if (!calor?.ativo || !intervalosCalor?.global) return null;
    return legendaMapaCalor(intervalosCalor.global, calor, idioma.atual);
  });

  const vistaEfetiva = $derived.by<'tabela' | 'heatmap' | 'grafico' | 'ambos'>(() => {
    if (tabelaUi.modoPrevia !== 'auto') return tabelaUi.modoPrevia;
    if (modo === 'chart' && grafico.ativo) return grafico.visao === 'ambos' ? 'ambos' : 'grafico';
    if (modo === 'heatmap' && calor?.ativo) return 'heatmap';
    if (grafico.ativo && (grafico.visao === 'grafico' || grafico.visao === 'ambos')) return grafico.visao;
    if (calor?.ativo) return 'heatmap';
    return 'tabela';
  });

  const resultadoGrafico = $derived(
    dados && (vistaEfetiva === 'grafico' || vistaEfetiva === 'ambos')
      ? gerarGraficoTabelaSvg({
          locale: idioma.atual,
          cabecalhos,
          linhas,
          grafico,
          colunasNumericas,
          destaques: dados.destaques,
          indicesVisiveis: visiveis.map((v) => v.indice),
          parseNumero: numerico,
        })
      : null,
  );

  const resumoLinha = $derived.by(() => {
    if (!estilo.resumo?.ativo) return null;
    return calcularLinhaResumo(
      cabecalhos,
      visiveis.map((v) => v.linha),
      estilo.resumo.operacao,
      colunasNumericas,
      idioma.atual,
    );
  });

  function atualizarLinhas(novas: string[][]) {
    sessaoEstudio.atualizarDados({ linhas: novas });
  }

  function atualizarCabecalhos(novos: string[]) {
    sessaoEstudio.atualizarDados({ cabecalhos: novos });
  }

  function criarGradeDimensao(cols: number, rows: number) {
    const novosCabecalhos = Array.from({ length: cols }, (_, c) => `Coluna ${c + 1}`);
    const novasLinhas = Array.from({ length: rows }, (_, r) =>
      Array.from({ length: cols }, (__, c) => (c === 0 ? `Item ${r + 1}` : '')),
    );
    sessaoEstudio.atualizarDados({ cabecalhos: novosCabecalhos, linhas: novasLinhas, destaques: [] });
    tabelaUi.reiniciar();
  }

  function aplicarModelo(modelo: (typeof MODELOS_RAPIDOS)[number]) {
    sessaoEstudio.atualizarDados({
      cabecalhos: [...modelo.cabecalhos],
      linhas: modelo.linhas.map((l) => [...l]),
      destaques: [],
    });
    tabelaUi.reiniciar();
  }

  function importarTextoTabular(texto: string) {
    if (!dados) return;
    const patch = substituirDadosTabular(dados, texto);
    if (!patch) return;
    sessaoEstudio.atualizarDados(patch);
    tabelaUi.reiniciar();
  }

  async function aoSoltarArquivo(event: DragEvent) {
    event.preventDefault();
    arrastandoArquivo = false;
    const arquivo = event.dataTransfer?.files?.[0];
    if (!arquivo || arquivo.size > MAX_ARQUIVO_BYTES) return;
    const idAntes = blocoIdAtual;
    const texto = await arquivo.text();
    if (!montado || blocoIdAtual !== idAntes) return;
    importarTextoTabular(texto);
  }

  function registrarDesfazer(texto: string) {
    if (!dados) return;
    desfazerAcao = {
      texto,
      snapshot: JSON.parse(JSON.stringify(dados)) as DadosTabela,
    };
    if (timerDesfazer) clearTimeout(timerDesfazer);
    timerDesfazer = setTimeout(() => {
      desfazerAcao = null;
      timerDesfazer = null;
    }, 6500);
  }

  function executarDesfazer() {
    if (!desfazerAcao) return;
    sessaoEstudio.atualizarDados(desfazerAcao.snapshot as unknown as Record<string, unknown>);
    desfazerAcao = null;
    if (timerDesfazer) {
      clearTimeout(timerDesfazer);
      timerDesfazer = null;
    }
  }

  function focarCelula(linha: number, coluna: number) {
    tableWrapEl?.querySelector<HTMLInputElement>(`[data-cell-input="${linha},${coluna}"]`)?.focus();
  }

  function focarCabecalho(coluna: number) {
    tableWrapEl?.querySelector<HTMLInputElement>(`[data-header-input="${coluna}"]`)?.focus();
  }

  function adicionarLinhaEm(pos: number) {
    if (!dados) return;
    const { patch, novoIndice } = adicionarLinhaTabela(dados, pos);
    sessaoEstudio.atualizarDados(patch);
    tabelaUi.linhaSelecionada = novoIndice;
    menuGrade = null;
    queueMicrotask(() => focarCelula(novoIndice, 0));
  }

  function adicionarLinhaRapida() {
    adicionarLinhaEm(linhas.length);
  }

  function duplicarLinhaIndice(r: number) {
    if (!dados) return;
    const res = duplicarLinhaTabela(dados, r);
    if (!res) return;
    sessaoEstudio.atualizarDados(res.patch);
    tabelaUi.linhaSelecionada = res.novoIndice;
    menuGrade = null;
  }

  function removerLinhaIndice(r: number) {
    if (!dados) return;
    const res = removerLinhaTabela(dados, r);
    if (!res) return;
    registrarDesfazer(`Linha "${linhas[r]?.[0] || `#${r + 1}`}" removida.`);
    sessaoEstudio.atualizarDados(res.patch);
    tabelaUi.linhaSelecionada = res.proximoIndice;
    menuGrade = null;
  }

  function moverLinhaIndice(r: number, delta: -1 | 1) {
    if (!dados) return;
    const res = moverLinhaTabela(dados, r, delta);
    if (!res) return;
    sessaoEstudio.atualizarDados(res.patch);
    tabelaUi.linhaSelecionada = res.novoIndice;
    menuGrade = null;
  }

  function alternarDestaqueLinha(r: number) {
    if (!dados) return;
    sessaoEstudio.atualizarDados(alternarDestaqueTabela(dados, r));
    menuGrade = null;
  }

  function adicionarColunaEm(pos: number) {
    if (!dados) return;
    const { patch, novoIndice } = adicionarColunaTabela(dados, pos);
    sessaoEstudio.atualizarDados(patch);
    tabelaUi.colunaSelecionada = novoIndice;
    menuGrade = null;
    queueMicrotask(() => focarCabecalho(novoIndice));
  }

  function adicionarColunaRapida() {
    adicionarColunaEm(cabecalhos.length);
  }

  function removerColunaIndice(c: number) {
    if (!dados) return;
    const res = removerColunaTabela(dados, c);
    if (!res) return;
    registrarDesfazer(`Coluna "${cabecalhos[c] || `#${c + 1}`}" removida.`);
    sessaoEstudio.atualizarDados(res.patch);
    tabelaUi.colunaSelecionada = res.proximoIndice;
    if (tabelaUi.ordenacao?.coluna === c) tabelaUi.ordenacao = null;
    menuGrade = null;
  }

  function moverColunaIndice(c: number, delta: -1 | 1) {
    if (!dados) return;
    const res = moverColunaTabela(dados, c, delta);
    if (!res) return;
    sessaoEstudio.atualizarDados(res.patch);
    tabelaUi.colunaSelecionada = res.novoIndice;
    menuGrade = null;
  }

  function limparColunaIndice(c: number) {
    if (!dados) return;
    const patch = limparColunaTabela(dados, c);
    if (!patch) return;
    registrarDesfazer(`Valores da coluna "${cabecalhos[c] || `#${c + 1}`}" limpos.`);
    sessaoEstudio.atualizarDados(patch);
    menuGrade = null;
  }

  function abrirMenuGrade(event: MouseEvent, tipo: TipoAlvoGrade, linha: number, coluna: number) {
    event.preventDefault();
    event.stopPropagation();
    tabelaUi.linhaSelecionada = Math.max(0, Math.min(Math.max(0, linhas.length - 1), linha));
    tabelaUi.colunaSelecionada = Math.max(0, Math.min(Math.max(0, cabecalhos.length - 1), coluna));
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const x = event.type === 'contextmenu' ? event.clientX : rect.left;
    const y = event.type === 'contextmenu' ? event.clientY : rect.bottom + 4;
    menuGrade = {
      tipo,
      linha: tabelaUi.linhaSelecionada,
      coluna: tabelaUi.colunaSelecionada,
      x: Math.min(window.innerWidth - 230, Math.max(8, x)),
      y: Math.min(window.innerHeight - 310, Math.max(8, y)),
    };
  }

  function editarCelula(linha: number, coluna: number, valor: string) {
    const novas = clonarLinhas(linhas);
    if (novas[linha]) novas[linha]![coluna] = valor;
    atualizarLinhas(novas);
  }

  function editarCabecalho(coluna: number, valor: string) {
    const novos = [...cabecalhos];
    novos[coluna] = valor;
    atualizarCabecalhos(novos);
  }

  function colarNaCelula(event: ClipboardEvent, linha: number, coluna: number) {
    const texto = event.clipboardData?.getData('text/plain');
    if (!texto || (!texto.includes('\t') && !texto.includes('\n'))) return;
    const matriz = parseTextoTabular(texto);
    if (!matriz.length) return;
    event.preventDefault();

    let maxCols = 0;
    for (const l of matriz) if (l.length > maxCols) maxCols = l.length;
    const largura = Math.max(cabecalhos.length, coluna + maxCols);
    const altura = Math.max(linhas.length, linha + matriz.length);
    const novosCabecalhos = Array.from({ length: largura }, (_, c) => cabecalhos[c] ?? `Col ${c + 1}`);
    const novasLinhas = Array.from({ length: altura }, (_, r) =>
      Array.from({ length: largura }, (_, c) => linhas[r]?.[c] ?? ''),
    );
    for (let dr = 0; dr < matriz.length; dr++) {
      for (let dc = 0; dc < matriz[dr]!.length; dc++) {
        novasLinhas[linha + dr]![coluna + dc] = matriz[dr]![dc]!;
      }
    }
    sessaoEstudio.atualizarDados({ cabecalhos: novosCabecalhos, linhas: novasLinhas });
  }

  function naTeclaCelula(event: KeyboardEvent, linhaVisivelIdx: number, linhaReal: number, coluna: number) {
    if (event.isComposing) return;
    if (
      event.key === 'Tab' &&
      !event.shiftKey &&
      linhaVisivelIdx === visiveis.length - 1 &&
      coluna === cabecalhos.length - 1
    ) {
      event.preventDefault();
      adicionarLinhaRapida();
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      if (coluna + 1 < cabecalhos.length) {
        focarCelula(linhaReal, coluna + 1);
      } else if (linhaVisivelIdx + 1 < visiveis.length) {
        focarCelula(visiveis[linhaVisivelIdx + 1]!.indice, 0);
      } else {
        adicionarLinhaRapida();
      }
    } else if (event.key === 'ArrowDown' && linhaVisivelIdx + 1 < visiveis.length) {
      event.preventDefault();
      focarCelula(visiveis[linhaVisivelIdx + 1]!.indice, coluna);
    } else if (event.key === 'ArrowUp' && linhaVisivelIdx > 0) {
      event.preventDefault();
      focarCelula(visiveis[linhaVisivelIdx - 1]!.indice, coluna);
    }
  }

  function selecionarCelula(linha: number, coluna: number) {
    tabelaUi.linhaSelecionada = linha;
    tabelaUi.colunaSelecionada = coluna;
  }

  function alternarOrdenacaoColuna(col: number) {
    tabelaUi.ordenacao = proximoEstadoOrdenacao(tabelaUi.ordenacao, col);
  }

  /** Grava a prévia de ordenação nas linhas; o menu do cabeçalho não promete o que não persiste. */
  function aplicarOrdenacaoColuna(col: number) {
    if (!dados) return;
    const direcao = tabelaUi.ordenacao?.coluna === col ? tabelaUi.ordenacao.direcao : 1;
    registrarDesfazer(`Coluna "${cabecalhos[col] || `#${col + 1}`}" reordenada.`);
    sessaoEstudio.atualizarDados(aplicarOrdenacaoTabela(dados, col, direcao));
    tabelaUi.ordenacao = null;
    menuGrade = null;
  }
</script>

{#snippet criadorRapido()}
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div
    class="tbl-creator"
    class:is-dropping={arrastandoArquivo}
    onpaste={(e) => {
      const texto = e.clipboardData?.getData('text/plain');
      if (texto && (texto.includes('\t') || texto.includes(',') || texto.includes('\n'))) {
        e.preventDefault();
        importarTextoTabular(texto);
      }
    }}
    ondragover={(e) => {
      e.preventDefault();
      arrastandoArquivo = true;
    }}
    ondragleave={() => (arrastandoArquivo = false)}
    ondrop={aoSoltarArquivo}
  >
    <div class="tbl-creator-grid">
      <div class="tbl-creator-section">
        <div class="tbl-creator-head">
          <strong>Escolher dimensões</strong>
          <span class="tbl-creator-dim">{hoverCols} × {hoverRows}</span>
        </div>
        <div class="tbl-matrix-picker" role="grid" aria-label="Seletor de dimensões da tabela">
          {#each [1, 2, 3, 4, 5, 6] as r (r)}
            <div class="tbl-matrix-row" role="row">
              {#each [1, 2, 3, 4, 5, 6, 7, 8] as c (c)}
                <button
                  type="button"
                  role="gridcell"
                  class="tbl-matrix-cell"
                  class:is-active={c <= hoverCols && r <= hoverRows}
                  aria-label={`Criar tabela com ${c} colunas e ${r} linhas`}
                  onmouseenter={() => {
                    hoverCols = c;
                    hoverRows = r;
                  }}
                  onfocus={() => {
                    hoverCols = c;
                    hoverRows = r;
                  }}
                  onclick={() => criarGradeDimensao(c, r)}
                ></button>
              {/each}
            </div>
          {/each}
        </div>
      </div>

      <SettingsDisclosure title="Modelos prontos" summary={`${MODELOS_RAPIDOS.length} modelos`}>
        <div class="tbl-template-list">
          {#each MODELOS_RAPIDOS as mod (mod.id)}
            <button type="button" class="tbl-template-btn" onclick={() => aplicarModelo(mod)}>
              <strong>{mod.titulo}</strong>
              <small>{mod.descricao}</small>
            </button>
          {/each}
        </div>
      </SettingsDisclosure>
    </div>

    <div class="tbl-creator-drop">
      <span>
        Cole diretamente do Excel/Sheets (<kbd>Ctrl+V</kbd>) ou arraste um arquivo <code>.csv</code> / <code>.tsv</code> para
        cá.
      </span>
      {#if !tabelaVazia}
        <button type="button" class="tbl-creator-cancel" onclick={() => (tabelaUi.mostrarCriador = false)}>
          Voltar à tabela atual
        </button>
      {/if}
    </div>
  </div>
{/snippet}

{#snippet previaTabela()}
  {#if vistaEfetiva === 'heatmap' && calor?.ativo && calor.legenda === true && legendaCalor}
    <div class="tbl-heat-title">
      <span>Escala ({legendaCalor.escala})</span>
      <span>
        {legendaCalor.minFormatado} <i style:background={legendaCalor.gradienteCss}></i>
        {legendaCalor.maxFormatado}
      </span>
    </div>
  {/if}
  <div class="tbl-table-wrap" bind:this={tableWrapEl}>
    <table
      class="tbl-table"
      class:is-zebra={estilo.zebra !== false}
      class:has-borders={estilo.bordas !== false}
      class:align-left={estilo.alinhamento === 'left'}
      class:is-heatmap={calor?.ativo && vistaEfetiva !== 'tabela'}
      class:has-highlights={destaques.size > 0}
    >
      <thead>
        <tr class="tbl-sheet-col-bar">
          <th class="tbl-sheet-corner" scope="col" aria-label="Canto da planilha"></th>
          {#each cabecalhos as celula, j (j)}
            <th
              class="tbl-sheet-col-head"
              class:is-col-selected={tabelaUi.colunaSelecionada === j}
              scope="col"
              oncontextmenu={(e) => abrirMenuGrade(e, 'coluna', tabelaUi.linhaSelecionada, j)}
            >
              <button
                type="button"
                class="tbl-sheet-col-trigger"
                title={`Coluna ${letraColuna(j)} (${celula || `Coluna ${j + 1}`}) — clique para opções`}
                onclick={(e) => abrirMenuGrade(e, 'coluna', tabelaUi.linhaSelecionada, j)}
              >
                <span>
                  {letraColuna(j)}{tabelaUi.ordenacao?.coluna === j
                    ? tabelaUi.ordenacao.direcao === 1
                      ? ' ↑'
                      : ' ↓'
                    : ''}
                </span>
                <svg
                  class="tbl-sheet-caret"
                  viewBox="0 0 16 16"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1.8"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  aria-hidden="true"
                >
                  <path d="m4.5 6.5 3.5 3.5 3.5-3.5" />
                </svg>
              </button>
            </th>
          {/each}
          <th class="tbl-add-col-th" scope="col">
            <button
              type="button"
              class="tbl-quick-add-col"
              title="Adicionar coluna"
              aria-label="Adicionar coluna"
              onclick={adicionarColunaRapida}
            >
              +
            </button>
          </th>
        </tr>
        <tr>
          <th class="tbl-sheet-row-head tbl-sheet-row-head--hdr" scope="col" aria-label="Cabeçalho"></th>
          {#each cabecalhos as celula, j (j)}
            <th
              class:is-col-selected={tabelaUi.colunaSelecionada === j}
              scope="col"
              oncontextmenu={(e) => abrirMenuGrade(e, 'coluna', tabelaUi.linhaSelecionada, j)}
            >
              <div class="tbl-header-editor">
                <input
                  class="tbl-header-input"
                  data-header-input={j}
                  aria-label={`Editar cabeçalho ${j + 1}`}
                  style:text-align={alinhamentoDaColuna(estilo, j)}
                  value={celula}
                  onfocus={() => (tabelaUi.colunaSelecionada = j)}
                  oninput={(event) => editarCabecalho(j, (event.currentTarget as HTMLInputElement).value)}
                />
              </div>
            </th>
          {/each}
          <th class="tbl-add-col-th" scope="col"></th>
        </tr>
      </thead>
      <tbody>
        {#each visiveis as item, vIdx (item.indice)}
          {@const i = item.indice}
          <tr
            class:is-row-selected={tabelaUi.linhaSelecionada === i}
            class:is-highlighted={destaques.has(i)}
            data-row={i}
          >
            <th
              class="tbl-sheet-row-head"
              scope="row"
              oncontextmenu={(e) => abrirMenuGrade(e, 'linha', i, tabelaUi.colunaSelecionada)}
            >
              <button
                type="button"
                class="tbl-sheet-row-trigger"
                title={`Linha ${i + 1} — clique para opções`}
                onclick={(e) => abrirMenuGrade(e, 'linha', i, tabelaUi.colunaSelecionada)}
              >
                <span>{i + 1}</span>
                <svg
                  class="tbl-sheet-caret"
                  viewBox="0 0 16 16"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1.8"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  aria-hidden="true"
                >
                  <path d="m4.5 6.5 3.5 3.5 3.5-3.5" />
                </svg>
              </button>
            </th>
            {#each item.linha as celula, j (j)}
              {@const cellHeat =
                calor?.ativo && vistaEfetiva !== 'tabela'
                  ? estiloCelulaMapaCalor(
                      celula,
                      intervaloDaCelula(intervalosCalor, colunasCalorSet, calor.escala, i, j),
                      calor,
                      numerico,
                      stopsCalor,
                    )
                  : null}
              {@const align = alinhamentoDaColuna(estilo, j)}
              <td
                class:is-col-selected={tabelaUi.colunaSelecionada === j}
                class:is-heat-hidden={Boolean(cellHeat && calor?.ocultarValores)}
                style:background={cellHeat?.background}
                style:color={cellHeat?.color}
                style:text-align={align}
                onclick={() => selecionarCelula(i, j)}
                oncontextmenu={(e) => abrirMenuGrade(e, 'celula', i, j)}
              >
                <input
                  aria-label={`${cabecalhos[j] ?? ''}, ${item.linha[0] ?? ''}`}
                  data-cell-input={`${i},${j}`}
                  style:text-align={align}
                  value={celula}
                  onfocus={() => selecionarCelula(i, j)}
                  oninput={(event) => editarCelula(i, j, (event.currentTarget as HTMLInputElement).value)}
                  onpaste={(event) => colarNaCelula(event, i, j)}
                  onkeydown={(event) => naTeclaCelula(event, vIdx, i, j)}
                />
              </td>
            {/each}
            <td class="tbl-add-col-td"></td>
          </tr>
        {/each}
      </tbody>
      {#if resumoLinha}
        <tfoot>
          <tr class="tbl-summary-studio-row">
            <th class="tbl-sheet-row-head" scope="row">Σ</th>
            {#each resumoLinha as cel, j (j)}
              <td style:text-align={alinhamentoDaColuna(estilo, j)}>{cel}</td>
            {/each}
            <td class="tbl-add-col-td"></td>
          </tr>
        </tfoot>
      {/if}
    </table>
    <button type="button" class="tbl-quick-add-row" onclick={adicionarLinhaRapida}>+ Adicionar linha</button>
  </div>
{/snippet}

{#snippet previaGrafico()}
  {#if resultadoGrafico}
    <div class="tbl-viz-head">
      <strong>{grafico.titulo?.trim() || 'Gráfico'}</strong>
      <span>{resultadoGrafico.series.map((s) => s.nome).join(' · ')}</span>
    </div>
    <div class="tbl-chart">
      <!-- eslint-disable-next-line svelte/no-at-html-tags -- SVG do gráfico gerado por gerarGraficoTabelaSvg com rótulos escapados por esc -->
      {@html resultadoGrafico.svg}
    </div>
    {#if grafico.legenda !== false && grafico.tipo !== 'pizza' && resultadoGrafico.series.length > 0}
      <div class="tbl-legend">
        {#each resultadoGrafico.series as serie (serie.coluna)}
          <span><i style:background={serie.cor}></i>{serie.nome}</span>
        {/each}
      </div>
    {/if}
    {#if grafico.fonte?.trim()}
      <p class="tbl-demo-caption">Fonte: {grafico.fonte}</p>
    {/if}
  {/if}
{/snippet}

<svelte:window
  onclick={() => {
    if (menuGrade) menuGrade = null;
  }}
  onkeydown={(e) => {
    if (e.key === 'Escape' && menuGrade) menuGrade = null;
  }}
/>

{#if dados}
  <div class="tbl-stage">
    <div
      class="tbl-page"
      class:tbl-heatmap-page={vistaEfetiva === 'heatmap' && calor?.ativo}
      style:--heat-color={calor?.cor || accent()}
    >
      {#if tabelaVazia || tabelaUi.mostrarCriador}
        {@render criadorRapido()}
      {:else if vistaEfetiva === 'grafico'}
        {@render previaGrafico()}
      {:else if vistaEfetiva === 'ambos'}
        <div class="tbl-studio-split">
          {@render previaTabela()}
          {@render previaGrafico()}
        </div>
      {:else}
        {@render previaTabela()}
      {/if}
      {#if desfazerAcao}
        <div class="tbl-undo-toast" role="status">
          <span>{desfazerAcao.texto}</span>
          <button type="button" onclick={executarDesfazer}>Desfazer</button>
        </div>
      {/if}
    </div>
  </div>

  {#if menuGrade}
    {@const c = menuGrade.coluna}
    {@const r = menuGrade.linha}
    <div
      class="tbl-grid-menu"
      role="menu"
      tabindex="-1"
      style:left={`${menuGrade.x}px`}
      style:top={`${menuGrade.y}px`}
      onclick={(e) => e.stopPropagation()}
      onkeydown={(e) => {
        if (e.key === 'Escape') menuGrade = null;
      }}
    >
      {#if menuGrade.tipo === 'coluna' || menuGrade.tipo === 'celula'}
        <div class="tbl-grid-menu-label">Coluna {letraColuna(c)}{cabecalhos[c] ? ` · ${cabecalhos[c]}` : ''}</div>
        <button
          type="button"
          role="menuitem"
          onclick={() => {
            alternarOrdenacaoColuna(c);
            menuGrade = null;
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
          <span>Ordenar coluna</span>
        </button>
        <button type="button" role="menuitem" onclick={() => aplicarOrdenacaoColuna(c)}>
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d="M5 12h14" /><path d="m13 6 6 6-6 6" />
          </svg>
          <span>Aplicar esta ordem aos dados</span>
        </button>
        <button type="button" role="menuitem" onclick={() => adicionarColunaEm(c)}>
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d="M12 5v14M5 12h14" />
          </svg>
          <span>Inserir coluna à esquerda</span>
        </button>
        <button type="button" role="menuitem" onclick={() => adicionarColunaEm(c + 1)}>
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d="M12 5v14M5 12h14" />
          </svg>
          <span>Inserir coluna à direita</span>
        </button>
        {#if menuGrade.tipo === 'coluna'}
          <button type="button" role="menuitem" disabled={c <= 0} onclick={() => moverColunaIndice(c, -1)}>
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="1.8"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <path d="m15 18-6-6 6-6" />
            </svg>
            <span>Mover para a esquerda</span>
          </button>
          <button
            type="button"
            role="menuitem"
            disabled={c >= cabecalhos.length - 1}
            onclick={() => moverColunaIndice(c, 1)}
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
              <path d="m9 18 6-6-6-6" />
            </svg>
            <span>Mover para a direita</span>
          </button>
          <button type="button" role="menuitem" onclick={() => limparColunaIndice(c)}>
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="1.8"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <path d="M20 20H7L3 16l9-9 8 8-4 5" />
            </svg>
            <span>Limpar valores da coluna</span>
          </button>
        {/if}
        <button
          type="button"
          role="menuitem"
          class="is-danger"
          disabled={cabecalhos.length <= 1}
          onclick={() => removerColunaIndice(c)}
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
            <path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6" />
          </svg>
          <span>Excluir coluna</span>
        </button>
      {/if}
      {#if menuGrade.tipo === 'celula'}
        <div class="tbl-grid-menu-sep" role="separator"></div>
      {/if}
      {#if menuGrade.tipo === 'linha' || menuGrade.tipo === 'celula'}
        <div class="tbl-grid-menu-label">Linha {r + 1}</div>
        <button type="button" role="menuitem" onclick={() => adicionarLinhaEm(r)}>
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d="M12 5v14M5 12h14" />
          </svg>
          <span>Inserir linha acima</span>
        </button>
        <button type="button" role="menuitem" onclick={() => adicionarLinhaEm(r + 1)}>
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d="M12 5v14M5 12h14" />
          </svg>
          <span>Inserir linha abaixo</span>
        </button>
        <button type="button" role="menuitem" onclick={() => duplicarLinhaIndice(r)}>
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <rect x="9" y="9" width="11" height="11" rx="2" /><path
              d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"
            />
          </svg>
          <span>Duplicar linha</span>
        </button>
        <button type="button" role="menuitem" onclick={() => alternarDestaqueLinha(r)}>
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
          <span>{destaques.has(r) ? 'Remover destaque' : 'Destacar linha'}</span>
        </button>
        {#if menuGrade.tipo === 'linha'}
          <button type="button" role="menuitem" disabled={r <= 0} onclick={() => moverLinhaIndice(r, -1)}>
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="1.8"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <path d="m18 15-6-6-6 6" />
            </svg>
            <span>Subir linha</span>
          </button>
          <button
            type="button"
            role="menuitem"
            disabled={r >= linhas.length - 1}
            onclick={() => moverLinhaIndice(r, 1)}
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
              <path d="m6 9 6 6 6-6" />
            </svg>
            <span>Descer linha</span>
          </button>
        {/if}
        <button
          type="button"
          role="menuitem"
          class="is-danger"
          disabled={linhas.length <= 1}
          onclick={() => removerLinhaIndice(r)}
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
            <path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6" />
          </svg>
          <span>Excluir linha</span>
        </button>
      {/if}
    </div>
  {/if}
{/if}

<style>
  .tbl-add-col-th,
  .tbl-add-col-td {
    width: 34px;
    min-width: 34px;
    padding: 0 !important;
    border-left: 0 !important;
    background: transparent !important;
  }
  .tbl-sheet-col-bar th {
    height: 24px !important;
    padding: 0 !important;
    background: var(--surface-sunken);
    border-bottom: 1px solid var(--line-soft);
  }
  .tbl-sheet-corner {
    width: 34px;
    min-width: 34px;
    background: var(--surface-sunken);
  }
  .tbl-sheet-col-head {
    padding: 0 !important;
  }
  .tbl-sheet-col-trigger {
    width: 100%;
    height: 24px;
    min-height: 24px;
    padding: 0 6px;
    border: 0;
    border-radius: 0;
    background: transparent;
    color: var(--muted);
    font-size: 10.5px;
    font-weight: 700;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 3px;
    cursor: pointer;
  }
  .tbl-sheet-col-trigger:hover,
  .tbl-sheet-col-head.is-col-selected .tbl-sheet-col-trigger {
    background: var(--accent-soft);
    color: var(--accent);
  }
  .tbl-sheet-row-head {
    width: 34px;
    min-width: 34px;
    padding: 0 !important;
    background: var(--surface-sunken);
    color: var(--muted);
    font-size: 10.5px;
    font-weight: 700;
    text-align: center !important;
  }
  .tbl-sheet-row-trigger {
    width: 100%;
    height: 100%;
    min-height: 36px;
    padding: 0 4px;
    border: 0;
    border-radius: 0;
    background: transparent;
    color: var(--muted);
    font-size: 10.5px;
    font-weight: 700;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 2px;
    cursor: pointer;
  }
  .tbl-sheet-row-trigger:hover,
  :global(.tbl-table tbody tr.is-row-selected) .tbl-sheet-row-trigger {
    background: var(--accent-soft);
    color: var(--accent);
  }
  .tbl-sheet-caret {
    width: 11px !important;
    height: 11px !important;
    flex: 0 0 11px !important;
    opacity: 0;
    transition: opacity 0.14s ease;
  }
  .tbl-sheet-col-trigger:hover .tbl-sheet-caret,
  .tbl-sheet-col-trigger:focus-visible .tbl-sheet-caret,
  .tbl-sheet-row-trigger:hover .tbl-sheet-caret,
  .tbl-sheet-row-trigger:focus-visible .tbl-sheet-caret {
    opacity: 0.85;
  }
  .tbl-grid-menu {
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
  .tbl-grid-menu-label {
    padding: 4px 10px 6px;
    font-size: 11px;
    font-weight: 700;
    color: var(--muted);
    text-align: left;
  }
  .tbl-grid-menu button {
    width: 100%;
    min-height: 30px;
    border: 0;
    background: transparent;
    color: var(--ink);
    font: inherit;
    display: flex;
    align-items: center;
    justify-content: flex-start;
    gap: 8px;
    text-align: left;
    padding: 6px 10px;
    border-radius: var(--radius-2xs);
    cursor: pointer;
  }
  .tbl-grid-menu button svg {
    width: 15px !important;
    height: 15px !important;
    flex: 0 0 15px !important;
    opacity: 0.78;
  }
  .tbl-grid-menu button span {
    flex: 1;
    text-align: left;
  }
  .tbl-grid-menu button:hover:not(:disabled) {
    background: var(--accent-soft);
    color: var(--accent);
  }
  .tbl-grid-menu button.is-danger {
    color: var(--danger);
  }
  .tbl-grid-menu button.is-danger:hover:not(:disabled) {
    background: color-mix(in srgb, var(--danger) 10%, transparent);
  }
  .tbl-grid-menu button:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }
  .tbl-grid-menu-sep {
    height: 1px;
    background: var(--line-soft);
    margin: 3px 4px;
  }
  .tbl-undo-toast {
    margin-top: 12px;
    padding: 8px 12px;
    border-radius: var(--radius-xs);
    background: var(--ink);
    color: var(--panel);
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    font-size: 12px;
  }
  .tbl-undo-toast button {
    border: 1px solid color-mix(in srgb, var(--panel) 35%, transparent);
    border-radius: var(--radius-2xs);
    background: transparent;
    color: var(--panel);
    font: inherit;
    font-weight: 700;
    padding: 4px 10px;
    cursor: pointer;
  }
  .tbl-quick-add-col {
    width: 26px;
    height: 26px;
    min-height: 26px;
    margin: 0 auto;
    display: grid;
    place-items: center;
    border: 1px dashed var(--line-mid);
    border-radius: var(--radius-2xs);
    background: transparent;
    color: var(--muted);
    font: 600 14px/1 var(--font-ui);
    cursor: pointer;
  }
  .tbl-quick-add-col:hover {
    border-color: var(--accent);
    color: var(--accent);
    background: var(--accent-soft);
  }
  .tbl-quick-add-row {
    margin-top: 6px;
    width: 100%;
    padding: 7px 10px;
    border: 1px dashed var(--line-mid);
    border-radius: var(--radius-xs);
    background: transparent;
    color: var(--muted);
    font: inherit;
    font-size: 12px;
    font-weight: 600;
    text-align: left;
    justify-content: flex-start;
    cursor: pointer;
  }
  .tbl-quick-add-row:hover {
    border-color: var(--accent);
    color: var(--accent);
    background: var(--accent-soft);
  }
  .tbl-summary-studio-row td {
    font-weight: 700;
    padding: 9px 12px;
    background: var(--surface-sunken);
    border-top: 2px solid var(--line-mid);
  }
  .tbl-studio-split {
    display: flex;
    flex-direction: column;
    gap: 18px;
  }
  .tbl-creator-grid {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    gap: 20px;
    align-items: start;
  }
  .tbl-creator-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 10px;
    font-size: 12px;
    color: var(--ink);
  }
  .tbl-creator-head span {
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }
  .tbl-creator-dim {
    font-weight: 700;
    color: var(--accent) !important;
  }
  .tbl-matrix-picker {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 8px;
    border-radius: var(--radius-xs);
    background: var(--panel);
    border: 1px solid var(--line-soft);
  }
  .tbl-matrix-row {
    display: flex;
    gap: 4px;
  }
  .tbl-template-list {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
  }
  .tbl-template-btn {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 2px;
    padding: 10px 12px;
    border: 1px solid var(--line);
    border-radius: var(--radius-xs);
    background: var(--panel);
    color: var(--ink);
    text-align: left;
    cursor: pointer;
  }
  .tbl-template-btn:hover {
    border-color: var(--accent);
    background: var(--accent-soft);
  }
  .tbl-template-btn strong {
    font-size: 12px;
  }
  .tbl-template-btn small {
    font-size: 11px;
    color: var(--muted);
  }
  .tbl-creator-drop {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding-top: 10px;
    border-top: 1px solid var(--line-soft);
    font-size: 12px;
    color: var(--muted);
  }
  .tbl-creator-cancel {
    border: 1px solid var(--line);
    border-radius: var(--radius-xs);
    background: var(--panel);
    color: var(--ink);
    font: inherit;
    font-size: 11px;
    padding: 5px 10px;
    cursor: pointer;
  }
  @media (max-width: 640px) {
    .tbl-creator-grid {
      grid-template-columns: 1fr;
    }
    .tbl-template-list {
      grid-template-columns: 1fr;
    }
  }
</style>
