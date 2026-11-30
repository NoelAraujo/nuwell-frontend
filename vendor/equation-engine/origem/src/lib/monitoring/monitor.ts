/**
 * Central monitoring layer.
 *
 * Works standalone with structured `console` output, and forwards to an
 * external reporter (Sentry) when one is registered via `setMonitorReporter`.
 * This means instrumentation added across the app is useful immediately in the
 * browser console/Railway logs, and automatically upgrades to Sentry once a
 * `VITE_SENTRY_DSN` is configured — no code changes required at the call sites.
 */

export type MonitorLevel = 'debug' | 'info' | 'warning' | 'error' | 'fatal'

export interface MonitorBreadcrumb {
  category: string
  message: string
  level?: MonitorLevel
  data?: Record<string, unknown>
}

export interface MonitorReporter {
  captureException(error: unknown, context?: Record<string, unknown>): void
  captureMessage(message: string, level: MonitorLevel, context?: Record<string, unknown>): void
  addBreadcrumb(breadcrumb: MonitorBreadcrumb): void
}

let reporter: MonitorReporter | null = null

/** Registers the external reporter (called from main.tsx after Sentry.init). */
export function setMonitorReporter(next: MonitorReporter | null) {
  reporter = next
}

const CONSOLE_METHOD: Record<MonitorLevel, 'debug' | 'info' | 'warn' | 'error'> = {
  debug: 'debug',
  info: 'info',
  warning: 'warn',
  error: 'error',
  fatal: 'error',
}

function consoleLog(level: MonitorLevel, label: string, payload?: Record<string, unknown>) {
  const method = CONSOLE_METHOD[level]
  // eslint-disable-next-line no-console
  console[method](`[monitor] ${label}`, payload ?? {})
}

/** Sink local de dev (plugin `devErrorSink` do config/vite.config.ts) -> development/artifacts/logs/dev-errors.jsonl. */
function sendToDevSink(
  error: unknown,
  context?: Record<string, unknown>,
  defaultKind: 'error' | 'message' = 'error'
) {
  try {
    const { kind, ...rest } = context ?? {}
    const entry = {
      ts: new Date().toISOString(),
      kind: typeof kind === 'string' ? kind : defaultKind,
      message: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
      url: location.href,
      route: location.pathname + location.search,
      ...rest,
    }
    void fetch('/__dev-error', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(entry, (_k, v) => (typeof v === 'bigint' ? String(v) : v)),
      keepalive: true,
    }).catch(() => undefined)
  } catch {
    // Monitoring must never break the app.
  }
}

/** Reports a thrown error with optional structured context. */
export function captureError(error: unknown, context?: Record<string, unknown>) {
  consoleLog('error', error instanceof Error ? error.message : String(error), {
    ...context,
    stack: error instanceof Error ? error.stack : undefined,
  })
  if (import.meta.env.DEV) sendToDevSink(error, context)
  try {
    reporter?.captureException(error, context)
  } catch {
    // Monitoring must never break the app.
  }
}

/** Reports a notable non-exception event (e.g. a silent redirect). */
export function captureMessage(
  message: string,
  level: MonitorLevel = 'info',
  context?: Record<string, unknown>
) {
  consoleLog(level, message, context)
  // O oráculo de dev recebe TAMBÉM mensagens (não só exceções): um invariante
  // reportado com `captureMessage` precisa aparecer em `development/artifacts/logs/dev-errors.jsonl`.
  if (import.meta.env.DEV) sendToDevSink(message, context, 'message')
  try {
    reporter?.captureMessage(message, level, context)
  } catch {
    // Monitoring must never break the app.
  }
}

/** Records a breadcrumb that gives context to a later error/message. */
export function addBreadcrumb(breadcrumb: MonitorBreadcrumb) {
  consoleLog(
    breadcrumb.level ?? 'info',
    `${breadcrumb.category}: ${breadcrumb.message}`,
    breadcrumb.data
  )
  try {
    reporter?.addBreadcrumb(breadcrumb)
  } catch {
    // Monitoring must never break the app.
  }
}

/** Lightweight breadcrumb for tracking user/flow events. */
export function trackEvent(name: string, data?: Record<string, unknown>) {
  addBreadcrumb({ category: 'event', message: name, level: 'info', data })
}

/**
 * Records a failure that the caller EXPECTS and handles — a probe that missed, a
 * detector that doesn't recognize the input, a teardown on an already-dead node.
 * The catch stays visible for diagnosis, but at `debug` level and as a
 * breadcrumb, so it never reaches Sentry as an exception nor reddens the console.
 *
 * Use `captureError` instead when the failure is unexpected and someone should
 * act on it. Choosing between the two is the whole point of having both: a
 * codebase where every catch reports an error has no signal left.
 */
export function traceFallback(scope: string, error: unknown, data?: Record<string, unknown>) {
  addBreadcrumb({
    category: 'fallback',
    message: `${scope}: ${error instanceof Error ? error.message : String(error)}`,
    level: 'debug',
    data,
  })
}

export interface StorageAvailability {
  localStorage: boolean
  sessionStorage: boolean
}

let cachedStorageAvailability: StorageAvailability | null = null

function probeOne(kind: 'localStorage' | 'sessionStorage'): boolean {
  try {
    const storage = window[kind]
    const probeKey = `__nuwell_probe__${kind}`
    storage.setItem(probeKey, '1')
    const ok = storage.getItem(probeKey) === '1'
    storage.removeItem(probeKey)
    return ok
  } catch {
    return false
  }
}

/**
 * Detects whether localStorage/sessionStorage actually work. Catches the
 * common production failure modes: Brave Shields / private mode / blocked or
 * partitioned storage. Cached after first run.
 */
export function probeStorage(force = false): StorageAvailability {
  if (typeof window === 'undefined') {
    return { localStorage: false, sessionStorage: false }
  }
  if (cachedStorageAvailability && !force) {
    return cachedStorageAvailability
  }

  cachedStorageAvailability = {
    localStorage: probeOne('localStorage'),
    sessionStorage: probeOne('sessionStorage'),
  }
  return cachedStorageAvailability
}
