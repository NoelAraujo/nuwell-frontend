/* =======================================================================
   timeline.ts — timeline nativa mínima sobre a Web Animations API.

   Substitui o subconjunto da timeline do motor anterior usado pelos
   presets e pelo core: `to`, `fromTo`, `set`, `call`, `duration`,
   `getChildren`, `eventCallback('onComplete')`, `kill` e o `context()`
   de limpeza. Não existe dependência externa, build ou ticker global.

   Cada movimento vira uma animação WAAPI pausada, com delay/duração em
   milissegundos. A timeline calcula a duração declarada (maior
   delay+duração, incluindo callbacks), agenda os `call`/`set` de tempo
   não-zero e, no fim, grava o estado final inline antes de cancelar as
   animações — o mesmo contrato visual do motor anterior, sem deixar
   efeito `fill: forwards` preso no elemento.

   Transformações são compostas na ordem translate, rotate, skew, scale.
   `xPercent`/`yPercent` usam translate percentual; `rotation` é alias de
   `rotationZ`; `autoAlpha` controla opacidade + visibilidade. Objetos
   numéricos (ex.: `{ progress: 0 }` do burn) são interpolados por rAF.

   MOVIMENTO REDUZIDO: o ramo fica no core (`scheduleReducedMotionFade`),
   não aqui. Esta timeline só executa o que recebe.
   ======================================================================= */

export type NumericState = Record<string, number>;

export type TimelineTarget = HTMLElement | ArrayLike<HTMLElement> | NumericState;

export interface TweenVars {
  x?: number;
  y?: number;
  z?: number;
  xPercent?: number;
  yPercent?: number;
  scale?: number;
  scaleX?: number;
  scaleY?: number;
  skewX?: number;
  skewY?: number;
  rotation?: number;
  rotationX?: number;
  rotationY?: number;
  rotationZ?: number;
  opacity?: number;
  autoAlpha?: number;
  filter?: string;
  clipPath?: string;
  transformOrigin?: string;
  borderRadius?: string;
  clearProps?: string;
  force3D?: boolean;
  duration?: number;
  delay?: number;
  ease?: string;
  onUpdate?: (() => void) | null;
  keyframes?: TweenVars[];
  /** Permite tween de objetos numéricos (ex.: `{ progress: 0 }` do burn). */
  [key: string]: number | string | boolean | (() => void) | null | TweenVars[] | undefined;
}

export interface TimelineOptions {
  defaults?: TweenVars;
  onComplete?: (() => void) | null;
}

export interface TimelineChild {
  readonly kind: 'tween' | 'set' | 'call';
}

export interface Timeline {
  to(target: TimelineTarget, vars: TweenVars, position?: number): this;
  fromTo(target: TimelineTarget, fromVars: TweenVars, vars: TweenVars, position?: number): this;
  set(target: TimelineTarget, vars: TweenVars, position?: number): this;
  call(callback: () => void, params?: readonly unknown[], position?: number): this;
  duration(): number;
  getChildren(): readonly TimelineChild[];
  eventCallback(type: 'onComplete', callback: (() => void) | null): this;
  kill(): void;
}

export interface TimelineContext {
  kill(): void;
}

/* ── Easings ──────────────────────────────────────────────────────────
   As potências do motor anterior (power1 = t², power2 = t³, power3 = t⁴)
   viram aproximações cúbicas de easings.net. A diferença visual é
   sub-percentual; `none` é linear. Curvas já em CSS passam intactas. */
export const EASINGS: Readonly<Record<string, string>> = {
  none: 'linear',
  linear: 'linear',
  'power1.in': 'cubic-bezier(0.11, 0, 0.50, 0)',
  'power1.out': 'cubic-bezier(0.50, 1, 0.89, 1)',
  'power1.inOut': 'cubic-bezier(0.45, 0, 0.55, 1)',
  'power2.in': 'cubic-bezier(0.32, 0, 0.67, 0)',
  'power2.out': 'cubic-bezier(0.33, 1, 0.68, 1)',
  'power2.inOut': 'cubic-bezier(0.65, 0, 0.35, 1)',
  'power3.in': 'cubic-bezier(0.50, 0, 0.75, 0)',
  'power3.out': 'cubic-bezier(0.25, 1, 0.50, 1)',
  'power3.inOut': 'cubic-bezier(0.76, 0, 0.24, 1)',
  'sine.in': 'cubic-bezier(0.12, 0, 0.39, 0)',
  'sine.out': 'cubic-bezier(0.61, 1, 0.88, 1)',
  'sine.inOut': 'cubic-bezier(0.37, 0, 0.63, 1)',
};

