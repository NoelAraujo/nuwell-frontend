<script lang="ts">
  /**
   * Controles do estúdio de lista, no vocabulário do estúdio de título
   * (`.segments`, `.range-heading`, `.field-label`, botões de ícone).
   * Itens se editam como um esboço: Enter cria o próximo, Tab vira subitem,
   * Shift+Tab volta um nível, Alt+↑/↓ move o item com os subitens dele, e colar
   * várias linhas cria um item por linha.
   */
  import { tick } from 'svelte';
  import { sessaoEstudio } from '../sessao.svelte';
  import { t } from '../i18n';
  import type { BlockAppearance, BlockData } from '../../types';
  import {
    linhasDaLista,
    gravarLinhas,
    inserirDepois,
    remover,
    avancar,
    recuar,
    mover,
    definirRotulo,
    definirSolucao,
    colarLinhas,
    podeAvancar,
    podeRecuar,
    podeMover,
    marcadores,
    numeracaoDosSubitens,
    definirNumeracaoDosSubitens,
    type LinhaLista,
  } from './modelo';
  import {
    ESTILOS_NUMERO,
    INICIO_MAXIMO,
    ESPACO_TITULO_MAXIMO,
    SIMBOLO_MARCADOR,
    listaHorizontal,
    motivoSemHorizontal,
    temSolucoes,
    type EstiloNumeroLista,
    type ModoSolucoes,
    type MarcadorLista,
    type MotivoSemHorizontal,
    type SeparadorLista,
    type TamanhoTituloLista,
  } from '../../blocos/lista/opcoes';
  import SettingsDisclosure from '../SettingsDisclosure.svelte';

  let { ferramenta }: { ferramenta: 'items' | 'listTitle' | 'markers' | 'spacing' } = $props();

  const ESPACO_PADRAO = 0.3;
  const ESPACO_TITULO_PADRAO = 0.4;
  const ICONES = {
    up: 'M12 19V5m-6 6 6-6 6 6',
    down: 'M12 5v14m-6-6 6 6 6-6',
    outdent: 'M20 6H10M20 12h-8M20 18H10M7 9l-3 3 3 3',
    indent: 'M20 6H10M20 12h-8M20 18H10M4 9l3 3-3 3',
    term: 'M4 5h7l9 9-6 6-9-9V5ZM8 9h.01',
    solution: 'M4 6h16v12H4zM8 12l2.5 2.5L16 9',
    remove: 'M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12',
    add: 'M12 5v14M5 12h14',
    left: 'M4 5h16M4 10h10M4 15h16M4 20h10',
    center: 'M4 5h16M7 10h10M4 15h16M7 20h10',
    right: 'M4 5h16M10 10h10M4 15h16M10 20h10',
    vertical: 'M5 6h14M5 12h14M5 18h14',
    horizontal: 'M3 8h5v8H3zM9.5 8h5v8h-5zM16 8h5v8h-5z',
  } as const;
  const SIMBOLOS: [MarcadorLista, string][] = [
    ['ponto', 'list.symbolDot'],
    ['traco', 'list.symbolDash'],
    ['seta', 'list.symbolArrow'],
    ['check', 'list.symbolCheck'],
    ['nenhum', 'list.symbolNone'],
  ];
  const TAMANHOS: [TamanhoTituloLista, string][] = [
    ['menor', 'list.titleSmaller'],
    ['igual', 'list.titleSame'],
    ['maior', 'list.titleLarger'],
  ];
  const MODOS_SOLUCAO: [ModoSolucoes, string, string][] = [
    ['cada', 'list.solutionsEach', 'list.solutionsEachHint'],
    ['fim', 'list.solutionsEnd', 'list.solutionsEndHint'],
    ['ocultas', 'list.solutionsHidden', 'list.solutionsHiddenHint'],
  ];
  const SEPARADORES: [SeparadorLista, string, string][] = [
    ['barra', '|', 'list.sepBar'],
    ['ponto', '·', 'list.sepDot'],
    ['espaco', '␣', 'list.sepSpace'],
  ];

  let raiz = $state<HTMLDivElement>();
  let ativo = $state(0);

  const dados = $derived(
    sessaoEstudio.rascunho?.type === 'lista' ? (sessaoEstudio.rascunho.data as BlockData['lista']) : null,
  );
  const aparencia = $derived((sessaoEstudio.rascunho?.aparencia ?? {}) as BlockAppearance);
  const linhas = $derived(dados ? linhasDaLista(dados) : []);
  const simbolos = $derived(dados ? marcadores(linhas, dados) : []);
  const subitens = $derived(numeracaoDosSubitens(linhas));
  const indiceAtivo = $derived(Math.min(ativo, Math.max(0, linhas.length - 1)));
  const espaco = $derived(aparencia.espaco ?? ESPACO_PADRAO);
  const alinhamento = $derived(
    aparencia.alinhamento === 'center' || aparencia.alinhamento === 'right' ? aparencia.alinhamento : 'left',
  );
  const alinhamentoVertical = $derived(
    aparencia.alinhamentoVertical === 'center' || aparencia.alinhamentoVertical === 'bottom'
      ? aparencia.alinhamentoVertical
      : 'top',
  );
  const marcador = $derived<MarcadorLista>(dados?.marcador ?? 'ponto');
  /** Na horizontal só com itens curtos e sem subitens; o motivo aparece quando não cabe. */
  const motivoHorizontal = $derived(dados ? motivoSemHorizontal(dados) : null);
  const horizontal = $derived(Boolean(dados && listaHorizontal(dados)));
  const querHorizontal = $derived(dados?.disposicao === 'horizontal');
  /** À direita só sem marcador (ou lado a lado): com marcador as linhas terminam em lugares diferentes. */
  const direitaPermitida = $derived(Boolean(dados && (horizontal || (!dados.ordenada && marcador === 'nenhum'))));

  function textoMotivo(motivo: MotivoSemHorizontal): string {
    if (motivo.codigo === 'poucos') return t('list.whyFew', { n: motivo.minimo });
    if (motivo.codigo === 'subitens') return t('list.whyNested');
    if (motivo.codigo === 'solucoes') return t('list.whySolutions');
    return t('list.whyLong', { item: motivo.item, tamanho: motivo.tamanho, limite: motivo.limite });
  }

  function gravar(novas: LinhaLista[]) {
    if (!dados) return;
    const { patch, unset } = gravarLinhas(novas, dados.estrutura !== undefined);
    sessaoEstudio.atualizarDados(patch, unset);
  }

  /** Grava um campo opcional; `undefined` (o padrão) apaga a chave em vez de gravar o padrão. */
  function opcao(campo: string, valor: unknown) {
    if (valor === undefined) sessaoEstudio.atualizarDados({}, [campo]);
    else sessaoEstudio.atualizarDados({ [campo]: valor });
  }

  async function focar(indice: number, seletor = 'data-linha', cursor?: number) {
    if (indice < 0) return;
    ativo = indice;
    await tick();
    const campo = raiz?.querySelector<HTMLInputElement>(`[${seletor}="${indice}"]`);
    campo?.focus();
    if (campo && cursor !== undefined) campo.setSelectionRange(cursor, cursor);
  }

  function editarTexto(indice: number, texto: string) {
    gravar(linhas.map((linha, i) => (i === indice ? { ...linha, texto } : linha)));
  }

  function adicionar(depois = linhas.length - 1) {
    const resultado = inserirDepois(linhas, depois);
    gravar(resultado.linhas);
    void focar(resultado.foco);
  }

  function removerLinha(indice: number) {
    const resultado = remover(linhas, indice);
    gravar(resultado.linhas);
    void focar(resultado.foco);
  }

  function nivel(indice: number, sentido: -1 | 1) {
    if (sentido === 1 ? !podeAvancar(linhas, indice) : !podeRecuar(linhas, indice)) return;
    gravar(sentido === 1 ? avancar(linhas, indice) : recuar(linhas, indice));
    void focar(indice);
  }

  function moverLinha(indice: number, sentido: -1 | 1) {
    if (!podeMover(linhas, indice, sentido)) return;
    const resultado = mover(linhas, indice, sentido);
    gravar(resultado.linhas);
    void focar(resultado.foco);
  }

  function alternarTermo(indice: number) {
    const ligado = linhas[indice]?.rotulo !== undefined;
    gravar(definirRotulo(linhas, indice, ligado ? undefined : ''));
    void focar(indice, ligado ? 'data-linha' : 'data-termo');
  }

  function alternarSolucao(indice: number) {
    const ligada = linhas[indice]?.solucao !== undefined;
    gravar(definirSolucao(linhas, indice, ligada ? undefined : ''));
    void focar(indice, ligada ? 'data-linha' : 'data-linha-solucao');
  }

  function colar(event: ClipboardEvent, indice: number) {
    const campo = event.currentTarget as HTMLInputElement;
    const texto = event.clipboardData?.getData('text/plain') ?? '';
    const resultado = colarLinhas(
      linhas,
      indice,
      texto,
      campo.selectionStart ?? campo.value.length,
      campo.selectionEnd ?? campo.value.length,
    );
    if (!resultado) return;
    event.preventDefault();
    gravar(resultado.linhas);
    void focar(resultado.foco, 'data-linha', resultado.cursor);
  }

  function tecla(event: KeyboardEvent, indice: number) {
    const campo = event.currentTarget as HTMLInputElement;
    if (event.key === 'Enter' && !event.isComposing) {
      event.preventDefault();
      adicionar(indice);
    } else if (event.key === 'Tab' && !event.ctrlKey && !event.metaKey && !event.altKey) {
      // Só prende o Tab quando há para onde ir; senão o foco segue o fluxo normal.
      const pode = event.shiftKey ? podeRecuar(linhas, indice) : podeAvancar(linhas, indice);
      if (!pode) return;
      event.preventDefault();
      nivel(indice, event.shiftKey ? -1 : 1);
    } else if (event.altKey && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
      event.preventDefault();
      moverLinha(indice, event.key === 'ArrowUp' ? -1 : 1);
    } else if (
      event.key === 'Backspace' &&
      campo.value === '' &&
      linhas.length > 1 &&
      linhas[indice]?.rotulo === undefined
    ) {
      event.preventDefault();
      removerLinha(indice);
    } else if (event.key === 'ArrowUp' && indice > 0) {
      event.preventDefault();
      void focar(indice - 1);
    } else if (event.key === 'ArrowDown' && indice < linhas.length - 1) {
      event.preventDefault();
      void focar(indice + 1);
    }
  }

  /** Trocar para um marcador visível desfaz o "à direita", que só vale sem marcador. */
  function soltarDireita() {
    if (aparencia.alinhamento === 'right') sessaoEstudio.atualizarAparencia({ alinhamento: undefined });
  }

  function definirOrdenada(ordenada: boolean) {
    opcao('ordenada', ordenada || undefined);
    if (ordenada && !horizontal) soltarDireita();
  }

  function definirDisposicao(valor: 'vertical' | 'horizontal') {
    opcao('disposicao', valor === 'vertical' ? undefined : valor);
    if (valor === 'vertical' && (dados?.ordenada || marcador !== 'nenhum')) soltarDireita();
  }

  function definirMarcador(valor: MarcadorLista) {
    opcao('marcador', valor === 'ponto' ? undefined : valor);
    if (valor !== 'nenhum') soltarDireita();
  }

  function definirInicio(texto: string) {
    const numero = Number.parseInt(texto, 10);
    if (texto.trim() === '' || numero === 1) opcao('inicio', undefined);
    else if (Number.isInteger(numero)) opcao('inicio', Math.max(0, Math.min(INICIO_MAXIMO, numero)));
  }

  function definirEspaco(valor: number) {
    sessaoEstudio.atualizarAparencia({ espaco: Math.abs(valor - ESPACO_PADRAO) < 0.001 ? undefined : valor });
  }

  const formatarEm = (valor: number) =>
    `${valor.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 2 })} em`;
  const rotuloItem = (indice: number) =>
    t('list.itemLabel', { n: String(indice + 1), level: String(linhas[indice]!.nivel + 1) });
