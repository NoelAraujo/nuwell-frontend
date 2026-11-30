/*
 * Formatação compartilhada da prévia do título: texto com destaques, unidades
 * legíveis, proporções de contraste e a cor de destaque ativa do editor.
 */

import { fontFor } from './fontes.js';
import { esc } from './ferramentas.js';
import { hex, runsFor, theme } from './modelo.js';

export function activeAccent() {
  try {
    const value = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim();
    const hexMatch = value.match(/^#([\da-f]{6})$/i);
    if (hexMatch) return `#${hexMatch[1]}`;
    const rgbMatch = value.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
    if (rgbMatch) return hex(rgbMatch.slice(1, 4).map(Number));
  } catch {}
  return theme.accent;
}
export const ratioText = (value) => `${value.toFixed(2).replace('.', ',')}:1`;
export const unit = (value, suffix) =>
  `${Number(value)
    .toFixed(suffix === 'em' ? 1 : 0)
    .replace('.', ',')} ${suffix}`;

export function renderText(element, data, field) {
  element.innerHTML = runsFor(data[field], data.marks[field])
    .map(
      (run) =>
        `<span class="${[run.bold && 'mark-bold', run.superscript && 'mark-superscript', run.subscript && 'mark-subscript'].filter(Boolean).join(' ')}" style="${run.color ? `color:${run.color};` : run.accent ? 'color:var(--word-accent);' : ''}${run.highlight ? `background:${typeof run.highlight === 'string' ? run.highlight : 'var(--word-highlight)'};` : ''}${fontFor(run.font)?.family ? `font-family:'${fontFor(run.font).family}';` : ''}">${esc(run.text)}</span>`,
    )
    .join('');
}
