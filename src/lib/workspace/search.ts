/** Pontuação do título idêntico à busca e do título que a contém. */
const SCORE_EXACT = 100;
const SCORE_CONTAINS = 90;
export type SearchMode = 'exact' | 'fuzzy';
export function normalizeSearch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('pt-BR')
    .trim();
}
/** Optimal string alignment: handles missing, extra, substituted and adjacent swapped letters. */
export function editDistance(a: string, b: string): number {
  let previous: number[] | null = null;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (previous && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        next[j] = Math.min(next[j], previous[j - 2] + 1);
      }
    }
    previous = row;
    row = next;
  }
  return row[b.length];
}
const splitWords = (texto: string) => texto.split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/** Pontuação de 0 (não casa) a 100 (idêntico). */
export function searchScore(name: string, query: string, mode: SearchMode = 'fuzzy'): number {
  // O modo exato é literal de propósito: preserva caixa, acentos, espaços e ordem.
  if (mode === 'exact') {
    if (!query) return 1;
    if (name === query) return SCORE_EXACT;
    return name.includes(query) ? SCORE_CONTAINS : 0;
  }
  const title = normalizeSearch(name);
  const term = normalizeSearch(query);
  if (!term) return 1;
  if (title === term) return SCORE_EXACT;
  if (title.includes(term)) return SCORE_CONTAINS;
  const words = splitWords(title);
  const tokens = splitWords(term);
  if (!tokens.length) return 0;
  let score = 0;
  for (const token of tokens) {
    let best = 0;
    for (const word of words) {
      if (word === token) {
        best = 30;
        break;
      }
      if (token.length >= 3 && word.startsWith(token)) {
        best = Math.max(best, 24);
        continue;
      }
      const limit = token.length < 4 ? 0 : token.length < 8 ? 1 : 2;
      if (!limit || Math.abs(word.length - token.length) > limit) continue;
      const distance = editDistance(token, word);
      if (distance <= limit) best = Math.max(best, 20 - distance * 4);
    }
    if (!best) return 0;
    score += best;
  }
  return score / tokens.length;
}
