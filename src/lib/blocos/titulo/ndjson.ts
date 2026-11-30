import { DEFAULT_TITLE_STYLE, TITLE_STYLE_KEYS, type TitleMark, type TitleStyle, type TituloData } from './tipos.ts';

const FONT_IDS = new Set([
  '',
  'inter',
  'roboto',
  'open-sans',
  'montserrat',
  'lato',
  'lora',
  'merriweather',
  'playfair-display',
]);
const MARK_ATTRIBUTES = ['bold', 'color', 'accent', 'highlight', 'font', 'superscript', 'subscript'] as const;
const RUN_ATTRIBUTES = ['bold', 'color', 'accent', 'highlight', 'font', 'script'] as const;
const STYLE_COLORS = ['titleColor', 'subtitleColor', 'background', 'accentColor', 'highlightColor'] as const;
const STYLE_RANGES: Record<string, [number, number]> = {
  bgAlpha: [0, 100],
  gap: [0, 2],
  padding: [0, 80],
  lineHeight: [1, 1.6],
  subtitleLineHeight: [1.1, 2],
  opacity: [30, 100],
  radius: [0, 32],
};
const object = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function validUnicode(text: string): boolean {
  for (let index = 0; index < text.length; index++) {
    const code = text.charCodeAt(index);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = text.charCodeAt(index + 1);
      if (!(next >= 0xdc00 && next <= 0xdfff)) return false;
      index++;
    } else if (code >= 0xdc00 && code <= 0xdfff) return false;
  }
  return true;
}

function utf16Boundaries(text: string): Set<number> {
  const boundaries = new Set([0]);
  let offset = 0;
  for (const character of text) {
    offset += character.length;
    boundaries.add(offset);
  }
  return boundaries;
}

