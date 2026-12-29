<script lang="ts">
  import { prepararPostersClonados } from '../blocos/dispositivo/poster';
  import { autossave } from '../projetos/autossave.svelte';
  import { tick, untrack } from 'svelte';
  import 'swiper/css';
  import 'swiper/css/effect-cube';
  import 'swiper/css/effect-flip';
  import { editor } from '../state/editor.svelte';
  import { presentationProportion } from '../state/presentationProportion.svelte';
  import { presentationSurround } from '../state/presentationSurround.svelte';
  import { slideNotes } from '../state/slideNotes.svelte';
  import './presentation-launch-status.css';
  import ContentScaleDock from './ContentScaleDock.svelte';
  import { contentScale } from '../zoom/contentScale.svelte';
  import Icon from './Icon.svelte';
  import DeckSlide from './DeckSlide.svelte';
  import ConfigurarAtividadeLacunasDialog from '../blocos/codigo/ConfigurarAtividadeLacunasDialog.svelte';
  import type { ConfiguracaoAtividadeLacunas } from '../blocos/codigo/atividades/sessaoAtividadeCodigo';
  import {
    presentationMotion,
    resolveSlideAnimation,
    resolveSlideTransition,
  } from '../slides/presentationMotion.svelte';
  import { idioma, t } from '../state/idioma.svelte';
  import { collectSlideFragments } from '../slides/slideFragments';
  import { scheduleFragments, fragmentStepCount } from '../slides/fragmentSchedule';
  import { numerarEquacoes } from '../math/equationNumbering';
  import { numerarFiguras } from '../deck/figuras';
  import { createFlowEngine, PRESETS } from '../slides/engine/index.ts';
  import type { FlowEngine } from '../slides/engine/index.ts';
  import { markSlideFlowPieces, clearSlideFlowPieces } from '../slides/engine/slideFlowPieces';
  import type { SwiperDeckPreset } from '../slides/engine/swiperDeck';
  import { transicaoEntreSlidesTimeline } from '../blocos/timeline/ligacao';
  import { presentationTimer } from '../state/presentationTimer.svelte';
  import { garantirSessaoProfessor } from '../backend/teacherSession';
  import { presentationNavigation } from '../presentation/presentationNavigation.svelte';
  import { visibleSlideScrollLimit } from '../presentation/visibleSlideScroll';
  import { fragmentPageScrollTop, fragmentScrollTop, positionFragment } from '../presentation/fragmentScroll';
  import {
    fragmentForStep,
    fragmentHorizontalScroller,
    fragmentScrollers,
    horizontalRevealScrollLeft,
    preserveCloneScroll,
    resetScrollTree,
    scrollToBottomInstant,
    scrollableAncestors,
  } from '../presentation/slideScrollDom';
  import {
    autoAdvancePeriodMs as autoAdvancePeriodFor,
    neighbourVisibleIndex,
    resolveStartSlideIndex,
    timerProgress as timerProgressFraction,
    timerRingColor as timerRingColorFor,
  } from '../presentation/presentationFlow';
  import { segundosAteHorario } from '../presentation/slideDimensions';
  import { formatTimerClock } from '../presentation/formatTimerClock';
  import { codeActivityStore } from '../backend/codeActivityStore.svelte';
  import { iniciarAtividadeDoBloco } from '../blocos/codigo/atividades/sessaoAtividadeCodigo';
  import type { Block, Slide } from '../types';
  import type { SlideTransition } from '../slides/presentationMotionConfig';
  import LiveActivityMonitor from '../blocos/atividade/LiveActivityMonitor.svelte';
  import { liveActivityStore } from '../backend/liveActivityStore.svelte';
  import {
    iniciarAtividadeInterativa,
    encerrarAtividadeInterativa,
    encerrarSessaoAtividades,
  } from '../blocos/atividade/sessaoAtividade';
  import { estadoResolucao } from '../state/editorResolucao.svelte';
  import PresentationLoupeOverlay from './PresentationLoupeOverlay.svelte';
  import { construirMapa2D, moverHorizontal, moverVertical, posicao2D } from '../presentation/navegacao2d';
  import QrCode from './QrCode.svelte';
  import LazySlide from './LazySlide.svelte';
  import { formatarCodigoAcesso } from '../backend/codigoAcesso';
  import { sessionStore } from '../backend/sessionStore.svelte';
  import { temBackend } from '../backend/configuracao';
  import { ControlePausaSessao } from '../blocos/atividade/pausaSessao.svelte';
  import { atalhosDaAjuda } from '../state/shortcutsDialog.svelte';

  /** Presets aceitos pelo motor de fluxo: a preferência do usuário + os da timeline. */
  type PresetDeTransicao = SlideTransition | 'slide-x' | 'slide-y';

  const CUBE_FLIP_BASE_DURATION_MS = 800;
  const FRAGMENT_POSITION_BASE_DURATION_MS = 220;
  const HORIZONTAL_SCROLL_PAGE_RATIO = 0.75;
  const VERTICAL_SCROLL_PAGE_RATIO = 0.85;
  const FULLSCREEN_REVERT_GRACE_MS = 250;

  let dialog: HTMLDialogElement;
  let viewport = $state<HTMLDivElement>(undefined!);
  let camera: HTMLDivElement;
  let leavingLayer = $state<HTMLDivElement | undefined>();
  let liveScene = $state<HTMLDivElement | undefined>();
  let flowLayers: HTMLDivElement;
  let cover: HTMLDivElement;
  let fxLayer: HTMLDivElement;
  let motifLayer: HTMLDivElement;
  let swiperRoot = $state<HTMLDivElement | undefined>();
  let cloneForwardFace = $state<HTMLDivElement | undefined>();
  let swiperLiveFace = $state<HTMLDivElement | undefined>();
  let cloneBackFace = $state<HTMLDivElement | undefined>();
  let previousFocus: Element | null = null;
  let slideIndex = $state(0);
  let step = $state(0);
  let timelineInitial = $state(false);
  // eslint-disable-next-line svelte/prefer-svelte-reactivity -- conjunto local de controle de navegação, não lido no template
  const visitedSlides = new Set<number>();
  let transitioning = $state(false);
  let transicaoLinhaAtiva = $state(false);
  let presentationOpen = $state(false);
  let launchError = $state('');
  let timerHoldExpanded = $state(false);
  let notasVisiveis = $state(false);
  let notasHoldAtivo = $state(false);
  const NOTES_HOLD_THRESHOLD_MS = 220;
  let notasKeyDownAt: number | null = null;
  let notasAntesDaTecla = false;
  let lupaAtiva = $state(false);
  /** Tela apagada do apresentador: preta (B) ou branca (W). */
  let telaApagada = $state<'preta' | 'branca' | null>(null);
  /** Grade rápida de miniaturas (G). */
  let gradeAberta = $state(false);
  let gradeFoco = $state(0);
  /** Painel projetável da sessão ao vivo com QR Code (Q). */
  let sessaoAberta = $state(false);
  const pausaDaSessao = new ControlePausaSessao();
  const autoAdvanceEnabled = $derived(editor.timerEnabled && editor.timerAutoAdvance);
  let larguraJanela = $state(0);
  let alturaJanela = $state(0);
  /** Proporção do palco; nunca divide por zero se a altura ainda não chegou. */
  const proporcaoDoSlide = $derived(
    editor.slideWidthPx > 0 && editor.slideHeightPx > 0 ? editor.slideWidthPx / editor.slideHeightPx : 16 / 9,
  );
  const proporcaoApresentada = $derived(
    presentationProportion.mode === 'slide'
      ? proporcaoDoSlide
      : larguraJanela > 0 && alturaJanela > 0
        ? larguraJanela / alturaJanela
        : proporcaoDoSlide,
  );
  let openedAt = 0;
  let fullscreenPreexisting = false;
  let enteredFullscreen = false;
  let escapePressedWhileOpen = false;
  let flowEngine: FlowEngine | null = null;
  type SwiperDeckModule = typeof import('../slides/engine/swiperDeck');
  /**
   * O Swiper (~71 KB, 40% deste chunk) só serve às transições 3D (cubo, moeda):
   * baixa na primeira vez que uma delas é usada. O CSS dele fica nos imports do
   * topo (é pequeno) para as faces não aparecerem sem estilo enquanto o JS chega.
   */
  let swiperModule: SwiperDeckModule | null = null;
  let carregandoSwiper: Promise<SwiperDeckModule> | null = null;
  let swiperDeck: ReturnType<SwiperDeckModule['createSwiperDeck']> | null = null;
  let swiperPreset: SwiperDeckPreset | null = null;
  let cancelActiveTransition: (() => void) | null = null;
  let autoAdvanceTimeout: ReturnType<typeof setTimeout> | null = null;
  let autoAdvanceStartedAt = 0;
  let autoAdvanceStartPosition = 0;
  let autoAdvancePeriodMs = 0;
  let pendingTimerAdvance = false;
  let fragmentScroll: AbortController | null = null;

  const slide = $derived(editor.slides[slideIndex] ?? editor.slide);
  const numeracaoEquacoes = $derived(numerarEquacoes(editor.slides));
  const numeracaoFiguras = $derived(numerarFiguras(editor.slides));
  const slideAnimation = $derived(resolveSlideAnimation(slide, presentationMotion.animation).animation);
  const slideTransition = $derived(resolveSlideTransition(slide, presentationMotion));
  const equationMorph = $derived(slideAnimation.equationMorph && slideAnimation.mode !== 'static');
  /** Contagem de passos de um slide — a mesma fórmula para o slide ativo e para o destino do `goTo`. */
  function countFragmentSteps(target: Slide | undefined): number {
    if (!target) return 0;
    const anim = resolveSlideAnimation(target, presentationMotion.animation).animation;
    const morph = anim.equationMorph && anim.mode !== 'static';
    return fragmentStepCount(scheduleFragments(collectSlideFragments(target, anim.granularity, morph)));
  }
  const stepCount = $derived(countFragmentSteps(slide));
  const currentStep = $derived(slideAnimation.mode === 'static' ? 0 : Math.min(step, Math.max(0, stepCount - 1)));
  const isThreeDimensional = $derived(slideTransition.transition === 'cube' || slideTransition.transition === 'flip');
  const deveRolarConteudo = $derived(contentScale.alturaAcompanha);
  const timerFinished = $derived(presentationTimer.snapshot.finished || presentationTimer.snapshot.secondsLeft <= 0);
  const timerLabel = $derived(formatTimerClock(presentationTimer.snapshot.secondsLeft));
  const timerProgress = $derived(
    timerProgressFraction(presentationTimer.snapshot.secondsLeft, presentationTimer.snapshot.totalSeconds),
  );
  const timerRingColor = $derived(timerRingColorFor(timerFinished, timerProgress));
  const notasDoSlide = $derived((slide.notes ?? '').trim());
  const codigoDaSessao = $derived(sessionStore.accessCode || sessionStore.sessionId);
  const codigoFormatado = $derived(formatarCodigoAcesso(codigoDaSessao || '--------'));
  const podeMostrarSessao = $derived(temBackend() || Boolean(codigoDaSessao));
  const temAtividadeNoSlide = $derived(
    slide.blocks.some(
      (b) =>
        b.type === 'atividade' ||
        (b.type === 'codigo' &&
          Boolean(b.data.atividades) &&
          (b.data.atividades?.typing !== false || b.data.atividades?.reconstruction !== false)),
    ) ||
      Boolean(liveActivityStore.activeProgress) ||
      Boolean(codeActivityStore.activeProgress),
  );
  const podeMostrarBotaoSessao = $derived(podeMostrarSessao && temAtividadeNoSlide);
  const caminhoDeEntrada = $derived(`/join?code=${encodeURIComponent(codigoDaSessao)}`);
  const urlDeEntrada = $derived(
    typeof window === 'undefined' ? caminhoDeEntrada : `${window.location.origin}${caminhoDeEntrada}`,
  );
  /** O QR local cobre até 100 caracteres; acima disso o caminho relativo basta no celular do aluno. */
  const textoDoQr = $derived(urlDeEntrada.length <= 100 ? urlDeEntrada : caminhoDeEntrada);
  const alunosConectados = $derived.by(() => {
    const interativa = liveActivityStore.activeProgress;
    if (interativa) {
      if ('students' in interativa) return interativa.students.length;
      if ('responses' in interativa) return interativa.responses.length;
    }
    return codeActivityStore.activeProgress?.students.length ?? 0;
  });
  const temImagemNoSlide = $derived(
    slide.blocks.some(
      (b) =>
        (b.type === 'figura' && Boolean(b.data.imagem) && !b.data.curvasExtraidas?.traces?.length) ||
        b.type === 'comparacao',
    ),
  );

  const visibleIndexes = $derived(editor.slides.flatMap((item, index) => (item.hidden ? [] : [index])));
  const visiblePosition = $derived(visibleIndexes.indexOf(slideIndex));

  let lacunasAlvoApresentacao = $state<{
    slideId: number;
    block: Extract<Block, { type: 'codigo' }>;
  } | null>(null);

  function handleStartCodeActivity(
    targetSlideId: number,
    block: Extract<Block, { type: 'codigo' }>,
    mode: 'typing' | 'reconstruction' | 'free' | 'gaps',
  ) {
    if (mode === 'gaps') {
      lacunasAlvoApresentacao = { slideId: targetSlideId, block };
      return;
    }
    iniciarAtividadeDoBloco({
      slideId: targetSlideId,
      slides: editor.slides,
      fallbackSlide: slide,
      block,
      mode,
    });
  }

  function confirmarLacunasApresentacao(configLacunas: ConfiguracaoAtividadeLacunas) {
    const alvo = lacunasAlvoApresentacao;
    lacunasAlvoApresentacao = null;
    if (!alvo) return;
    iniciarAtividadeDoBloco({
      slideId: alvo.slideId,
      slides: editor.slides,
      fallbackSlide: slide,
      block: alvo.block,
      mode: 'gaps',
      configLacunas,
    });
  }

  function revealBlockIfFuture(blockId: string) {
    if (slideAnimation.mode === 'static' || !slide) return;
    const scheduled = scheduleFragments(collectSlideFragments(slide, slideAnimation.granularity, equationMorph));
    const entry = scheduled.find((item) => item.blockId === blockId);
    if (entry && entry.step > currentStep) {
      step = entry.step;
    }
  }

  function handleStartActivity(targetSlideId: number, block: Extract<Block, { type: 'atividade' }>) {
    revealBlockIfFuture(block.id);
    void iniciarAtividadeInterativa({ slideId: targetSlideId, slides: editor.slides, fallbackSlide: slide, block });
  }

  async function closeCodeActivitySession() {
    await encerrarSessaoAtividades();
  }

  $effect(() => {
    const isOpen = presentationOpen;
    const autoAdvance = autoAdvanceEnabled;
    const timerConfiguration = `${editor.timerMode}:${editor.timerSeconds}:${editor.timerEndTime}:${visibleIndexes.join(',')}`;
    void timerConfiguration;
    if (!isOpen || !autoAdvance) {
      clearAutoAdvanceTimeout();
      pendingTimerAdvance = false;
      return;
    }
    untrack(() => resetAutoAdvanceTimeline());
  });

  // O morph pode mudar de altura depois da atualização do passo. O observador
  // ajusta o enquadramento antes do paint, junto com a nova geometria da equação.
  $effect(() => {
    const activeStep = currentStep;
    const activeSlide = slide.id;
    void activeSlide;
    if (
      !presentationOpen ||
      transitioning ||
      !presentationNavigation.scrollBeforeAdvance ||
      slideAnimation.mode === 'static'
    )
      return;
    let disposed = false;
    let observer: ResizeObserver | undefined;
    let morphObserver: MutationObserver | undefined;
    void tick().then(() => {
      if (disposed) return;
      const scroller = activeSlideScroller();
      const fragment = scroller && fragmentForStep(scroller, activeStep);
      if (!scroller || !fragment) return;
      const targetScrollers = fragmentScrollers(fragment, scroller);
      const keepInView = () => {
        if (!disposed && !fragmentScroll && !fragment.querySelector('[data-morph-running="true"]')) {
          for (const targetScroller of targetScrollers) {
            const destination = fragmentScrollTop(targetScroller, fragment, true);
            if (destination - targetScroller.scrollTop > 4) targetScroller.scrollTop = destination;
          }
        }
      };
      observer = new ResizeObserver(keepInView);
      morphObserver = new MutationObserver(keepInView);
      morphObserver.observe(fragment, { subtree: true, attributes: true, attributeFilter: ['data-morph-running'] });
      observer.observe(fragment);
      for (const targetScroller of targetScrollers) observer.observe(targetScroller);
      keepInView();
    });
    return () => {
      disposed = true;
      observer?.disconnect();
      morphObserver?.disconnect();
    };
  });

  // O painel da sessão registra a sessão do professor no servidor (para alunos
  // poderem entrar pelo QR/código antes da primeira atividade) e sincroniza a pausa.
  $effect(() => {
    if (!sessaoAberta) return;
    if (temBackend()) {
      void garantirSessaoProfessor()
        .then(() => pausaDaSessao.sincronizar())
        .catch(() => {});
    } else {
      void pausaDaSessao.sincronizar();
    }
  });

  export async function open(startIndex = editor.active, requestBrowserFullscreen = false) {
    launchError = '';
    if (!visibleIndexes.length) {
      launchError =
        idioma.atual === 'pt-BR'
          ? 'Exiba pelo menos um slide para iniciar a apresentação.'
          : 'Show at least one slide to start the presentation.';
      editor.announcement = launchError;
      return;
    }
    if (slideNotes.isOpen) {
      document.querySelector<HTMLButtonElement>('.slide-notes-trigger')?.focus({ preventScroll: true });
      slideNotes.close();
    }
    previousFocus = document.activeElement;
    const requestedIndex = Number.isInteger(startIndex) ? startIndex : editor.active;
    slideIndex = resolveStartSlideIndex(requestedIndex, editor.slides, visibleIndexes);
    timelineInitial = false;
    visitedSlides.clear();
    visitedSlides.add(slideIndex);
    step = 0;
    if (autoAdvanceEnabled) {
      const seconds = editor.timerMode === 'end-time' ? segundosAteHorario(editor.timerEndTime) : editor.timerSeconds;
      presentationTimer.setSeconds(seconds);
      presentationTimer.start();
    }
    fullscreenPreexisting = document.fullscreenElement === document.documentElement;
    enteredFullscreen = fullscreenPreexisting;
    openedAt = performance.now();
    escapePressedWhileOpen = false;
    if (!dialog.open) dialog.showModal();
    presentationOpen = true;
    if (requestBrowserFullscreen && document.fullscreenElement !== document.documentElement) {
      try {
        await document.documentElement.requestFullscreen?.({ navigationUI: 'hide' });
        enteredFullscreen = document.fullscreenElement === document.documentElement;
      } catch {
        /* se o navegador/WM recusar fullscreen nativo, o modal segue em 100vw × 100dvh */
      }
    }
    await tick();
    dialog.focus({ preventScroll: true });
    resetActiveSlideScroll();
    void syncSwiper();
  }

  function clearAutoAdvanceTimeout() {
    if (autoAdvanceTimeout !== null) clearTimeout(autoAdvanceTimeout);
    autoAdvanceTimeout = null;
  }

  function resetAutoAdvanceTimeline() {
    clearAutoAdvanceTimeout();
    if (!presentationOpen || !autoAdvanceEnabled) return;
    if (!presentationTimer.snapshot.running) presentationTimer.start();

    const slidesRemaining = visibleIndexes.length - Math.max(0, visibleIndexes.indexOf(slideIndex));
    const millisecondsRemaining = presentationTimer.getMillisecondsLeft();
    autoAdvancePeriodMs = autoAdvancePeriodFor(millisecondsRemaining, slidesRemaining);
    if (autoAdvancePeriodMs <= 0) return;

    autoAdvanceStartedAt = performance.now();
    autoAdvanceStartPosition = Math.max(0, visibleIndexes.indexOf(slideIndex));
    scheduleNextAutoAdvance();
  }

  function scheduleNextAutoAdvance() {
    clearAutoAdvanceTimeout();
    const position = visibleIndexes.indexOf(slideIndex);
    if (
      !presentationOpen ||
      !autoAdvanceEnabled ||
      autoAdvancePeriodMs <= 0 ||
      position < 0 ||
      position >= visibleIndexes.length - 1
    )
      return;

    const nextSlideNumber = position - autoAdvanceStartPosition + 1;
    const deadline = autoAdvanceStartedAt + nextSlideNumber * autoAdvancePeriodMs;
    autoAdvanceTimeout = setTimeout(
      () => {
        autoAdvanceTimeout = null;
        if (!presentationOpen || !autoAdvanceEnabled) return;
        if (transitioning) {
          pendingTimerAdvance = true;
          return;
        }
        const nextIndex = visibleIndexes[position + 1];
        if (nextIndex !== undefined) void goTo(nextIndex, 1, true);
      },
      Math.max(0, deadline - performance.now()),
    );
  }

  function destroySwiper() {
    swiperDeck?.destroy();
    swiperDeck = null;
    swiperPreset = null;
    // eslint-disable-next-line svelte/no-dom-manipulating -- clones gerenciados externamente pelo Swiper
    cloneForwardFace?.replaceChildren();
    // eslint-disable-next-line svelte/no-dom-manipulating -- clones gerenciados externamente pelo Swiper
    cloneBackFace?.replaceChildren();
    swiperRoot?.querySelectorAll('.swiper-cube-shadow').forEach((node) => node.remove());
    viewport?.removeAttribute('data-flow-body');
  }

  function carregarSwiper(): Promise<SwiperDeckModule> {
    carregandoSwiper ??= import('../slides/engine/swiperDeck')
      .then((modulo) => (swiperModule = modulo))
      .catch((erro: unknown) => {
        carregandoSwiper = null;
        throw erro;
      });
    return carregandoSwiper;
  }

  async function syncSwiper() {
    if (dialog?.open && isThreeDimensional && !swiperModule) {
      // Sem o módulo, a troca de slide segue sem a animação 3D (como antes).
      try {
        await carregarSwiper();
      } catch {
        return;
      }
    }
    if (
      !swiperModule ||
      !dialog?.open ||
      !isThreeDimensional ||
      !swiperRoot ||
      !swiperLiveFace ||
      !cloneForwardFace ||
      !cloneBackFace
    ) {
      if (!isThreeDimensional) destroySwiper();
      return;
    }
    const requested = slideTransition.transition;
    // `isThreeDimensional` acima já garantiu o valor; esta checagem só estreita o tipo para `SwiperDeckPreset`.
    if (requested !== 'cube' && requested !== 'flip') return;
    if (swiperDeck && swiperPreset === requested) return;
    destroySwiper();
    if (swiperRoot.clientWidth < 2 || swiperRoot.clientHeight < 2) return;
    swiperDeck = swiperModule.createSwiperDeck({
      root: swiperRoot,
      viewport,
      outgoingFace: cloneForwardFace,
      liveFace: swiperLiveFace,
      returningFace: cloneBackFace,
      preset: requested,
      duration: () => Math.round(CUBE_FLIP_BASE_DURATION_MS / slideTransition.speed),
    });
    swiperDeck.mount();
    swiperPreset = requested;
  }

  function activeSlideElement(): HTMLElement | null {
    return viewport?.querySelector<HTMLElement>('.present-rendered-slide') ?? null;
  }

  function activeSlideScroller(): HTMLElement | null {
    const liveFace = isThreeDimensional ? swiperLiveFace : liveScene;
    return (
      liveFace?.querySelector<HTMLElement>('.present-rendered-slide .deck-content[data-rolagem]') ??
      liveFace?.querySelector<HTMLElement>('.present-rendered-slide .deck-content') ??
      null
    );
  }

  function resetActiveSlideScroll() {
    const scroller = activeSlideScroller();
    if (scroller) resetScrollTree(scroller);
  }

  function prepareIncomingSlideScroll(direction: number) {
    resetActiveSlideScroll();
    if (direction > 0) return;
    const scroller = activeSlideScroller();
    if (!scroller) return;
    const fragment = fragmentForStep(scroller, currentStep);
    // No retorno, a última etapa já está revelada. Prepara os containers de
    // dentro para fora, sem animação, antes de girar/exibir a face de destino.
    if (fragment) {
      for (const inner of scrollableAncestors(fragment, scroller)) {
        scrollToBottomInstant(inner);
      }
    }
    scrollToBottomInstant(scroller);
  }

  async function changeFragment(targetStep: number) {
    if (fragmentScroll || transitioning) return;
    const scroller = activeSlideScroller();
    const fragment = scroller && fragmentForStep(scroller, targetStep);
    if (!presentationNavigation.scrollBeforeAdvance || !scroller || !fragment) {
      timelineInitial = false;
      step = targetStep;
      return;
    }
    if (targetStep < currentStep && fragment.querySelector('.nuwell-morph-equation')) {
      const controller = new AbortController();
      fragmentScroll = controller;
      try {
        // Primeiro restaura a equação; sua geometria antiga não serve para
        // enquadrar o passo de destino durante o retorno.
        timelineInitial = false;
        step = targetStep;
        await tick();
        await new Promise<void>((resolve) => {
          const done = () => {
            observer.disconnect();
            controller.signal.removeEventListener('abort', done);
            resolve();
          };
          const observer = new MutationObserver(() => {
            if (!fragment.querySelector('[data-morph-running="true"]')) done();
          });
          observer.observe(fragment, { subtree: true, attributes: true, attributeFilter: ['data-morph-running'] });
          controller.signal.addEventListener('abort', done, { once: true });
          if (controller.signal.aborted || !fragment.querySelector('[data-morph-running="true"]')) done();
        });
        if (!controller.signal.aborted && dialog.open) {
          for (const target of fragmentScrollers(fragment, scroller)) {
            if (
              !(await positionFragment(
                target,
                fragment,
                FRAGMENT_POSITION_BASE_DURATION_MS / slideAnimation.speed,
                controller.signal,
              ))
            )
              break;
          }
        }
      } finally {
        if (fragmentScroll === controller) fragmentScroll = null;
      }
      return;
    }
    if (fragment === fragmentForStep(scroller, currentStep)) {
      // Subpassos da mesma equação mantêm o enquadramento existente.
      timelineInitial = false;
      step = targetStep;
      return;
    }
    const targetScrollers = fragmentScrollers(fragment, scroller);
    const horizontalScroller = fragmentHorizontalScroller(fragment, scroller);
    const controller = new AbortController();
    fragmentScroll = controller;
    try {
      let ready = true;
      for (const targetScroller of targetScrollers) {
        ready = await positionFragment(
          targetScroller,
          fragment,
          FRAGMENT_POSITION_BASE_DURATION_MS / slideAnimation.speed,
          controller.signal,
        );
        if (!ready) break;
      }
      if (ready && dialog.open) {
        if (horizontalScroller) {
          const left = horizontalRevealScrollLeft(horizontalScroller, fragment);
          horizontalScroller.scrollLeft = left;
        }
        timelineInitial = false;
        step = targetStep;
      }
    } finally {
      if (fragmentScroll === controller) fragmentScroll = null;
    }
  }

  /** Baixa, sem pressa, o que as cenas 3D do próximo slide precisam, para a virada não esperar a rede. */
  $effect(() => {
    if (!presentationOpen) return;
    const proximo = neighbourVisibleIndex(visibleIndexes, slideIndex, 1);
    const cenas = (proximo === undefined ? [] : editor.slides[proximo].blocks).flatMap((b) =>
      b.type === 'cena3d' ? [b.data] : [],
    );
    if (!cenas.length) return;
    const aquecer = () =>
      void import('../blocos/cena3d/preparar.ts').then(({ prepararCena3d }) => cenas.forEach(prepararCena3d));
    if (typeof requestIdleCallback !== 'function') {
      const id = setTimeout(aquecer, 800);
      return () => clearTimeout(id);
    }
    const id = requestIdleCallback(aquecer, { timeout: 4000 });
    return () => cancelIdleCallback(id);
  });

  /**
   * Esconde a barra de rolagem vertical fantasma quando todo o conteúdo VISÍVEL
   * cabe na tela (ex.: blocos futuros ainda ocultos com `opacity: 0` no modo revelar).
   */
  $effect(() => {
    if (!presentationOpen) return;
    void slideIndex;
    void currentStep;
    void slideAnimation.mode;
    void contentScale.value;
    void larguraJanela;
    void alturaJanela;
    void deveRolarConteudo;
    const frame = requestAnimationFrame(() => {
      const scroller = activeSlideScroller();
      if (!scroller) return;
      const semRolagemVisivel = visibleSlideScrollLimit(scroller) <= 4;
      scroller.toggleAttribute('data-sem-rolagem-visivel', semRolagemVisivel);
      if (semRolagemVisivel && scroller.scrollTop > 0) scroller.scrollTop = 0;
    });
    return () => cancelAnimationFrame(frame);
  });

  /** Rola o conteúdo excedente; a navegação retoma quando chega à borda. */
  function scrollWithinSlide(direction: 1 | -1, event: KeyboardEvent): boolean {
    if (!presentationNavigation.scrollBeforeAdvance) return false;
    const scroller = activeSlideScroller();
    if (!scroller) return false;
    if (
      direction < 0 &&
      currentStep > 0 &&
      fragmentForStep(scroller, currentStep - 1)?.querySelector('.nuwell-morph-equation')
    ) {
      // Voltar ao morph tem prioridade sobre rolar o slide para cima.
      return false;
    }
    const activeFragment = fragmentForStep(scroller, currentStep);
    if (activeFragment) {
      for (const inner of scrollableAncestors(activeFragment, scroller)) {
        const bounds = inner.getBoundingClientRect();
        const rect = activeFragment.getBoundingClientRect();
        const horizontalMax = inner.scrollWidth - inner.clientWidth;
        const horizontalClips =
          horizontalMax > 4 && (direction > 0 ? rect.right > bounds.right + 2 : rect.left < bounds.left - 2);
        const horizontalCanMove = direction > 0 ? inner.scrollLeft < horizontalMax - 8 : inner.scrollLeft > 8;
        if (horizontalClips && horizontalCanMove) {
          event.preventDefault();
          inner.scrollTo({
            left: Math.max(
              0,
              Math.min(horizontalMax, inner.scrollLeft + direction * inner.clientWidth * HORIZONTAL_SCROLL_PAGE_RATIO),
            ),
            behavior: 'smooth',
          });
          return true;
        }
        const maxTop = inner.scrollHeight - inner.clientHeight;
        const canMove = direction > 0 ? inner.scrollTop < maxTop - 8 : inner.scrollTop > 8;
        const verticallyClips = direction > 0 ? rect.bottom > bounds.bottom + 2 : rect.top < bounds.top - 2;
        if (!canMove || !verticallyClips) continue;
        event.preventDefault();
        inner.scrollTo({
          top: fragmentPageScrollTop(inner, activeFragment, direction),
          behavior: 'smooth',
        });
        return true;
      }
    }
    const limit = visibleSlideScrollLimit(scroller);
    if (limit <= 4) return false;

    const atEdge = direction > 0 ? limit - scroller.scrollTop < 8 : scroller.scrollTop < 8;
    if (atEdge) return false;

    event.preventDefault();
    const top = Math.max(
      0,
      Math.min(limit, scroller.scrollTop + direction * scroller.clientHeight * VERTICAL_SCROLL_PAGE_RATIO),
    );
    scroller.scrollTo({ top, behavior: 'smooth' });
    return true;
  }

  async function transitionWithFlow(
    clone: HTMLElement,
    direction: 'forward' | 'backward',
    restoreScroll: () => void,
    presetOverride?: PresetDeTransicao,
    speedOverride?: number,
  ) {
    if (!viewport || !camera || !leavingLayer || !liveScene || !flowLayers) return;
    const scene = liveScene;
    const presetAtivo = presetOverride ?? slideTransition.transition;
    const speedAtivo = speedOverride ?? slideTransition.speed;
    // eslint-disable-next-line svelte/no-dom-manipulating -- camada de transição alimentada pelo motor externo de fluxo
    leavingLayer.replaceChildren(clone);
    restoreScroll();
    if (presetAtivo !== 'slide-x' && presetAtivo !== 'slide-y') {
      markSlideFlowPieces(scene, presetAtivo === 'editorial' ? 'blocks' : 'fragments');
    }
    let complete!: () => void;
    const finished = new Promise<void>((resolve) => {
      complete = resolve;
    });
    cancelActiveTransition = complete;
    const engine = createFlowEngine({
      viewport,
      layers: { camera, transitionLayer: flowLayers, cover, fxLayer, motifLayer },
      scenes: [leavingLayer, scene],
      presets: PRESETS,
      initialPreset: presetAtivo,
      speed: () => 1 / speedAtivo,
      travelEl: () => scene.querySelector<HTMLElement>('.deck-slide') ?? viewport,
      onSceneChange: complete,
    });
    flowEngine = engine;
    engine.setPair(leavingLayer, liveScene);
    engine.goTo(1, direction);
    await finished;
    cancelActiveTransition = null;
    if (flowEngine === engine) flowEngine = null;
    engine.destroy();
    // eslint-disable-next-line svelte/no-dom-manipulating -- camada de transição alimentada pelo motor externo de fluxo
    leavingLayer.replaceChildren();
    clearSlideFlowPieces(scene);
    window.dispatchEvent(new Event('resize'));
  }

  async function transitionWithSwiper(
    clone: HTMLElement,
    direction: 'forward' | 'backward',
    restoreScroll: () => void,
  ) {
    await syncSwiper();
    if (!swiperDeck || !swiperLiveFace) return;
    clone.removeAttribute('id');
    clone.removeAttribute('data-math-interaction-root');
    clone.setAttribute('aria-hidden', 'true');
    await swiperDeck.animate(direction, clone, restoreScroll);
  }

  async function goTo(nextIndex: number, direction: number, automatic = false) {
    if (
      transitioning ||
      nextIndex < 0 ||
      nextIndex >= editor.slides.length ||
      editor.slides[nextIndex]?.hidden ||
      nextIndex === slideIndex
    )
      return;
    fragmentScroll?.abort();
    fragmentScroll = null;
    if (!automatic) {
      clearAutoAdvanceTimeout();
      pendingTimerAdvance = false;
    }
    transitioning = true;
    const oldRendered = activeSlideElement();
    const transicaoLinha = transicaoEntreSlidesTimeline(
      editor.slides,
      editor.slides[slideIndex].id,
      editor.slides[nextIndex].id,
    );
    const reduced =
      typeof window !== 'undefined' && (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);
    const nextTransition = resolveSlideTransition(editor.slides[nextIndex], presentationMotion);
    const nextPosition = mapa2d.porIndice[visibleIndexes.indexOf(nextIndex)];
    const preset: PresetDeTransicao = transicaoLinha
      ? reduced
        ? 'none'
        : transicaoLinha.preset
      : nextTransition.transition === 'slide'
        ? reduced
          ? 'none'
          : nextPosition?.col === pos2d.col
            ? 'slide-y'
            : 'slide-x'
        : nextTransition.transition;
    let clone: HTMLElement | null = null;
    let restoreScroll = () => {};
    if (preset !== 'none' && oldRendered) {
      if (transicaoLinha) {
        const linhaDom = oldRendered.querySelector<HTMLElement>('.timeline');
        const progresso = linhaDom?.querySelector<SVGLineElement>('.progresso');
        if (linhaDom && progresso) {
          const vertical = linhaDom.dataset.timelineOrientacao === 'vertical';
          const escalaAlvo = direction > 0 ? 1 : 0;
          progresso.style.transform = vertical ? `scaleY(${escalaAlvo})` : `scaleX(${escalaAlvo})`;
          if (linhaDom.classList.contains('animar')) {
            await new Promise<void>((resolve) => setTimeout(resolve, 230));
          }
          if (!dialog?.open) {
            transitioning = false;
            return;
          }
        }
      }
      // Cubo, flip e deslize contínuo de linha mantêm o slide inteiro sem fatiar spans.
      if (preset !== 'cube' && preset !== 'flip' && preset !== 'slide-x' && preset !== 'slide-y') {
        markSlideFlowPieces(oldRendered, preset === 'editorial' ? 'blocks' : 'fragments');
      }
      clone = oldRendered.cloneNode(true) as HTMLElement;
      clone.setAttribute('data-presentation-static', '');
      prepararPostersClonados(oldRendered, clone);
      restoreScroll = preserveCloneScroll(oldRendered, clone);
      clone.removeAttribute('id');
      clone.removeAttribute('data-math-interaction-root');
      clone.setAttribute('aria-hidden', 'true');
    }

    slideIndex = nextIndex;
    step = direction > 0 ? 0 : Math.max(0, countFragmentSteps(editor.slides[nextIndex]) - 1);
    timelineInitial = transicaoLinha ? false : visitedSlides.has(nextIndex);
    const usarTransicaoLinha = Boolean(transicaoLinha && preset !== 'none');
    if (usarTransicaoLinha && isThreeDimensional) destroySwiper();
    transicaoLinhaAtiva = usarTransicaoLinha;
    visitedSlides.add(nextIndex);
    await tick();
    // Encaixa os blocos (ex.: código, tabela, lista) antes de iniciar a transição,
    // evitando que o slide entre em zoom 100% e só encolha depois que a animação termina.
    activeSlideElement()
      ?.querySelectorAll<HTMLElement>('[data-block]')
      .forEach((block) => {
        block.dispatchEvent(new Event('contentgeometryfitnow'));
      });
    prepareIncomingSlideScroll(direction);
    try {
      if (!clone || preset === 'none') return;
      if (!transicaoLinha && (preset === 'cube' || preset === 'flip')) {
        await transitionWithSwiper(clone, direction > 0 ? 'forward' : 'backward', restoreScroll);
      } else {
        await transitionWithFlow(
          clone,
          direction > 0 ? 'forward' : 'backward',
          restoreScroll,
          preset,
          nextTransition.speed,
        );
      }
    } catch {
      // O deck pode ser desmontado no meio da transição (fechar o diálogo, mudar o
      // modo do preset): o `finally` já devolve o estado; a falha não deve ecoar
      // como rejeição perdida nos `void goTo(...)`.
    } finally {
      cancelActiveTransition = null;
      if (flowEngine) {
        flowEngine.destroy();
        flowEngine = null;
      }
      // eslint-disable-next-line svelte/no-dom-manipulating -- limpeza das camadas externas do motor de fluxo/Swiper
      leavingLayer?.replaceChildren();
      // eslint-disable-next-line svelte/no-dom-manipulating -- limpeza dos clones externos do Swiper
      cloneForwardFace?.replaceChildren();
      // eslint-disable-next-line svelte/no-dom-manipulating -- limpeza dos clones externos do Swiper
      cloneBackFace?.replaceChildren();
      viewport?.removeAttribute('data-flow-body');
      if (liveScene) clearSlideFlowPieces(liveScene);
      if (swiperLiveFace) clearSlideFlowPieces(swiperLiveFace);
      const religarSwiper = transicaoLinhaAtiva && isThreeDimensional;
      transicaoLinhaAtiva = false;
      transitioning = false;
      if (religarSwiper) {
        await tick();
        await syncSwiper();
      }
      if (pendingTimerAdvance && dialog?.open) {
        pendingTimerAdvance = false;
        queueMicrotask(() => {
          const nextIndex = neighbourVisibleIndex(visibleIndexes, slideIndex, 1);
          if (nextIndex !== undefined) void goTo(nextIndex, 1, true);
        });
      } else if (automatic) {
        scheduleNextAutoAdvance();
      } else if (presentationOpen && autoAdvanceEnabled) {
        resetAutoAdvanceTimeline();
      }
    }
  }

  const visibleSlides = $derived(visibleIndexes.map((idx) => editor.slides[idx]));
  const mapa2d = $derived(construirMapa2D(visibleSlides));
  const pos2d = $derived(posicao2D(mapa2d, Math.max(0, visiblePosition)));

  /** Muda um subpasso do slide ativo; `false` quando não há subpasso naquela direção. */
  function changeFragmentStep(delta: -1 | 1): boolean {
    if (slideAnimation.mode === 'static') return false;
    if (delta === 1 ? step >= stepCount - 1 : step <= 0) return false;
    void changeFragment(step + delta);
    return true;
  }

  function forward() {
    if (fragmentScroll || transitioning) return;
    if (changeFragmentStep(1)) return;
    const nextIndex = neighbourVisibleIndex(visibleIndexes, slideIndex, 1);
    if (nextIndex !== undefined) void goTo(nextIndex, 1);
  }

  function backward() {
    if (fragmentScroll || transitioning) return;
    if (changeFragmentStep(-1)) return;
    const previousIndex = neighbourVisibleIndex(visibleIndexes, slideIndex, -1);
    if (previousIndex !== undefined) void goTo(previousIndex, -1);
  }

  function navigateHorizontal(delta: -1 | 1) {
    if (fragmentScroll || transitioning) return;
    if (changeFragmentStep(delta)) return;
    const targetVisiblePos = moverHorizontal(mapa2d, Math.max(0, visiblePosition), delta);
    const targetIndex = visibleIndexes[targetVisiblePos];
    if (targetIndex !== undefined && targetIndex !== slideIndex) {
      void goTo(targetIndex, delta);
    }
  }

  function navigateVertical(delta: -1 | 1) {
    if (fragmentScroll || transitioning) return;
    if (changeFragmentStep(delta)) return;
    const targetVisiblePos = moverVertical(mapa2d, Math.max(0, visiblePosition), delta);
    const targetIndex = visibleIndexes[targetVisiblePos];
    if (targetIndex !== undefined && targetIndex !== slideIndex) {
      void goTo(targetIndex, delta);
    }
  }

  /**
   * Teclas de avanço/retorno: primeiro rolam o conteúdo excedente do slide e só
   * então navegam. `moverNoMapa` é usado apenas quando o deck tem sub-slides.
   */
  function navegarComTecla(event: KeyboardEvent, direction: 1 | -1, moverNoMapa: (delta: -1 | 1) => void) {
    if (fragmentScroll) {
      event.preventDefault();
      return;
    }
    if (scrollWithinSlide(direction, event)) return;
    event.preventDefault();
    if (mapa2d.temSubslides) moverNoMapa(direction);
    else if (direction === 1) forward();
    else backward();
  }

  function alternarTelaApagada(tom: 'preta' | 'branca') {
    telaApagada = telaApagada === tom ? null : tom;
  }

  function abrirGrade() {
    gradeFoco = Math.max(0, visiblePosition);
    gradeAberta = true;
    void tick().then(() => focarNaGrade(gradeFoco));
  }

  function fecharGrade() {
    gradeAberta = false;
  }

  function focarNaGrade(posicao: number) {
    dialog?.querySelector<HTMLElement>(`[data-grade-pos="${posicao}"]`)?.focus({ preventScroll: true });
  }

  function moverNaGrade(passo: number) {
    const total = visibleIndexes.length;
    if (!total) return;
    gradeFoco = (gradeFoco + passo + total) % total;
    focarNaGrade(gradeFoco);
  }

  function irParaGrade(posicao: number) {
    const indice = visibleIndexes[posicao];
    if (indice === undefined) return;
    gradeAberta = false;
    void goTo(indice, posicao >= visiblePosition ? 1 : -1);
  }

  /** Colunas reais da grade aberta, para ↑/↓ pularem uma linha inteira. */
  function colunasDaGrade(): number {
    const grade = dialog?.querySelector<HTMLElement>('.present-slide-grid');
    if (!grade) return 4;
    return Math.max(1, getComputedStyle(grade).gridTemplateColumns.split(' ').filter(Boolean).length);
  }

  function onKeydown(event: KeyboardEvent) {
    // Com o cheatsheet ou outra janela por cima, o teclado é dela.
    const janelaDoEvento = event.target instanceof Element ? event.target.closest('dialog[open]') : null;
    if (janelaDoEvento && janelaDoEvento !== dialog) return;
    if (event.key === 'Escape') {
      if (gradeAberta) {
        event.preventDefault();
        gradeAberta = false;
        return;
      }
      if (sessaoAberta) {
        event.preventDefault();
        sessaoAberta = false;
        return;
      }
      if (telaApagada) {
        event.preventDefault();
        telaApagada = null;
        return;
      }
      if (dialog?.querySelector('dialog[open], .lam-lightbox') || document.querySelector('.lam-lightbox')) {
        return;
      }
      escapePressedWhileOpen = true;
      if (dialog?.open) {
        event.preventDefault();
        dialog.close();
      }
      return;
    }
    const target = event.target;
    const isTextEntry = target instanceof HTMLElement && target.closest('input,textarea,[contenteditable="true"]');
    if (editor.timerEnabled && event.key.toLowerCase() === 't' && !isTextEntry) {
      event.preventDefault();
      timerHoldExpanded = true;
      return;
    }
    if (!isTextEntry && !event.ctrlKey && !event.metaKey && !event.altKey) {
      const k = event.key.toLowerCase();
      if (event.key === '?') {
        event.preventDefault();
        atalhosDaAjuda.alternar();
        return;
      }
      if (gradeAberta) {
        const colunas = colunasDaGrade();
        const passo =
          event.key === 'ArrowRight'
            ? 1
            : event.key === 'ArrowLeft'
              ? -1
              : event.key === 'ArrowDown'
                ? colunas
                : event.key === 'ArrowUp'
                  ? -colunas
                  : 0;
        if (passo) {
          event.preventDefault();
          moverNaGrade(passo);
          return;
        }
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          irParaGrade(gradeFoco);
        }
        return;
      }
      if (k === 'b' || k === 'w') {
        event.preventDefault();
        alternarTelaApagada(k === 'b' ? 'preta' : 'branca');
        return;
      }
      if (k === 'g') {
        event.preventDefault();
        if (gradeAberta) fecharGrade();
        else abrirGrade();
        return;
      }
      if (k === 'q' && podeMostrarSessao) {
        event.preventDefault();
        sessaoAberta = !sessaoAberta;
        return;
      }
      if (k === 'n' && notasDoSlide) {
        event.preventDefault();
        if (event.repeat) return;
        notasKeyDownAt = Date.now();
        notasAntesDaTecla = notasVisiveis;
        if (!notasVisiveis) notasHoldAtivo = true;
        return;
      }
      if (k === 'l' && temImagemNoSlide) {
        event.preventDefault();
        lupaAtiva = !lupaAtiva;
        return;
      }
    }
    if (
      event.target instanceof HTMLElement &&
      event.target.closest('button,select,input,textarea,[contenteditable="true"]')
    )
      return;
    if (event.key === ' ') {
      if (fragmentScroll) {
        event.preventDefault();
        return;
      }
      event.preventDefault();
      forward();
    } else if (event.key === 'ArrowRight') {
      navegarComTecla(event, 1, navigateHorizontal);
    } else if (event.key === 'PageDown') {
      // PageDown é avanço linear (como Espaço), inclusive dentro de uma pilha de
      // sub-slides: não pode saltar a coluna vertical inteira como o ArrowRight.
      navegarComTecla(event, 1, forward);
    } else if (event.key === 'ArrowLeft') {
      navegarComTecla(event, -1, navigateHorizontal);
    } else if (event.key === 'PageUp') {
      navegarComTecla(event, -1, backward);
    } else if (event.key === 'ArrowDown') {
      navegarComTecla(event, 1, navigateVertical);
    } else if (event.key === 'ArrowUp') {
      navegarComTecla(event, -1, navigateVertical);
    }
  }

  function onKeyup(event: KeyboardEvent) {
    const k = event.key.toLowerCase();
    if (k === 't') timerHoldExpanded = false;
    if (k === 'n' && notasKeyDownAt !== null) {
      const segurou = Date.now() - notasKeyDownAt >= NOTES_HOLD_THRESHOLD_MS;
      notasKeyDownAt = null;
      notasHoldAtivo = false;
      if (segurou) notasVisiveis = false;
      else notasVisiveis = !notasAntesDaTecla;
    }
  }

  function onWindowBlur() {
    timerHoldExpanded = false;
    notasHoldAtivo = false;
    notasKeyDownAt = null;
  }

  function togglePresentationTimer() {
    const { running, finished, secondsLeft, totalSeconds } = presentationTimer.snapshot;
    if (finished || secondsLeft <= 0) presentationTimer.setSeconds(totalSeconds);
    if (running) {
      presentationTimer.pause();
      clearAutoAdvanceTimeout();
      pendingTimerAdvance = false;
    } else {
      presentationTimer.start();
      if (autoAdvanceEnabled) untrack(() => resetAutoAdvanceTimeline());
    }
  }

  function resetPresentationTimer() {
    presentationTimer.reset();
    presentationTimer.start();
    if (autoAdvanceEnabled) {
      untrack(() => resetAutoAdvanceTimeline());
    }
  }

  function onClose() {
    void closeCodeActivitySession();
    fragmentScroll?.abort();
    fragmentScroll = null;
    editor.active = Math.max(0, Math.min(slideIndex, editor.slides.length - 1));
    presentationOpen = false;
    timerHoldExpanded = false;
    notasVisiveis = false;
    notasHoldAtivo = false;
    notasKeyDownAt = null;
    lupaAtiva = false;
    telaApagada = null;
    gradeAberta = false;
    sessaoAberta = false;
    estadoResolucao.fechar();
    if (document.fullscreenElement === document.documentElement) void document.exitFullscreen().catch(() => {});
    clearAutoAdvanceTimeout();
    pendingTimerAdvance = false;
    cancelActiveTransition?.();
    cancelActiveTransition = null;
    flowEngine?.destroy();
    flowEngine = null;
    destroySwiper();
    // eslint-disable-next-line svelte/no-dom-manipulating -- limpeza da camada externa do motor de fluxo ao fechar
    leavingLayer?.replaceChildren();
    viewport?.removeAttribute('data-flow-body');
    transitioning = false;
    (previousFocus as HTMLElement | null)?.focus();
  }

  function onFullscreenChange() {
    if (!presentationOpen || !dialog?.open) return;
    if (document.fullscreenElement === document.documentElement) {
      enteredFullscreen = true;
      return;
    }
    if (!enteredFullscreen) return;
    enteredFullscreen = false;
    // Ignora apenas reversão imediata do gerenciador de janelas logo após abrir (< 250ms)
    // quando o usuário não pressionou Escape. Qualquer saída de tela cheia fecha a apresentação.
    if (
      !fullscreenPreexisting &&
      !escapePressedWhileOpen &&
      performance.now() - openedAt < FULLSCREEN_REVERT_GRACE_MS
    ) {
      return;
    }
    dialog.close();
  }
  let toqueInicial: { x: number; y: number } | null = null;
  function onTouchStart(event: TouchEvent) {
    if (event.touches.length !== 1) {
      toqueInicial = null;
      return;
    }
    const target = event.target instanceof HTMLElement ? event.target : null;
    if (target?.closest('button,a,input,select,textarea,[contenteditable="true"],[data-timeline-evento]')) {
      toqueInicial = null;
      return;
    }
    toqueInicial = { x: event.touches[0]!.clientX, y: event.touches[0]!.clientY };
  }
  function onTouchEnd(event: TouchEvent) {
    if (!toqueInicial || fragmentScroll || transitioning || event.changedTouches.length !== 1) {
      toqueInicial = null;
      return;
    }
    const dx = event.changedTouches[0]!.clientX - toqueInicial.x;
    const dy = event.changedTouches[0]!.clientY - toqueInicial.y;
    toqueInicial = null;
    if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      if (mapa2d.temSubslides) navigateHorizontal(dx < 0 ? 1 : -1);
      else if (dx < 0) forward();
      else backward();
    } else if (Math.abs(dy) > 48 && Math.abs(dy) > Math.abs(dx) * 1.2) {
      if (mapa2d.temSubslides) navigateVertical(dy < 0 ? 1 : -1);
      else if (dy < 0) forward();
      else backward();
    }
  }
