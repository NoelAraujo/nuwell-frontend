import { defaults, editText } from './modelo.js';
import type { TituloData } from './tipos.ts';
/** Plain text entry points move the existing selections instead of leaving stale offsets. */
export function ajustarFormatacao(original: TituloData, patch: Record<string, unknown>): Record<string, unknown> {
  if (!original.formatacao) return patch;
  if ('formatacao' in patch && JSON.stringify(patch.formatacao) !== JSON.stringify(original.formatacao)) return patch;
  const model = {
    ...structuredClone(defaults),
    title: original.titulo,
    subtitle: original.subtitulo,
    marks: {
      title: structuredClone(original.formatacao.titulo),
      subtitle: structuredClone(original.formatacao.subtitulo),
    },
  };
  for (const [field, target] of [
    ['titulo', 'title'],
    ['subtitulo', 'subtitle'],
  ] as const) {
    if (typeof patch[field] === 'string') editText(model, target, patch[field]);
  }
  return { ...patch, formatacao: { titulo: model.marks.title, subtitulo: model.marks.subtitle } };
}
