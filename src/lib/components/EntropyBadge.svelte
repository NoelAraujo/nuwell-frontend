<script lang="ts">
  import { untrack } from 'svelte';
  import { proporRedistribuicao, tabelaComTexto, type PropostaTabela } from './redistribuirTabela';
  import {
    acumularVocabularioAnterior,
    avaliarEntropiaSlide,
    LIMIARES_POR_ARQUETIPO,
    type MetricasImagemEntropia,
    type ResultadoEntropiaSlide,
    type ResultadoOtimizacaoDeck,
  } from '../deck/entropia/index';
  import { analisarImagemUrl } from '../deck/entropia/analisarImagemDom';
  import { clonarJson } from '../deck/clonarJson';
  import { estadoVisualTabela } from '../deck/entropia/estadoVisualLocal.svelte';
  import { editor } from '../state/editor.svelte';
  import { idioma } from '../state/idioma.svelte';
  import { contentScale } from '../zoom/contentScale.svelte';
  import type { BlockId, Slide } from '../types';
  import EntropyPopover from './EntropyPopover.svelte';
  import {
    descreverMotivoCurto,
    lerEscalaPopover,
    normalizarEscalaPopover,
    rastrearProfundo,
    resolverUrlImagem,
    rotuloDoNivel,
    salvarEscalaPopover,
  } from './entropyBadgeHelpers';
  import './entropy-badge.css';

  const INTERVALO_ANALISE_IMAGEM_MS = 800;
  const DEBOUNCE_AVALIACAO_MS = 120;
  /** Espera a animação de entrada do slide (~150 ms) antes de recalcular o S-Score. */
  const DEBOUNCE_TROCA_SLIDE_MS = 180;

  interface Props {
    slide: Slide;
    projeto?: string;
    somenteLeitura?: boolean;
    inline?: boolean;
    larguraPalco?: number;
    onredistribuir?: (linhas: number[]) => void;
    ondividir?: () => void;
    onquebrarblocos?: (blockId?: BlockId) => void;
    onotimizardeck?: () => ResultadoOtimizacaoDeck | null;
    onativarfragmentacao?: () => void;
    onativarrolagem?: () => void;
    onconvertertabela?: (blockId: BlockId) => void;
    oncorrigircontraste?: (blockId: BlockId) => void;
    onreequilibrargrade?: () => void;
    onabrirnotas?: () => void;
    oninserirbloco?: () => void;
    onhoverbloco?: (blockId: BlockId | null) => void;
  }

  let {
    slide,
    projeto = '',
    somenteLeitura = false,
    inline = false,
    larguraPalco = 0,
    onredistribuir,
    ondividir,
    onquebrarblocos,
    onotimizardeck,
    onativarfragmentacao,
    onativarrolagem,
    onconvertertabela,
    oncorrigircontraste,
    onreequilibrargrade,
    onabrirnotas,
    oninserirbloco,
    onhoverbloco,
  }: Props = $props();

  let aberto = $state(false);
  let escalaPopover = $state(lerEscalaPopover());
  let ultimoResumoOtimizacao = $state<ResultadoOtimizacaoDeck['resumo'] | null>(null);
  let anchorEl: HTMLDivElement | undefined = $state();
  let metricasImagem = $state<Map<BlockId, MetricasImagemEntropia>>(new Map());
  let timerFlash: ReturnType<typeof setTimeout> | undefined;

  function ajustarEscalaPopover(delta: number) {
    const proxima = normalizarEscalaPopover(escalaPopover + delta);
    escalaPopover = proxima;
    salvarEscalaPopover(proxima);
  }

  const pt = $derived(idioma.atual === 'pt-BR');

  // Analisa imagens reais do slide em <canvas> reduzido (com cache LRU),
  // acompanhando inclusive imagens editadas no estúdio (`edicaoFigura.pixels`)
  $effect(() => {
    const figuras = slide.blocks
      .filter(
        (b): b is Extract<Slide['blocks'][number], { type: 'figura' }> =>
          b.type === 'figura' &&
          (Boolean(b.data.edicaoFigura?.pixels) || (Boolean(b.data.imagem) && !b.data.tikz && !b.data.figuraModelo)),
      )
      .map((fig) => ({
        id: fig.id,
        url: resolverUrlImagem(fig.data.edicaoFigura?.pixels || fig.data.imagem, projeto),
      }));
    if (figuras.length === 0) {
      if (metricasImagem.size > 0) metricasImagem = new Map();
      return;
    }
    let cancelado = false;
    // Durante navegação rápida, o próximo slide cancela a amostragem antes
    // de abrir outra série de decodificações.
    const analisar = async () => {
      const resultados = await Promise.all(
        figuras.map(async ({ id, url }) => {
          if (!url) return null;
          const metricas = await analisarImagemUrl(url);
          return metricas ? ([id, metricas] as const) : null;
        }),
      );
      if (cancelado) return;
      // eslint-disable-next-line svelte/prefer-svelte-reactivity -- devolvido ao $state depois de preenchido
      const mapa = new Map<BlockId, MetricasImagemEntropia>();
      for (const item of resultados) {
        if (item) mapa.set(item[0], item[1]);
      }
      metricasImagem = mapa;
    };
    const timer = setTimeout(analisar, INTERVALO_ANALISE_IMAGEM_MS);
    return () => {
      cancelado = true;
      clearTimeout(timer);
    };
  });

  // Fecha ao clicar fora ou apertar Escape
  $effect(() => {
    if (!aberto) return;
    const onPointerDown = (e: PointerEvent) => {
      if (anchorEl && !anchorEl.contains(e.target as Node | null)) aberto = false;
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') aberto = false;
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  });

  $effect(() => () => {
    clearTimeout(timerFlash);
    clearTimeout(timerAvaliacao);
    onhoverbloco?.(null);
  });

  $effect(() => {
    void slide.id;
    aberto = false;
    metricasImagem = new Map();
    onhoverbloco?.(null);
  });

  // Aplica overrides visuais locais (ex.: tabela alternada para gráfico no palco)
  const slideEfetivo = $derived.by((): Slide => {
    let alterou = false;
    const blocos = slide.blocks.map((bloco) => {
      if (bloco.type !== 'tabela') return bloco;
      const ovr = estadoVisualTabela.obter(slide.id, bloco.id);
      if (!ovr) return bloco;
      alterou = true;
      return {
        ...bloco,
        data: {
          ...bloco.data,
          ...(ovr.visao !== undefined
            ? {
                grafico: {
                  tipo: bloco.data.grafico?.tipo ?? 'barras',
                  ...bloco.data.grafico,
                  ativo: ovr.visao !== 'tabela',
                  visao: ovr.visao,
                },
              }
            : {}),
          ...(ovr.calor !== undefined ? { mapaCalor: { ...bloco.data.mapaCalor, ativo: ovr.calor } } : {}),
        },
      };
    });
    return alterou ? { ...slide, blocks: blocos } : slide;
  });

  function vocabularioAnteriorDoSlide(idSlide: number): ReadonlyMap<string, number> | undefined {
    const lista = editor.slides;
    const idx = lista.findIndex((s) => s.id === idSlide);
    if (idx <= 0) return undefined;
    return acumularVocabularioAnterior(lista, idx);
  }

  let resultado = $state<ResultadoEntropiaSlide>(
    untrack(() =>
      avaliarEntropiaSlide(slide, {
        idioma: idioma.atual,
        escalaConteudo: contentScale.value,
        somenteLeitura,
        vocabularioAnterior: vocabularioAnteriorDoSlide(slide.id),
      }),
    ),
  );
  let slideAvaliado = $state(untrack(() => slide.id));
  let timerAvaliacao: ReturnType<typeof setTimeout> | undefined;

  function avaliarAgora() {
    clearTimeout(timerAvaliacao);
    timerAvaliacao = undefined;
    untrack(() => {
      const atual = slideEfetivo;
      resultado = avaliarEntropiaSlide(atual, {
        idioma: idioma.atual,
        metricasImagem,
        escalaConteudo: contentScale.value,
        somenteLeitura,
        vocabularioAnterior: vocabularioAnteriorDoSlide(atual.id),
      });
      slideAvaliado = atual.id;
    });
  }

  function agendarAvaliacao() {
    clearTimeout(timerAvaliacao);
    const trocouSlide = untrack(() => slideEfetivo.id !== slideAvaliado);
    timerAvaliacao = setTimeout(avaliarAgora, trocouSlide ? DEBOUNCE_TROCA_SLIDE_MS : DEBOUNCE_AVALIACAO_MS);
  }

  // Rastreia o conteúdo em separado para que o zoom não percorra todos os blocos.
  $effect(() => {
    const s = slideEfetivo;
    rastrearProfundo([s.id, s.blocks, s.grid, s.autoFragment, s.contentScale, s.notes]);
    agendarAvaliacao();
  });
  $effect(() => {
    void idioma.atual;
    void metricasImagem;
    void contentScale.value;
    void somenteLeitura;
    agendarAvaliacao();
  });

  let proposta = $state.raw<PropostaTabela | null>(null);
  $effect(() => {
    proposta = null;
    if (
      !aberto ||
      somenteLeitura ||
      !onredistribuir ||
      !larguraPalco ||
      contentScale.alturaAcompanha ||
      !resultado.sugestoes.some((s) => s.codigo === 'dividir-slide') ||
      slideEfetivo !== slide ||
      !tabelaComTexto(slide)
    )
      return;
    const copia = clonarJson(slide);
    const largura = larguraPalco;
    const labels = editor.showSlideLabels;
    // O encaixe também depende destas preferências globais.
    void editor.espacoBlocos;
    void editor.margemSlide;
    void editor.raioBlocos;
    const opcoes = {
      idioma: idioma.atual,
      escalaConteudo: contentScale.value,
      vocabularioAnterior: vocabularioAnteriorDoSlide(slide.id),
    };
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void proporRedistribuicao(copia, largura, labels, opcoes, controller.signal)
        .then((p) => {
          if (!controller.signal.aborted) proposta = p;
        })
        .catch((erro) => {
          if (!controller.signal.aborted) console.warn('Falha ao simular a grade da tabela', erro);
        });
    }, DEBOUNCE_AVALIACAO_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  });

  const limiares = $derived(LIMIARES_POR_ARQUETIPO[resultado.arquetipo]);
  const preenchimentoTermometroPct = $derived(Math.max(6, Math.min(100, resultado.score)));
  const principalBlocoAlvo = $derived(resultado.contribuintes.find((c) => Boolean(c.blockId))?.blockId ?? null);
  // Orçamento estático planejado por slide (não varia com o tempo corrido do cronômetro)
  const orcamentoSlideSeg = $derived(
    editor.timerEnabled && editor.timerSeconds > 0 && editor.slides.length > 0
      ? Math.max(1, Math.round(editor.timerSeconds / editor.slides.length))
      : null,
  );
  const alertaOrcamentoTempo = $derived(
    orcamentoSlideSeg !== null &&
      resultado.tempoVarreduraSeg !== undefined &&
      resultado.tempoVarreduraSeg >= orcamentoSlideSeg * 0.5,
  );
  const rotuloNivel = $derived(rotuloDoNivel(resultado.nivel, pt));
  const motivoCurto = $derived(descreverMotivoCurto(resultado, pt));

  function destacarNoHover(blockId: BlockId | null) {
    onhoverbloco?.(blockId || null);
  }

  function destacarBloco(blockId: BlockId) {
    if (!blockId) return;
    editor.flash = { slide: slide.id, block: blockId };
    clearTimeout(timerFlash);
    timerFlash = setTimeout(() => {
      if (editor.flash?.slide === slide.id && editor.flash.block === blockId) {
        editor.flash = null;
      }
    }, 1800);
  }

  function otimizarDeck() {
    if (!onotimizardeck) return;
    const res = onotimizardeck();
    ultimoResumoOtimizacao = res?.resumo ?? null;
  }