/** Curva exata do preset slide (mesma função de `slide.ts`). */
export const SLIDE_EASE = 'cubic-bezier(0.65, 0, 0.25, 1)';

const CSS_EASES: ReadonlySet<string> = new Set(['linear', 'ease', 'ease-in', 'ease-out', 'ease-in-out']);

/** Nome de easing do motor -> valor aceito pela WAAPI. */
export function easeCss(name: string | undefined): string {
  if (!name) return 'linear';
  const mapped = EASINGS[name];
  if (mapped) return mapped;
  if (CSS_EASES.has(name) || name.startsWith('cubic-bezier(') || name.startsWith('steps(')) {
    return name;
  }
  return 'linear';
}

/* ── Estado de elemento ─────────────────────────────────────────────── */
interface ElementState {
  x: number;
  y: number;
  z: number;
  xPercent: number;
  yPercent: number;
  scale: number;
  scaleX: number;
  scaleY: number;
  skewX: number;
  skewY: number;
  rotationX: number;
  rotationY: number;
  rotationZ: number;
  opacity: number;
  filter: string;
  clipPath?: string;
  borderRadius?: string;
  transformOrigin?: string;
}

interface Channels {
  transform: boolean;
  opacity: boolean;
  filter: boolean;
  clipPath: boolean;
  borderRadius: boolean;
  transformOrigin: boolean;
}

const NO_CHANNELS: Channels = {
  transform: false,
  opacity: false,
  filter: false,
  clipPath: false,
  borderRadius: false,
  transformOrigin: false,
};

function neutralState(): ElementState {
  return {
    x: 0,
    y: 0,
    z: 0,
    xPercent: 0,
    yPercent: 0,
    scale: 1,
    scaleX: 1,
    scaleY: 1,
    skewX: 0,
    skewY: 0,
    rotationX: 0,
    rotationY: 0,
    rotationZ: 0,
    opacity: 1,
    filter: 'none',
  };
}

class StateStore {
  private readonly map = new WeakMap<HTMLElement, ElementState>();

  get(el: HTMLElement): ElementState {
    const state = this.map.get(el);
    return state ? { ...state } : neutralState();
  }

  set(el: HTMLElement, state: ElementState): void {
    this.map.set(el, { ...state });
  }
}

/** Compartilhado entre `set()` avulso e todas as timelines. */
const STATES = new StateStore();

function round(value: number): number {
  return Math.round(value * 1e6) / 1e6;
}

/** Compõe o transform na mesma ordem do motor anterior. */
function transformString(state: ElementState): string {
  return (
    `translate3d(${round(state.x)}px, ${round(state.y)}px, ${round(state.z)}px)` +
    ` translate(${round(state.xPercent)}%, ${round(state.yPercent)}%)` +
    ` rotateX(${round(state.rotationX)}deg) rotateY(${round(state.rotationY)}deg)` +
    ` rotateZ(${round(state.rotationZ)}deg)` +
    ` skewX(${round(state.skewX)}deg) skewY(${round(state.skewY)}deg)` +
    ` scale(${round(state.scale * state.scaleX)}, ${round(state.scale * state.scaleY)})`
  );
}

/** `none` e `blur(0px)` são equivalentes na tela, mas só o segundo interpola. */
function filterKey(value: string | undefined): string {
  return !value || value === 'none' ? 'blur(0px)' : value;
}

const TRANSFORM_KEYS: ReadonlySet<string> = new Set([
  'x',
  'y',
  'z',
  'xPercent',
  'yPercent',
  'scale',
  'scaleX',
  'scaleY',
  'skewX',
  'skewY',
  'rotation',
  'rotationX',
  'rotationY',
  'rotationZ',
]);

function hasTransformProp(vars: TweenVars | null | undefined): boolean {
  if (!vars) return false;
  for (const key of TRANSFORM_KEYS) {
    if ((vars as unknown as Record<string, unknown>)[key] !== undefined) return true;
  }
  return false;
}

function channelsForVars(vars: TweenVars): Channels {
  return {
    transform: hasTransformProp(vars),
    opacity: vars.opacity !== undefined || vars.autoAlpha !== undefined,
    filter: vars.filter !== undefined,
    clipPath: vars.clipPath !== undefined,
    borderRadius: vars.borderRadius !== undefined,
    transformOrigin: vars.transformOrigin !== undefined,
  };
}

