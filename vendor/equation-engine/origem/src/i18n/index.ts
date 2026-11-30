import { getBrowserDocument, getLocalStoragePort } from '../lib/browser/platform'

/**
 * Lazy-loaded i18n dictionaries.
 *
 * The previous version synchronously imported both `pt-BR.json` and
 * `en-US.json` (~55 KB combined) at startup, even though only one locale is
 * ever used at a time. Both now ship as separate chunks that load on first
 * translation request. After the first hit the resolved module is cached
 * forever, so subsequent calls are synchronous and free.
 *
 * Critical-path savings on the homepage: ~28 KB brotli (the unused locale).
 */

type SupportedLocale = 'pt-BR' | 'en-US'
type TranslationParams = Record<string, string | number>

const LANG_KEY = 'nuwellLang'
const DEFAULT_LOCALE: SupportedLocale = 'pt-BR'

// Module-loader map keyed by locale. Vite turns each entry into its own
// dynamic chunk at build time.
const localeLoaders: Record<SupportedLocale, () => Promise<{ default: Record<string, unknown> }>> =
  {
    'pt-BR': () => import('./pt-BR.json'),
    'en-US': () => import('./en-US.json'),
  }

// Resolved dictionaries, populated on first use. Unused locales stay out
// of memory entirely until the user switches languages.
const dictCache: Partial<Record<SupportedLocale, Record<string, unknown>>> = {}
const inflight: Partial<Record<SupportedLocale, Promise<Record<string, unknown>>>> = {}

async function ensureDict(locale: SupportedLocale): Promise<Record<string, unknown>> {
  const cached = dictCache[locale]
  if (cached) return cached
  const existing = inflight[locale]
  if (existing) return existing
  const load = localeLoaders[locale]().then((mod) => {
    const resolved = mod.default
    dictCache[locale] = resolved
    delete inflight[locale]
    return resolved
  })
  inflight[locale] = load
  return load
}

function normalizeLocale(locale?: string | null): SupportedLocale {
  if (locale === 'en' || locale === 'en-US') {
    return 'en-US'
  }
  return DEFAULT_LOCALE
}

function interpolate(message: string, params: TranslationParams = {}): string {
  return message.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, key: string) => {
    const value = params[key]
    return value == null ? '' : String(value)
  })
}

function resolveTranslation(key: string, locale: SupportedLocale): string | null {
  // Try the active locale first. If the key is missing, fall back to the
  // default locale synchronously (using whatever's already loaded).
  const active = dictCache[locale]
  if (active) {
    const found = lookupKey(active, key)
    if (found) return found
  }

  const fallback = dictCache[DEFAULT_LOCALE]
  if (fallback && locale !== DEFAULT_LOCALE) {
    const found = lookupKey(fallback, key)
    if (found) return found
  }

  return null
}

function lookupKey(dict: Record<string, unknown>, key: string): string | null {
  const keys = key.split('.')
  let result: unknown = dict
  for (const currentKey of keys) {
    if (result && typeof result === 'object' && currentKey in (result as Record<string, unknown>)) {
      result = (result as Record<string, unknown>)[currentKey]
      continue
    }
    return null
  }
  return typeof result === 'string' ? result : null
}

export function getLanguage(): SupportedLocale {
  const storage = getLocalStoragePort()
  if (!storage) return DEFAULT_LOCALE

  return normalizeLocale(storage.getItem(LANG_KEY))
}

export function setLanguage(locale: string): SupportedLocale {
  const normalized = normalizeLocale(locale)

  const storage = getLocalStoragePort()
  storage?.setItem(LANG_KEY, normalized)

  const browserDocument = getBrowserDocument()
  if (browserDocument) {
    browserDocument.documentElement.lang = normalized
    browserDocument.documentElement.dataset.lang = normalized
    browserDocument.dispatchEvent(
      new CustomEvent('nuwell:lang-changed', { detail: { language: normalized } })
    )
  }

  // Warm up the new locale so the first render after a switch doesn't
  // fall through to the default-locale fallback path.
  void ensureDict(normalized).then(() => {
    browserDocument?.dispatchEvent(
      new CustomEvent('nuwell:lang-changed', { detail: { language: normalized } })
    )
  })

  return normalized
}

/**
 * Pre-loads the locale dictionaries the app is most likely to need.
 * Called once during boot so the first translation doesn't race the network.
 *
 * Pass `all: true` to also warm up the inactive locale (e.g. right after
 * a language switch). Defaults to "just the active one" so we don't pay
 * for the locale the user is never going to see.
 */
export async function preloadLocales(options: { all?: boolean } = {}): Promise<void> {
  if (options.all) {
    await Promise.all(
      (Object.keys(localeLoaders) as SupportedLocale[]).map((loc) => ensureDict(loc))
    )
    return
  }
  const locale = getLanguage()
  await ensureDict(locale)
}

export function t(
  key: string,
  locale: string = getLanguage(),
  params: TranslationParams = {}
): string {
  const normalizedLocale = normalizeLocale(locale)
  let translated = resolveTranslation(key, normalizedLocale)

  if (translated == null) {
    // Locale not loaded yet — kick off the load and fall back to the raw key
    // for this call. Subsequent calls (after the chunk lands) will resolve.
    void ensureDict(normalizedLocale)
    return key
  }

  return interpolate(translated, params)
}

export function tWithFallback(
  key: string,
  fallback: string,
  params: TranslationParams = {}
): string {
  const translated = t(key, getLanguage(), params)
  return translated === key ? fallback : translated
}

export function tWithLocaleFallback(
  key: string,
  ptFallback: string,
  enFallback: string,
  params: TranslationParams = {}
): string {
  const locale = getLanguage()
  const fallback = locale === 'en-US' ? enFallback : ptFallback
  return tWithFallback(key, fallback, params)
}

function updateLanguageToggleButton(): void {
  const browserDocument = getBrowserDocument()
  if (!browserDocument) return

  const button = browserDocument.getElementById('languageToggle')
  if (!button) {
    return
  }

  const language = getLanguage()
  button.textContent = language === 'pt-BR' ? 'PT' : 'EN'
  button.setAttribute('aria-label', t('common.langButtonLabel', language))
  button.setAttribute('title', t('common.langButtonLabel', language))
}

export function initLanguageToggle(): void {
  const browserDocument = getBrowserDocument()
  if (!browserDocument) return

  const button = browserDocument.getElementById('languageToggle')
  if (button && !button.dataset.langToggleBound) {
    button.dataset.langToggleBound = 'true'
    button.addEventListener('click', () => {
      const nextLanguage = getLanguage() === 'pt-BR' ? 'en-US' : 'pt-BR'
      setLanguage(nextLanguage)
      updateLanguageToggleButton()
    })
  }

  updateLanguageToggleButton()
}

const browserDocument = getBrowserDocument()
if (browserDocument) {
  const language = getLanguage()
  browserDocument.documentElement.lang = language
  browserDocument.documentElement.dataset.lang = language
  // Start the locale load ASAP — fire and forget. Translations that
  // arrive after first paint still resolve on the next render.
  void preloadLocales()
}
