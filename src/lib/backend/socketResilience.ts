export type SocketResilienceReason = 'watchdog-timeout' | 'visibility-visible' | 'visibility-stale' | 'network-online';

export interface VisibilityTarget {
  readonly visibilityState: string;
  addEventListener(type: 'visibilitychange', listener: () => void): void;
  removeEventListener(type: 'visibilitychange', listener: () => void): void;
}

export interface NetworkTarget {
  addEventListener(type: 'online' | 'offline', listener: () => void): void;
  removeEventListener(type: 'online' | 'offline', listener: () => void): void;
}

export interface SocketResilienceOptions {
  /** Retorna true enquanto a sessão deve permanecer conectada (ex.: há token ativo). */
  isActive: () => boolean;
  /** Retorna true quando o socket aparenta estar conectado. */
  isConnected: () => boolean;
  /** Reconecta imediatamente quando o socket já está fechado (cancela espera de backoff). */
  onImmediateReconnect: (reason: SocketResilienceReason) => void;
  /** Fecha e reabre uma conexão possivelmente fantasma (half-open). */
  onForceReconnect: (reason: SocketResilienceReason) => void;
  /** Chamado quando o navegador sinaliza perda de rede (`offline`). */
  onOffline?: () => void;
  /** Intervalo do watchdog em ms (0 desativa o watchdog periódico). Padrão: 10s. */
  watchdogIntervalMs?: number;
  /** Tempo máximo sem nenhum pacote/evento antes de considerar conexão fantasma. Padrão: 45s. */
  silenceTimeoutMs?: number;
  /** Ao voltar para foreground, força reconexão se o silêncio exceder este limite. Padrão: 35s (0 desativa). */
  staleOnResumeMs?: number;
  now?: () => number;
  doc?: VisibilityTarget | null;
  win?: NetworkTarget | null;
}

export interface SocketResilienceController {
  /** Registra atividade recebida do servidor (connect, mensagem ou ping de transporte). */
  markActivity(): void;
  /** Encerra timers e remove listeners de visibilidade e rede. */
  dispose(): void;
}

export const DEFAULT_WATCHDOG_INTERVAL_MS = 10_000;
export const DEFAULT_SILENCE_TIMEOUT_MS = 45_000;
export const DEFAULT_STALE_ON_RESUME_MS = 35_000;

/**
 * Controlador de resiliência para conexões WebSocket/Socket.IO em dispositivos móveis:
 * - Watchdog contra conexões fantasmas (TCP congelado em background sem disparar `disconnect`).
 * - Reconexão imediata ao desbloquear a tela / voltar para a aba (`visibilitychange`).
 * - Reação imediata a trocas de rede (`online` / `offline`, ex.: Wi-Fi ↔ 4G/5G).
 */
export function createSocketResilienceController(options: SocketResilienceOptions): SocketResilienceController {
  const now = options.now ?? (() => Date.now());
  const watchdogIntervalMs = options.watchdogIntervalMs ?? DEFAULT_WATCHDOG_INTERVAL_MS;
  const silenceTimeoutMs = options.silenceTimeoutMs ?? DEFAULT_SILENCE_TIMEOUT_MS;
  const staleOnResumeMs = options.staleOnResumeMs ?? DEFAULT_STALE_ON_RESUME_MS;
  const doc = options.doc !== undefined ? options.doc : typeof document !== 'undefined' ? document : null;
  const win = options.win !== undefined ? options.win : typeof window !== 'undefined' ? window : null;

  let lastActivityAt = now();
  let disposed = false;

  const markActivity = () => {
    lastActivityAt = now();
  };

  const handleVisibilityChange = () => {
    if (disposed || !doc || doc.visibilityState !== 'visible') return;
    if (!options.isActive()) return;

    if (!options.isConnected()) {
      options.onImmediateReconnect('visibility-visible');
      return;
    }

    if (staleOnResumeMs > 0 && now() - lastActivityAt > staleOnResumeMs) {
      lastActivityAt = now();
      options.onForceReconnect('visibility-stale');
    }
  };

  const handleOnline = () => {
    if (disposed || !options.isActive()) return;
    if (!options.isConnected()) {
      options.onImmediateReconnect('network-online');
    }
  };

  const handleOffline = () => {
    if (disposed || !options.isActive()) return;
    options.onOffline?.();
  };

  let watchdogTimer: ReturnType<typeof setInterval> | null = null;
  if (watchdogIntervalMs > 0 && silenceTimeoutMs > 0) {
    watchdogTimer = setInterval(() => {
      if (disposed || !options.isActive() || !options.isConnected()) return;
      if (now() - lastActivityAt > silenceTimeoutMs) {
        lastActivityAt = now();
        options.onForceReconnect('watchdog-timeout');
      }
    }, watchdogIntervalMs);
  }

  doc?.addEventListener('visibilitychange', handleVisibilityChange);
  win?.addEventListener('online', handleOnline);
  win?.addEventListener('offline', handleOffline);

  return {
    markActivity,
    dispose() {
      if (disposed) return;
      disposed = true;
      if (watchdogTimer !== null) {
        clearInterval(watchdogTimer);
        watchdogTimer = null;
      }
      doc?.removeEventListener('visibilitychange', handleVisibilityChange);
      win?.removeEventListener('online', handleOnline);
      win?.removeEventListener('offline', handleOffline);
    },
  };
}