function mergeChannels(a: Channels, b: Channels): Channels {
  return {
    transform: a.transform || b.transform,
    opacity: a.opacity || b.opacity,
    filter: a.filter || b.filter,
    clipPath: a.clipPath || b.clipPath,
    borderRadius: a.borderRadius || b.borderRadius,
    transformOrigin: a.transformOrigin || b.transformOrigin,
  };
}

function mergeVars(base: ElementState, vars: TweenVars | null | undefined): ElementState {
  const out: ElementState = { ...base };
  if (!vars) return out;

  if (vars.x !== undefined) out.x = vars.x;
  if (vars.y !== undefined) out.y = vars.y;
  if (vars.z !== undefined) out.z = vars.z;
  if (vars.xPercent !== undefined) out.xPercent = vars.xPercent;
  if (vars.yPercent !== undefined) out.yPercent = vars.yPercent;
  if (vars.scale !== undefined) out.scale = vars.scale;
  if (vars.scaleX !== undefined) out.scaleX = vars.scaleX;
  if (vars.scaleY !== undefined) out.scaleY = vars.scaleY;
  if (vars.skewX !== undefined) out.skewX = vars.skewX;
  if (vars.skewY !== undefined) out.skewY = vars.skewY;
  if (vars.rotation !== undefined) out.rotationZ = vars.rotation;
  if (vars.rotationX !== undefined) out.rotationX = vars.rotationX;
  if (vars.rotationY !== undefined) out.rotationY = vars.rotationY;
  if (vars.rotationZ !== undefined) out.rotationZ = vars.rotationZ;
  if (vars.opacity !== undefined) out.opacity = vars.opacity;
  if (vars.autoAlpha !== undefined) out.opacity = vars.autoAlpha;
  if (vars.filter !== undefined) out.filter = vars.filter;
  if (vars.clipPath !== undefined) out.clipPath = vars.clipPath;
  if (vars.borderRadius !== undefined) out.borderRadius = vars.borderRadius;
  if (vars.transformOrigin !== undefined) out.transformOrigin = vars.transformOrigin;
  return out;
}

function applyChannels(el: HTMLElement, state: ElementState, channels: Channels, autoAlpha: boolean): void {
  if (channels.transform) el.style.transform = transformString(state);
  if (channels.opacity) el.style.opacity = String(state.opacity);
  if (channels.filter) el.style.filter = state.filter || 'none';
  if (channels.clipPath && state.clipPath !== undefined) el.style.clipPath = state.clipPath;
  if (channels.borderRadius && state.borderRadius !== undefined) {
    el.style.borderRadius = state.borderRadius;
  }
  if (channels.transformOrigin && state.transformOrigin !== undefined) {
    el.style.transformOrigin = state.transformOrigin;
  }
  if (autoAlpha) el.style.visibility = state.opacity === 0 ? 'hidden' : 'inherit';
}

/* ── clearProps ─────────────────────────────────────────────────────── */
const TRANSFORM_CLEAR_NAMES: ReadonlySet<string> = new Set([
  'transform',
  'x',
  'y',
  'z',
  'xpercent',
  'ypercent',
  'scale',
  'scalex',
  'scaley',
  'skewx',
  'skewy',
  'rotation',
  'rotationx',
  'rotationy',
  'rotationz',
]);

function resetTransformState(state: ElementState): void {
  state.x = 0;
  state.y = 0;
  state.z = 0;
  state.xPercent = 0;
  state.yPercent = 0;
  state.scale = 1;
  state.scaleX = 1;
  state.scaleY = 1;
  state.skewX = 0;
  state.skewY = 0;
  state.rotationX = 0;
  state.rotationY = 0;
  state.rotationZ = 0;
}

function clearElementProps(el: HTMLElement, raw: string): void {
  const normalized = raw.trim().toLowerCase();
  if (normalized === 'all') {
    STATES.set(el, neutralState());
    el.style.removeProperty('transform');
    el.style.removeProperty('opacity');
    el.style.removeProperty('filter');
    el.style.removeProperty('visibility');
    el.style.removeProperty('clip-path');
    el.style.removeProperty('border-radius');
    el.style.removeProperty('transform-origin');
    return;
  }

  const state = STATES.get(el);
  for (const part of normalized.split(',')) {
    const name = part.trim().replace(/[-_]/g, '');
    if (TRANSFORM_CLEAR_NAMES.has(name)) {
      resetTransformState(state);
      el.style.removeProperty('transform');
    } else if (name === 'opacity') {
      state.opacity = 1;
      el.style.removeProperty('opacity');
    } else if (name === 'autoalpha') {
      state.opacity = 1;
      el.style.removeProperty('opacity');
      el.style.removeProperty('visibility');
    } else if (name === 'filter') {
      state.filter = 'none';
      el.style.removeProperty('filter');
    } else if (name === 'clippath') {
      state.clipPath = undefined;
      el.style.removeProperty('clip-path');
    } else if (name === 'borderradius') {
      state.borderRadius = undefined;
      el.style.removeProperty('border-radius');
    } else if (name === 'transformorigin') {
      state.transformOrigin = undefined;
      el.style.removeProperty('transform-origin');
    } else if (name === 'visibility') {
      el.style.removeProperty('visibility');
    }
  }
  STATES.set(el, state);
}

