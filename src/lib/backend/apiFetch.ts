import { configuracaoBackend } from './configuracao';
export const DEFAULT_TIMEOUT_MS = 30_000;

export function resolveApiBaseUrl(): string {
  return configuracaoBackend().url;
}

export function buildApiUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) {
    return path;
  }

  const base = resolveApiBaseUrl().replace(/\/+$/, '');
  if (!path) {
    return base;
  }
  if (!base) {
    return path;
  }

  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return `${base}${normalizedPath}`;
}

export interface ApiFetchOptions extends RequestInit {
  timeoutMs?: number;
  token?: string | null;
}

export async function apiFetch(path: string, options?: ApiFetchOptions): Promise<Response> {
  const url = buildApiUrl(path);
  const {
    timeoutMs = DEFAULT_TIMEOUT_MS,
    token,
    signal: callerSignal,
    headers: callerHeaders,
    ...restInit
  } = options ?? {};

  const headers = new Headers(callerHeaders);
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  let signal: AbortSignal | null | undefined = callerSignal;
  if (timeoutMs > 0) {
    const timeoutSignal = AbortSignal.timeout(timeoutMs);
    signal = callerSignal ? AbortSignal.any([callerSignal, timeoutSignal]) : timeoutSignal;
  }

  return fetch(url, {
    ...restInit,
    headers,
    signal,
  });
}
