<script lang="ts">
  import { proporRedistribuicao, tabelaComTexto, type PropostaTabela } from './redistribuirTabela';
  import { untrack } from 'svelte';
  import {
    acumularVocabularioAnterior,
    avaliarEntropiaSlide,
    LIMIARES_POR_ARQUETIPO,
    type ContribuicaoBloco,
    type MetricasImagemEntropia,
    type NivelAlertaEntropia,
    type ResultadoEntropiaSlide,
    type ResultadoOtimizacaoDeck,
  } from '../deck/entropia/index';
  import { analisarImagemUrl } from '../deck/entropia/analisarImagemDom';
  import { clonarJson } from '../deck/clonarJson';
  import { blocoPodeSerDividido } from '../deck/dividirBloco';
  import { estadoVisualTabela } from '../deck/entropia/estadoVisualLocal.svelte';
  import { editor } from '../state/editor.svelte';
  import { idioma } from '../state/idioma.svelte';
  import { armazenamentoLocal } from '../windows/armazenamento';
  import { contentScale } from '../zoom/contentScale.svelte';
  import type { BlockId, Slide } from '../types';

  const CHAVE_ESCALA_POPOVER = 'nuwell-novo-frontend:entropy-popover-scale';
  const ESCALA_MIN = 0.9;
  const ESCALA_MAX = 1.6;
  const ESCALA_PASSO = 0.1;
  const INTERVALO_ANALISE_IMAGEM_MS = 800;
  const DEBOUNCE_AVALIACAO_MS = 120;
  /** Espera a animação de entrada do slide (~150 ms) antes de recalcular o S-Score. */
  const DEBOUNCE_TROCA_SLIDE_MS = 180;

  /** Lê recursivamente as propriedades reativas sem serializar nem clonar o slide. */
  function rastrearProfundo(valor: unknown): void {
    if (!valor || typeof valor !== 'object') return;
    if (Array.isArray(valor)) {
      for (let i = 0; i < valor.length; i++) rastrearProfundo(valor[i]);
      return;
    }
    for (const chave in valor as Record<string, unknown>) {
      rastrearProfundo((valor as Record<string, unknown>)[chave]);
    }
  }

  function normalizarEscalaPopover(valor: number): number {
    if (!Number.isFinite(valor)) return 1;
    const arredondado = Math.round(valor * 10) / 10;
    return Math.max(ESCALA_MIN, Math.min(ESCALA_MAX, arredondado));
  }

  function lerEscalaPopover(): number {
    try {
      const bruto = armazenamentoLocal().ler(CHAVE_ESCALA_POPOVER);
      return normalizarEscalaPopover(bruto ? Number(bruto) : 1);
    } catch {
      return 1;
    }
  }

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
    try {
      armazenamentoLocal().gravar(CHAVE_ESCALA_POPOVER, String(proxima));
    } catch {
      // ignora armazenamento indisponível
    }
  }

  const pt = $derived(idioma.atual === 'pt-BR');

  function resolverUrlImagem(caminho: string, nomeProjeto: string): string {
    const bruto = caminho.trim();
    if (!bruto) return '';
    if (/^(?:https?:|data:|blob:|\/)/i.test(bruto)) return bruto;
    if (nomeProjeto && bruto.startsWith('imagens/')) {
      return `/api/projetos/${encodeURIComponent(nomeProjeto)}/imagens/${encodeURIComponent(bruto.slice('imagens/'.length))}`;
    }
    return bruto;
  }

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
  const posicaoMarcadorPct = $derived(Math.max(2, Math.min(98, resultado.score)));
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

  /** Rótulo por nível: o mapa é total, então um nível novo quebra o build em vez de cair no "Bom". */
  const ROTULOS_NIVEL: Record<NivelAlertaEntropia, readonly [textoPt: string, textoEn: string]> = {
    simples: ['Sem foco visual', 'Plain slide'],
    ok: ['Bom', 'Good'],
    atencao: ['Atenção', 'Watch'],
    'red-flag': ['Red flag', 'Red flag'],
  };

  function rotuloDoNivel(nivel: NivelAlertaEntropia, pt: boolean): string {
    const [textoPt, textoEn] = ROTULOS_NIVEL[nivel];
    return pt ? textoPt : textoEn;
  }

  /** Rótulo do maior contribuinte por tipo de bloco; tipos sem entrada caem no texto genérico. */
  const ROTULOS_CONTRIBUINTE: Partial<Record<ContribuicaoBloco['tipo'], readonly [textoPt: string, textoEn: string]>> =
    {
      texto: ['Texto longo', 'Long text'],
      lista: ['Lista longa', 'Long list'],
      tabela: ['Tabela densa', 'Dense table'],
      codigo: ['Código longo', 'Long code'],
      equacao: ['Equação densa', 'Dense math'],
      figura: ['Imagem complexa', 'Busy visual'],
      timeline: ['Linha do tempo densa', 'Dense timeline'],
    };
  const PERCENTUAL_MINIMO_DO_CONTRIBUINTE = 30;

  function descreverMotivoCurto(resultado: ResultadoEntropiaSlide, pt: boolean): string {
    if (resultado.nivel === 'ok') return pt ? 'Leve' : 'Light';
    if (resultado.nivel === 'simples') return pt ? 'Sem foco visual' : 'Plain slide';
    const principal = resultado.contribuintes[0];
    if (principal && principal.percentual >= PERCENTUAL_MINIMO_DO_CONTRIBUINTE) {
      if (/contraste?\s+\d/i.test(principal.detalhe)) {
        return `${pt ? 'Contraste baixo' : 'Low contrast'} (${principal.percentual}%)`;
      }
      const rotulo = ROTULOS_CONTRIBUINTE[principal.tipo];
      if (rotulo) return `${pt ? rotulo[0] : rotulo[1]} (${principal.percentual}%)`;
    }
    if (resultado.componentes.estrutura >= 50 || resultado.componentes.conflito >= 25) {
      return pt ? 'Muitos elementos' : 'Too many blocks';
    }
    return resultado.nivel === 'red-flag'
      ? pt
        ? 'Slide sobrecarregado'
        : 'Overloaded slide'
      : pt
        ? 'Slide denso'
        : 'Dense slide';
  }

  const rotuloNivel = $derived(rotuloDoNivel(resultado.nivel, pt));
  const motivoCurto = $derived(descreverMotivoCurto(resultado, pt));

  function destacarNoHover(blockId: BlockId | null) {
    onhoverbloco?.(blockId || null);
  }

  const totalComponentes = $derived(
    Math.max(
      1,
      resultado.componentes.texto +
        resultado.componentes.imagem +
        resultado.componentes.estrutura +
        resultado.componentes.conflito,
    ),
  );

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
    <div
      class="entropy-popover"
      role="dialog"
      aria-label="S-Score"
      data-texto-grande={escalaPopover >= 1.25 ? '' : undefined}
      style:--ep-scale={escalaPopover}
    >
      <div class="entropy-head">
        <div class="entropy-hero">
          <span class="entropy-hero-score" data-nivel={resultado.nivel}>{resultado.score}</span>
          <div class="entropy-head-main">
            <strong>S-Score</strong>
            <span class="entropy-status" data-nivel={resultado.nivel}>
              {rotuloNivel}
            </span>
          </div>
        </div>
        <div class="entropy-font-controls" role="group" aria-label={pt ? 'Tamanho do texto' : 'Text size'}>
          <button
            type="button"
            class="entropy-font-btn"
            disabled={escalaPopover <= ESCALA_MIN}
            title={pt ? 'Diminuir texto' : 'Decrease text size'}
            onclick={() => ajustarEscalaPopover(-ESCALA_PASSO)}
          >
            A−
          </button>
          <button
            type="button"
            class="entropy-font-btn"
            disabled={escalaPopover >= ESCALA_MAX}
            title={pt ? 'Aumentar texto' : 'Increase text size'}
            onclick={() => ajustarEscalaPopover(ESCALA_PASSO)}
          >
            A+
          </button>
        </div>
      </div>

      <div class="entropy-gauge-block">
        <div class="entropy-hero-limits">
          <span>{pt ? `Saudável < ${limiares.atencao}` : `Healthy < ${limiares.atencao}`}</span>
          <span>{pt ? `Red flag ≥ ${limiares.redFlag}` : `Red flag ≥ ${limiares.redFlag}`}</span>
        </div>
        <div class="entropy-gauge" aria-hidden="true">
          <span class="gauge-ok" style:width={`${limiares.atencao}%`}></span>
          <span class="gauge-warn" style:width={`${limiares.redFlag - limiares.atencao}%`}></span>
          <span class="gauge-bad" style:width={`${100 - limiares.redFlag}%`}></span>
          <span class="gauge-marker" data-nivel={resultado.nivel} style:left={`${posicaoMarcadorPct}%`}></span>
        </div>
      </div>

      <div class="entropy-bar-block">
        <div class="entropy-bar" aria-hidden="true">
          {#if resultado.componentes.texto > 0}
            <span class="seg-texto" style:width={`${(resultado.componentes.texto / totalComponentes) * 100}%`}></span>
          {/if}
          {#if resultado.componentes.imagem > 0}
            <span class="seg-imagem" style:width={`${(resultado.componentes.imagem / totalComponentes) * 100}%`}></span>
          {/if}
          {#if resultado.componentes.estrutura > 0}
            <span class="seg-estrutura" style:width={`${(resultado.componentes.estrutura / totalComponentes) * 100}%`}
            ></span>
          {/if}
          {#if resultado.componentes.conflito > 0}
            <span class="seg-conflito" style:width={`${(resultado.componentes.conflito / totalComponentes) * 100}%`}
            ></span>
          {/if}
        </div>
        <div class="entropy-legend">
          <span><i class="seg-texto"></i>{pt ? 'Texto' : 'Text'} {Math.round(resultado.componentes.texto)}</span>
          <span><i class="seg-imagem"></i>{pt ? 'Visual' : 'Visual'} {Math.round(resultado.componentes.imagem)}</span>
          <span>
            <i class="seg-estrutura"></i>{pt ? 'Grade' : 'Grid'}
            {Math.round(resultado.componentes.estrutura)}
          </span>
          {#if resultado.componentes.conflito > 0}
            <span>
              <i class="seg-conflito"></i>{pt ? 'Conflito' : 'Conflict'}
              {Math.round(resultado.componentes.conflito)}
            </span>
          {/if}
          {#if resultado.tempoVarreduraSeg !== undefined && resultado.tempoVarreduraSeg > 0}
            <span class:entropy-time-warn={alertaOrcamentoTempo}>
              · ~{Math.round(resultado.tempoVarreduraSeg)}s {pt
                ? 'leitura'
                : 'scan'}{#if orcamentoSlideSeg !== null}/{orcamentoSlideSeg}s{/if}
            </span>
          {/if}
        </div>
      </div>

      {#if resultado.contribuintes.length > 0}
        <div class="entropy-section">
          <span class="entropy-section-title">{pt ? 'Maiores contribuintes' : 'Top contributors'}</span>
          <div class="entropy-list">
            {#each resultado.contribuintes.slice(0, 4) as item (`${item.blockId}:${item.dimensao}`)}
              {#if item.blockId}
                <button
                  type="button"
                  class="entropy-contrib-row"
                  onmouseenter={() => destacarNoHover(item.blockId)}
                  onmouseleave={() => destacarNoHover(null)}
                  onclick={() => destacarBloco(item.blockId)}
                >
                  <span
                    class="entropy-contrib-fill"
                    style:width={`${Math.min(100, item.percentual)}%`}
                    aria-hidden="true"
                  ></span>
                  <span class="entropy-contrib-pct">{item.percentual}%</span>
                  <span class="entropy-contrib-desc">{item.detalhe || item.tipo}</span>
                  <span class="entropy-contrib-cue">{pt ? 'Destacar →' : 'Highlight →'}</span>
                </button>
              {:else}
                <div class="entropy-contrib-row is-static">
                  <span
                    class="entropy-contrib-fill"
                    style:width={`${Math.min(100, item.percentual)}%`}
                    aria-hidden="true"
                  ></span>
                  <span class="entropy-contrib-pct">{item.percentual}%</span>
                  <span class="entropy-contrib-desc">{item.detalhe || item.tipo}</span>
                </div>
              {/if}
            {/each}
          </div>
        </div>
      {/if}

      {#if resultado.sugestoes.length > 0}
        <div class="entropy-section">
          <span class="entropy-section-title">{pt ? 'Sugestões' : 'Suggestions'}</span>
          <div class="entropy-sugestoes">
            {#if proposta && onredistribuir && !somenteLeitura}
              {@const ajuste = proposta}
              <div class="entropy-sug-card" data-redistribuir-tabela>
                <strong>{pt ? 'Dar mais espaço ao texto' : 'Give text more room'}</strong>
                <p>
                  {pt
                    ? `Aproveite o espaço livre da tabela. A menor fonte dos parágrafos passa de ${Math.round(ajuste.antes)} para ${Math.round(ajuste.depois)} px nesta janela, sem reduzir a fonte da tabela. S-Score estimado de ${ajuste.score}.`
                    : `Use spare space around the table. The smallest paragraph font grows from ${Math.round(ajuste.antes)} to ${Math.round(ajuste.depois)} px in this window without shrinking the table font. Estimated S-Score of ${ajuste.score}.`}
                </p>
                <button
                  type="button"
                  class="entropy-action-btn"
                  onclick={() => {
                    if (proposta !== ajuste) return;
                    onredistribuir?.(ajuste.linhas);
                    aberto = false;
                  }}
                >
                  {pt ? 'Redistribuir espaço' : 'Redistribute space'}
                </button>
              </div>
            {/if}
            {#each resultado.sugestoes as sug (sug.codigo)}
              <div class="entropy-sug-card">
                <strong>{sug.titulo}</strong>
                <p>{sug.descricao}</p>
                {#if !somenteLeitura && (sug.codigo === 'dividir-slide' || sug.codigo === 'separar-protagonistas' || sug.codigo === 'separar-imagem' || sug.codigo === 'reduzir-blocos' || sug.codigo === 'quebrar-derivacao') && ondividir}
                  {@const blocoDivisivel = sug.blocoAlvo
                    ? slide.blocks.find((b) => b.id === sug.blocoAlvo)
                    : slide.blocks.find((b) => b.type !== 'titulo' && blocoPodeSerDividido(b, idioma.atual))}
                  {@const podeQuebrarAnimado =
                    Boolean(onquebrarblocos) &&
                    Boolean(blocoDivisivel && blocoPodeSerDividido(blocoDivisivel, idioma.atual))}
                  <div class="entropy-action-row">
                    <button
                      type="button"
                      class="entropy-action-btn"
                      onclick={() => {
                        aberto = false;
                        ondividir();
                      }}
                    >
                      {pt ? 'Dividir em 2 slides' : 'Split into 2 slides'}
                    </button>
                    {#if podeQuebrarAnimado && onquebrarblocos}
                      <button
                        type="button"
                        class="entropy-action-btn"
                        onclick={() => {
                          aberto = false;
                          onquebrarblocos(blocoDivisivel?.id);
                        }}
                      >
                        {pt ? 'Quebrar em blocos animados' : 'Split into animated blocks'}
                      </button>
                    {/if}
                  </div>
                {:else if !somenteLeitura && sug.codigo === 'ativar-fragmentacao' && onativarfragmentacao}
                  <button
                    type="button"
                    class="entropy-action-btn"
                    onclick={() => {
                      onativarfragmentacao();
                    }}
                  >
                    {pt ? 'Ativar revelação progressiva' : 'Enable progressive reveal'}
                  </button>
                {:else if !somenteLeitura && sug.codigo === 'ativar-rolagem' && onativarrolagem}
                  <button
                    type="button"
                    class="entropy-action-btn"
                    onclick={() => {
                      onativarrolagem();
                    }}
                  >
                    {pt ? 'Ativar rolagem vertical' : 'Enable vertical scroll'}
                  </button>
                {:else if !somenteLeitura && sug.codigo === 'corrigir-contraste' && sug.blocoAlvo && oncorrigircontraste}
                  {@const blocoContraste = sug.blocoAlvo}
                  <button
                    type="button"
                    class="entropy-action-btn"
                    onclick={() => {
                      oncorrigircontraste(blocoContraste);
                    }}
                  >
                    {pt ? 'Restaurar contraste do tema' : 'Restore theme contrast'}
                  </button>
                {:else if !somenteLeitura && sug.codigo === 'converter-tabela-grafico' && sug.blocoAlvo && onconvertertabela}
                  {@const blocoTabela = sug.blocoAlvo}
                  <button
                    type="button"
                    class="entropy-action-btn"
                    onclick={() => {
                      onconvertertabela(blocoTabela);
                    }}
                  >
                    {pt ? 'Converter em gráfico' : 'Convert to chart'}
                  </button>
                {:else if !somenteLeitura && sug.codigo === 'reequilibrar-grade' && onreequilibrargrade}
                  <button
                    type="button"
                    class="entropy-action-btn"
                    onclick={() => {
                      onreequilibrargrade();
                    }}
                  >
                    {pt ? 'Equilibrar colunas' : 'Balance columns'}
                  </button>
                {:else if !somenteLeitura && sug.codigo === 'mover-para-notas' && onabrirnotas}
                  <button
                    type="button"
                    class="entropy-action-btn"
                    onclick={() => {
                      aberto = false;
                      onabrirnotas();
                    }}
                  >
                    {pt ? 'Abrir anotações do slide' : 'Open slide notes'}
                  </button>
                {:else if !somenteLeitura && sug.codigo === 'adicionar-ancora-visual' && oninserirbloco}
                  <button
                    type="button"
                    class="entropy-action-btn"
                    onclick={() => {
                      aberto = false;
                      oninserirbloco();
                    }}
                  >
                    {pt ? 'Inserir elemento visual' : 'Insert visual element'}
                  </button>
                {:else if !somenteLeitura && sug.blocoAlvo}
                  {@const blocoFoco = sug.blocoAlvo}
                  <button
                    type="button"
                    class="entropy-action-btn"
                    onclick={() => {
                      aberto = false;
                      destacarBloco(blocoFoco);
                    }}
                  >
                    {pt ? 'Destacar bloco' : 'Highlight block'}
                  </button>
                {/if}
              </div>
            {/each}
          </div>
        </div>
      {:else}
        <p class="entropy-ok-msg">
          {pt
            ? 'Densidade visual equilibrada para este tipo de slide.'
            : 'Balanced visual density for this slide archetype.'}
        </p>
      {/if}

      {#if !somenteLeitura && onotimizardeck}
        <div class="entropy-deck-optimize">
          <button
            type="button"
            class="entropy-action-btn"
            onclick={() => {
              const res = onotimizardeck();
              ultimoResumoOtimizacao = res?.resumo ?? null;
            }}
          >
            {pt ? 'Deixar apresentação mais leve' : 'Make presentation lighter'}
          </button>
          {#if ultimoResumoOtimizacao}
            <span class="entropy-deck-summary">
              {pt
                ? `Alertas: ${ultimoResumoOtimizacao.alertasAntes} → ${ultimoResumoOtimizacao.alertasDepois} · Slides: ${ultimoResumoOtimizacao.slidesAntes} → ${ultimoResumoOtimizacao.slidesDepois} (Ctrl+Z desfaz)`
                : `Alerts: ${ultimoResumoOtimizacao.alertasAntes} → ${ultimoResumoOtimizacao.alertasDepois} · Slides: ${ultimoResumoOtimizacao.slidesAntes} → ${ultimoResumoOtimizacao.slidesDepois} (Ctrl+Z undoes)`}
            </span>
          {/if}
        </div>
      {/if}
    </div>
  {/if}
</div>

<style>
  .entropy-wrap {
    position: absolute;
    bottom: calc(100% + 8px);
    right: 0;
    z-index: var(--layer-slide-chrome);
  }

  .entropy-wrap.is-inline {
    position: relative;
    bottom: auto;
    right: auto;
    z-index: auto;
    display: inline-flex;
    align-items: center;
    flex-shrink: 0;
  }

  .entropy-pill.is-inline {
    height: 32px;
    min-height: 32px;
    max-width: 160px;
    padding: 0 9px;
    gap: 6px;
    border-radius: 7px;
    border: 1px solid transparent;
    background: transparent;
    box-shadow: none;
    backdrop-filter: none;
    transform: none;
    font-size: 12px;
    font-weight: 500;
  }

  .entropy-pill.is-inline:hover,
  .entropy-pill.is-inline:focus-visible,
  .entropy-pill.is-inline[aria-expanded='true'] {
    transform: none;
    box-shadow: none;
    max-width: 180px;
    padding: 0 9px;
    background: var(--surface-hover);
    border-color: var(--line);
  }

  .entropy-pill.is-inline[data-nivel='atencao'] {
    border-color: color-mix(in srgb, var(--warning) 48%, var(--line));
    background: color-mix(in srgb, var(--warning) 10%, var(--panel));
  }

  .entropy-pill.is-inline[data-nivel='red-flag'] {
    border-color: color-mix(in srgb, var(--danger) 55%, var(--line));
    background: color-mix(in srgb, var(--danger) 10%, var(--panel));
  }

  .entropy-pill.is-inline .entropy-reason {
    color: var(--ink);
  }

  .entropy-ring {
    width: 16px;
    height: 16px;
    flex: 0 0 16px;
    transform: rotate(-90deg);
  }

  .entropy-ring-bg {
    fill: none;
    stroke: color-mix(in srgb, var(--ink) 16%, transparent);
    stroke-width: 2.4;
  }

  .entropy-ring-fg {
    fill: none;
    stroke: var(--success);
    stroke-width: 2.4;
    stroke-linecap: round;
    transition:
      stroke-dashoffset 220ms ease,
      stroke 200ms ease;
  }

  .entropy-ring-fg[data-nivel='atencao'] {
    stroke: var(--warning);
  }

  .entropy-ring-fg[data-nivel='red-flag'] {
    stroke: var(--danger);
  }

  @media (min-width: 1600px) {
    .entropy-pill.is-inline {
      height: 36px;
      min-height: 36px;
      padding: 0 11px;
      font-size: 13px;
    }
  }

  @media (max-width: 720px) {
    .entropy-pill.is-inline {
      width: 34px;
      height: 34px;
      min-height: 34px;
      padding: 0;
      justify-content: center;
    }
    .entropy-pill.is-inline .entropy-reason {
      display: none;
    }
  }

  .entropy-pill {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    min-height: 26px;
    max-width: min(280px, 70vw);
    padding: 3px 10px;
    border-radius: var(--radius-pill);
    border: 1px solid color-mix(in srgb, var(--line) 85%, transparent);
    background: color-mix(in srgb, var(--panel) 94%, transparent);
    color: var(--ink);
    font-size: var(--font-size-xs);
    font-variant-numeric: tabular-nums;
    box-shadow: var(--shadow-tile);
    backdrop-filter: blur(6px);
    transform-origin: right bottom;
    transition:
      transform 180ms cubic-bezier(0.2, 0.8, 0.2, 1),
      box-shadow 180ms ease,
      border-color 160ms ease,
      background-color 160ms ease,
      max-width 200ms ease;
  }

  .entropy-pill:hover,
  .entropy-pill:focus-visible,
  .entropy-pill[aria-expanded='true'] {
    background: var(--panel);
    max-width: min(440px, 88vw);
    padding: 5px 13px;
    transform: scale(1.32);
    box-shadow: var(--shadow-elevated);
  }

  .entropy-pill[data-nivel='simples'] {
    border-color: color-mix(in srgb, #3b82f6 38%, transparent);
    background: color-mix(in srgb, #eff6ff 84%, var(--panel, #fff));
  }

  .entropy-pill[data-nivel='atencao'] {
    border-color: color-mix(in srgb, var(--warning) 55%, var(--line));
    background: color-mix(in srgb, var(--warning) 10%, var(--panel));
  }

  .entropy-pill[data-nivel='red-flag'] {
    border-color: color-mix(in srgb, var(--danger) 65%, var(--line));
    background: color-mix(in srgb, var(--danger) 10%, var(--panel));
  }

  .entropy-thermo {
    position: relative;
    display: block;
    width: 60px;
    height: 7px;
    flex-shrink: 0;
    border-radius: var(--radius-pill);
    background: var(--surface-sunken);
    overflow: visible;
    transition:
      width 180ms ease,
      height 180ms ease;
  }

  .entropy-pill:hover .entropy-thermo,
  .entropy-pill:focus-visible .entropy-thermo,
  .entropy-pill[aria-expanded='true'] .entropy-thermo {
    width: 120px;
    height: 11px;
  }

  .entropy-value {
    display: inline-flex;
    align-items: baseline;
    font-family: var(--font-mono);
    font-size: var(--font-size-xs);
    line-height: 1;
    color: var(--ink);
    max-width: 0;
    opacity: 0;
    overflow: hidden;
    margin-inline: -4px;
    white-space: nowrap;
    transition:
      max-width 180ms ease,
      opacity 150ms ease,
      margin 180ms ease;
  }

  .entropy-pill:hover .entropy-value,
  .entropy-pill:focus-visible .entropy-value,
  .entropy-pill[aria-expanded='true'] .entropy-value {
    max-width: 84px;
    opacity: 1;
    margin-inline: 0;
  }

  .entropy-value[data-nivel='atencao'] strong {
    color: var(--marked-ink, var(--ink));
  }

  .entropy-value[data-nivel='red-flag'] strong {
    color: var(--danger-strong, var(--danger));
  }

  .entropy-value-limit {
    color: var(--muted);
    font-weight: 500;
  }

  .entropy-thermo-fill {
    display: block;
    width: 100%;
    height: 100%;
    border-radius: var(--radius-pill);
    background: var(--success);
    transform-origin: left center;
    transition:
      transform 220ms ease,
      background-color 220ms ease;
  }

  @media (prefers-reduced-motion: reduce) {
    .entropy-pill,
    .entropy-thermo,
    .entropy-thermo-fill,
    .entropy-value {
      transition: none;
    }
  }

  .entropy-thermo-fill[data-nivel='atencao'] {
    background: var(--warning);
  }

  .entropy-thermo-fill[data-nivel='red-flag'] {
    background: var(--danger);
  }

  .entropy-thermo-limit {
    position: absolute;
    top: -2px;
    bottom: -2px;
    width: 1.5px;
    transform: translateX(-50%);
    border-radius: 1px;
    background: color-mix(in srgb, var(--ink) 45%, transparent);
    pointer-events: none;
  }

  .entropy-reason {
    font-weight: 500;
    color: var(--muted);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .entropy-reason[data-nivel='atencao'] {
    font-weight: 600;
    color: var(--marked-ink, var(--ink));
  }

  .entropy-reason[data-nivel='red-flag'] {
    font-weight: 700;
    color: var(--danger-strong, var(--danger));
  }

  .entropy-gauge-block {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .entropy-gauge {
    position: relative;
    display: flex;
    height: 14px;
    border-radius: var(--radius-pill);
    overflow: visible;
    background: var(--surface-sunken);
  }

  .gauge-ok {
    background: color-mix(in srgb, var(--success) 55%, transparent);
    border-radius: var(--radius-pill) 0 0 var(--radius-pill);
  }

  .gauge-warn {
    background: color-mix(in srgb, var(--warning) 62%, transparent);
  }

  .gauge-bad {
    background: color-mix(in srgb, var(--danger) 65%, transparent);
    border-radius: 0 var(--radius-pill) var(--radius-pill) 0;
  }

  .gauge-marker {
    position: absolute;
    top: -5px;
    width: 6px;
    height: 24px;
    border-radius: 3px;
    transform: translateX(-50%);
    background: var(--ink);
    box-shadow: 0 0 0 2px var(--panel);
  }

  .gauge-marker[data-nivel='red-flag'] {
    background: var(--danger);
  }

  .gauge-marker[data-nivel='atencao'] {
    background: var(--warning);
  }

  .entropy-popover {
    position: absolute;
    top: calc(100% + 10px);
    right: 0;
    width: min(540px, calc(100vw - 24px));
    max-height: min(76vh, 640px);
    overflow-y: auto;
    padding: 20px;
    border-radius: var(--radius-lg);
    border: 1px solid var(--line);
    background: var(--panel);
    color: var(--ink);
    box-shadow: var(--shadow-elevated);
    z-index: var(--layer-menu);
    display: flex;
    flex-direction: column;
    gap: 14px;
  }

  .entropy-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 10px 12px;
  }

  .entropy-hero {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
  }

  .entropy-hero-score {
    font-family: var(--font-mono);
    font-size: calc(2.1rem * var(--ep-scale, 1));
    font-weight: 800;
    line-height: 1;
    font-variant-numeric: tabular-nums;
    color: var(--ink);
    flex-shrink: 0;
  }

  .entropy-hero-score[data-nivel='simples'],
  .entropy-value[data-nivel='simples'] strong,
  .entropy-reason[data-nivel='simples'] {
    color: #1d4ed8;
  }

  .entropy-thermo-fill[data-nivel='simples'],
  .gauge-marker[data-nivel='simples'] {
    background: #3b82f6;
  }

  .entropy-hero-score[data-nivel='atencao'] {
    color: var(--marked-ink, var(--ink));
  }

  .entropy-hero-score[data-nivel='red-flag'] {
    color: var(--danger-strong, var(--danger));
  }

  .entropy-head-main {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: calc(1.05rem * var(--ep-scale, 1));
    white-space: nowrap;
  }

  .entropy-hero-limits {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    font-size: calc(0.85rem * var(--ep-scale, 1));
    color: var(--muted);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .entropy-font-controls {
    display: inline-flex;
    align-items: center;
    flex-shrink: 0;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    overflow: hidden;
    background: var(--surface-sunken);
  }

  .entropy-font-btn {
    min-height: 28px;
    min-width: 32px;
    padding: 2px 7px;
    border: 0;
    border-radius: 0;
    background: transparent;
    color: var(--ink);
    font-size: 0.8125rem;
    font-weight: 700;
    line-height: 1;
  }

  .entropy-font-btn + .entropy-font-btn {
    border-left: 1px solid var(--line);
  }

  .entropy-font-btn:hover:not(:disabled) {
    background: var(--surface-hover);
  }

  .entropy-font-btn:disabled {
    opacity: 0.35;
    cursor: default;
  }

  .entropy-status {
    font-size: calc(0.9375rem * var(--ep-scale, 1));
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    padding: 5px 14px;
    border-radius: var(--radius-pill);
    background: color-mix(in srgb, var(--success) 14%, transparent);
    color: var(--success);
    flex-shrink: 0;
  }

  .entropy-status[data-nivel='simples'] {
    background: #dbeafe;
    color: #1d4ed8;
  }

  .entropy-status[data-nivel='atencao'] {
    background: var(--marked-bg);
    color: var(--marked-ink);
  }

  .entropy-status[data-nivel='red-flag'] {
    background: var(--danger-soft);
    color: var(--danger-strong);
  }

  .entropy-bar-block {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .entropy-bar {
    display: flex;
    height: 10px;
    border-radius: var(--radius-pill);
    overflow: hidden;
    background: var(--surface-sunken);
    gap: 1px;
  }

  .seg-texto {
    background: var(--accent);
  }
  .seg-imagem {
    background: #8b5cf6;
  }
  .seg-estrutura {
    background: var(--warning);
  }
  .seg-conflito {
    background: var(--danger);
  }

  .entropy-legend {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
    font-size: calc(0.875rem * var(--ep-scale, 1));
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }

  .entropy-legend span {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }

  .entropy-time-warn {
    color: var(--danger-strong, var(--danger));
    font-weight: 700;
  }

  .entropy-legend i {
    display: inline-block;
    width: 10px;
    height: 10px;
    border-radius: 3px;
  }

  .entropy-section {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .entropy-section-title {
    font-size: calc(0.8125rem * var(--ep-scale, 1));
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--muted);
  }

  .entropy-list {
    display: flex;
    flex-direction: column;
    gap: 7px;
  }

  .entropy-contrib-row {
    position: relative;
    overflow: hidden;
    display: flex;
    align-items: center;
    justify-content: flex-start;
    text-align: left;
    gap: 12px;
    width: 100%;
    min-height: 44px;
    padding: 9px 14px;
    border: 1px solid var(--line-soft);
    border-radius: var(--radius-md, var(--radius-sm));
    background: var(--surface-sunken);
    font-size: calc(1rem * var(--ep-scale, 1));
    color: var(--ink);
    transition:
      border-color 140ms ease,
      background-color 140ms ease;
  }

  .entropy-contrib-fill {
    position: absolute;
    inset-block: 0;
    left: 0;
    background: color-mix(in srgb, var(--accent) 10%, transparent);
    pointer-events: none;
  }

  .entropy-contrib-row:not(.is-static):hover {
    border-color: var(--accent);
    background: var(--surface-hover);
  }

  .entropy-contrib-row.is-static {
    cursor: default;
  }

  .entropy-contrib-pct {
    position: relative;
    font-family: var(--font-mono);
    font-size: calc(1.0625rem * var(--ep-scale, 1));
    font-weight: 800;
    color: var(--accent);
    min-width: 48px;
    flex-shrink: 0;
  }

  .entropy-contrib-desc {
    position: relative;
    flex: 1;
    min-width: 0;
    font-weight: 500;
    line-height: 1.35;
    text-align: left;
    overflow-wrap: anywhere;
  }

  .entropy-contrib-cue {
    position: relative;
    font-size: 0.75rem;
    font-weight: 600;
    color: var(--muted);
    flex-shrink: 0;
  }

  .entropy-popover[data-texto-grande] .entropy-contrib-cue {
    display: none;
  }

  .entropy-sugestoes {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .entropy-sug-card {
    padding: 13px 15px;
    border-radius: var(--radius-md, var(--radius-sm));
    background: var(--surface-sunken);
    border: 1px solid var(--line-soft);
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .entropy-sug-card strong {
    font-size: calc(1rem * var(--ep-scale, 1));
  }

  .entropy-sug-card p {
    margin: 0;
    font-size: calc(0.9375rem * var(--ep-scale, 1));
    color: var(--muted);
    line-height: 1.45;
  }

  .entropy-action-row {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: 4px;
  }

  .entropy-action-row .entropy-action-btn {
    margin-top: 0;
  }

  .entropy-deck-optimize {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding-top: 8px;
    border-top: 1px solid color-mix(in srgb, var(--line) 75%, transparent);
  }

  .entropy-deck-summary {
    font-size: calc(0.8125rem * var(--ep-scale, 1));
    color: var(--muted);
  }

  .entropy-action-btn {
    align-self: flex-start;
    margin-top: 4px;
    min-height: 36px;
    padding: 6px 14px;
    font-size: calc(0.9375rem * var(--ep-scale, 1));
    font-weight: 700;
    background: var(--accent-soft);
    border-color: color-mix(in srgb, var(--accent) 45%, var(--line));
    color: var(--accent);
  }

  .entropy-ok-msg {
    margin: 0;
    padding: 12px 14px;
    border-radius: var(--radius-md, var(--radius-sm));
    border: 1px solid color-mix(in srgb, var(--success) 35%, var(--line));
    background: color-mix(in srgb, var(--success) 10%, transparent);
    font-size: calc(0.9375rem * var(--ep-scale, 1));
    font-weight: 600;
    color: var(--success);
  }
</style>
