export interface BrowserStoragePort {
  readonly length: number
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
  key(index: number): string | null
}

export interface ViewportSize {
  width: number
  height: number
}

export function getBrowserWindow(): Window | null {
  return typeof window === 'undefined' ? null : window
}

export function getBrowserDocument(): Document | null {
  return typeof document === 'undefined' ? null : document
}

function getStorageFromWindow(kind: 'localStorage' | 'sessionStorage'): BrowserStoragePort | null {
  const browserWindow = getBrowserWindow()
  if (!browserWindow) return null

  try {
    return browserWindow[kind]
  } catch {
    return null
  }
}

export function getLocalStoragePort(): BrowserStoragePort | null {
  return getStorageFromWindow('localStorage')
}

export function getSessionStoragePort(): BrowserStoragePort | null {
  return getStorageFromWindow('sessionStorage')
}

export function getViewportSize(
  fallback: ViewportSize = { width: 1024, height: 768 }
): ViewportSize {
  const browserWindow = getBrowserWindow()
  if (!browserWindow) return fallback

  return {
    width: browserWindow.innerWidth,
    height: browserWindow.innerHeight,
  }
}

export function getPortalRoot(id = 'portal-root'): HTMLElement | null {
  return getBrowserDocument()?.getElementById(id) ?? null
}