/* ── Alvos ──────────────────────────────────────────────────────────── */
function isStyleElement(target: TimelineTarget): target is HTMLElement {
  return typeof target === 'object' && target !== null && 'style' in target;
}

function isElementList(target: TimelineTarget): target is ArrayLike<HTMLElement> {
  if (isStyleElement(target)) return false;
  return typeof target === 'object' && target !== null && typeof (target as { length?: unknown }).length === 'number';
}

function isNumericState(target: TimelineTarget): target is NumericState {
  return !isStyleElement(target) && !isElementList(target) && typeof target === 'object' && target !== null;
}

function elementsOf(target: TimelineTarget): HTMLElement[] {
  if (isElementList(target)) return Array.from(target);
  if (isStyleElement(target)) return [target];
  return [];
}

const SPECIAL_KEYS: ReadonlySet<string> = new Set([
  'duration',
  'delay',
  'ease',
  'at',
  'keyframes',
  'onUpdate',
  'clearProps',
]);

function numericProps(vars: TweenVars): Array<[string, number]> {
  const out: Array<[string, number]> = [];
  const record = vars as unknown as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (SPECIAL_KEYS.has(key)) continue;
    const value = record[key];
    if (typeof value === 'number') out.push([key, value]);
  }
  return out;
}

function updateNumericState(target: NumericState, vars: TweenVars): void {
  for (const [key, value] of numericProps(vars)) target[key] = value;
}

/* ── `set` avulso e aplicação de fim de tween ───────────────────────── */
function applySetElement(el: HTMLElement, vars: TweenVars): void {
  if (vars.clearProps) clearElementProps(el, vars.clearProps);
  const state = mergeVars(STATES.get(el), vars);
  STATES.set(el, state);
  applyChannels(el, state, channelsForVars(vars), vars.autoAlpha !== undefined);
}

/** Mesmo que `applySetElement`, mas sem tocar em `clearProps` de novo. */
function applyTweenEnd(el: HTMLElement, state: ElementState, channels: Channels, autoAlpha: boolean): void {
  STATES.set(el, state);
  applyChannels(el, state, channels, autoAlpha);
}

function updateStateOnly(target: TimelineTarget, vars: TweenVars): void {
  if (isElementList(target)) {
    for (const el of Array.from(target)) {
      if (vars.clearProps) clearElementProps(el, vars.clearProps);
      STATES.set(el, mergeVars(STATES.get(el), vars));
    }
    return;
  }
  if (isStyleElement(target)) {
    if (vars.clearProps) clearElementProps(target, vars.clearProps);
    STATES.set(target, mergeVars(STATES.get(target), vars));
    return;
  }
  if (isNumericState(target)) updateNumericState(target, vars);
}

/** `set()` avulso, aplicado na hora — equivalente ao `set` de coleção. */
export function set(target: TimelineTarget, vars: TweenVars): void {
  if (isElementList(target)) {
    for (const el of Array.from(target)) applySetElement(el, vars);
    return;
  }
  if (isStyleElement(target)) {
    applySetElement(target, vars);
    return;
  }
  if (isNumericState(target)) updateNumericState(target, vars);
}