</script>

<svelte:window
  bind:innerWidth={larguraJanela}
  bind:innerHeight={alturaJanela}
  onkeydown={(event) => dialog?.open && onKeydown(event)}
  onkeyup={onKeyup}
  onblur={onWindowBlur}
/>
<svelte:document onfullscreenchange={onFullscreenChange} />

{#snippet slideApresentado()}
  <DeckSlide
    projeto={autossave.nome || ''}
    {slide}
    equationNumbers={numeracaoEquacoes}
    figureNumbers={numeracaoFiguras}
    class="present-rendered-slide"
    alturaAcompanha={deveRolarConteudo}
    showLabels={editor.showSlideLabels}
    onstartcodeactivity={handleStartCodeActivity}
    onstartactivity={handleStartActivity}
    onendactivity={() => {
      void encerrarAtividadeInterativa();
    }}
    presentation={{
      active: presentationOpen && !transitioning,
      mode: slideAnimation.mode,
      step: currentStep,
      timelineInitial,
      granularity: slideAnimation.granularity,
      appearStyle: slideAnimation.appearStyle,
      spotlightStyle: slideAnimation.spotlightStyle,
      speed: slideAnimation.speed,
      equationMorph,
      equationMorphStyle: slideAnimation.equationMorphStyle,
      equationMorphCompletionView: slideAnimation.equationMorphCompletionView,
    }}
    imageLoading="eager"
  />
{/snippet}
<dialog
  bind:this={dialog}
  id="presentation-dialog"
  tabindex="-1"
  class:is-fullscreen={presentationOpen}
  style:--slide-ratio={String(proporcaoApresentada)}
  style:--deck-content-scale={contentScale.css}
  style:--presentation-surround-intensity={`${presentationSurround.intensity}%`}
  aria-label={idioma.atual === 'pt-BR' ? 'Apresentação' : t('presentation.title')}
  onclose={onClose}
  ontouchstart={onTouchStart}
  ontouchend={onTouchEnd}
>
  <div class="present-canvas">
    <div
      bind:this={viewport}
      class="present-transition-viewport"
      data-flow-body={undefined}
      data-flow-engine={isThreeDimensional && !transicaoLinhaAtiva ? 'false' : 'true'}
    >
      <div bind:this={camera} class="present-flow-camera">
        {#if isThreeDimensional && !transicaoLinhaAtiva}
          <div bind:this={swiperRoot} class="swiper present-swiper-deck">
            <div class="swiper-wrapper">
              <div bind:this={cloneForwardFace} class="swiper-slide present-swiper-face"></div>
              <div bind:this={swiperLiveFace} class="swiper-slide present-swiper-face">
                {#key slide.id}{@render slideApresentado()}{/key}
              </div>
              <div bind:this={cloneBackFace} class="swiper-slide present-swiper-face"></div>
            </div>
          </div>
        {:else}
          <div bind:this={leavingLayer} class="present-flow-leaving"></div>
          <div bind:this={liveScene} class="present-flow-live">
            {#key slide.id}{@render slideApresentado()}{/key}
          </div>
        {/if}
        <div bind:this={flowLayers} class="present-flow-layers">
          <div bind:this={motifLayer} class="present-flow-motif"></div>
          <div bind:this={cover} class="present-flow-cover"></div>
          <div bind:this={fxLayer} class="present-flow-fx"></div>
        </div>
      </div>
      <div
        class="presentation-end-tint"
        class:is-active={editor.timerEnabled &&
          (presentationTimer.snapshot.finished || presentationTimer.snapshot.secondsLeft <= 0)}
        aria-hidden="true"
      ></div>
    </div>
  </div>
  {#if lacunasAlvoApresentacao}
    <ConfigurarAtividadeLacunasDialog
      open={true}
      sourceCode={lacunasAlvoApresentacao.block.data.codigo}
      language={lacunasAlvoApresentacao.block.data.linguagem}
      defaultTitle={lacunasAlvoApresentacao.block.data.titulo || ''}
      onclose={() => {
        lacunasAlvoApresentacao = null;
      }}
      onstart={confirmarLacunasApresentacao}
    />
  {/if}
  {#if presentationOpen && presentationSurround.image}
    <div class="presentation-surround-image" aria-hidden="true">
      <img
        class="surround-image-mark"
        src={presentationSurround.image}
        alt=""
        data-position={presentationSurround.imagePosition}
        style:--presentation-image-size={`${presentationSurround.imageSize}vw`}
        style:--presentation-image-opacity={String(presentationSurround.imageOpacity / 100)}
      />
    </div>
  {/if}
  <footer
    class="present-controls"
    aria-label={idioma.atual === 'pt-BR' ? 'Controles da apresentação' : 'Presentation controls'}
  >
    <div class="present-navigation-dock">
      {#if editor.timerEnabled}
        <div class="presentation-timer-control" class:is-expanded={timerHoldExpanded}>
          <button
            class="presentation-timer-ring"
            class:is-paused={!presentationTimer.snapshot.running}
            class:is-expanded={timerHoldExpanded}
            class:is-finished={timerFinished}
            type="button"
            onclick={togglePresentationTimer}
            style:--timer-progress={timerProgress}
            style:--timer-ring-active={timerRingColor}
            aria-label={`${idioma.atual === 'pt-BR' ? (presentationTimer.snapshot.running ? 'Pausar cronômetro' : 'Iniciar cronômetro') : presentationTimer.snapshot.running ? 'Pause timer' : 'Start timer'}. ${t('timer.label')}: ${timerLabel}`}
            title={idioma.atual === 'pt-BR' ? 'Clique para iniciar ou pausar' : 'Click to start or pause'}
          >
            <span class="presentation-timer-ring-inner">
              <time role="timer" aria-live="off" aria-label={`${t('timer.label')}: ${timerLabel}`}>{timerLabel}</time>
            </span>
          </button>
          {#if timerFinished}<span class="presentation-timer-ended">{t('timer.finished')}</span>{/if}
          <button
            class="presentation-timer-reset"
            type="button"
            onclick={resetPresentationTimer}
            aria-label={idioma.atual === 'pt-BR' ? 'Reiniciar cronômetro' : 'Reset timer'}
            title={idioma.atual === 'pt-BR' ? 'Reiniciar cronômetro' : 'Reset timer'}
          >
            <Icon name="reset" />
          </button>
        </div>
      {/if}
      {#if editor.showSlideCounter}
        <output
          class="present-slide-counter"
          class:is-expanded={timerHoldExpanded && editor.timerEnabled}
          aria-live="polite"
          aria-label={idioma.atual === 'pt-BR'
            ? `Slide ${mapa2d.temSubslides ? pos2d.rotulo : visiblePosition + 1} de ${visibleIndexes.length}`
            : `Slide ${mapa2d.temSubslides ? pos2d.rotulo : visiblePosition + 1} of ${visibleIndexes.length}`}
        >
          {mapa2d.temSubslides ? pos2d.rotulo : visiblePosition + 1} / {visibleIndexes.length}
        </output>
      {/if}
      {#if mapa2d.temSubslides && (pos2d.podeSubir || pos2d.podeDescer)}
        <button
          type="button"
          class="present-tool-btn"
          disabled={!pos2d.podeSubir}
          aria-label={idioma.atual === 'pt-BR' ? 'Sub-slide anterior (↑)' : 'Previous sub-slide (↑)'}
          title={idioma.atual === 'pt-BR' ? 'Sub-slide anterior (↑)' : 'Previous sub-slide (↑)'}
          onclick={() => navigateVertical(-1)}
        >
          ↑
        </button>
        <button
          type="button"
          class="present-tool-btn"
          disabled={!pos2d.podeDescer}
          aria-label={idioma.atual === 'pt-BR' ? 'Próximo sub-slide (↓)' : 'Next sub-slide (↓)'}
          title={idioma.atual === 'pt-BR' ? 'Próximo sub-slide (↓)' : 'Next sub-slide (↓)'}
          onclick={() => navigateVertical(1)}
        >
          ↓
        </button>
      {/if}
      {#if podeMostrarBotaoSessao}
        <button
          type="button"
          class="present-tool-btn"
          class:is-active={sessaoAberta}
          aria-pressed={sessaoAberta}
          aria-label={idioma.atual === 'pt-BR' ? 'Sessão ao vivo e QR Code (Q)' : 'Live session and QR Code (Q)'}
          title={idioma.atual === 'pt-BR' ? 'Sessão ao vivo e QR Code (Q)' : 'Live session and QR Code (Q)'}
          onclick={() => (sessaoAberta = !sessaoAberta)}
        >
          <Icon name="presentation" /><span>{idioma.atual === 'pt-BR' ? 'Sessão' : 'Live'}</span>
        </button>
      {/if}
      {#if temImagemNoSlide}
        <button
          type="button"
          class="present-tool-btn"
          class:is-active={lupaAtiva}
          aria-pressed={lupaAtiva}
          aria-label={idioma.atual === 'pt-BR' ? 'Lupa em imagens (L)' : 'Image magnifier (L)'}
          title={idioma.atual === 'pt-BR' ? 'Lupa em imagens (L)' : 'Image magnifier (L)'}
          onclick={() => (lupaAtiva = !lupaAtiva)}
        >
          <Icon name="search" /><span>{idioma.atual === 'pt-BR' ? 'Lupa' : 'Loupe'}</span>
        </button>
      {/if}
      <ContentScaleDock />
    </div>
  </footer>
  {#if telaApagada}
    <div class="present-screen-blank" data-tone={telaApagada} aria-hidden="true"></div>
  {/if}
  {#if gradeAberta}
    <div
      class="present-slide-grid-overlay"
      role="dialog"
      aria-label={idioma.atual === 'pt-BR' ? 'Grade de slides' : 'Slide grid'}
    >
      <header class="present-slide-grid-head">
        <strong>{idioma.atual === 'pt-BR' ? 'Ir para o slide' : 'Go to slide'}</strong>
        <span class="present-slide-grid-position">{gradeFoco + 1} / {visibleIndexes.length}</span>
        <button
          type="button"
          class="present-slide-grid-close"
          aria-label={idioma.atual === 'pt-BR' ? 'Fechar a grade (Esc)' : 'Close the grid (Esc)'}
          title={idioma.atual === 'pt-BR' ? 'Fechar a grade (Esc)' : 'Close the grid (Esc)'}
          onclick={fecharGrade}
        >
          <Icon name="close" />
        </button>
      </header>
      <div class="present-slide-grid" role="listbox" aria-label={idioma.atual === 'pt-BR' ? 'Slides' : 'Slides'}>
        {#each visibleIndexes as index, posicao (index)}
          {@const slideDaGrade = editor.slides[index]!}
          <button
            type="button"
            role="option"
            aria-selected={index === slideIndex}
            class="present-slide-grid-item"
            class:is-current={index === slideIndex}
            data-grade-pos={posicao}
            onclick={() => irParaGrade(posicao)}
            onfocus={() => (gradeFoco = posicao)}
          >
            <span class="present-slide-grid-number">
              {mapa2d.temSubslides ? posicao2D(mapa2d, posicao).rotulo : posicao + 1}
            </span>
            <span class="present-slide-grid-thumb">
              <LazySlide
                projeto={autossave.nome || ''}
                slide={slideDaGrade}
                ariaHidden
                showLabels={false}
                alturaAcompanha={deveRolarConteudo}
                equationNumbers={numeracaoEquacoes}
                figureNumbers={numeracaoFiguras}
              />
            </span>
          </button>
        {/each}
      </div>
      <p class="present-slide-grid-hint">
        {idioma.atual === 'pt-BR'
          ? 'Setas navegam · Enter pula para o slide · Esc fecha'
          : 'Arrows navigate · Enter jumps to the slide · Esc closes'}
      </p>
    </div>
  {/if}
  {#if sessaoAberta && podeMostrarSessao}
    <div
      class="present-live-session"
      role="dialog"
      aria-label={idioma.atual === 'pt-BR' ? 'Sessão ao vivo' : 'Live session'}
    >
      <header class="present-live-head">
        <strong>{idioma.atual === 'pt-BR' ? 'Sessão ao vivo' : 'Live session'}</strong>
        <button
          type="button"
          class="present-live-close"
          aria-label={idioma.atual === 'pt-BR' ? 'Fechar a sessão ao vivo (Esc)' : 'Close the live session (Esc)'}
          title={idioma.atual === 'pt-BR' ? 'Fechar (Esc)' : 'Close (Esc)'}
          onclick={() => (sessaoAberta = false)}
        >
          <Icon name="close" />
        </button>
      </header>
      {#if codigoDaSessao}
        <p class="present-live-label">{idioma.atual === 'pt-BR' ? 'Código para entrar' : 'Join code'}</p>
        <p class="present-live-code" aria-live="polite">{codigoFormatado}</p>
        <div class="present-live-qr">
          <QrCode
            texto={textoDoQr}
            rotulo={idioma.atual === 'pt-BR'
              ? `QR Code para entrar na sessão com o código ${codigoFormatado}`
              : `QR Code to join the session with code ${codigoFormatado}`}
          />
        </div>
        <p class="present-live-url">{urlDeEntrada}</p>
        <p class="present-live-students">
          {idioma.atual === 'pt-BR'
            ? `${alunosConectados} ${alunosConectados === 1 ? 'aluno' : 'alunos'} na atividade`
            : `${alunosConectados} ${alunosConectados === 1 ? 'student' : 'students'} in the activity`}
        </p>
        <button
          type="button"
          class="present-live-toggle"
          class:is-paused={pausaDaSessao.pausada}
          disabled={pausaDaSessao.ocupado}
          onclick={() => void pausaDaSessao.alternar()}
        >
          {pausaDaSessao.pausada
            ? idioma.atual === 'pt-BR'
              ? 'Retomar sessão'
              : 'Resume session'
            : idioma.atual === 'pt-BR'
              ? 'Pausar sessão'
              : 'Pause session'}
        </button>
        {#if pausaDaSessao.erro}<p class="present-live-error" role="alert">{pausaDaSessao.erro}</p>{/if}
      {:else}
        <p class="present-live-empty">
          {idioma.atual === 'pt-BR'
            ? 'Nenhuma sessão ao vivo ativa. Inicie uma atividade para gerar o código e o QR.'
            : 'No live session yet. Start an activity to generate the code and the QR.'}
        </p>
      {/if}
    </div>
  {/if}
  {#if presentationOpen && (notasVisiveis || notasHoldAtivo) && notasDoSlide}
    <aside
      class="present-speaker-notes"
      aria-label={idioma.atual === 'pt-BR' ? 'Notas do apresentador' : 'Speaker notes'}
    >
      <header>
        <strong>{idioma.atual === 'pt-BR' ? 'Notas do apresentador' : 'Speaker notes'}</strong>
        <button
          type="button"
          class="icon-control"
          aria-label={idioma.atual === 'pt-BR' ? 'Fechar notas' : 'Close notes'}
          onclick={() => {
            notasVisiveis = false;
            notasHoldAtivo = false;
          }}
        >
          <Icon name="close" />
        </button>
      </header>
      <p>{notasDoSlide}</p>
    </aside>
  {/if}
  {#if presentationOpen}
    <PresentationLoupeOverlay ativo={lupaAtiva} container={viewport} />
  {/if}
  {#if presentationOpen && liveActivityStore.monitorVisivel}
    <LiveActivityMonitor />
  {/if}
</dialog>
{#if launchError}
  <p class="presentation-launch-error" role="status">{launchError}</p>
{/if}

<style>
  .present-tool-btn {
    gap: 5px;
    min-height: 28px;
    padding: 4px 10px;
    border: 1px solid color-mix(in srgb, var(--line) 75%, transparent);
    border-radius: var(--radius-pill);
    background: color-mix(in srgb, var(--surface-hover) 78%, transparent);
    color: var(--ink);
    font-size: var(--font-size-sm);
    font-weight: 500;
    line-height: 1.2;
    white-space: nowrap;
    transition:
      background-color var(--motion-fast) ease,
      border-color var(--motion-fast) ease,
      color var(--motion-fast) ease;
  }

  .present-tool-btn :global(svg) {
    width: 14px;
    height: 14px;
    flex: 0 0 14px;
  }

  .present-tool-btn:hover:not(:disabled) {
    background: var(--selected);
    border-color: var(--accent-strong);
    color: var(--accent-ink);
  }

  .present-tool-btn:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }

  .present-tool-btn:disabled {
    opacity: 0.55;
    cursor: progress;
  }

  .present-tool-btn.is-active {
    background: var(--accent);
    border-color: var(--accent);
    color: var(--ink-inverse);
  }

  .present-tool-btn.is-active:hover:not(:disabled) {
    background: var(--accent-hover);
    border-color: var(--accent-hover);
    color: var(--ink-inverse);
  }

  .present-speaker-notes {
    position: fixed;
    inset-inline-end: max(16px, env(safe-area-inset-right));
    inset-block-end: max(68px, calc(env(safe-area-inset-bottom) + 66px));
    width: min(460px, calc(100vw - 32px));
    max-height: min(38vh, 300px);
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 12px 14px;
    border-radius: var(--radius-md);
    border: 1px solid color-mix(in srgb, var(--line) 80%, transparent);
    background: color-mix(in srgb, var(--panel) 92%, transparent);
    backdrop-filter: blur(10px);
    -webkit-backdrop-filter: blur(10px);
    color: var(--ink);
    box-shadow: var(--shadow-elevated);
    z-index: var(--layer-menu);
  }

  .present-speaker-notes header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding-bottom: 6px;
    border-bottom: 1px solid var(--line-soft);
    font-size: var(--font-size-sm);
    color: var(--muted);
  }

  .present-speaker-notes header .icon-control {
    width: 26px;
    height: 26px;
    min-height: 26px;
    padding: 4px;
    border: 0;
    border-radius: var(--radius-sm);
    background: transparent;
    color: var(--muted);
  }

  .present-speaker-notes header .icon-control:hover:not(:disabled) {
    background: var(--surface-hover);
    color: var(--ink);
  }

  .present-speaker-notes p {
    margin: 0;
    overflow: auto;
    white-space: pre-wrap;
    font-size: var(--font-size-md);
    line-height: 1.5;
  }

  @media (max-width: 700px) {
    .present-tool-btn {
      padding: 4px 7px;
    }

    .present-tool-btn span {
      display: none;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .present-tool-btn {
      transition: none;
    }
  }

  .present-screen-blank {
    position: fixed;
    inset: 0;
    z-index: var(--layer-slide-chrome);
    background: #000;
  }

  .present-screen-blank[data-tone='branca'] {
    background: #fff;
  }

  .present-slide-grid-overlay {
    position: fixed;
    inset: 0;
    z-index: var(--layer-menu);
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 18px clamp(14px, 3vw, 34px) 22px;
    background: color-mix(in srgb, var(--n-900) 82%, transparent);
    backdrop-filter: blur(8px);
    -webkit-backdrop-filter: blur(8px);
    color: var(--n-0);
    overflow: hidden;
  }

  .present-slide-grid-head {
    display: flex;
    align-items: center;
    gap: 12px;
    flex: 0 0 auto;
  }

  .present-slide-grid-head strong {
    font-size: var(--font-size-lg);
    font-weight: 650;
  }

  .present-slide-grid-position {
    margin-inline-start: auto;
    color: var(--n-300);
    font-size: var(--font-size-md);
    font-variant-numeric: tabular-nums;
  }

  .present-slide-grid-close,
  .present-live-close {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 34px;
    height: 34px;
    min-height: 34px;
    padding: 6px;
    border: 1px solid color-mix(in srgb, var(--n-0) 22%, transparent);
    border-radius: var(--radius-sm);
    background: color-mix(in srgb, var(--n-0) 10%, transparent);
    color: var(--n-0);
  }

  .present-slide-grid-close :global(svg),
  .present-live-close :global(svg) {
    width: 16px;
    height: 16px;
    flex-basis: 16px;
  }

  .present-slide-grid-close:hover:not(:disabled),
  .present-live-close:hover:not(:disabled) {
    background: color-mix(in srgb, var(--n-0) 20%, transparent);
  }

  .present-slide-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(132px, 1fr));
    gap: 12px;
    flex: 1 1 auto;
    min-height: 0;
    overflow: auto;
    padding: 4px;
  }

  .present-slide-grid-item {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-height: 0;
    padding: 4px;
    border: 1px solid transparent;
    border-radius: var(--radius-md);
    background: transparent;
    color: inherit;
  }

  .present-slide-grid-item:hover,
  .present-slide-grid-item:focus-visible {
    border-color: color-mix(in srgb, var(--n-0) 45%, transparent);
    background: color-mix(in srgb, var(--n-0) 10%, transparent);
    outline: none;
  }

  .present-slide-grid-item.is-current {
    border-color: var(--accent);
    box-shadow: 0 0 0 2px var(--accent);
  }

  .present-slide-grid-number {
    position: absolute;
    inset-block-start: 8px;
    inset-inline-start: 8px;
    z-index: var(--layer-slide-detail);
    padding: 1px 6px;
    border-radius: var(--radius-pill);
    background: color-mix(in srgb, var(--n-900) 72%, transparent);
    color: var(--n-0);
    font-size: var(--font-size-2xs);
    font-variant-numeric: tabular-nums;
  }

  .present-slide-grid-thumb {
    display: block;
    width: 100%;
    aspect-ratio: var(--slide-ratio, 1.7777778);
    overflow: hidden;
    border-radius: var(--radius-sm);
    background: var(--n-800);
  }

  .present-slide-grid-hint {
    flex: 0 0 auto;
    margin: 0;
    color: var(--n-300);
    font-size: var(--font-size-sm);
    text-align: center;
  }

  .present-live-session {
    position: fixed;
    inset-block-start: 50%;
    inset-inline-start: 50%;
    translate: -50% -50%;
    z-index: var(--layer-menu);
    width: min(560px, calc(100vw - 32px));
    max-height: calc(100dvh - 48px);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    padding: 16px 20px 20px;
    border: 1px solid var(--line);
    border-radius: var(--radius-lg, 10px);
    background: var(--panel);
    color: var(--ink);
    box-shadow: var(--shadow-elevated);
    overflow: auto;
  }

  .present-live-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    width: 100%;
  }

  .present-live-head strong {
    font-size: var(--font-size-lg);
    font-weight: 650;
  }

  .present-live-close {
    width: 30px;
    height: 30px;
    min-height: 30px;
    border-color: var(--line);
    background: var(--surface-sunken);
    color: var(--muted);
  }

  .present-live-close:hover:not(:disabled) {
    background: var(--surface-hover);
    color: var(--ink);
  }

  .present-live-label {
    margin: 4px 0 0;
    color: var(--muted);
    font-size: var(--font-size-sm);
    text-transform: uppercase;
    letter-spacing: 0.06em;
  }

  .present-live-code {
    margin: 0;
    color: var(--ink);
    font-family: var(--font-mono, monospace);
    font-size: clamp(2.2rem, 7vw, 4rem);
    font-weight: 700;
    letter-spacing: 0.14em;
    line-height: 1.1;
    text-align: center;
  }

  .present-live-qr {
    width: min(300px, 52vh, 70vw);
    padding: 8px;
    border-radius: var(--radius-md);
    background: #fff;
  }

  .present-live-qr :global(svg) {
    display: block;
    width: 100%;
    height: auto;
  }

  .present-live-url {
    margin: 0;
    max-width: 100%;
    overflow-wrap: anywhere;
    color: var(--muted);
    font-size: var(--font-size-sm);
    text-align: center;
  }

  .present-live-students {
    margin: 2px 0 0;
    color: var(--ink);
    font-size: var(--font-size-md);
    font-variant-numeric: tabular-nums;
  }

  .present-live-toggle {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-height: 36px;
    padding: 6px 18px;
    border: 1px solid var(--accent);
    border-radius: var(--radius-pill);
    background: var(--accent);
    color: var(--ink-inverse);
    font-size: var(--font-size-md);
    font-weight: 600;
  }

  .present-live-toggle.is-paused {
    background: var(--surface-hover);
    color: var(--ink);
    border-color: var(--line-strong, var(--line));
  }

  .present-live-toggle:disabled {
    opacity: 0.6;
    cursor: progress;
  }

  .present-live-empty {
    margin: 12px 0;
    color: var(--muted);
    font-size: var(--font-size-md);
    text-align: center;
  }

  .present-live-error {
    margin: 0;
    color: var(--danger);
    font-size: var(--font-size-sm);
    text-align: center;
  }
</style>
