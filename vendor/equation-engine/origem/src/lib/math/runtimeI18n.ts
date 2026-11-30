import { tWithFallback, tWithLocaleFallback } from '../../i18n/index'

type TranslationParams = Record<string, string | number>

export function translateRuntime(key: string, fallback: string, params: TranslationParams = {}) {
  return tWithFallback(key, fallback, params)
}

export function translateSlidesRuntime(
  key: string,
  ptFallback: string,
  enFallback: string,
  params: TranslationParams = {}
) {
  return tWithLocaleFallback(`slides.${key}`, ptFallback, enFallback, params)
}
