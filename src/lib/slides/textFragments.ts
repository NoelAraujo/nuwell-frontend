import { maskMathText } from '../math/mathText.ts';

/** Divide texto sem cortar fórmulas nem perder a pontuação original. */
export function splitText(text: string, granularity: 'sentence' | 'clause'): string[] {
  const pattern =
    granularity === 'sentence'
      ? /[^.!?\n]+(?:[.!?]+(?=\s|$)|\n+|$)|\s+/g
      : /[^,;:—–\n]+(?:[,;:—–]+(?=\s|$)|\n+|$)|\s+/g;
  const masked = maskMathText(text);
  const matches = [...masked.matchAll(new RegExp(pattern.source, 'g'))];
  const parts: string[] = [];
  let leadingSpace = '';
  let end = 0;
  for (const match of matches) {
    // Inclui também pontuação isolada que não iniciou uma correspondência.
    const part = text.slice(end, match.index + match[0].length);
    end = match.index + match[0].length;
    if (!part.trim()) {
      if (parts.length) parts[parts.length - 1] += part;
      else leadingSpace += part;
    } else {
      parts.push(leadingSpace + part);
      leadingSpace = '';
    }
  }
  if (end < text.length && parts.length) parts[parts.length - 1] += text.slice(end);
  // Espaços continuam no texto, mas não exigem uma etapa sem conteúdo visível.
  return parts.length ? parts : [text];
}