</script>

{#snippet icone(caminho: string)}
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.7"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <path d={caminho} />
  </svg>
{/snippet}

{#snippet simboloPontos()}
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.7"
    stroke-linecap="round"
    aria-hidden="true"
  >
    <circle cx="5" cy="7" r="1.4" fill="currentColor" stroke="none" /><circle
      cx="5"
      cy="12"
      r="1.4"
      fill="currentColor"
      stroke="none"
    /><circle cx="5" cy="17" r="1.4" fill="currentColor" stroke="none" /><path d="M9.5 7H20M9.5 12H20M9.5 17H20" />
  </svg>
{/snippet}

{#snippet simboloNumeros()}
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.7"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <path
      d="M4 5.5 5.5 4.5V9.5M4 9.5h3M4 14.2c.4-.6 1-.9 1.6-.8.7.1 1.1.6 1 1.2-.1.9-2.6 2.2-2.6 3.4h2.8M9.5 7H20M9.5 16H20"
    />
  </svg>
{/snippet}

{#snippet escolhaMarcador(rotulo: string, numerada: boolean | null, aoEscolher: (numerada: boolean) => void)}
  <div class="segments lista-segmentos" role="group" aria-label={rotulo}>
    <button type="button" aria-pressed={numerada === false} onclick={() => aoEscolher(false)}>
      {@render simboloPontos()}{t('opt.bullets')}
    </button>
    <button type="button" aria-pressed={numerada === true} onclick={() => aoEscolher(true)}>
      {@render simboloNumeros()}{t('opt.numbers')}
    </button>
  </div>
{/snippet}

<div class="lista-estudio" bind:this={raiz}>
  {#if !dados}
    <p class="muted">{t('studio.error')}</p>
  {:else if ferramenta === 'items'}
    <section class="lista-secao">
      <label class="field-label" for="lista-titulo">{t('list.title')}</label>
      <input
        id="lista-titulo"
        class="lista-campo"
        type="text"
        value={dados.titulo ?? ''}
        placeholder={t('list.titlePlaceholder')}
        oninput={(event) => sessaoEstudio.atualizarDados({ titulo: event.currentTarget.value })}
      />
    </section>

    {#if querHorizontal && motivoHorizontal}
      <p class="lista-aviso" role="status">{t('list.backToVertical')} {textoMotivo(motivoHorizontal)}</p>
    {/if}
    <section class="lista-secao" aria-labelledby="lista-itens-rotulo">
      <div class="lista-cabecalho">
        <span class="field-label" id="lista-itens-rotulo">{t('list.items')}</span>
        <span class="muted">
          {t(linhas.length === 1 ? 'list.countOne' : 'list.count', { n: String(linhas.length) })}
        </span>
      </div>

      {#if linhas.length}
        <div class="lista-barra" role="toolbar" aria-label={t('list.toolbar')} aria-controls="lista-linhas">
          <span class="lista-barra-alvo muted" aria-live="polite">
            {t('list.selected', { n: String(indiceAtivo + 1) })}
          </span>
          <button
            type="button"
            class="icon-button"
            aria-label={t('action.moveUp')}
            title={`${t('action.moveUp')} (Alt+↑)`}
            disabled={!podeMover(linhas, indiceAtivo, -1)}
            onclick={() => moverLinha(indiceAtivo, -1)}
          >
            {@render icone(ICONES.up)}
          </button>
          <button
            type="button"
            class="icon-button"
            aria-label={t('action.moveDown')}
            title={`${t('action.moveDown')} (Alt+↓)`}
            disabled={!podeMover(linhas, indiceAtivo, 1)}
            onclick={() => moverLinha(indiceAtivo, 1)}
          >
            {@render icone(ICONES.down)}
          </button>
          <span class="lista-barra-divisor" aria-hidden="true"></span>
          <button
            type="button"
            class="icon-button"
            aria-label={t('list.outdent')}
            title={`${t('list.outdent')} (Shift+Tab)`}
            disabled={!podeRecuar(linhas, indiceAtivo)}
            onclick={() => nivel(indiceAtivo, -1)}
          >
            {@render icone(ICONES.outdent)}
          </button>
          <button
            type="button"
            class="icon-button"
            aria-label={t('list.indent')}
            title={`${t('list.indent')} (Tab)`}
            disabled={!podeAvancar(linhas, indiceAtivo)}
            onclick={() => nivel(indiceAtivo, 1)}
          >
            {@render icone(ICONES.indent)}
          </button>
          <span class="lista-barra-divisor" aria-hidden="true"></span>
          <button
            type="button"
            class="icon-button"
            aria-label={t('list.term')}
            title={t('list.term')}
            aria-pressed={linhas[indiceAtivo]?.rotulo !== undefined}
            onclick={() => alternarTermo(indiceAtivo)}
          >
            {@render icone(ICONES.term)}
          </button>
          <button
            type="button"
            class="icon-button"
            aria-label={t('list.solution')}
            title={t('list.solution')}
            aria-pressed={linhas[indiceAtivo]?.solucao !== undefined}
            onclick={() => alternarSolucao(indiceAtivo)}
          >
            {@render icone(ICONES.solution)}
          </button>
        </div>

        <ol class="lista-linhas" id="lista-linhas">
          {#each linhas as linha, indice (indice)}
            <li class="lista-linha" class:is-active={indice === indiceAtivo} style:--nivel={linha.nivel}>
              <span class="lista-marcador" aria-hidden="true">{simbolos[indice]}</span>
              <div class="lista-textos">
                {#if linha.rotulo !== undefined}
                  <input
                    type="text"
                    class="lista-campo lista-termo"
                    data-termo={indice}
                    value={linha.rotulo}
                    placeholder={t('list.termPlaceholder')}
                    aria-label={t('list.termLabel', { n: String(indice + 1) })}
                    onfocus={() => (ativo = indice)}
                    oninput={(event) => gravar(definirRotulo(linhas, indice, event.currentTarget.value))}
                  />
                {/if}
                <input
                  type="text"
                  class="lista-campo"
                  data-linha={indice}
                  value={linha.texto}
                  placeholder={linha.nivel ? t('list.subitemPlaceholder') : t('list.itemPlaceholder')}
                  aria-label={rotuloItem(indice)}
                  onfocus={() => (ativo = indice)}
                  oninput={(event) => editarTexto(indice, event.currentTarget.value)}
                  onpaste={(event) => colar(event, indice)}
                  onkeydown={(event) => tecla(event, indice)}
                />
                {#if linha.solucao !== undefined}
                  <input
                    type="text"
                    class="lista-campo lista-solucao"
                    data-linha-solucao={indice}
                    value={linha.solucao}
                    placeholder={t('list.solutionPlaceholder')}
                    aria-label={t('list.solutionLabel', { n: String(indice + 1) })}
                    onfocus={() => (ativo = indice)}
                    oninput={(event) => gravar(definirSolucao(linhas, indice, event.currentTarget.value))}
                    onkeydown={(event) => {
                      if (event.key === 'Backspace' && event.currentTarget.value === '') {
                        event.preventDefault();
                        alternarSolucao(indice);
                      }
                    }}
                  />
                {/if}
              </div>
              <button
                type="button"
                class="icon-button lista-remover"
                aria-label={`${t('action.remove')}: ${rotuloItem(indice)}`}
                title={t('action.remove')}
                onclick={() => removerLinha(indice)}
              >
                {@render icone(ICONES.remove)}
              </button>
            </li>
          {/each}
        </ol>
      {:else}
        <p class="muted lista-vazia">{t('list.empty')}</p>
      {/if}

      <button type="button" class="lista-adicionar" onclick={() => adicionar()}>
        {@render icone(ICONES.add)}{t('list.add')}
      </button>
      <p class="muted lista-dica">{t('list.hint')} {t('list.pasteHint')}</p>
    </section>
    {#if temSolucoes(dados.estrutura)}
      {@const modoSolucoes = dados.solucoes ?? 'cada'}
      <SettingsDisclosure
        title={t('list.solutions')}
        summary={t(MODOS_SOLUCAO.find(([valor]) => valor === modoSolucoes)![1])}
      >
        <section class="lista-secao">
          <span class="field-label">{t('list.solutions')}</span>
          <div class="segments lista-segmentos" role="group" aria-label={t('list.solutions')}>
            {#each MODOS_SOLUCAO as [valor, chave] (valor)}
              <button
                type="button"
                aria-pressed={modoSolucoes === valor}
                onclick={() => opcao('solucoes', valor === 'cada' ? undefined : valor)}
              >
                {t(chave)}
              </button>
            {/each}
          </div>
          <p class="muted">{t(MODOS_SOLUCAO.find(([valor]) => valor === modoSolucoes)![2])}</p>
        </section>
      </SettingsDisclosure>
    {/if}
  {:else if ferramenta === 'listTitle'}
    <section class="lista-secao">
      <label class="field-label" for="lista-titulo-texto">{t('list.titleText')}</label>
      <input
        id="lista-titulo-texto"
        class="lista-campo"
        type="text"
        value={dados.titulo ?? ''}
        placeholder={t('list.titlePlaceholder')}
        oninput={(event) => sessaoEstudio.atualizarDados({ titulo: event.currentTarget.value })}
      />
    </section>
    {#if dados.titulo?.trim()}
      <SettingsDisclosure
        title={t('list.titleSize')}
        summary={`${t(TAMANHOS.find(([valor]) => valor === (dados.tamanhoTitulo ?? 'maior'))![1])} · ${formatarEm(dados.espacoTitulo ?? ESPACO_TITULO_PADRAO)}`}
      >
        <section class="lista-secao">
          <span class="field-label">{t('list.titleSize')}</span>
          <div class="segments lista-segmentos" role="group" aria-label={t('list.titleSize')}>
            {#each TAMANHOS as [valor, chave] (valor)}
              <button
                type="button"
                aria-pressed={(dados.tamanhoTitulo ?? 'maior') === valor}
                onclick={() => opcao('tamanhoTitulo', valor === 'maior' ? undefined : valor)}
              >
                {t(chave)}
              </button>
            {/each}
          </div>
          <p class="muted">{t('list.titleSizeHint')}</p>
        </section>
        <section class="lista-secao">
          <div class="range-heading">
            <label for="lista-espaco-titulo">{t('list.titleGap')}</label>
            <output for="lista-espaco-titulo">{formatarEm(dados.espacoTitulo ?? ESPACO_TITULO_PADRAO)}</output>
          </div>
          <input
            id="lista-espaco-titulo"
            type="range"
            min="0"
            max={ESPACO_TITULO_MAXIMO}
            step="0.05"
            value={dados.espacoTitulo ?? ESPACO_TITULO_PADRAO}
            aria-valuetext={formatarEm(dados.espacoTitulo ?? ESPACO_TITULO_PADRAO)}
            oninput={(event) => opcao('espacoTitulo', Number(event.currentTarget.value))}
          />
          {#if dados.espacoTitulo !== undefined}
            <button type="button" class="quiet lista-padrao" onclick={() => opcao('espacoTitulo', undefined)}>
              {t('list.defaultGap')}
            </button>
          {/if}
        </section>
      </SettingsDisclosure>
    {:else}
      <p class="muted">{t('list.noTitle')}</p>
    {/if}
  {:else if ferramenta === 'markers'}
    <section class="lista-secao">
      <span class="field-label">{t('list.markersMain')}</span>
      {@render escolhaMarcador(t('list.markersMain'), Boolean(dados.ordenada), definirOrdenada)}
    </section>
    <SettingsDisclosure
      title={t('list.markersMain')}
      summary={dados.ordenada ? (dados.estiloNumero ?? '1.') : t(SIMBOLOS.find(([valor]) => valor === marcador)![1])}
    >
      {#if dados.ordenada}
        <section class="lista-secao">
          <span class="field-label">{t('list.numberStyle')}</span>
          <div class="segments lista-segmentos lista-numeros" role="group" aria-label={t('list.numberStyle')}>
            {#each ESTILOS_NUMERO as estilo (estilo)}
              <button
                type="button"
                aria-pressed={(dados.estiloNumero ?? '1.') === estilo}
                onclick={() => opcao('estiloNumero', estilo === '1.' ? undefined : (estilo as EstiloNumeroLista))}
              >
                {estilo}
              </button>
            {/each}
          </div>
        </section>
        <section class="lista-secao">
          <label class="field-label" for="lista-inicio">{t('list.start')}</label>
          <input
            id="lista-inicio"
            class="lista-campo lista-inicio"
            type="number"
            min="0"
            max={INICIO_MAXIMO}
            step="1"
            value={dados.inicio ?? 1}
            oninput={(event) => definirInicio(event.currentTarget.value)}
          />
          <p class="muted">{t('list.startHint')}</p>
        </section>
      {:else if horizontal}
        <p class="muted">{t('list.horizontalNoSymbol')}</p>
      {:else}
        <section class="lista-secao">
          <span class="field-label">{t('list.symbol')}</span>
          <div class="segments lista-segmentos lista-simbolos" role="group" aria-label={t('list.symbol')}>
            {#each SIMBOLOS as [valor, chave] (valor)}
              <button type="button" aria-pressed={marcador === valor} onclick={() => definirMarcador(valor)}>
                <span class="lista-glifo" aria-hidden="true">{SIMBOLO_MARCADOR[valor] || '∅'}</span>{t(chave)}
              </button>
            {/each}
          </div>
        </section>
      {/if}
      {#if horizontal}
        <!-- Lado a lado não há subitens. -->
      {:else if subitens}
        <section class="lista-secao">
          <span class="field-label">{t('list.markersNested')}</span>
          {@render escolhaMarcador(
            t('list.markersNested'),
            subitens === 'misto' ? null : subitens === 'numeros',
            (numerada) => gravar(definirNumeracaoDosSubitens(linhas, numerada)),
          )}
          {#if subitens === 'misto'}<p class="muted">{t('list.markersMixed')}</p>{/if}
        </section>
      {:else}
        <p class="muted">{t('list.markersNoNested')}</p>
      {/if}
    </SettingsDisclosure>
  {:else}
    <section class="lista-secao">
      <span class="field-label">{t('list.direction')}</span>
      <div class="segments lista-segmentos" role="group" aria-label={t('list.direction')}>
        <button type="button" aria-pressed={!querHorizontal} onclick={() => definirDisposicao('vertical')}>
          {@render icone(ICONES.vertical)}{t('list.vertical')}
        </button>
        <button
          type="button"
          aria-pressed={querHorizontal}
          disabled={!querHorizontal && motivoHorizontal !== null}
          title={motivoHorizontal ? textoMotivo(motivoHorizontal) : undefined}
          onclick={() => definirDisposicao('horizontal')}
        >
          {@render icone(ICONES.horizontal)}{t('list.horizontal')}
        </button>
      </div>
      {#if motivoHorizontal}
        <p class={querHorizontal ? 'lista-aviso' : 'muted'} role={querHorizontal ? 'status' : undefined}>
          {querHorizontal ? `${t('list.backToVertical')} ` : ''}{textoMotivo(motivoHorizontal)}
        </p>
      {:else if !querHorizontal}
        <p class="muted">{t('list.horizontalHint')}</p>
      {/if}
    </section>
    <SettingsDisclosure
      title={t('list.spacing')}
      summary={`${formatarEm(espaco)} · ${t(horizontal ? 'list.horizontal' : dados.colunas === 2 ? 'list.twoColumns' : 'list.oneColumn')}`}
    >
      {#if horizontal}
        <section class="lista-secao">
          <span class="field-label">{t('list.separator')}</span>
          <div class="segments lista-segmentos lista-simbolos" role="group" aria-label={t('list.separator')}>
            {#each SEPARADORES as [valor, glifo, chave] (valor)}
              <button
                type="button"
                aria-pressed={(dados.separador ?? 'barra') === valor}
                onclick={() => opcao('separador', valor === 'barra' ? undefined : valor)}
              >
                <span class="lista-glifo" aria-hidden="true">{glifo}</span>{t(chave)}
              </button>
            {/each}
          </div>
        </section>
      {/if}
      <section class="lista-secao">
        <div class="range-heading">
          <label for="lista-espaco">{t('list.spacing')}</label>
          <output for="lista-espaco">{formatarEm(espaco)}</output>
        </div>
        <input
          id="lista-espaco"
          type="range"
          min="0"
          max="1.2"
          step="0.05"
          value={espaco}
          aria-valuetext={formatarEm(espaco)}
          oninput={(event) => definirEspaco(Number(event.currentTarget.value))}
        />
        <div class="lista-limites muted" aria-hidden="true">
          <span>{t('list.spacingTight')}</span><span>{t('list.spacingLoose')}</span>
        </div>
      </section>
      {#if !horizontal}
        <section class="lista-secao">
          <span class="field-label">{t('list.columns')}</span>
          <div class="segments lista-segmentos" role="group" aria-label={t('list.columns')}>
            <button type="button" aria-pressed={dados.colunas !== 2} onclick={() => opcao('colunas', undefined)}>
              {t('list.oneColumn')}
            </button>
            <button type="button" aria-pressed={dados.colunas === 2} onclick={() => opcao('colunas', 2)}>
              {t('list.twoColumns')}
            </button>
          </div>
        </section>
      {/if}
      <section class="lista-secao">
        <span class="field-label">{t('field.alignment')}</span>
        <div class="segments lista-segmentos" role="group" aria-label={t('field.alignment')}>
          <button
            type="button"
            aria-pressed={alinhamento === 'left'}
            onclick={() => sessaoEstudio.atualizarAparencia({ alinhamento: undefined })}
          >
            {@render icone(ICONES.left)}{t('opt.left')}
          </button>
          <button
            type="button"
            aria-pressed={alinhamento === 'center'}
            onclick={() => sessaoEstudio.atualizarAparencia({ alinhamento: 'center' })}
          >
            {@render icone(ICONES.center)}{t('opt.center')}
          </button>
          <button
            type="button"
            aria-pressed={alinhamento === 'right'}
            disabled={!direitaPermitida}
            title={direitaPermitida ? undefined : t('list.rightNeedsNone')}
            onclick={() => sessaoEstudio.atualizarAparencia({ alinhamento: 'right' })}
          >
            {@render icone(ICONES.right)}{t('opt.right')}
          </button>
        </div>
        {#if !direitaPermitida}<p class="muted">{t('list.rightNeedsNone')}</p>{/if}
      </section>
      <section class="lista-secao">
        <span class="field-label">{t('field.verticalAlignment')}</span>
        <div class="segments lista-segmentos" role="group" aria-label={t('field.verticalAlignment')}>
          <button
            type="button"
            aria-pressed={alinhamentoVertical === 'top'}
            onclick={() => sessaoEstudio.atualizarAparencia({ alinhamentoVertical: 'top' })}
          >
            {t('opt.top')}
          </button>
          <button
            type="button"
            aria-pressed={alinhamentoVertical === 'center'}
            onclick={() => sessaoEstudio.atualizarAparencia({ alinhamentoVertical: 'center' })}
          >
            {t('opt.center')}
          </button>
          <button
            type="button"
            aria-pressed={alinhamentoVertical === 'bottom'}
            onclick={() => sessaoEstudio.atualizarAparencia({ alinhamentoVertical: 'bottom' })}
          >
            {t('opt.bottom')}
          </button>
        </div>
      </section>
    </SettingsDisclosure>
  {/if}
</div>

<style>
  .lista-estudio {
    display: grid;
    gap: 20px;
    min-width: 0;
  }
  .lista-secao {
    display: grid;
    gap: 0;
    min-width: 0;
  }
  .lista-secao > :global(.field-label) {
    margin-bottom: 8px;
  }
  .lista-secao > :global(.muted) {
    margin-top: 8px;
  }

  .lista-campo {
    width: 100%;
    box-sizing: border-box;
  }
  .lista-estudio input.lista-inicio {
    width: 96px;
  }

  .lista-cabecalho {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 12px;
    margin-bottom: 8px;
  }
  .lista-cabecalho :global(.field-label) {
    margin: 0;
  }

  /* Barra do item selecionado: as ações ficam fora das linhas para o texto ter a largura toda. */
  .lista-barra {
    display: flex;
    align-items: center;
    gap: 2px;
    padding: 3px 3px 3px 10px;
    border: 1px solid var(--line);
    border-bottom: 0;
    border-radius: 5px 5px 0 0;
    background: var(--surface-subtle, var(--panel));
  }
  .lista-barra-alvo {
    flex: 1;
    min-width: 0;
    font-variant-numeric: tabular-nums;
  }
  .lista-barra :global(button.icon-button) {
    width: 30px;
    height: 30px;
    min-height: 30px;
    padding: 6px;
    border-radius: 4px;
    color: var(--ink);
  }
  .lista-barra :global(button.icon-button:disabled) {
    color: var(--muted);
  }
  .lista-barra :global(button.icon-button[aria-pressed='true']) {
    color: var(--accent);
    background: var(--selected);
  }
  .lista-barra-divisor {
    width: 1px;
    height: 18px;
    margin-inline: 4px;
    background: var(--line);
  }

  .lista-linhas {
    display: grid;
    margin: 0;
    padding: 4px;
    list-style: none;
    border: 1px solid var(--line);
    border-radius: 0 0 5px 5px;
    background: var(--panel);
  }
  .lista-linha {
    display: grid;
    grid-template-columns: 22px minmax(0, 1fr) 30px;
    align-items: center;
    gap: 4px;
    padding: 2px 2px 2px calc(4px + var(--nivel, 0) * 20px);
    border-radius: 4px;
  }
  .lista-linha.is-active {
    background: var(--selected);
  }
  .lista-marcador {
    justify-self: center;
    max-width: 22px;
    overflow: hidden;
    color: var(--muted);
    font-size: 13px;
    line-height: 1;
    font-variant-numeric: tabular-nums;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .lista-linha.is-active .lista-marcador {
    color: var(--accent);
  }
  .lista-textos {
    display: flex;
    gap: 4px;
    min-width: 0;
  }
  /* `.lista-estudio … [data-linha]` vence a regra de campo do estúdio de título (padding 9px). */
  .lista-estudio .lista-linha input.lista-campo:is([data-linha], [data-termo]) {
    min-width: 0;
    min-height: 32px;
    padding: 6px 8px;
    border-color: transparent;
    background: transparent;
  }
  .lista-estudio .lista-linha input.lista-campo:is([data-linha], [data-termo]):hover {
    border-color: var(--line);
  }
  .lista-estudio .lista-linha input.lista-campo:is([data-linha], [data-termo]):focus {
    border-color: var(--accent);
    background: var(--panel);
    outline: none;
  }
  .lista-estudio .lista-linha input.lista-termo[data-termo] {
    flex: 0 0 34%;
    font-weight: 700;
    border-color: var(--line);
  }
  /* A solução fica ao lado do enunciado, como no slide, com a borda da caixa. */
  .lista-estudio .lista-linha input.lista-solucao[data-linha-solucao] {
    flex: 0 0 34%;
    min-width: 0;
    min-height: 32px;
    padding: 6px 8px;
    border: 1.5px solid var(--accent);
    background: var(--panel);
  }
  .lista-estudio .lista-linha input.lista-solucao[data-linha-solucao]:focus {
    outline: 2px solid var(--selected);
    outline-offset: 0;
  }
  .lista-linha :global(button.lista-remover) {
    width: 30px;
    height: 30px;
    min-height: 30px;
    padding: 6px;
    color: var(--muted);
    opacity: 0;
  }
  .lista-linha:is(:hover, :focus-within, .is-active) :global(button.lista-remover) {
    opacity: 1;
  }
  .lista-linha :global(button.lista-remover:hover) {
    color: var(--danger, #b42318);
  }
  .lista-linha :global(button.lista-remover svg) {
    width: 16px;
    height: 16px;
    flex-basis: 16px;
  }

  .lista-vazia {
    padding: 14px;
    border: 1px dashed var(--line);
    border-radius: 5px;
    text-align: center;
  }
  .lista-adicionar {
    justify-self: start;
    margin-top: 10px;
    padding-inline: 10px 14px;
    font-size: 12px;
    font-weight: 700;
    color: var(--accent);
  }
  .lista-adicionar :global(svg) {
    width: 16px;
    height: 16px;
    flex-basis: 16px;
  }
  .lista-dica {
    line-height: 1.5;
  }
  .lista-padrao {
    justify-self: start;
    margin-top: 6px;
    min-height: 0;
    font-size: 12px;
  }

  .lista-segmentos :global(button) {
    gap: 7px;
  }
  .lista-segmentos :global(svg) {
    width: 16px;
    height: 16px;
    flex-basis: 16px;
  }
  .lista-numeros :global(button) {
    padding-inline: 4px;
    font-variant-numeric: tabular-nums;
  }
  /* Cinco símbolos não cabem lado a lado com rótulo: o glifo fica em cima. */
  .lista-simbolos :global(button) {
    flex-direction: column;
    gap: 2px;
    padding-inline: 2px;
    font-size: 11px;
  }
  .lista-glifo {
    font-size: 16px;
    line-height: 1;
  }
  .lista-aviso {
    margin: 0;
    padding: 8px 10px;
    border-radius: 5px;
    background: var(--warning-soft, var(--selected));
    color: var(--ink);
    font-size: 12px;
    line-height: 1.5;
  }
  .lista-secao > .lista-aviso {
    margin-top: 8px;
  }
  .lista-limites {
    display: flex;
    justify-content: space-between;
    margin-top: 2px;
    font-size: 11px;
  }

  @media (hover: none) {
    .lista-linha :global(button.lista-remover) {
      opacity: 1;
    }
  }
</style>
