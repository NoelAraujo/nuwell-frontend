/**
 * Motor puro do cronômetro do editor local de Markdown, reaproveitado do
 * `nuwell-frontend`. O tempo restante é derivado do relógio para evitar erro
 * acumulado entre os ticks de atualização.
 */

export interface LocalTimerSnapshot {
  secondsLeft: number;
  totalSeconds: number;
  running: boolean;
  finished: boolean;
}

export interface LocalTimerEngine {
  start(): void;
  pause(): void;
  reset(): void;
  setSeconds(total: number): void;
  getSnapshot(): LocalTimerSnapshot;
  getMillisecondsLeft(): number;
  subscribe(listener: (snapshot: LocalTimerSnapshot) => void): () => void;
  dispose(): void;
}

export interface CreateLocalTimerEngineOptions {
  totalSeconds: number;
  onFinish?: () => void;
  now?: () => number;
}

const TICK_MS = 250;

function normalizeTotal(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.floor(value));
}

export function createLocalTimerEngine(options: CreateLocalTimerEngineOptions): LocalTimerEngine {
  const now = options.now ?? (() => Date.now());
  const onFinish = options.onFinish;
  let totalSeconds = normalizeTotal(options.totalSeconds);
  let secondsLeft = totalSeconds;
  let msLeft = totalSeconds * 1000;
  let running = false;
  let finished = false;
  let disposed = false;
  let handle: ReturnType<typeof setInterval> | null = null;
  let anchoredAt = 0;
  let anchoredMsLeft = 0;
  const listeners = new Set<(snapshot: LocalTimerSnapshot) => void>();

  function stopTicking() {
    if (handle !== null) {
      clearInterval(handle);
      handle = null;
    }
  }

  function snapshot(): LocalTimerSnapshot {
    return { secondsLeft, totalSeconds, running, finished };
  }

  function notify(listener: (snapshot: LocalTimerSnapshot) => void) {
    try {
      listener(snapshot());
    } catch {
      /* Um listener não interrompe o motor. */
    }
  }

  function emit() {
    for (const listener of Array.from(listeners)) notify(listener);
  }

  function reachZero() {
    msLeft = 0;
    secondsLeft = 0;
    running = false;
    finished = true;
    stopTicking();
    emit();
    try {
      onFinish?.();
    } catch {
      /* Um callback não interrompe o motor. */
    }
  }

  function syncFromClock() {
    if (!running || disposed) return;
    const elapsed = Math.max(0, now() - anchoredAt);
    msLeft = Math.max(0, anchoredMsLeft - elapsed);
    secondsLeft = Math.ceil(msLeft / 1000);
    if (msLeft <= 0) reachZero();
  }

  function tick() {
    if (!running || disposed) return;
    syncFromClock();
    if (running) emit();
  }

  function start() {
    if (disposed || running || secondsLeft <= 0) return;
    running = true;
    anchoredAt = now();
    anchoredMsLeft = msLeft;
    handle = setInterval(tick, TICK_MS);
    emit();
  }

  function pause() {
    if (disposed || !running) return;
    syncFromClock();
    if (!running) return;
    running = false;
    stopTicking();
    emit();
  }

  function reset() {
    if (disposed) return;
    stopTicking();
    running = false;
    finished = false;
    secondsLeft = totalSeconds;
    msLeft = totalSeconds * 1000;
    emit();
  }

  function setSeconds(total: number) {
    if (disposed) return;
    stopTicking();
    running = false;
    finished = false;
    totalSeconds = normalizeTotal(total);
    secondsLeft = totalSeconds;
    msLeft = totalSeconds * 1000;
    emit();
  }

  function getSnapshot() {
    syncFromClock();
    return snapshot();
  }

  function getMillisecondsLeft() {
    syncFromClock();
    return msLeft;
  }

  function subscribe(listener: (snapshot: LocalTimerSnapshot) => void) {
    if (typeof listener !== 'function') return () => {};
    if (disposed) {
      notify(listener);
      return () => {};
    }
    listeners.add(listener);
    notify(listener);
    return () => listeners.delete(listener);
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    stopTicking();
    running = false;
    listeners.clear();
  }

  return { start, pause, reset, setSeconds, getSnapshot, getMillisecondsLeft, subscribe, dispose };
}
