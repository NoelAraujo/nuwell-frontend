/* =======================================================================
   Flow Engine — core.ts
   Timeline mestre sobre as camadas + máquina de estados de navegação.

   PORTABILIDADE
   -------------
   Este módulo NÃO lê o DOM no topo do arquivo e NÃO depende de Swiper.
   Tudo entra por `createFlowEngine()`, inclusive as referências de DOM.
   É isso que permite instanciar o motor dentro de um componente React
   (via refs) em vez de depender de ids globais no documento.

   CAMADAS (todas opcionais)
   -------------------------
     camera          o "mundo" das cenas (zoom/pan)
     background      fundo animável atrás da folha
     transitionLayer camada de cobertura (cobre/descobre a tela)
     cover           a superfície que cobre — usada pela família Cenário
     fxLayer         hospeda o pool de partículas das transições temáticas

   Navegação: os índices são tratados como um alvo coalescente, não como
   uma fila de passos. Três `next()` seguidos durante uma transição
   resultam em UM salto para o destino final — mesmo comportamento do
   `slideTo` do Swiper e o que um apresentador espera ao teclar rápido.
   ======================================================================= */

import { createContext, createTimeline, set } from './timeline.ts';
import type { Timeline, TimelineContext } from './timeline.ts';

import { DEFAULT_TIMING, POSE_NEUTRAL, POSES, RESET_PIECE, cueOf, maxCueOf } from './config.ts';
import type { CameraPose, Cue, FlowTiming, PieceElement } from './config.ts';

export interface FlowEngineLayers {
  camera?: HTMLElement | null;
  background?: HTMLElement | null;
  transitionLayer?: HTMLElement | null;
  cover?: HTMLElement | null;
  fxLayer?: HTMLElement | null;
  motifLayer?: HTMLElement | null;
}

export interface FlowPresetTiming {
  beat?: number;
  travel?: number;
  ease?: string;
}

export interface FlowPresetContext {
  from: HTMLElement;
  to: HTMLElement;
  fromPose: CameraPose;
  toPose: CameraPose;
  sign: 1 | -1;
  travelX: number;
  travelY: number;
  viewportWidth: number;
  viewportHeight: number;
  viewportRect: DOMRect | null;
  timing: FlowTiming;
  piecesOf(scene: ParentNode | null | undefined): PieceElement[];
  cueOf(role: string | undefined): Cue;
  maxCueOf(pieces: readonly PieceElement[]): number;
  camera: HTMLElement | null;
  background: HTMLElement | null;
  transitionLayer: HTMLElement | null;
  cover: HTMLElement | null;
  fxLayer: HTMLElement | null;
  particles: HTMLElement[];
  motifLayer: HTMLElement | null;
  fx: Timeline;
  resetPiece: typeof RESET_PIECE;
  reducedMotion: boolean;
}

export interface FlowPreset {
  run?: (timeline: Timeline, context: FlowPresetContext) => void;
  timing?: FlowPresetTiming;
  mood?: string | null;
  motif?: string | null;
}

export interface FlowEngineOptions {
  viewport: HTMLElement;
  layers?: FlowEngineLayers;
  scenes?: HTMLElement[];
  presets?: Record<string, FlowPreset>;
  initialPreset?: string;
  onSceneChange?: ((index: number) => void) | null;
  reducedMotion?: () => boolean;
  speed?: () => number;
  particleCount?: number;
  travelEl?: HTMLElement | null | (() => HTMLElement | null);
}

export interface FlowEngine {
  boot(index?: number): void;
  setPair(fromEl: HTMLElement, toEl: HTMLElement): void;
  goTo(target: number, direction?: 'forward' | 'backward' | null): void;
  next(): void;
  prev(): void;
  destroy(): void;
  setPreset(id: string): void;
  getPreset(): string;
  getCurrent(): number;
  getPending(): number;
  isBusy(): boolean;
  getLastDuration(): number;
  setParticleCount(count: number): void;
}

/** Peças de uma cena, na ordem do DOM. */
export function piecesOf(scene: ParentNode | null | undefined): PieceElement[] {
  return scene ? [...scene.querySelectorAll<PieceElement>('.piece')] : [];
}

