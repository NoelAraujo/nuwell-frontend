export type GlobalSettingsSearchEntry = {
  section: string;
  label: string;
  kind: 'category' | 'setting';
  target?: string;
  terms?: string;
  animationPage?: 'overview' | 'steps' | 'equations';
};

export function normalizeGlobalSettingsQuery(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLocaleLowerCase();
}

/** Match every query word against the translated label and its cross-language synonyms. */
export function searchGlobalSettings<T extends GlobalSettingsSearchEntry>(
  entries: readonly T[],
  rawQuery: string,
  limit = 18,
): T[] {
  const words = normalizeGlobalSettingsQuery(rawQuery).split(/\s+/).filter(Boolean);
  if (!words.length) return [];

  return entries
    .filter((entry) => {
      const searchable = normalizeGlobalSettingsQuery(`${entry.label} ${entry.terms ?? ''}`);
      return words.every((word) => searchable.includes(word));
    })
    .slice(0, Math.max(0, limit));
}