function normalizeColor(value: unknown): string | null {
  if (typeof value !== 'string' || !/^#(?:[\da-f]{3}|[\da-f]{6})$/i.test(value)) return null;
  const expanded = value.length === 4 ? `#${[...value.slice(1)].map((char) => char + char).join('')}` : value;
  return expanded.toLowerCase();
}

function validateMarkAttributes(
  mark: Record<string, unknown>,
  allowHighlightReset = true,
): Record<string, unknown> | null {
  if (
    Object.keys(mark).some(
      (key) => key !== 'start' && key !== 'end' && !(MARK_ATTRIBUTES as readonly string[]).includes(key),
    )
  )
    return null;
  const attributes: Record<string, unknown> = {};
  for (const key of MARK_ATTRIBUTES) if (mark[key] !== undefined) attributes[key] = mark[key];
  if (attributes.bold !== undefined && typeof attributes.bold !== 'boolean') return null;
  if (attributes.accent !== undefined && typeof attributes.accent !== 'boolean') return null;
  if (attributes.color !== undefined) {
    const color = normalizeColor(attributes.color);
    if (!color) return null;
    attributes.color = color;
  }
  if (attributes.accent === true && attributes.color) return null;
  if (attributes.highlight !== undefined) {
    if (attributes.highlight === false && allowHighlightReset) {
      // A raw mark may reset an earlier highlight; the effective run omits it.
    } else if (attributes.highlight !== true) {
      const color = normalizeColor(attributes.highlight);
      if (!color) return null;
      attributes.highlight = color;
    }
  }
  if (attributes.font !== undefined && (typeof attributes.font !== 'string' || !FONT_IDS.has(attributes.font)))
    return null;
  for (const key of ['superscript', 'subscript'] as const) {
    if (attributes[key] !== undefined && typeof attributes[key] !== 'boolean') return null;
  }
  return attributes;
}

type HeapEntry = { index: number; end: number; value: unknown };
function pushMax(heap: HeapEntry[], entry: HeapEntry): void {
  let position = heap.length;
  heap.push(entry);
  while (position > 0) {
    const parent = Math.floor((position - 1) / 2);
    if (heap[parent]!.index >= entry.index) break;
    heap[position] = heap[parent]!;
    position = parent;
  }
  heap[position] = entry;
}
function popMax(heap: HeapEntry[]): void {
  const last = heap.pop();
  if (!heap.length || !last) return;
  let position = 0;
  while (position * 2 + 1 < heap.length) {
    let child = position * 2 + 1;
    if (child + 1 < heap.length && heap[child + 1]!.index > heap[child]!.index) child++;
    if (heap[child]!.index <= last.index) break;
    heap[position] = heap[child]!;
    position = child;
  }
  heap[position] = last;
}

function canonicalAttributes(active: Record<string, unknown>): Record<string, unknown> {
  if (active.color && active.accent === true) delete active.accent;
  if (active.superscript === true && active.subscript === true) throw Error('script efetivo ambíguo');
  const result: Record<string, unknown> = {};
  for (const key of ['bold', 'color', 'accent', 'highlight', 'font']) {
    const value = active[key];
    if (value !== undefined && value !== false && value !== '') result[key] = value;
  }
  if (active.superscript === true) result.script = 'super';
  else if (active.subscript === true) result.script = 'sub';
  return result;
}

/** Converte texto e marcas sobrepostas em runs canonizados para o NDJSON. */
export function encodeRich(
  text: string,
  marks: TitleMark[],
): string | (string | { t: string; a: Record<string, unknown> })[] {
  if (typeof text !== 'string') throw Error('texto precisa ser string');
  if (!Array.isArray(marks)) throw Error('marcas precisam ser uma lista');
  if (!validUnicode(text)) throw Error('Unicode contém surrogate isolado');
  const boundaries = utf16Boundaries(text);
  const normalizedMarks = marks.map((mark, index) => {
    if (
      !object(mark) ||
      !Number.isInteger(mark.start) ||
      !Number.isInteger(mark.end) ||
      mark.start! < 0 ||
      mark.end! <= mark.start! ||
      mark.end! > text.length ||
      !boundaries.has(mark.start as number) ||
      !boundaries.has(mark.end as number)
    ) {
      throw Error('intervalo de marca inválido');
    }
    const attributes = validateMarkAttributes(mark);
    if (!attributes) throw Error('atributos de marca inválidos');
    return { index, start: mark.start as number, end: mark.end as number, attributes };
  });
  if (!text || !normalizedMarks.length) return text;

  const points = [...new Set([0, text.length, ...normalizedMarks.flatMap((mark) => [mark.start, mark.end])])].sort(
    (a, b) => a - b,
  );
  const marksByStart = [...normalizedMarks].sort((left, right) => left.start - right.start || left.index - right.index);
  const heaps = new Map<string, HeapEntry[]>();
  const chunks: { text: string; attributes: Record<string, unknown> }[] = [];
  let nextMark = 0;

  for (let point = 0; point < points.length - 1; point++) {
    const start = points[point]!;
    const end = points[point + 1]!;
    while (nextMark < marksByStart.length && marksByStart[nextMark]!.start <= start) {
      const mark = marksByStart[nextMark++]!;
      for (const [key, value] of Object.entries(mark.attributes)) {
        const heap = heaps.get(key) ?? [];
        pushMax(heap, { index: mark.index, end: mark.end, value });
        heaps.set(key, heap);
      }
    }
    const active: Record<string, unknown> = {};
    for (const [key, heap] of heaps) {
      while (heap.length && heap[0]!.end <= start) popMax(heap);
      if (heap.length) active[key] = heap[0]!.value;
    }
    const attributes = canonicalAttributes(active);
    const segment = text.slice(start, end);
    const previous = chunks[chunks.length - 1];
    if (previous && JSON.stringify(previous.attributes) === JSON.stringify(attributes)) previous.text += segment;
    else chunks.push({ text: segment, attributes });
  }
  if (chunks.every((chunk) => !Object.keys(chunk.attributes).length)) return text;
  return chunks.map((chunk) =>
    Object.keys(chunk.attributes).length ? { t: chunk.text, a: chunk.attributes } : chunk.text,
  );
}

/** Converte texto ou runs rich para strings internas e marcas em offsets UTF-16. */
export function decodeRich(value: unknown): { text: string; marks: TitleMark[] } {
  if (typeof value === 'string') {
    if (!validUnicode(value)) throw Error('Unicode contém surrogate isolado');
    return { text: value, marks: [] };
  }
  if (!Array.isArray(value)) throw Error('rich field deve ser texto ou array');

  let text = '';
  let offset = 0;
  const marks: TitleMark[] = [];
  for (const run of value) {
    let runText: string;
    let runAttributes: Record<string, unknown> = {};
    if (typeof run === 'string') runText = run;
    else if (
      object(run) &&
      typeof run.t === 'string' &&
      (run.a === undefined || object(run.a)) &&
      Object.keys(run).every((key) => key === 't' || key === 'a')
    ) {
      runText = run.t;
      runAttributes = (run.a ?? {}) as Record<string, unknown>;
    } else throw Error('run inválido');
    if (!validUnicode(runText)) throw Error('Unicode contém surrogate isolado');
    if (Object.keys(runAttributes).some((key) => !(RUN_ATTRIBUTES as readonly string[]).includes(key)))
      throw Error('atributo de run inválido');

    const internalAttributes: Record<string, unknown> = { start: offset, end: offset + runText.length };
    for (const [key, value] of Object.entries(runAttributes)) {
      if (key === 'script') {
        if (value !== 'super' && value !== 'sub') throw Error('script inválido');
        internalAttributes[value === 'super' ? 'superscript' : 'subscript'] = true;
      } else internalAttributes[key] = value;
    }
    const checked = validateMarkAttributes(internalAttributes, false);
    if (!checked || runAttributes.highlight === false) throw Error('atributo de run inválido');
    if (runText && Object.keys(checked).length)
      marks.push({ start: offset, end: offset + runText.length, ...checked } as TitleMark);
    text += runText;
    offset += runText.length;
  }
  const boundaries = utf16Boundaries(text);
  if (marks.some((mark) => !boundaries.has(mark.start) || !boundaries.has(mark.end)))
    throw Error('intervalo corta par surrogate');
  return { text, marks };
}

/** Valida estilo e devolve um estilo canónico, sem valores padrão redundantes. */
export function normalizarEstiloTitulo(value: unknown): Partial<TitleStyle> | null {
  const error = validarEstiloTitulo(value);
  if (error || !object(value)) return null;
  const normalized: Record<string, unknown> = {};
  for (const [key, raw] of Object.entries(value)) {
    const canonical = (STYLE_COLORS as readonly string[]).includes(key) && raw !== '' ? normalizeColor(raw) : raw;
    if (canonical !== DEFAULT_TITLE_STYLE[key as keyof TitleStyle]) normalized[key] = canonical;
  }
  return normalized as Partial<TitleStyle>;
}

export function validarEstiloTitulo(value: unknown): string | null {
  if (!object(value)) return 'aparencia.titulo precisa ser objeto.';
  for (const key of Object.keys(value)) {
    if (!TITLE_STYLE_KEYS.includes(key as keyof TitleStyle)) return `campo de estilo de título desconhecido: "${key}".`;
  }
  for (const [key, raw] of Object.entries(value)) {
    if ((STYLE_COLORS as readonly string[]).includes(key)) {
      if (
        typeof raw !== 'string' ||
        (raw !== '' && !normalizeColor(raw)) ||
        ((key === 'accentColor' || key === 'highlightColor') && !raw)
      )
        return `${key} inválido.`;
    } else if (key === 'align' && !['left', 'center', 'right', 'justify'].includes(String(raw)))
      return 'align inválido.';
    else if (key === 'vertical' && !['start', 'center', 'end'].includes(String(raw))) return 'vertical inválido.';
    else if ((key === 'balanced' || key === 'border') && typeof raw !== 'boolean') return `${key} deve ser booleano.`;
    else if (
      STYLE_RANGES[key] &&
      (typeof raw !== 'number' || !Number.isFinite(raw) || raw < STYLE_RANGES[key]![0] || raw > STYLE_RANGES[key]![1])
    )
      return `${key} fora do intervalo.`;
  }
  return null;
}

export function validarDadosTitulo(data: unknown): string | null {
  if (!object(data)) return 'dados de título precisam ser objeto.';
  if (typeof data.titulo !== 'string' || typeof data.subtitulo !== 'string')
    return 'titulo e subtitulo precisam ser texto.';
  for (const key of ['titulo', 'subtitulo', 'descricao']) {
    const value = data[key];
    if (value !== undefined && typeof value === 'string' && !validUnicode(value))
      return `${key} contém surrogate isolado.`;
  }
  if (data.semSubtitulo !== undefined && typeof data.semSubtitulo !== 'boolean')
    return 'semSubtitulo deve ser booleano.';
  if (data.descricao !== undefined && typeof data.descricao !== 'string') return 'descricao precisa ser texto.';
  if (data.tipoVisual !== undefined && !['Título', 'Texto', 'Caixa'].includes(String(data.tipoVisual)))
    return 'tipoVisual inválido.';
  if (data.formatacao !== undefined) {
    if (!object(data.formatacao) || Object.keys(data.formatacao).some((key) => key !== 'titulo' && key !== 'subtitulo'))
      return 'formatacao inválida.';
    for (const key of ['titulo', 'subtitulo'] as const) {
      const marks = data.formatacao[key];
      if (!Array.isArray(marks)) return `formatacao.${key} deve ser lista.`;
      try {
        encodeRich(data[key] as string, marks as TitleMark[]);
      } catch (error) {
        return (error as Error).message;
      }
    }
  }
  return null;
}

export function titleDataToWire(data: TituloData): Record<string, unknown> {
  const error = validarDadosTitulo(data);
  if (error) throw Error(error);
  const formatacao = data.formatacao ?? { titulo: [], subtitulo: [] };
  const wire: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(data))
    if (key !== 'formatacao' && key !== 'titulo' && key !== 'subtitulo') wire[key] = value;
  wire.titulo = encodeRich(data.titulo, formatacao.titulo);
  wire.subtitulo = encodeRich(data.subtitulo, formatacao.subtitulo);
  return wire;
}

export function titleDataFromWire(value: unknown): TituloData {
  if (!object(value)) throw Error('dados de título precisam ser objeto.');
  const data = value;
  if (Object.hasOwn(data, 'formatacao')) throw Error('formatacao interna não é permitida no NDJSON.');
  for (const key of ['titulo', 'subtitulo']) {
    if (typeof data[key] !== 'string' && !Array.isArray(data[key]))
      throw Error(`"${key}" precisa ser texto ou runs rich.`);
  }
  const title = decodeRich(data.titulo);
  const subtitle = decodeRich(data.subtitulo);
  const internal: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(data)) if (key !== 'titulo' && key !== 'subtitulo') internal[key] = value;
  internal.titulo = title.text;
  internal.subtitulo = subtitle.text;
  if (title.marks.length || subtitle.marks.length)
    internal.formatacao = { titulo: title.marks, subtitulo: subtitle.marks };
  return internal as unknown as TituloData;
}

export { DEFAULT_TITLE_STYLE };
