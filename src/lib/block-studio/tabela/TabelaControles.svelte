<script lang="ts">
  import {
    INTENSIDADE_CALOR_MAX,
    INTENSIDADE_CALOR_MIN,
    PADROES_TABELA,
    type DadosTabela,
    type EstiloLinhaReferencia,
    type GraficoTabela,
    type LinhaReferenciaGrafico,
    type MapaCalorTabela,
    type PosicaoValoresGrafico,
    type AlinhamentoTabela,
    type OperacaoResumoTabela,
  } from '../../blocos/tabela/modelo';
  import { HEATMAP_PALETTES } from '../../../../vendor/equation-engine/origem/src/lib/math/shared/heatmap-palettes';
  import SettingsSlider from '../../components/SettingsSlider.svelte';
  import SettingsDisclosure from '../SettingsDisclosure.svelte';
  import EquacaoPaletaDropdown from '../equacao/EquacaoPaletaDropdown.svelte';
  import { sessaoEstudio } from '../sessao.svelte';
  import { criarBlocoFiguraDoGrafico, gerarGraficoTabelaSvg } from '../../blocos/tabela/grafico';
  import { idioma } from '../../state/idioma.svelte';
  import {
    clonarLinhas,
    dadosParaCsv,
    dadosParaTsv,
    detectarColunasCategoricas,
    detectarColunasNumericas,
    numerico,
  } from '../../blocos/tabela/dados';
  import {
    adicionarColunaTabela,
    adicionarLinhaTabela,
    alternarDestaqueTabela,
    aplicarOrdenacaoTabela,
    duplicarLinhaTabela,
    moverColunaTabela,
    moverLinhaTabela,
    removerColunaTabela,
    removerLinhaTabela,
    substituirDadosTabular,
    transporDadosTabela,
  } from '../../blocos/tabela/operacoes';
  import { tabelaUi } from './ui.svelte';

  let { ferramenta }: { ferramenta: string } = $props();

  const dados = $derived(
    sessaoEstudio.rascunho?.type === 'tabela' ? (sessaoEstudio.rascunho.data as DadosTabela) : null,
  );
  const cabecalhos = $derived(dados?.cabecalhos ?? []);
  const linhas = $derived(dados?.linhas ?? []);
  const estilo = $derived(dados?.estilo ?? {});
  const calor = $derived<MapaCalorTabela>(
    dados?.mapaCalor ?? {
      ativo: false,
      paleta: PADROES_TABELA.paletaCalor,
      intensidade: PADROES_TABELA.intensidadeCalor,
      escala: PADROES_TABELA.escalaCalor,
    },
  );
  const grafico = $derived<GraficoTabela>(
    dados?.grafico ?? {
      ativo: false,
      visao: PADROES_TABELA.visaoGrafico,
      tipo: PADROES_TABELA.tipoGrafico,
      colunaX: 0,
      legenda: true,
      eixos: true,
    },
  );
  const destaques = $derived(new Set(dados?.destaques ?? []));

  const colunasNumericas = $derived(detectarColunasNumericas(cabecalhos, linhas));
  const colunasCategoricas = $derived(detectarColunasCategoricas(cabecalhos, linhas, colunasNumericas));
  const seriesSelecionadas = $derived(
    grafico.series?.length
      ? grafico.series
      : grafico.serie !== undefined
        ? [grafico.serie]
        : colunasNumericas.slice(0, 1),
  );

  let textoColagem = $state('');
  let avisoAcao = $state('');

  $effect(() => {
    void ferramenta;
    avisoAcao = '';
  });

  function atualizarEstilo(patch: Partial<NonNullable<DadosTabela['estilo']>>) {
    sessaoEstudio.atualizarDados({ estilo: { ...estilo, ...patch } });
  }

  function atualizarCalor(patch: Partial<MapaCalorTabela>) {
    sessaoEstudio.atualizarDados({ mapaCalor: { ...calor, ...patch } });
  }

  function atualizarGrafico(patch: Partial<GraficoTabela>) {
    const proximo = { ...grafico, ...patch };
    if (proximo.series?.length) proximo.serie = proximo.series[0];
    sessaoEstudio.atualizarDados({ grafico: proximo });
  }

  function alternarSeparacaoAntes(indice: number) {
    const atual = grafico.separarAntesDe ?? [];
    const proximo = atual.includes(indice)
      ? atual.filter((i) => i !== indice)
      : [...atual, indice].sort((a, b) => a - b);
    atualizarGrafico({ separarAntesDe: proximo.length ? proximo : undefined });
  }

  function adicionarLinhaReferencia(nova?: Partial<LinhaReferenciaGrafico>) {
    const atual = grafico.linhasReferencia ?? [];
    if (atual.length >= 12) return;
    const item: LinhaReferenciaGrafico = {
      valor: nova?.valor ?? 0,
      rotulo: nova?.rotulo ?? 'Referência',
      cor: nova?.cor ?? '#64748b',
      estilo: nova?.estilo ?? 'tracejada',
      espessura: nova?.espessura ?? 1.8,
      negrito: nova?.negrito ?? false,
    };
    atualizarGrafico({ linhasReferencia: [...atual, item], ativo: true });
  }

  function adicionarLinhaMedia() {
    const col = seriesSelecionadas[0];
    if (col === undefined) return;
    const vals = linhas.map((l) => numerico(l[col])).filter((v) => Number.isFinite(v));
    if (!vals.length) return;
    const media = vals.reduce((a, b) => a + b, 0) / vals.length;
    const variancia = vals.length > 1 ? vals.reduce((acc, v) => acc + (v - media) ** 2, 0) / (vals.length - 1) : 0;
    const dp = Math.sqrt(variancia);
    const casas = grafico.casasDecimais ?? 1;
    const sufixo = grafico.sufixoValor ?? '';
    const fmt = (n: number) =>
      n.toLocaleString(idioma.atual, { minimumFractionDigits: casas, maximumFractionDigits: casas });
    adicionarLinhaReferencia({
      valor: Number(media.toFixed(casas + 1)),
      rotulo: vals.length > 1 ? `Média\n${fmt(media)} ± ${fmt(dp)}${sufixo}` : `Média: ${fmt(media)}${sufixo}`,
      cor: '#d99b00',
      estilo: 'solida',
      espessura: 2.5,
      negrito: true,
    });
  }

  function atualizarLinhaReferencia(idx: number, patch: Partial<LinhaReferenciaGrafico>) {
    const atual = grafico.linhasReferencia ?? [];
    const proximas = atual.map((item, i) => (i === idx ? { ...item, ...patch } : item));
    atualizarGrafico({ linhasReferencia: proximas });
  }

  function removerLinhaReferencia(idx: number) {
    const proximas = (grafico.linhasReferencia ?? []).filter((_, i) => i !== idx);
    atualizarGrafico({ linhasReferencia: proximas.length ? proximas : undefined });
  }

  function editarCelulaSelecionada(valor: string) {
    const novas = clonarLinhas(linhas);
    const r = Math.max(0, Math.min(novas.length - 1, tabelaUi.linhaSelecionada));
    const c = Math.max(0, Math.min(cabecalhos.length - 1, tabelaUi.colunaSelecionada));
    if (novas[r]) {
      novas[r]![c] = valor;
      sessaoEstudio.atualizarDados({ linhas: novas });
    }
  }

  function aplicarColagem() {
    if (!dados) return;
    const patch = substituirDadosTabular(dados, textoColagem);
    if (!patch) return;
    sessaoEstudio.atualizarDados(patch);
    tabelaUi.reiniciar();
    textoColagem = '';
    avisoAcao = 'Dados importados na tabela.';
  }

  function transpor() {
    if (!dados) return;
    sessaoEstudio.atualizarDados(transporDadosTabela(dados));
    tabelaUi.reiniciar();
  }

  function baixarArquivo(nome: string, conteudo: string, tipo: string) {
    const url = URL.createObjectURL(new Blob([conteudo], { type: tipo }));
    const a = document.createElement('a');
    a.href = url;
    a.download = nome;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function copiarTsv() {
    const tsv = dadosParaTsv([cabecalhos, ...linhas]);
    try {
      await navigator.clipboard.writeText(tsv);
      avisoAcao = 'Tabela copiada em TSV.';
    } catch {
      avisoAcao = 'Não foi possível acessar a área de transferência.';
    }
  }

  function adicionarLinha(acima = false) {
    if (!dados) return;
    const { patch, novoIndice } = adicionarLinhaTabela(dados, tabelaUi.linhaSelecionada + (acima ? 0 : 1));
    sessaoEstudio.atualizarDados(patch);
    tabelaUi.linhaSelecionada = novoIndice;
  }

  function duplicarLinha() {
    if (!dados) return;
    const res = duplicarLinhaTabela(dados, tabelaUi.linhaSelecionada);
    if (!res) return;
    sessaoEstudio.atualizarDados(res.patch);
    tabelaUi.linhaSelecionada = res.novoIndice;
  }

  function removerLinha() {
    if (!dados) return;
    const res = removerLinhaTabela(dados, tabelaUi.linhaSelecionada);
    if (!res) return;
    sessaoEstudio.atualizarDados(res.patch);
    tabelaUi.linhaSelecionada = res.proximoIndice;
  }

  function moverLinha(delta: -1 | 1) {
    if (!dados) return;
    const res = moverLinhaTabela(dados, tabelaUi.linhaSelecionada, delta);
    if (!res) return;
    sessaoEstudio.atualizarDados(res.patch);
    tabelaUi.linhaSelecionada = res.novoIndice;
  }

  function adicionarColuna() {
    if (!dados) return;
    const { patch, novoIndice } = adicionarColunaTabela(dados, tabelaUi.colunaSelecionada + 1);
    sessaoEstudio.atualizarDados(patch);
    tabelaUi.colunaSelecionada = novoIndice;
  }

  function removerColuna() {
    if (!dados) return;
    const res = removerColunaTabela(dados, tabelaUi.colunaSelecionada);
    if (!res) return;
    sessaoEstudio.atualizarDados(res.patch);
    tabelaUi.colunaSelecionada = res.proximoIndice;
  }

  function moverColuna(delta: -1 | 1) {
    if (!dados) return;
    const res = moverColunaTabela(dados, tabelaUi.colunaSelecionada, delta);
    if (!res) return;
    sessaoEstudio.atualizarDados(res.patch);
    tabelaUi.colunaSelecionada = res.novoIndice;
  }

  function destacarExtremo(tipo: 'max' | 'min') {
    if (!dados) return;
    const col = colunasNumericas.includes(tabelaUi.colunaSelecionada)
      ? tabelaUi.colunaSelecionada
      : (colunasNumericas[0] ?? -1);
    if (col < 0) {
      avisoAcao = 'Nenhuma coluna numérica disponível para destacar.';
      return;
    }
    let melhorIdx = -1;
    let melhorVal = tipo === 'max' ? -Infinity : Infinity;
    for (let i = 0; i < linhas.length; i++) {
      const n = numerico(linhas[i]?.[col]);
      if (!Number.isFinite(n)) continue;
      if ((tipo === 'max' && n > melhorVal) || (tipo === 'min' && n < melhorVal)) {
        melhorVal = n;
        melhorIdx = i;
      }
    }
    if (melhorIdx >= 0 && !destaques.has(melhorIdx)) {
      sessaoEstudio.atualizarDados(alternarDestaqueTabela(dados, melhorIdx));
    }
  }

  function alternarColunaCalor(col: number) {
    const atuais = calor.colunas?.length ? [...calor.colunas] : [...colunasNumericas];
    const prox = atuais.includes(col) ? atuais.filter((c) => c !== col) : [...atuais, col].sort((a, b) => a - b);
    atualizarCalor({ colunas: prox });
  }

  function alternarSerieGrafico(col: number) {
    const atuais = [...seriesSelecionadas];
    const prox = atuais.includes(col)
      ? atuais.length > 1
        ? atuais.filter((c) => c !== col)
        : atuais
      : [...atuais, col].sort((a, b) => a - b);
    atualizarGrafico({ series: prox, ativo: true });
  }

  function gerarIdUnicoGrafico(): string {
    const baseId = `${sessaoEstudio.rascunho?.id ?? 'tabela'}-grafico`;
    const jaUsados = new Set([
      ...(sessaoEstudio.slide?.blocks.map((b) => b.id) ?? []),
      ...sessaoEstudio.blocosNovos.map((b) => b.id),
    ]);
    let id = baseId;
    let sufixo = 2;
    while (jaUsados.has(id)) id = `${baseId}-${sufixo++}`;
    return id;
  }

  function gerarGraficoDaTabela() {
    if (!dados) return null;
    return gerarGraficoTabelaSvg({
      locale: idioma.atual,
      cabecalhos,
      linhas,
      grafico,
      colunasNumericas,
      destaques: dados.destaques,
      parseNumero: numerico,
    });
  }

  function inserirGraficoComoBloco() {
    const res = gerarGraficoDaTabela();
    if (!res) return;
    if (res.vazio) {
      avisoAcao = res.motivoVazio ?? 'Não há dados numéricos válidos para gerar o gráfico.';
      return;
    }
    const blocoFigura = criarBlocoFiguraDoGrafico({
      id: gerarIdUnicoGrafico(),
      svg: res.svg,
      titulo: grafico.titulo,
      fonte: grafico.fonte,
      altFallback: res.series.map((s) => s.nome).join(', '),
    });
    sessaoEstudio.adicionarBlocoNovo(blocoFigura);
    avisoAcao = 'Gráfico preparado para entrar ao lado da tabela ao clicar em Aplicar.';
  }

  function baixarGraficoSvg() {
    const res = gerarGraficoDaTabela();
    if (!res) return;
    baixarArquivo('grafico-tabela.svg', res.svg, 'image/svg+xml;charset=utf-8');
  }
</script>

{#snippet campoSwitch(titulo: string, ativo: boolean, aoAlternar: () => void, ajuda?: string)}
  <div class="settings-row">
    <div>
      <b>{titulo}</b>
      {#if ajuda}<p>{ajuda}</p>{/if}
    </div>
    <button
      class="settings-switch studio-settings-switch"
      type="button"
      role="switch"
      aria-label={titulo}
      aria-checked={ativo}
      onclick={aoAlternar}
    >
      <span></span>
    </button>
  </div>
{/snippet}

{#if dados}
  <div class="studio-control-stack tbl-controls">
    {#if ferramenta === 'editTable'}
      <div class="studio-control-actions">
        <button
          type="button"
          class:primary={tabelaUi.mostrarCriador}
          aria-pressed={tabelaUi.mostrarCriador}
          onclick={() => (tabelaUi.mostrarCriador = !tabelaUi.mostrarCriador)}
        >
          {tabelaUi.mostrarCriador ? 'Voltar para edição de células' : 'Modelos e dimensões'}
        </button>
      </div>

      <label class="studio-control-field">
        <span>
          Célula ativa ({cabecalhos[tabelaUi.colunaSelecionada] ?? `Col ${tabelaUi.colunaSelecionada + 1}`}, linha {tabelaUi.linhaSelecionada +
            1})
        </span>
        <input
          type="text"
          value={linhas[tabelaUi.linhaSelecionada]?.[tabelaUi.colunaSelecionada] ?? ''}
          oninput={(e) => editarCelulaSelecionada(e.currentTarget.value)}
        />
      </label>

      <SettingsDisclosure title="Colar CSV / TSV (Excel ou Google Sheets)">
        <label class="studio-control-field">
          <textarea rows="4" placeholder="Região&#9;Q1&#9;Q2&#10;Norte&#9;124&#9;180" bind:value={textoColagem}
          ></textarea>
        </label>
        <div class="studio-control-actions">
          <button type="button" class="primary" disabled={!textoColagem.trim()} onclick={aplicarColagem}>
            Substituir dados
          </button>
          <button type="button" onclick={transpor}>Transpor (L ↔ C)</button>
        </div>
      </SettingsDisclosure>

      <div class="studio-control-actions">
        <button type="button" onclick={copiarTsv}>Copiar TSV</button>
        <button
          type="button"
          onclick={() => baixarArquivo('tabela.csv', dadosParaCsv([cabecalhos, ...linhas]), 'text/csv;charset=utf-8')}
        >
          Baixar CSV
        </button>
      </div>
    {:else if ferramenta === 'structure'}
      <label class="studio-control-field">
        <span>Linha ativa</span>
        <select bind:value={tabelaUi.linhaSelecionada}>
          {#each linhas as row, idx (idx)}
            <option value={idx}>{idx + 1}: {row[0] || `Linha ${idx + 1}`}</option>
          {/each}
        </select>
      </label>
      <div class="studio-control-actions">
        <button type="button" onclick={() => adicionarLinha(false)}>+ Linha abaixo</button>
        <button type="button" onclick={duplicarLinha}>Duplicar linha</button>
        <button type="button" disabled={linhas.length <= 1} onclick={removerLinha}>Remover linha</button>
        <button type="button" disabled={tabelaUi.linhaSelecionada <= 0} onclick={() => moverLinha(-1)}>↑ Subir</button>
        <button type="button" disabled={tabelaUi.linhaSelecionada >= linhas.length - 1} onclick={() => moverLinha(1)}>
          ↓ Descer
        </button>
      </div>

      <SettingsDisclosure title="Colunas">
        <label class="studio-control-field">
          <span>Coluna ativa</span>
          <select bind:value={tabelaUi.colunaSelecionada}>
            {#each cabecalhos as cab, idx (idx)}
              <option value={idx}>{idx + 1}: {cab || `Coluna ${idx + 1}`}</option>
            {/each}
          </select>
        </label>
        <div class="studio-control-actions">
          <button type="button" onclick={adicionarColuna}>+ Coluna</button>
          <button type="button" disabled={cabecalhos.length <= 1} onclick={removerColuna}>Remover coluna</button>
          <button type="button" disabled={tabelaUi.colunaSelecionada <= 0} onclick={() => moverColuna(-1)}>
            ← Esquerda
          </button>
          <button
            type="button"
            disabled={tabelaUi.colunaSelecionada >= cabecalhos.length - 1}
            onclick={() => moverColuna(1)}
          >
            → Direita
          </button>
        </div>
      </SettingsDisclosure>
    {:else if ferramenta === 'sort'}
      <label class="studio-control-field">
        <span>Ordenar pela coluna</span>
        <select bind:value={tabelaUi.colunaSelecionada}>
          {#each cabecalhos as cab, idx (idx)}
            <option value={idx}>{cab || `Coluna ${idx + 1}`}</option>
          {/each}
        </select>
      </label>
      <div class="studio-control-actions">
        <button type="button" onclick={() => (tabelaUi.ordenacao = { coluna: tabelaUi.colunaSelecionada, direcao: 1 })}>
          ↑ Prévia crescente
        </button>
        <button
          type="button"
          onclick={() => (tabelaUi.ordenacao = { coluna: tabelaUi.colunaSelecionada, direcao: -1 })}
        >
          ↓ Prévia decrescente
        </button>
        <button type="button" onclick={() => (tabelaUi.ordenacao = null)}>Ordem original</button>
      </div>
      <div class="studio-control-actions">
        <button
          type="button"
          class="primary"
          onclick={() => {
            const dir = tabelaUi.ordenacao?.direcao ?? 1;
            sessaoEstudio.atualizarDados(aplicarOrdenacaoTabela(dados, tabelaUi.colunaSelecionada, dir));
            tabelaUi.ordenacao = null;
            avisoAcao = 'Ordem aplicada aos dados da tabela.';
          }}
        >
          Aplicar ordem nos dados
        </button>
      </div>

      <SettingsDisclosure title="Linha de resumo (rodapé)">
        {@render campoSwitch(
          'Exibir linha de resumo',
          estilo.resumo?.ativo === true,
          () =>
            atualizarEstilo({
              resumo: { ativo: !(estilo.resumo?.ativo === true), operacao: estilo.resumo?.operacao ?? 'soma' },
            }),
          'Calcula totais ou médias das colunas numéricas.',
        )}
        {#if estilo.resumo?.ativo}
          <label class="studio-control-field">
            <span>Operação</span>
            <select
              value={estilo.resumo.operacao}
              onchange={(e) =>
                atualizarEstilo({ resumo: { ativo: true, operacao: e.currentTarget.value as OperacaoResumoTabela } })}
            >
              <option value="soma">Soma</option>
              <option value="media">Média</option>
              <option value="min">Mínimo</option>
              <option value="max">Máximo</option>
            </select>
          </label>
        {/if}
      </SettingsDisclosure>
    {:else if ferramenta === 'filter'}
      <label class="studio-control-field">
        <span>Busca global na prévia</span>
        <input type="search" placeholder="Filtrar texto…" bind:value={tabelaUi.buscaGlobal} />
      </label>
      <SettingsDisclosure title="Filtros por coluna">
        {#each cabecalhos as cab, idx (idx)}
          {@const opcoesCat = colunasCategoricas[idx]}
          <label class="studio-control-field">
            <span>{cab || `Coluna ${idx + 1}`} {colunasNumericas.includes(idx) ? '(ex: >30, 20-40)' : ''}</span>
            {#if opcoesCat}
              <select
                value={tabelaUi.filtrosColuna[idx] ?? ''}
                onchange={(e) => {
                  tabelaUi.filtrosColuna = { ...tabelaUi.filtrosColuna, [idx]: e.currentTarget.value };
                }}
              >
                <option value="">Todas ({opcoesCat.length})</option>
                {#each opcoesCat as opt (opt)}
                  <option value={opt}>{opt}</option>
                {/each}
              </select>
            {:else}
              <input
                type="text"
                placeholder={colunasNumericas.includes(idx) ? '>30, 20-40' : `Filtrar ${cab}`}
                value={tabelaUi.filtrosColuna[idx] ?? ''}
                oninput={(e) => {
                  tabelaUi.filtrosColuna = { ...tabelaUi.filtrosColuna, [idx]: e.currentTarget.value };
                }}
              />
            {/if}
          </label>
        {/each}
      </SettingsDisclosure>
      <div class="studio-control-actions">
        <button type="button" onclick={() => tabelaUi.limparFiltros()}>Limpar filtros</button>
      </div>
    {:else if ferramenta === 'highlight'}
      <label class="studio-control-field">
        <span>Linha</span>
        <select bind:value={tabelaUi.linhaSelecionada}>
          {#each linhas as row, idx (idx)}
            <option value={idx}>{idx + 1}: {row[0] || `Linha ${idx + 1}`}</option>
          {/each}
        </select>
      </label>
      <div class="studio-control-actions">
        <button
          type="button"
          class="primary"
          onclick={() => sessaoEstudio.atualizarDados(alternarDestaqueTabela(dados, tabelaUi.linhaSelecionada))}
        >
          {destaques.has(tabelaUi.linhaSelecionada) ? 'Remover destaque' : 'Destacar linha'}
        </button>
        <button type="button" onclick={() => destacarExtremo('max')}>Destacar maior</button>
        <button type="button" onclick={() => destacarExtremo('min')}>Destacar menor</button>
        <button type="button" onclick={() => sessaoEstudio.atualizarDados({ destaques: [] })}>Limpar destaques</button>
      </div>
    {:else if ferramenta === 'tableStyle'}
      {@render campoSwitch('Linhas alternadas (zebra)', estilo.zebra !== false, () =>
        atualizarEstilo({ zebra: estilo.zebra === false }),
      )}
      {@render campoSwitch('Bordas entre colunas', estilo.bordas !== false, () =>
        atualizarEstilo({ bordas: estilo.bordas === false }),
      )}
      {@render campoSwitch('Densidade compacta', estilo.compacta === true, () =>
        atualizarEstilo({ compacta: !(estilo.compacta === true) }),
      )}
      <label class="studio-control-field">
        <span>Alinhamento geral</span>
        <select
          value={estilo.alinhamento ?? ''}
          onchange={(e) => {
            const val = e.currentTarget.value as AlinhamentoTabela | '';
            const proximo = { ...estilo };
            if (!val) delete proximo.alinhamento;
            else proximo.alinhamento = val;
            sessaoEstudio.atualizarDados({ estilo: proximo });
          }}
        >
          <option value="">Padrão (1ª à esquerda, demais ao centro)</option>
          <option value="left">Todas à esquerda</option>
          <option value="center">Todas ao centro</option>
          <option value="right">Todas à direita</option>
        </select>
      </label>
      <label class="studio-control-field">
        <span>Alinhamento da coluna ativa ({cabecalhos[tabelaUi.colunaSelecionada] ?? ''})</span>
        <select
          value={estilo.alinhamentoColunas?.[tabelaUi.colunaSelecionada] ?? ''}
          onchange={(e) => {
            const val = e.currentTarget.value as AlinhamentoTabela | '';
            const mapa = { ...(estilo.alinhamentoColunas ?? {}) };
            if (!val) delete mapa[tabelaUi.colunaSelecionada];
            else mapa[tabelaUi.colunaSelecionada] = val;
            atualizarEstilo({ alinhamentoColunas: mapa });
          }}
        >
          <option value="">Herdar geral</option>
          <option value="left">Esquerda</option>
          <option value="center">Centro</option>
          <option value="right">Direita</option>
        </select>
      </label>
    {:else if ferramenta === 'heatmap'}
      {@const tabelaOculta = grafico.ativo === true && grafico.visao === 'grafico'}
      {#if tabelaOculta}
        <p class="studio-control-note">
          O mapa de calor atua sobre as células da tabela, mas o bloco está em modo <strong>Somente gráfico</strong>.
        </p>
        <div class="studio-control-actions">
          <button
            type="button"
            class="primary"
            onclick={() => {
              atualizarGrafico({ ativo: true, visao: 'ambos' });
              tabelaUi.modoPrevia = 'ambos';
            }}
          >
            Mostrar tabela + gráfico
          </button>
          <button
            type="button"
            onclick={() => {
              atualizarGrafico({ ativo: false, visao: 'tabela' });
              tabelaUi.modoPrevia = 'tabela';
            }}
          >
            Voltar para somente tabela
          </button>
        </div>
      {:else}
        {@render campoSwitch(
          'Ativar mapa de calor',
          calor.ativo === true,
          () => atualizarCalor({ ativo: !calor.ativo }),
          'Aplica escala de cores nas células numéricas no slide.',
        )}
        <EquacaoPaletaDropdown
          paletas={HEATMAP_PALETTES}
          valor={calor.paleta ?? PADROES_TABELA.paletaCalor}
          rotulo="Paleta de cores"
          onchange={(chave) => atualizarCalor({ paleta: chave, ativo: true })}
        />
        <label class="studio-control-field">
          <span>Escala de comparação</span>
          <select
            value={calor.escala ?? PADROES_TABELA.escalaCalor}
            onchange={(e) => atualizarCalor({ escala: e.currentTarget.value as MapaCalorTabela['escala'] })}
          >
            <option value="coluna">Por coluna</option>
            <option value="global">Global (toda a tabela)</option>
            <option value="linha">Por linha</option>
          </select>
        </label>
        <SettingsSlider
          id="tbl-heat-intensity"
          label="Intensidade da cor"
          min={INTENSIDADE_CALOR_MIN}
          max={INTENSIDADE_CALOR_MAX}
          step={5}
          value={calor.intensidade ?? PADROES_TABELA.intensidadeCalor}
          format={(v) => `${v}%`}
          oninput={(v) => atualizarCalor({ intensidade: v })}
        />
        {#if colunasNumericas.length}
          <SettingsDisclosure title="Colunas participantes">
            <div class="tbl-checks">
              {#each colunasNumericas as col (col)}
                {@const ativa = !calor.colunas?.length || calor.colunas.includes(col)}
                <label class="tbl-check-item">
                  <span>{cabecalhos[col] || `Coluna ${col + 1}`}</span>
                  <input
                    type="checkbox"
                    role="switch"
                    class="studio-switch-input"
                    checked={ativa}
                    onchange={() => alternarColunaCalor(col)}
                  />
                </label>
              {/each}
            </div>
          </SettingsDisclosure>
        {/if}
        {@render campoSwitch('Mostrar legenda da escala', calor.legenda === true, () =>
          atualizarCalor({ legenda: !calor.legenda }),
        )}
        {@render campoSwitch('Ocultar números nas células', calor.ocultarValores === true, () =>
          atualizarCalor({ ocultarValores: !calor.ocultarValores }),
        )}
      {/if}
    {:else if ferramenta === 'chart'}
      {@render campoSwitch(
        'Exibir gráfico no bloco',
        grafico.ativo === true,
        () => {
          const proximoAtivo = !grafico.ativo;
          const proximaVisao = proximoAtivo
            ? grafico.visao && grafico.visao !== 'tabela'
              ? grafico.visao
              : 'ambos'
            : 'tabela';
          atualizarGrafico({ ativo: proximoAtivo, visao: proximaVisao });
          tabelaUi.modoPrevia = proximoAtivo ? proximaVisao : calor.ativo ? 'heatmap' : 'tabela';
        },
        'Mostra o gráfico diretamente neste bloco no slide.',
      )}
      {#if grafico.ativo}
        <label class="studio-control-field">
          <span>Modo de exibição no slide</span>
          <select
            value={grafico.visao ?? 'ambos'}
            onchange={(e) => {
              const visao = e.currentTarget.value as 'tabela' | 'grafico' | 'ambos';
              atualizarGrafico({ visao, ativo: visao !== 'tabela' });
              tabelaUi.modoPrevia = visao === 'tabela' ? (calor.ativo ? 'heatmap' : 'tabela') : visao;
            }}
          >
            <option value="tabela">Somente tabela</option>
            <option value="ambos">Tabela + Gráfico</option>
            <option value="grafico">Somente gráfico</option>
          </select>
        </label>
        {#if grafico.visao === 'ambos'}
          <SettingsSlider
            id="tbl-chart-ratio"
            label="Espaço do gráfico"
            min={30}
            max={70}
            step={5}
            value={grafico.proporcaoPainel ?? PADROES_TABELA.proporcaoPainel}
            format={(v) => `${v}%`}
            oninput={(v) => atualizarGrafico({ proporcaoPainel: v })}
          />
        {/if}
      {/if}
      <label class="studio-control-field">
        <span>Tipo de gráfico</span>
        <select
          value={grafico.tipo}
          onchange={(e) => atualizarGrafico({ tipo: e.currentTarget.value as GraficoTabela['tipo'], ativo: true })}
        >
          <option value="barras">Barras verticais</option>
          <option value="barras-horizontais">Barras horizontais</option>
          <option value="linhas">Linhas</option>
          <option value="dispersao">Dispersão (XY)</option>
          <option value="pizza">Pizza</option>
        </select>
      </label>
      <label class="studio-control-field">
        <span>Coluna base (Eixo X / Rótulos)</span>
        <select
          value={grafico.colunaX ?? 0}
          onchange={(e) => atualizarGrafico({ colunaX: Number(e.currentTarget.value) })}
        >
          {#each cabecalhos as cab, idx (idx)}
            <option value={idx}>{cab || `Coluna ${idx + 1}`}</option>
          {/each}
        </select>
      </label>
      <SettingsDisclosure title="Séries numéricas (Eixo Y)" open={true}>
        <div class="tbl-checks">
          {#each cabecalhos as cab, idx (idx)}
            {#if idx !== (grafico.colunaX ?? 0)}
              <label class="tbl-check-item">
                <span>{cab || `Coluna ${idx + 1}`}</span>
                <input
                  type="checkbox"
                  role="switch"
                  class="studio-switch-input"
                  checked={seriesSelecionadas.includes(idx)}
                  onchange={() => alternarSerieGrafico(idx)}
                />
              </label>
            {/if}
          {/each}
        </div>
      </SettingsDisclosure>
      <SettingsDisclosure title="Aparência e rótulos">
        <EquacaoPaletaDropdown
          paletas={HEATMAP_PALETTES}
          valor={grafico.paleta ?? PADROES_TABELA.paletaGrafico}
          rotulo="Paleta das séries"
          onchange={(chave) => atualizarGrafico({ paleta: chave, cor: undefined })}
        />
        {#if grafico.tipo !== 'pizza'}
          <div class="tbl-color-pair">
            <label class="studio-control-field">
              <span>Cor principal</span>
              <div class="tbl-color-row">
                <input
                  type="color"
                  value={grafico.cor ?? '#124899'}
                  oninput={(e) => atualizarGrafico({ cor: e.currentTarget.value, paleta: undefined })}
                />
                {#if grafico.cor}
                  <button type="button" onclick={() => atualizarGrafico({ cor: undefined })}>Usar paleta</button>
                {/if}
              </div>
            </label>
            <label class="studio-control-field">
              <span>Cor do destaque</span>
              <div class="tbl-color-row">
                <input
                  type="color"
                  value={grafico.corDestaque ?? '#072a4f'}
                  oninput={(e) => atualizarGrafico({ corDestaque: e.currentTarget.value })}
                />
                {#if grafico.corDestaque}
                  <button type="button" onclick={() => atualizarGrafico({ corDestaque: undefined })}>Limpar</button>
                {/if}
              </div>
            </label>
          </div>
        {/if}
        <label class="studio-control-field">
          <span>Título do gráfico</span>
          <input
            type="text"
            placeholder="Opcional"
            value={grafico.titulo ?? ''}
            oninput={(e) => atualizarGrafico({ titulo: e.currentTarget.value })}
          />
        </label>
        <label class="studio-control-field">
          <span>Fonte dos dados</span>
          <input
            type="text"
            placeholder="Opcional"
            value={grafico.fonte ?? ''}
            oninput={(e) => atualizarGrafico({ fonte: e.currentTarget.value })}
          />
        </label>
        {@render campoSwitch('Mostrar valores', grafico.mostrarValores === true, () =>
          atualizarGrafico({ mostrarValores: !grafico.mostrarValores }),
        )}
        {#if grafico.mostrarValores && grafico.tipo === 'barras'}
          <label class="studio-control-field">
            <span>Posição dos valores</span>
            <select
              value={grafico.posicaoValores ?? 'fora'}
              onchange={(e) => atualizarGrafico({ posicaoValores: e.currentTarget.value as PosicaoValoresGrafico })}
            >
              <option value="fora">Acima da barra</option>
              <option value="dentro">Dentro da barra</option>
            </select>
          </label>
        {/if}
        {#if grafico.tipo !== 'pizza'}
          <div class="tbl-color-pair">
            <label class="studio-control-field">
              <span>Sufixo / unidade</span>
              <input
                type="text"
                maxlength="12"
                placeholder="Ex.: %, ms"
                value={grafico.sufixoValor ?? ''}
                oninput={(e) => atualizarGrafico({ sufixoValor: e.currentTarget.value || undefined })}
              />
            </label>
            <label class="studio-control-field">
              <span>Casas decimais</span>
              <select
                value={grafico.casasDecimais === undefined ? '' : String(grafico.casasDecimais)}
                onchange={(e) =>
                  atualizarGrafico({
                    casasDecimais: e.currentTarget.value === '' ? undefined : Number(e.currentTarget.value),
                  })}
              >
                <option value="">Auto</option>
                <option value="0">0</option>
                <option value="1">1</option>
                <option value="2">2</option>
                <option value="3">3</option>
              </select>
            </label>
          </div>
          <div class="tbl-color-pair">
            <label class="studio-control-field">
              <span>Eixo Y mínimo</span>
              <input
                type="number"
                step="any"
                placeholder="Auto"
                value={grafico.eixoYMin ?? ''}
                oninput={(e) => {
                  const v = e.currentTarget.value.trim();
                  atualizarGrafico({ eixoYMin: v === '' ? undefined : Number(v) });
                }}
              />
            </label>
            <label class="studio-control-field">
              <span>Eixo Y máximo</span>
              <input
                type="number"
                step="any"
                placeholder="Auto"
                value={grafico.eixoYMax ?? ''}
                oninput={(e) => {
                  const v = e.currentTarget.value.trim();
                  atualizarGrafico({ eixoYMax: v === '' ? undefined : Number(v) });
                }}
              />
            </label>
          </div>
        {/if}
        {@render campoSwitch('Mostrar legenda', grafico.legenda !== false, () =>
          atualizarGrafico({ legenda: grafico.legenda === false }),
        )}
        {@render campoSwitch('Mostrar grade e eixos', grafico.eixos !== false, () =>
          atualizarGrafico({ eixos: grafico.eixos === false }),
        )}
      </SettingsDisclosure>
      {#if (grafico.tipo === 'barras' || grafico.tipo === 'linhas') && linhas.length > 1}
        <SettingsDisclosure title="Separação visual entre grupos">
          <div class="tbl-checks">
            {#each linhas.slice(1) as linha, relIdx (relIdx + 1)}
              {@const idxReal = relIdx + 1}
              <label class="tbl-check-item">
                <span>Antes de “{linha[grafico.colunaX ?? 0] || `Linha ${idxReal + 1}`}”</span>
                <input
                  type="checkbox"
                  role="switch"
                  class="studio-switch-input"
                  checked={(grafico.separarAntesDe ?? []).includes(idxReal)}
                  onchange={() => alternarSeparacaoAntes(idxReal)}
                />
              </label>
            {/each}
          </div>
        </SettingsDisclosure>
      {/if}
      {#if grafico.tipo !== 'pizza'}
        <SettingsDisclosure title="Linhas de referência e anotações">
          <div class="studio-control-actions">
            <button type="button" onclick={adicionarLinhaMedia}>+ Média (± DP)</button>
            <button type="button" onclick={() => adicionarLinhaReferencia()}>+ Nova linha</button>
          </div>
          {#each grafico.linhasReferencia ?? [] as ref, idx (idx)}
            <div class="tbl-ref-card">
              <div class="tbl-ref-row">
                <input
                  type="number"
                  step="any"
                  aria-label="Valor da linha de referência"
                  value={ref.valor}
                  oninput={(e) => {
                    const n = Number(e.currentTarget.value);
                    if (e.currentTarget.value !== '' && Number.isFinite(n)) atualizarLinhaReferencia(idx, { valor: n });
                  }}
                />
                <select
                  aria-label="Estilo da linha"
                  value={ref.estilo ?? 'solida'}
                  onchange={(e) =>
                    atualizarLinhaReferencia(idx, { estilo: e.currentTarget.value as EstiloLinhaReferencia })}
                >
                  <option value="solida">Sólida</option>
                  <option value="tracejada">Tracejada</option>
                  <option value="pontilhada">Pontilhada</option>
                </select>
                <input
                  type="color"
                  aria-label="Cor da linha"
                  value={ref.cor ?? '#64748b'}
                  oninput={(e) => atualizarLinhaReferencia(idx, { cor: e.currentTarget.value })}
                />
                <button type="button" aria-label="Remover linha" onclick={() => removerLinhaReferencia(idx)}>×</button>
              </div>
              <textarea
                rows="2"
                aria-label="Rótulo da linha de referência"
                placeholder="Rótulo lateral (Enter quebra linha)"
                value={ref.rotulo}
                oninput={(e) => atualizarLinhaReferencia(idx, { rotulo: e.currentTarget.value })}></textarea>
              <label class="tbl-check-item">
                <span>Rótulo em negrito</span>
                <input
                  type="checkbox"
                  role="switch"
                  class="studio-switch-input"
                  checked={ref.negrito === true}
                  onchange={() => atualizarLinhaReferencia(idx, { negrito: !ref.negrito })}
                />
              </label>
            </div>
          {/each}
        </SettingsDisclosure>
      {/if}
      <div class="studio-control-actions">
        <button type="button" class="primary" onclick={inserirGraficoComoBloco}>
          Inserir gráfico como bloco ao lado
        </button>
        <button type="button" onclick={baixarGraficoSvg}>Baixar SVG</button>
      </div>
    {/if}

    {#if avisoAcao}
      <p class="studio-control-note" role="status">{avisoAcao}</p>
    {/if}
  </div>
{/if}

<style>
  .tbl-checks {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .tbl-check-item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    min-height: 30px;
    font-size: 13px;
    color: var(--ink);
    cursor: pointer;
  }
  .tbl-controls textarea {
    width: 100%;
    font:
      12px/1.4 ui-monospace,
      monospace;
    padding: 8px;
    border: 1px solid var(--line);
    border-radius: var(--radius-xs);
    background: var(--panel);
    color: var(--ink);
    resize: vertical;
  }
  .tbl-color-pair {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
  }
  .tbl-color-row {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .tbl-color-row input[type='color'] {
    width: 34px;
    height: 30px;
    padding: 2px;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    background: var(--panel);
    cursor: pointer;
  }
  .tbl-ref-card {
    display: grid;
    gap: 6px;
    margin-top: 8px;
    padding: 8px;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    background: var(--surface-sunken);
  }
  .tbl-ref-row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto 34px 28px;
    gap: 6px;
    align-items: center;
  }
  .tbl-ref-row input[type='color'] {
    width: 34px;
    height: 28px;
    padding: 2px;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    background: var(--panel);
    cursor: pointer;
  }
</style>