</script>

<div
  class="entropy-wrap"
  class:is-inline={inline}
  bind:this={anchorEl}
  style:visibility={slideAvaliado === slide.id ? undefined : 'hidden'}
>
  <button
    type="button"
    class="entropy-pill"
    aria-label={inline ? (pt ? 'Densidade do slide' : 'Slide density') + ' · ' + motivoCurto : undefined}
    class:is-inline={inline}
    data-nivel={resultado.nivel}
    aria-expanded={aberto}
    aria-haspopup="dialog"
    title={pt
      ? `Densidade do slide: ${motivoCurto} (H ${resultado.score}, limite saudável < ${limiares.atencao}) — clique para ver detalhes`
      : `Slide density: ${motivoCurto} (H ${resultado.score}, healthy limit < ${limiares.atencao}) — click for details`}
    onmouseenter={() => {
      if (resultado.nivel !== 'ok' && principalBlocoAlvo) destacarNoHover(principalBlocoAlvo);
    }}
    onmouseleave={() => destacarNoHover(null)}
    onfocus={() => {
      if (resultado.nivel !== 'ok' && principalBlocoAlvo) destacarNoHover(principalBlocoAlvo);
    }}
    onblur={() => destacarNoHover(null)}
    onclick={() => {
      aberto = !aberto;
    }}
  >
    {#if inline}
      <svg class="entropy-ring" viewBox="0 0 18 18" aria-hidden="true">
        <circle class="entropy-ring-bg" cx="9" cy="9" r="7" />
        <circle
          class="entropy-ring-fg"
          data-nivel={resultado.nivel}
          cx="9"
          cy="9"
          r="7"
          stroke-dasharray="43.98"
          stroke-dashoffset={43.98 - (43.98 * Math.min(100, Math.max(0, preenchimentoTermometroPct))) / 100}
        />
      </svg>
    {:else}
      <span class="entropy-thermo" aria-hidden="true">
        <span
          class="entropy-thermo-fill"
          data-nivel={resultado.nivel}
          style:transform={`scaleX(${preenchimentoTermometroPct / 100})`}
        ></span>
        <span class="entropy-thermo-limit" style:left={`${limiares.atencao}%`}></span>
      </span>
      <span class="entropy-value" data-nivel={resultado.nivel}>
        <strong>{resultado.score}</strong><span class="entropy-value-limit">/{limiares.atencao}</span>
      </span>
    {/if}
    <span class="entropy-reason" data-nivel={resultado.nivel}>{motivoCurto}</span>
  </button>

  {#if aberto}
    <EntropyPopover
      {slide}
      {resultado}
      {limiares}
      {rotuloNivel}
      {escalaPopover}
      {proposta}
      {orcamentoSlideSeg}
      {alertaOrcamentoTempo}
      {somenteLeitura}
      {ultimoResumoOtimizacao}
      onajustarescala={ajustarEscalaPopover}
      onfechar={() => {
        aberto = false;
      }}
      ondestacarbloco={destacarBloco}
      onhoverbloco={destacarNoHover}
      {onredistribuir}
      {ondividir}
      {onquebrarblocos}
      onotimizardeck={onotimizardeck ? otimizarDeck : undefined}
      {onativarfragmentacao}
      {onativarrolagem}
      {onconvertertabela}
      {oncorrigircontraste}
      {onreequilibrargrade}
      {onabrirnotas}
      {oninserirbloco}
    />
  {/if}
</div>