/** Respeita a preferência do sistema; usado para encurtar tudo a um fade. */
export function prefersReducedMotion() {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function normalize(index: number, length: number): number {
  return ((index % length) + length) % length;
}

/** Fração da dimensão do palco que uma peça percorre ao entrar/sair. */
const TRAVEL_FRACTION = 0.88;

/** Grava (ou remove, se vazio) um atributo `data-*` do palco. */
function setDatasetFlag(el: HTMLElement, key: 'mood' | 'motif', value: string | null | undefined) {
  if (value) el.dataset[key] = value;
  else delete el.dataset[key];
}

/** Movimento reduzido: um fade curto, sem deslocamento nem blur. */
function scheduleReducedMotionFade(tl: Timeline, from: HTMLElement, to: HTMLElement) {
  const outPieces = piecesOf(from);
  const inPieces = piecesOf(to);
  if (outPieces.length) {
    tl.to(outPieces, { opacity: 0, filter: 'none', duration: 0.12, ease: 'power1.out' }, 0);
  }
  tl.fromTo(
    inPieces,
    { x: 0, y: 0, opacity: 0, filter: 'none' },
    { x: 0, y: 0, opacity: 1, filter: 'none', duration: 0.16, ease: 'power1.out' },
    outPieces.length ? 0.06 : 0,
  );
}

/**
 * Cria uma instância do motor.
 *
 * @param {Object}   options
 * @param {Element}  options.viewport        recorte; usado para medir a viagem
 * @param {Object}   options.layers          { camera, background, transitionLayer, cover, fxLayer }
 * @param {Element[]} options.scenes         cenas, cada uma com filhos `.piece`
 * @param {Object}   options.presets         registry { [id]: preset }
 * @param {string}   [options.initialPreset]
 * @param {Function} [options.onSceneChange] chamado com o índice já efetivado
 * @param {Function} [options.reducedMotion] override; devolve booleano
 * @param {Function} [options.speed]         multiplicador global de duração
 * @param {number}   [options.particleCount] tamanho do pool de partículas
 */
export function createFlowEngine({
  viewport,
  layers = {},
  scenes: sceneList = [],
  presets = {},
  initialPreset = 'editorial',
  onSceneChange = null,
  reducedMotion = prefersReducedMotion,
  speed = () => 1,
  particleCount = 48,
  /**
   * Elemento usado para medir a VIAGEM, se for diferente do `viewport`.
   *
   * Existe porque o frontend tem um nível a mais de aninhamento: o `#viewport`
   * é o cartão inteiro, e a área onde o conteúdo realmente aparece é a folha,
   * bem menor por causa do padding. Medir pelo cartão fazia a peça percorrer
   * quase o dobro do necessário — ela saía de cena com 7% da viagem e a
   * seguinte chegava tarde, deixando um papel vazio no meio.
   */
  travelEl = null,
}: FlowEngineOptions): FlowEngine {
  const scenes = [...sceneList];
  const total = scenes.length;
  const camera = layers.camera ?? null;
  const background = layers.background ?? null;
  const transitionLayer = layers.transitionLayer ?? null;
  const cover = layers.cover ?? null;
  const fxLayer = layers.fxLayer ?? null;
  const motifLayer = layers.motifLayer ?? null;
  let current = 0;
  /** Último destino PEDIDO. Pode divergir de `current` durante uma transição. */
  let logical = 0;
  let busy = false;
  let ctx: TimelineContext | null = null;
  /** Trilha de decoração (partículas), separada da timeline mestra. */
  let fxTl: Timeline | null = null;
  let presetId = initialPreset;
  let particles: HTMLElement[] = [];
  /** Duração da última timeline executada, em segundos (medida, não estimada). */
  let lastDuration = 0;

  /* ── Pool de partículas ─────────────────────────────────────────────
     Criado uma vez e reaproveitado: criar nós a cada transição custaria
     layout e deixaria lixo se a transição fosse interrompida. */
  function buildParticles(): HTMLElement[] {
    if (!fxLayer) return [];
    fxLayer.replaceChildren();
    const els: HTMLElement[] = [];
    for (let i = 0; i < particleCount; i++) {
      const el = document.createElement('span');
      el.className = 'fx-particle';
      el.style.setProperty('--i', String(i));
      el.setAttribute('aria-hidden', 'true');
      fxLayer.appendChild(el);
      els.push(el);
    }
    set(els, { autoAlpha: 0 });
    return els;
  }
  particles = buildParticles();

  /* ── Reset de camadas ─────────────────────────────────────────────── */
  function resetStage() {
    if (camera) {
      set(camera, { x: 0, y: 0, z: 0, scale: 1, rotationX: 0, rotationY: 0, rotationZ: 0 });
    }
    if (background) {
      set(background, { x: 0, y: 0, scale: 1, filter: 'none', clipPath: 'none' });
    }
    if (transitionLayer) {
      set(transitionLayer, { opacity: 1 });
    }
  }

  /** Cobertura e fundo: fazem parte da troca de conteúdo, então voltam ao
      neutro assim que a timeline mestra termina. */
  function resetCover() {
    if (cover) {
      set(cover, { clearProps: 'all' });
      set(cover, { xPercent: 0, yPercent: 0, scale: 1, opacity: 0, clipPath: 'none' });
    }
    /* O fundo volta a obedecer só ao CSS: quem decide se ele aparece é a
       paleta temática, não um opacity inline deixado por um preset. */
    if (background) set(background, { clearProps: 'opacity' });
  }

  /**
   * Partículas e paleta temática.
   *
   * Roda numa timeline SEPARADA da mestra de propósito: confete e neve
   * duram mais que a troca de conteúdo, e se estivessem na mesma timeline
   * o motor ficaria "ocupado" por 3 s, engolindo o próximo avanço. Aqui a
   * navegação libera assim que o conteúdo termina, e a decoração continua
   * até acabar sozinha — ou até a próxima transição começar.
   */
  function resetFx() {
    if (particles.length) {
      set(particles, { clearProps: 'all' });
      set(particles, { autoAlpha: 0 });
    }
    /* O motivo (grade, retícula, linha do tempo…) aparece e some por
       atributo: quem controla a visibilidade é o CSS. Aqui só devolvemos
       os transforms que o preset escreveu. */
    if (motifLayer) set(motifLayer, { clearProps: 'all' });
    delete viewport?.dataset?.mood;
    delete viewport?.dataset?.motif;
    /* Rede de segurança: se uma transição for morta no meio (boot, destroy,
       troca de preset), o palco não pode ficar preso no escuro. */
    delete viewport?.dataset?.transitioning;
  }

  function resetOverlays() {
    resetCover();
    resetFx();
  }

  function resetPieces(scene: HTMLElement | null | undefined) {
    if (!scene) return;
    const list = piecesOf(scene);
    if (!list.length) return;
    /* Estado neutro SEM resíduo inline.
       Escrever os valores neutros (`z: 0`, `filter: 'none'`, `clipPath:
       'none'`) não basta: motores de animação gravam o equivalente computado —
       `translate3d(0,0,0)`, `blur(0px)`, `inset(0px 0% 0px 0px)` — e o `z`
       de um preset de profundidade (parallax) sobrevive e contamina os
       efeitos seguintes. Removendo o inline, o elemento volta ao que o CSS
       diz, que é exatamente o neutro. */
    set(list, { clearProps: 'transform,filter,clipPath,transformOrigin,opacity' });
  }

  function resetAllPieces() {
    scenes.forEach(resetPieces);
  }

  /* ── Boot: posiciona as cenas sem animar ──────────────────────────── */
  function boot(index = 0) {
    if (!total) return;
    const dest = normalize(index, total);
    kill();
    current = dest;
    logical = dest;
    busy = false;

    scenes.forEach((scene, i) => {
      const on = i === dest;
      /* O empilhamento é responsabilidade do CSS (.scene.is-current /
         .is-leaving / .is-entering). Não carimbamos z-index inline: inline
         venceria as classes e travaria a ordem entre as cenas. */
      set(scene, { autoAlpha: on ? 1 : 0 });
      scene.classList.toggle('is-current', on);
      scene.classList.remove('is-leaving', 'is-entering');
      scene.setAttribute('aria-hidden', on ? 'false' : 'true');
      resetPieces(scene);
    });

    resetStage();
    resetOverlays();
    if (camera) {
      set(camera, { ...(POSES[presetId]?.[dest] ?? POSE_NEUTRAL), force3D: true });
    }
    onSceneChange?.(dest);
  }

  function kill() {
    if (ctx) {
      ctx.kill();
      ctx = null;
    }
  }

  /* ── Uma passada de transição ─────────────────────────────────────── */
  function runTransition(dest: number, direction: 'forward' | 'backward' | null) {
    const isForward = direction === 'forward' ? true : direction === 'backward' ? false : dest > current;
    const sign = isForward ? 1 : -1;

    const travelNode = (typeof travelEl === 'function' ? travelEl() : travelEl) ?? viewport;
    const rect = travelNode?.getBoundingClientRect?.();
    /* Medido no VIEWPORT, não na janela: no frontend o palco é um cartão
       16:9 dentro da página, então "sair da tela" é sair do cartão. Usar
       window aqui faria as peças viajarem muito além do necessário. */
    const viewportWidth = rect?.width ?? window.innerWidth;
    const viewportHeight = rect?.height ?? window.innerHeight;
    const travelX = viewportWidth * TRAVEL_FRACTION;
    const travelY = viewportHeight * TRAVEL_FRACTION;

    const from = scenes[current];
    const to = scenes[dest];
    const fromPose = POSES[presetId]?.[current] ?? POSE_NEUTRAL;
    const toPose = POSES[presetId]?.[dest] ?? POSE_NEUTRAL;
    const preset = presets[presetId] ?? null;

    /* Ritmo: base do preset, escalada pelo multiplicador global. O
       multiplicador é aplicado DEPOIS do merge, para que um preset com
       ritmo próprio também obedeça ao controle de velocidade. */
    const base = { ...DEFAULT_TIMING, ...(preset?.timing ?? {}) };
    const k = Math.max(0.15, Number(speed()) || 1);
    const timing = { ...base, beat: base.beat * k, travel: base.travel * k };

    /* `reducedMotion` é injetado: o mockup precisa poder FORÇAR o modo para
       inspeção, e um teste precisa poder desligá-lo. */
    const isReduced = reducedMotion();

    busy = true;

    /* Estado inicial ANTES de qualquer frame da timeline. Sem isto o
       destino aparece com as peças na posição neutra por um frame — o
       "flash" clássico de quem prepara o slide tarde demais.

       O empilhamento é EXPLÍCITO (is-leaving < is-entering) para não
       depender da ordem do DOM: sem isso, ir para frente e ir para trás
       empilham as cenas em ordens opostas e a transição fica assimétrica. */
    to.classList.add('is-entering');
    from.classList.add('is-leaving');
    to.setAttribute('aria-hidden', 'false');
    from.setAttribute('aria-hidden', 'true');
    set(to, { autoAlpha: 1 });
    set(piecesOf(to), { ...RESET_PIECE, opacity: 0, filter: 'blur(4px)' });

    /* Limpa o que sobrou da transição anterior — partículas ainda voando,
       paleta antiga — antes de carimbar a nova. */
    resetFx();

    /* A paleta temática é declarada pelo preset e vale só durante a
       transição: o CSS lê `data-mood` para a cor da cobertura e das
       partículas. Nada de imperativo dentro do preset. */
    setDatasetFlag(viewport, 'mood', preset?.mood);

    /* O motivo é a textura da disciplina (grade do espaço-tempo, retícula
       cristalina, linha do tempo). Também declarativo. */
    setDatasetFlag(viewport, 'motif', preset?.motif);

    /* Este motor NÃO carimba `data-transitioning`: o palco não muda de
       cor durante a transição. O atributo é um assunto do 3D, onde o
       Swiper o usa para esconder as faces paradas e mostrar o corpo do
       cubo. Aqui só garantimos que uma transição 3D interrompida não
       deixe o atributo preso. */
    delete viewport.dataset.transitioning;

    ctx = createContext(() => {
      const tl = createTimeline({
        defaults: { ease: timing.ease, force3D: true },
        onComplete() {
          from.classList.remove('is-leaving', 'is-current');
          to.classList.remove('is-entering');
          to.classList.add('is-current');
          set(from, { autoAlpha: 0 });
          resetPieces(from);
          resetPieces(to);
          if (camera) set(camera, { ...toPose, force3D: true });
          resetCover();

          current = dest;
          busy = false;
          /* Avisa DEPOIS de efetivar: quem escuta usa isto para sincronizar
             contador, URL ou store — e precisa do índice já estável. */
          onSceneChange?.(dest);

          /* Input coalescido: se o usuário pediu outro destino enquanto
             esta transição rodava, atende agora. */
          if (logical !== current) {
            const next = logical;
            queueMicrotask(() => {
              if (!busy && next !== current) runTransition(next, null);
            });
          }
        },
      });

      /* Decoração roda em trilha própria: a mestra não espera por ela, e
         por isso a navegação libera assim que o CONTEÚDO termina.
         O callback de limpeza só é ligado DEPOIS, e só se algo foi
         agendado: uma timeline vazia completa no tick seguinte e
         dispararia a limpeza no meio da transição — foi assim que o modo
         cinema sumia nos efeitos sem partícula. */
      fxTl = createTimeline();

      if (isReduced) {
        scheduleReducedMotionFade(tl, from, to);
      } else if (preset?.run) {
        preset.run(tl, {
          from,
          to,
          fromPose,
          toPose,
          sign,
          travelX,
          travelY,
          viewportWidth,
          viewportHeight,
          viewportRect: rect ?? null,
          timing,
          piecesOf,
          cueOf,
          maxCueOf,
          camera,
          background,
          transitionLayer,
          cover,
          fxLayer,
          particles,
          motifLayer,
          fx: fxTl,
          resetPiece: RESET_PIECE,
          reducedMotion: isReduced,
        });
      }

      /* Só quem agendou decoração ganha a limpeza no fim dela. */
      if (fxTl.getChildren().length) {
        fxTl.eventCallback('onComplete', resetFx);
      } else {
        fxTl.kill();
        fxTl = null;
      }

      /* Medido DEPOIS de o preset agendar tudo: é o número que o menu
         mostra na seção Motor, em vez de uma estimativa. */
      lastDuration = tl.duration();
    });
  }

  /**
   * Vai para um índice. Durante uma transição o pedido é coalescido: o
   * destino fica registrado e é atendido quando a atual terminar.
   */
  function goTo(target: number, direction: 'forward' | 'backward' | null = null) {
    if (!total) return;
    const dest = normalize(target, total);
    logical = dest;
    if (busy || dest === current) return;
    runTransition(dest, direction);
  }

  function next() {
    goTo(logical + 1, 'forward');
  }
  function prev() {
    goTo(logical - 1, 'backward');
  }

  /**
   * Reaponta o par de cenas e zera o índice.
   *
   * Existe para o adaptador do frontend, onde os papéis NÃO alternam: a cena
   * de saída é sempre um clone congelado novo, e a de entrada é sempre a
   * mesma cena viva que o React mantém. Sem isto o motor acharia que a cena
   * atual é a que ele animou por último e inverteria os papéis na transição
   * seguinte.
   *
   * `boot(1)` (e não `boot(0)`) no adaptador: em repouso quem está visível é a
   * cena viva, que é a de índice 1.
   */
  function setPair(fromEl: HTMLElement, toEl: HTMLElement) {
    scenes[0] = fromEl;
    scenes[1] = toEl;
    current = 0;
    logical = 0;
    /* O `from` PRECISA estar visível. `runTransition` assume que a cena de
       saída já estava na tela — no fluxo normal do mockup ela era a cena
       atual — e por isso nunca a reexibe. No adaptador não é: é uma camada
       nova, que o `boot` escondeu com `autoAlpha`. Sem esta linha a saída
       anima INVISÍVEL, que é justamente o defeito que este motor existe para
       resolver. */
    set(fromEl, { autoAlpha: 1 });
  }

  function setPreset(id: string) {
    if (id) presetId = id;
  }

  function destroy() {
    kill();
    resetAllPieces();
    resetStage();
    resetOverlays();
    /* Devolve o palco limpo: sem classes de estado e sem aria-hidden
       herdado. Quem assume a partir daqui (o Swiper, um unmount do React)
       é que decide visibilidade e acessibilidade — deixar `is-current` e
       `aria-hidden="false"` para trás marcaria a cena errada como visível
       para leitores de tela. */
    scenes.forEach((scene) => {
      scene.classList.remove('is-current', 'is-leaving', 'is-entering');
      scene.removeAttribute('aria-hidden');
    });
  }

  return {
    boot,
    setPair,
    goTo,
    next,
    prev,
    destroy,
    setPreset,
    getPreset: () => presetId,
    getCurrent: () => current,
    getPending: () => logical,
    isBusy: () => busy,
    getLastDuration: () => lastDuration,
    setParticleCount(count: number) {
      if (count === particleCount) return;
      particleCount = count;
      particles = buildParticles();
    },
  };
}