/* ── Relógio e easing numérico ──────────────────────────────────────── */
function now(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

type FrameHandle = number | ReturnType<typeof setTimeout>;

function scheduleFrame(callback: () => void): FrameHandle {
  if (typeof requestAnimationFrame === 'function') return requestAnimationFrame(callback);
  return setTimeout(callback, 16);
}

function cancelFrame(handle: FrameHandle): void {
  if (typeof handle === 'number') {
    if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(handle);
    else clearTimeout(handle);
    return;
  }
  clearTimeout(handle);
}

function numericEase(name: string | undefined): (t: number) => number {
  const ease = name || 'none';
  if (ease === 'none' || ease === 'linear') return (t) => t;
  const match = /^power([123])\.(in|out|inOut)$/.exec(ease);
  if (!match) return (t) => t;
  const exp = Number(match[1]) + 1;
  const mode = match[2];
  if (mode === 'in') return (t) => Math.pow(t, exp);
  if (mode === 'out') return (t) => 1 - Math.pow(1 - t, exp);
  return (t) => (t < 0.5 ? Math.pow(2, exp - 1) * Math.pow(t, exp) : 1 - Math.pow(-2 * t + 2, exp) / 2);
}

/* ── Estruturas internas ────────────────────────────────────────────── */
interface PendingEvent {
  at: number;
  order: number;
  run: () => void;
  done: boolean;
}

interface DomTween {
  element: HTMLElement;
  end: ElementState;
  channels: Channels;
  autoAlpha: boolean;
  at: number;
  order: number;
}

interface NumericTween {
  target: NumericState;
  from: Record<string, number>;
  to: Record<string, number>;
  offset: number;
  duration: number;
  ease: string;
  onUpdate: (() => void) | null;
  frame: FrameHandle | null;
  at: number;
  order: number;
}

function tweenDuration(vars: TweenVars): number {
  const steps = vars.keyframes;
  if (steps?.length) {
    return steps.reduce((sum, step) => sum + (step.duration ?? vars.duration ?? 0.5), 0);
  }
  return vars.duration ?? 0.5;
}

/**
 * Captura o estado de um `set` agendado no momento em que ele é criado.
 * A escrita inline acontece quando a timeline chega no instante, mas usa o
 * snapshot — e não o estado que tweens posteriores possam ter deixado.
 */
function captureSetApply(target: TimelineTarget, vars: TweenVars): () => void {
  if (isElementList(target) || isStyleElement(target)) {
    const snapshots = elementsOf(target).map((element) => ({
      element,
      state: mergeVars(STATES.get(element), vars),
    }));
    const channels = channelsForVars(vars);
    const autoAlpha = vars.autoAlpha !== undefined;
    const clearProps = vars.clearProps;
    return () => {
      for (const { element, state } of snapshots) {
        if (clearProps) clearElementProps(element, clearProps);
        STATES.set(element, state);
        applyChannels(element, state, channels, autoAlpha);
      }
    };
  }

  const snapshot: Record<string, number> = { ...target };
  for (const [key, value] of numericProps(vars)) snapshot[key] = value;
  return () => {
    for (const key of Object.keys(snapshot)) target[key] = snapshot[key];
  };
}

/* ── Timeline ───────────────────────────────────────────────────────── */
class TimelineImpl implements Timeline {
  private readonly options: TimelineOptions;
  private readonly children: TimelineChild[] = [];
  private readonly animations: Animation[] = [];
  private readonly domTweens: DomTween[] = [];
  private readonly numericTweens: NumericTween[] = [];
  private readonly events: PendingEvent[] = [];
  private readonly timers: Array<ReturnType<typeof setTimeout>> = [];
  private declared = 0;
  private started = false;
  private startedAt = 0;
  private killed = false;
  private completed = false;
  private masterTimer: ReturnType<typeof setTimeout> | null = null;
  private completeCallback: (() => void) | null = null;
  private order = 0;

  constructor(options: TimelineOptions = {}) {
    this.options = options;
    queueMicrotask(() => this.start());
  }

  private defaultEase(): string {
    return this.options.defaults?.ease ?? 'power1.out';
  }

  private nextOrder(): number {
    this.order += 1;
    return this.order;
  }

  private resolvePosition(position: number | undefined, vars: TweenVars): number {
    const base = position ?? this.declared;
    return Math.max(0, base + (vars.delay ?? 0));
  }

  private schedule(event: PendingEvent): void {
    if (this.killed) return;
    if (this.started) {
      const wait = Math.max(0, event.at * 1000 - (now() - this.startedAt));
      this.timers.push(
        setTimeout(() => {
          if (!this.killed) this.runEvent(event);
        }, wait),
      );
      return;
    }
    this.events.push(event);
  }

  private runEvent(event: PendingEvent): void {
    if (event.done || this.killed) return;
    event.done = true;
    event.run();
  }

  to(target: TimelineTarget, vars: TweenVars, position?: number): this {
    this.addTween(target, null, vars, position, 'to');
    return this;
  }

  fromTo(target: TimelineTarget, fromVars: TweenVars, vars: TweenVars, position?: number): this {
    this.addTween(target, fromVars, vars, position, 'fromTo');
    return this;
  }

  set(target: TimelineTarget, vars: TweenVars, position?: number): this {
    const offset = this.resolvePosition(position, vars);
    this.children.push({ kind: 'set' });
    this.declared = Math.max(this.declared, offset);

    if (offset <= 0) {
      set(target, vars);
      return this;
    }

    /* O estado precisa refletir o set para os próximos tweens, mesmo que a
       escrita inline só aconteça quando a timeline chegar no instante. */
    updateStateOnly(target, vars);
    this.schedule({
      at: offset,
      order: this.nextOrder(),
      run: captureSetApply(target, vars),
      done: false,
    });
    return this;
  }

  call(callback: () => void, _params?: readonly unknown[], position?: number): this {
    const at = Math.max(0, position ?? this.declared);
    this.children.push({ kind: 'call' });
    this.declared = Math.max(this.declared, at);
    this.schedule({ at, order: this.nextOrder(), run: callback, done: false });
    return this;
  }

  duration(): number {
    return this.declared;
  }

  getChildren(): readonly TimelineChild[] {
    return this.children;
  }

  eventCallback(type: 'onComplete', callback: (() => void) | null): this {
    if (type === 'onComplete') this.completeCallback = callback;
    return this;
  }

  kill(): void {
    if (this.killed) return;
    this.killed = true;
    this.clearTimers();
    for (const numeric of this.numericTweens) {
      if (numeric.frame !== null) {
        cancelFrame(numeric.frame);
        numeric.frame = null;
      }
    }
    for (const animation of this.animations) {
      try {
        animation.cancel();
      } catch {
        /* animação já removida pelo navegador */
      }
    }
    for (const event of this.events) event.done = true;
  }

  private clearTimers(): void {
    if (this.masterTimer !== null) {
      clearTimeout(this.masterTimer);
      this.masterTimer = null;
    }
    for (const timer of this.timers) clearTimeout(timer);
    this.timers.length = 0;
  }

  /* ── Agendamento de tweens ───────────────────────────────────────── */
  private addTween(
    target: TimelineTarget,
    fromVars: TweenVars | null,
    vars: TweenVars,
    position: number | undefined,
    kind: 'to' | 'fromTo',
  ): void {
    const offset = this.resolvePosition(position, vars);
    const duration = tweenDuration(vars);
    const order = this.nextOrder();
    this.children.push({ kind: 'tween' });
    this.declared = Math.max(this.declared, offset + duration);

    if (isNumericState(target)) {
      this.addNumericTween(target, fromVars, vars, offset, duration, order);
      return;
    }
    for (const element of elementsOf(target)) {
      if (kind === 'fromTo' && fromVars) {
        const fromState = mergeVars(STATES.get(element), fromVars);
        STATES.set(element, fromState);
        applyChannels(element, fromState, channelsForVars(fromVars), fromVars.autoAlpha !== undefined);
      }
      this.addElementTween(element, vars, offset, duration, order);
    }
  }

  private addElementTween(
    element: HTMLElement,
    vars: TweenVars,
    offset: number,
    duration: number,
    order: number,
  ): void {
    const steps = vars.keyframes;
    if (steps?.length) {
      this.addKeyframeTween(element, vars, steps, offset, duration, order);
      return;
    }

    const start = STATES.get(element);
    const end = mergeVars(start, vars);
    const channels = channelsForVars(vars);
    const autoAlpha = vars.autoAlpha !== undefined;
    const ease = easeCss(vars.ease ?? this.defaultEase());

    STATES.set(element, end);
    this.domTweens.push({ element, end, channels, autoAlpha, at: offset + duration, order });

    if (duration <= 0) {
      this.schedule({
        at: offset,
        order,
        run: () => applyTweenEnd(element, end, channels, autoAlpha),
        done: false,
      });
      return;
    }

    this.animateChannels(element, [start, end], [0, 1], [ease], channels, offset, duration, false);
  }

  private addKeyframeTween(
    element: HTMLElement,
    vars: TweenVars,
    steps: readonly TweenVars[],
    offset: number,
    duration: number,
    order: number,
  ): void {
    let state = STATES.get(element);
    const states: ElementState[] = [state];
    const offsets: number[] = [0];
    const eases: string[] = [];
    const stepDurations: number[] = [];
    let channels = NO_CHANNELS;
    let total = 0;

    for (const step of steps) {
      const stepDuration = step.duration ?? vars.duration ?? 0.5;
      total += Math.max(0, stepDuration);
      state = mergeVars(state, step);
      states.push(state);
      stepDurations.push(Math.max(0, stepDuration));
      eases.push(easeCss(step.ease ?? vars.ease ?? this.defaultEase()));
      channels = mergeChannels(channels, channelsForVars(step));
    }

    const span = total > 0 ? total : 1;
    let cumulative = 0;
    for (let i = 0; i < stepDurations.length; i++) {
      cumulative += stepDurations[i];
      offsets.push(cumulative / span);
    }
    offsets[offsets.length - 1] = 1;

    const end = states[states.length - 1] ?? state;
    const autoAlpha = vars.autoAlpha !== undefined;
    STATES.set(element, end);
    this.domTweens.push({ element, end, channels, autoAlpha, at: offset + total, order });

    if (total <= 0 || duration <= 0) {
      this.schedule({
        at: offset,
        order,
        run: () => applyTweenEnd(element, end, channels, autoAlpha),
        done: false,
      });
      return;
    }

    this.animateChannels(element, states, offsets, eases, channels, offset, total, true);
  }

  private animateChannels(
    element: HTMLElement,
    states: readonly ElementState[],
    offsets: readonly number[],
    eases: readonly string[],
    channels: Channels,
    offset: number,
    duration: number,
    perKeyframeEase: boolean,
  ): void {
    const create = (frames: Keyframe[]): void => {
      const elapsed = this.started ? now() - this.startedAt : 0;
      const timing: KeyframeAnimationOptions = {
        duration: duration * 1000,
        delay: offset * 1000 - elapsed,
        easing: perKeyframeEase ? 'linear' : (eases[0] ?? 'linear'),
        fill: 'forwards',
      };
      try {
        const animation = element.animate(frames, timing);
        if (!this.started) {
          animation.pause();
          try {
            animation.currentTime = 0;
          } catch {
            /* alguns motores recusam; o pause já basta */
          }
        }
        this.animations.push(animation);
      } catch {
        /* keyframes inválidos: o estado final continua sendo aplicado no fim */
      }
    };

    if (perKeyframeEase) {
      const withEase = (frames: Keyframe[]): Keyframe[] =>
        frames.map((frame, index) =>
          index < frames.length - 1 ? { ...frame, easing: eases[index] ?? 'linear' } : frame,
        );
      if (channels.transform) {
        create(
          withEase(
            states.map((state, index) => ({
              offset: offsets[index],
              transform: transformString(state),
            })),
          ),
        );
      }
      if (channels.opacity) {
        create(
          withEase(
            states.map((state, index) => ({
              offset: offsets[index],
              opacity: state.opacity,
            })),
          ),
        );
      }
      if (channels.filter) {
        create(
          withEase(
            states.map((state, index) => ({
              offset: offsets[index],
              filter: filterKey(state.filter),
            })),
          ),
        );
      }
      if (channels.clipPath) {
        create(
          withEase(
            states.map((state, index) => ({
              offset: offsets[index],
              clipPath: state.clipPath ?? 'none',
            })),
          ),
        );
      }
      if (channels.borderRadius) {
        create(
          withEase(
            states.map((state, index) => ({
              offset: offsets[index],
              borderRadius: state.borderRadius ?? '0%',
            })),
          ),
        );
      }
      return;
    }

    const [start, end] = [states[0], states[states.length - 1]];
    if (channels.transform) {
      create([
        { offset: 0, transform: transformString(start) },
        { offset: 1, transform: transformString(end) },
      ]);
    }
    if (channels.opacity) {
      create([
        { offset: 0, opacity: start.opacity },
        { offset: 1, opacity: end.opacity },
      ]);
    }
    if (channels.filter) {
      create([
        { offset: 0, filter: filterKey(start.filter) },
        { offset: 1, filter: filterKey(end.filter) },
      ]);
    }
    if (channels.clipPath) {
      create([
        { offset: 0, clipPath: start.clipPath ?? 'none' },
        { offset: 1, clipPath: end.clipPath ?? 'none' },
      ]);
    }
    if (channels.borderRadius) {
      create([
        { offset: 0, borderRadius: start.borderRadius ?? '0%' },
        { offset: 1, borderRadius: end.borderRadius ?? '0%' },
      ]);
    }
  }

  private addNumericTween(
    target: NumericState,
    fromVars: TweenVars | null,
    vars: TweenVars,
    offset: number,
    duration: number,
    order: number,
  ): void {
    if (fromVars) updateNumericState(target, fromVars);
    const from: Record<string, number> = {};
    const to: Record<string, number> = {};
    for (const [key, value] of numericProps(vars)) {
      from[key] = target[key] ?? 0;
      to[key] = value;
    }

    const tween: NumericTween = {
      target,
      from,
      to,
      offset,
      duration,
      ease: vars.ease ?? this.defaultEase(),
      onUpdate: vars.onUpdate ?? null,
      frame: null,
      at: offset + duration,
      order,
    };
    this.numericTweens.push(tween);

    if (duration <= 0) {
      this.schedule({
        at: offset,
        order,
        run: () => this.finishNumeric(tween),
        done: false,
      });
      return;
    }

    if (this.started) this.startNumericTween(tween);
  }

  private startNumericTween(tween: NumericTween): void {
    const ease = numericEase(tween.ease);
    const tick = (): void => {
      if (this.killed || this.completed) return;
      const elapsed = (now() - this.startedAt) / 1000 - tween.offset;
      if (elapsed < 0) {
        tween.frame = scheduleFrame(tick);
        return;
      }
      const progress = tween.duration <= 0 ? 1 : Math.min(1, elapsed / tween.duration);
      const eased = ease(progress);
      for (const key of Object.keys(tween.to)) {
        tween.target[key] = tween.from[key] + (tween.to[key] - tween.from[key]) * eased;
      }
      tween.onUpdate?.();
      if (progress < 1) {
        tween.frame = scheduleFrame(tick);
      } else {
        tween.frame = null;
      }
    };
    tween.frame = scheduleFrame(tick);
  }

  private finishNumeric(tween: NumericTween): void {
    if (tween.frame !== null) {
      cancelFrame(tween.frame);
      tween.frame = null;
    }
    for (const key of Object.keys(tween.to)) tween.target[key] = tween.to[key];
    tween.onUpdate?.();
  }

  private start(): void {
    if (this.killed || this.started) return;
    this.started = true;
    this.startedAt = now();

    for (const animation of this.animations) {
      try {
        animation.play();
      } catch {
        /* já estava rodando */
      }
    }

    for (const tween of this.numericTweens) {
      if (tween.duration > 0) this.startNumericTween(tween);
    }

    for (const event of [...this.events].sort((a, b) => a.at - b.at)) {
      if (event.at <= 0) {
        this.runEvent(event);
        continue;
      }
      this.timers.push(
        setTimeout(() => {
          if (!this.killed) this.runEvent(event);
        }, event.at * 1000),
      );
    }

    this.masterTimer = setTimeout(() => this.finish(), Math.max(0, this.declared * 1000));
  }

  private finish(): void {
    if (this.killed || this.completed) return;
    this.completed = true;

    /* O estado final é montado na ordem da timeline: o fim de cada tween
       e cada `set`/`call` agendado, do instante menor para o maior. Assim
       um `set` acrescentado depois do último tween (slide) vence, e um
       tween que termina depois de um `set` também vence. */
    const operations: Array<{ at: number; order: number; apply: () => void }> = [];
    for (const tween of this.numericTweens) {
      operations.push({ at: tween.at, order: tween.order, apply: () => this.finishNumeric(tween) });
    }
    for (const tween of this.domTweens) {
      operations.push({
        at: tween.at,
        order: tween.order,
        apply: () => applyTweenEnd(tween.element, tween.end, tween.channels, tween.autoAlpha),
      });
    }
    for (const event of this.events) {
      if (!event.done && event.at <= this.declared + 1e-6) {
        operations.push({ at: event.at, order: event.order, apply: () => this.runEvent(event) });
      }
    }
    operations.sort((a, b) => a.at - b.at || a.order - b.order);
    for (const operation of operations) operation.apply();

    for (const animation of this.animations) {
      try {
        animation.cancel();
      } catch {
        /* já finalizada */
      }
    }

    this.clearTimers();
    const callback = this.completeCallback ?? this.options.onComplete ?? null;
    this.completeCallback = null;
    callback?.();
  }
}

/* ── Contexto de limpeza ────────────────────────────────────────────── */
class TimelineContextImpl implements TimelineContext {
  readonly timelines: TimelineImpl[] = [];

  kill(): void {
    for (const timeline of this.timelines) timeline.kill();
    this.timelines.length = 0;
  }
}

let activeContext: TimelineContextImpl | null = null;

export function createContext(fn: () => void): TimelineContext {
  const context = new TimelineContextImpl();
  const previous = activeContext;
  activeContext = context;
  try {
    fn();
  } finally {
    activeContext = previous;
  }
  return context;
}

export function createTimeline(options: TimelineOptions = {}): Timeline {
  const timeline = new TimelineImpl(options);
  activeContext?.timelines.push(timeline);
  return timeline;
}
