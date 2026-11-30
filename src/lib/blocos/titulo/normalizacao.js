/*
 * Normalização pura do documento do editor de título: constantes do modelo,
 * validação de destaques por trecho e saneamento dos blocos recebidos.
 */

import { fontFor } from './fontes.js';
import { defaults, styleKeys, validStyle } from './modelo.js';

const TITLE_KINDS = new Set(['Título', 'Texto', 'Caixa']);

const MARK_KEYS = ['bold', 'color', 'accent', 'highlight', 'font', 'superscript', 'subscript'];

const HEX_COLOR = /^#[0-9a-f]{6}$/i;
const BOOLEAN_MARK_KEYS = ['bold', 'accent', 'superscript', 'subscript'];

export function isValidMarkValue(mark, key) {
  if (BOOLEAN_MARK_KEYS.includes(key)) return typeof mark[key] === 'boolean';
  if (key === 'color') return typeof mark.color === 'string' && HEX_COLOR.test(mark.color);
  if (key === 'highlight')
    return (
      typeof mark.highlight === 'boolean' || (typeof mark.highlight === 'string' && HEX_COLOR.test(mark.highlight))
    );
  if (key === 'font') return typeof mark.font === 'string' && Boolean(fontFor(mark.font));
  return false;
}

export function isValidMarkRange(mark, text) {
  return (
    mark &&
    typeof mark === 'object' &&
    Number.isInteger(mark.start) &&
    Number.isInteger(mark.end) &&
    mark.start >= 0 &&
    mark.end > mark.start &&
    mark.end <= text.length
  );
}

export function normalizeMarks(marks, text) {
  if (!Array.isArray(marks)) return [];
  return marks
    .filter((mark) => isValidMarkRange(mark, text))
    .map((mark) => {
      const style = Object.fromEntries(
        MARK_KEYS.filter((key) => key in mark && isValidMarkValue(mark, key)).map((key) => [key, mark[key]]),
      );
      return { start: mark.start, end: mark.end, ...style };
    });
}

export function normalizeBlock(candidate) {
  const block = { ...structuredClone(defaults), ...candidate };
  block.title = typeof candidate.title === 'string' ? candidate.title : '';
  block.subtitle = typeof candidate.subtitle === 'string' ? candidate.subtitle : '';
  block.showSubtitle = typeof candidate.showSubtitle === 'boolean' ? candidate.showSubtitle : true;
  block.description = typeof candidate.description === 'string' ? candidate.description : '';
  block.kind = TITLE_KINDS.has(candidate.kind) ? candidate.kind : 'Título';
  block.marks = {
    title: normalizeMarks(candidate.marks?.title, block.title),
    subtitle: normalizeMarks(candidate.marks?.subtitle, block.subtitle),
  };
  const style = Object.fromEntries(styleKeys.map((key) => [key, block[key]]));
  if (!validStyle(style)) {
    for (const key of styleKeys) block[key] = defaults[key];
  }
  return block;
}

export function normalizeInitial(initial) {
  if (!initial || !Array.isArray(initial.blocks) || initial.blocks.length === 0)
    throw new TypeError('O editor de título precisa de ao menos um bloco.');
  const ids = new Set();
  const blocks = initial.blocks.map((candidate, index) => {
    if (
      !candidate ||
      typeof candidate !== 'object' ||
      typeof candidate.id !== 'string' ||
      !candidate.id ||
      ids.has(candidate.id)
    )
      throw new TypeError(`Identificador inválido ou repetido no bloco ${index + 1}.`);
    ids.add(candidate.id);
    return normalizeBlock(candidate);
  });
  return { ...initial, blocks };
}
