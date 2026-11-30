export const theme = {
  title: '#243c30',
  subtitle: '#5b6f60',
  slide: '#ffffff',
  accent: '#256779',
  highlight: '#eee5d2',
};
export const defaults = {
  title: 'Leitura da paisagem costeira',
  subtitle: 'Levantamento de erosão, marés e uso de solo no setor norte, com perfis trimestrais comparados.',
  showSubtitle: true,
  titleColor: '',
  subtitleColor: '',
  background: '',
  bgAlpha: 100,
  align: 'left',
  vertical: 'center',
  gap: 1.2,
  padding: 32,
  lineHeight: 1.08,
  subtitleLineHeight: 1.5,
  balanced: false,
  opacity: 100,
  radius: 0,
  border: false,
  kind: 'Título',
  description: '',
  accentColor: theme.accent,
  highlightColor: theme.highlight,
  marks: { title: [], subtitle: [] },
};
export const styleKeys = [
  'titleColor',
  'subtitleColor',
  'background',
  'bgAlpha',
  'align',
  'vertical',
  'gap',
  'padding',
  'lineHeight',
  'subtitleLineHeight',
  'balanced',
  'opacity',
  'radius',
  'border',
  'accentColor',
  'highlightColor',
];
export const clone = (value) => structuredClone(value);
export function rgb(hex) {
  const raw = typeof hex === 'string' ? hex.replace(/^#/, '') : '';
  if (!/^[0-9a-f]{6}$/i.test(raw)) throw new Error(`Cor inválida: ${String(hex)}`);
  return [0, 2, 4].map((start) => parseInt(raw.slice(start, start + 2), 16));
}
export const hex = (channels) => {
  if (
    !Array.isArray(channels) ||
    channels.length < 3 ||
    channels.slice(0, 3).some((channel) => !Number.isFinite(channel))
  )
    throw new TypeError('Canais RGB inválidos');
  return (
    '#' +
    channels
      .slice(0, 3)
      .map((channel) =>
        Math.max(0, Math.min(255, Math.round(channel)))
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  );
};
export const mix = (back, front, alpha) => back.map((channel, index) => channel * (1 - alpha) + front[index] * alpha);
export function luminance(channels) {
  const linear = channels.map((value) => {
    const s = value / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}
export function contrast(a, b) {
  const x = luminance(a),
    y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
export function textMetrics(block, field, bold = false, scale = 1) {
  const size = (field === 'subtitle' ? 20 : block.kind === 'Texto' ? 22 : block.kind === 'Caixa' ? 40 : 56) * scale;
  const weight = bold || (field !== 'subtitle' && block.kind !== 'Texto') ? 700 : 400;
  return {
    size,
    weight,
    threshold: size >= 24 || (size >= 18.6666667 && weight >= 700) ? 3 : 4.5,
  };
}
export function pairFor(block, field, mark = {}) {
  const slide = rgb(theme.slide);
  const bg = block.background ? mix(slide, rgb(block.background), block.bgAlpha / 100) : slide;
  const localBg = mark.highlight ? rgb(typeof mark.highlight === 'string' ? mark.highlight : block.highlightColor) : bg;
  const foreground = rgb(
    mark.color ||
      (mark.accent ? block.accentColor : block[field === 'title' ? 'titleColor' : 'subtitleColor'] || theme[field]),
  );
  const opacity = block.opacity / 100;
  const renderedBg = mix(slide, localBg, opacity);
  const renderedFg = mix(slide, foreground, opacity);
  return {
    ratio: contrast(renderedFg, renderedBg),
    foreground: renderedFg,
    background: renderedBg,
    threshold: textMetrics(block, field, mark.bold, mark.superscript || mark.subscript ? 0.7 : 1).threshold,
  };
}
export function runsFor(text, marks) {
  text = typeof text === 'string' ? text : '';
  marks = Array.isArray(marks) ? marks : [];
  marks = marks.filter(
    (mark) =>
      mark &&
      typeof mark === 'object' &&
      Number.isInteger(mark.start) &&
      Number.isInteger(mark.end) &&
      mark.start >= 0 &&
      mark.end > mark.start &&
      mark.end <= text.length,
  );
  const points = new Set([0, text.length]);
  for (const mark of marks) {
    points.add(mark.start);
    points.add(mark.end);
  }
  const ordered = [...points].sort((a, b) => a - b);
  return ordered.slice(0, -1).map((start, i) => {
    const end = ordered[i + 1];
    const style = Object.assign({}, ...marks.filter((mark) => mark.start <= start && mark.end >= end));
    delete style.start;
    delete style.end;
    return { start, end, text: text.slice(start, end), ...style };
  });
}
export function auditContrast(block, field) {
  const runs = runsFor(block[field], block.marks[field]).filter((run) => run.text.trim());
  const entries = (runs.length ? runs : [{}]).map((run) => ({
    ...pairFor(block, field, run),
    start: run.start,
    end: run.end,
    text: run.text || '',
    marked: Boolean(run.color || run.accent || run.highlight),
  }));
  const failing = entries.filter((entry) => entry.ratio < entry.threshold);
  return {
    passing: failing.length === 0,
    entries,
    worst: (failing.length ? failing : entries).reduce((a, b) =>
      a.ratio / a.threshold < b.ratio / b.threshold ? a : b,
    ),
  };
}
export function colorSuggestions(block, field) {
  const key = field === 'title' ? 'titleColor' : 'subtitleColor';
  const source = rgb(block[key] || theme[field]);
  const candidates = [];
  for (const [label, destination] of [
    ['Escurecer esta cor', [0, 0, 0]],
    ['Clarear esta cor', [255, 255, 255]],
  ]) {
    for (let step = 1; step <= 100; step++) {
      const color = hex(mix(source, destination, step / 100));
      const test = { ...block, [key]: color };
      const pair = pairFor(test, field);
      if (pair.ratio >= pair.threshold) {
        candidates.push({
          label,
          color,
          ratio: pair.ratio,
          distance: rgb(color).reduce((sum, c, i) => sum + (c - source[i]) ** 2, 0),
        });
        break;
      }
    }
  }
  const inherited = pairFor({ ...block, [key]: '' }, field);
  if (inherited.ratio >= inherited.threshold)
    candidates.push({
      label: 'Usar cor do tema',
      color: '',
      ratio: inherited.ratio,
      distance: 999999,
    });
  return candidates.sort((a, b) => a.distance - b.distance);
}
export const palettes = [
  {
    name: 'Editorial',
    title: '#243c30',
    subtitle: '#465c4c',
    background: '#ffffff',
  },
  {
    name: 'Petróleo',
    title: '#1d5262',
    subtitle: '#344a54',
    background: '#eef8fa',
  },
  {
    name: 'Areia',
    title: '#4c352c',
    subtitle: '#60483c',
    background: '#eee5d2',
  },
  {
    name: 'Noite',
    title: '#ffffff',
    subtitle: '#d1e7ed',
    background: '#26383f',
  },
];
/** Gera opções de aparência usando o acento ativo do editor como origem. */
export function palettesForAccent(accentColor = theme.accent) {
  const accent = rgb(accentColor);
  const title = hex(mix(accent, [0, 0, 0], 0.34));
  const subtitle = hex(mix(accent, [0, 0, 0], 0.55));
  const pale = hex(mix([255, 255, 255], accent, 0.09));
  const deep = hex(mix(accent, [0, 0, 0], 0.72));
  return [
    { name: 'Destaque', title, subtitle, background: '#ffffff' },
    { name: 'Destaque suave', title, subtitle, background: pale },
    { name: 'Destaque escuro', title: '#ffffff', subtitle: '#ffffff', background: deep },
    ...palettes.filter((palette) => palette.name === 'Areia' || palette.name === 'Noite'),
  ];
}
export function applyPalette(block, palette) {
  Object.assign(block, {
    titleColor: palette.title,
    subtitleColor: palette.subtitle,
    background: palette.background,
    bgAlpha: 100,
    opacity: 100,
  });
}
export function toggleMark(block, field, start, end, property, value = true) {
  if (
    !block ||
    !['title', 'subtitle'].includes(field) ||
    typeof block[field] !== 'string' ||
    !block.marks ||
    !Number.isInteger(start) ||
    !Number.isInteger(end) ||
    end <= start ||
    start < 0 ||
    end > block[field].length ||
    typeof property !== 'string' ||
    !property
  )
    return;
  if (!Array.isArray(block.marks[field])) block.marks[field] = [];
  const runs = runsFor(block[field], block.marks[field]);
  const covered = runs.filter((run) => run.start < end && run.end > start);
  const remove = covered.length > 0 && covered.every((run) => run[property] === value);
  const points = [
    ...new Set([0, block[field].length, start, end, ...runs.flatMap((run) => [run.start, run.end])]),
  ].sort((a, b) => a - b);
  const result = [];
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i],
      b = points[i + 1];
    const run = runs.find((item) => item.start <= a && item.end >= b) || {};
    const style = { ...run };
    delete style.text;
    delete style.start;
    delete style.end;
    if (a >= start && b <= end) {
      if (remove) delete style[property];
      else {
        style[property] = value;
        if (property === 'accent') delete style.color;
        if (property === 'color') delete style.accent;
        if (property === 'superscript') delete style.subscript;
        if (property === 'subscript') delete style.superscript;
      }
    }
    if (Object.keys(style).length) result.push({ start: a, end: b, ...style });
  }
  block.marks[field] = result;
}
export function editText(block, field, text) {
  if (!block || !['title', 'subtitle'].includes(field) || typeof text !== 'string') return;
  if (typeof block[field] !== 'string') block[field] = '';
  if (!block.marks || typeof block.marks !== 'object') block.marks = { title: [], subtitle: [] };
  if (!Array.isArray(block.marks[field])) block.marks[field] = [];
  const previous = block[field];
  if (text === previous) return;
  let prefix = 0,
    suffix = 0;
  while (prefix < previous.length && prefix < text.length && previous[prefix] === text[prefix]) prefix++;
  while (
    suffix < previous.length - prefix &&
    suffix < text.length - prefix &&
    previous[previous.length - 1 - suffix] === text[text.length - 1 - suffix]
  )
    suffix++;
  // Prefix/suffix comparisons operate on UTF-16; do not split an emoji pair.
  if (prefix > 0 && /[\uD800-\uDBFF]/.test(previous[prefix - 1])) prefix--;
  if (suffix > 0 && /[\uDC00-\uDFFF]/.test(previous[previous.length - suffix])) suffix--;
  const oldEnd = previous.length - suffix,
    newEnd = text.length - suffix,
    delta = text.length - previous.length;
  const next = [];
  for (const mark of block.marks[field]) {
    if (mark.end <= prefix) next.push(mark);
    else if (mark.start >= oldEnd) next.push({ ...mark, start: mark.start + delta, end: mark.end + delta });
    else {
      if (mark.start < prefix) next.push({ ...mark, end: prefix });
      if (mark.start < prefix && mark.end >= oldEnd && newEnd > prefix)
        next.push({ ...mark, start: prefix, end: newEnd });
      if (mark.end > oldEnd) next.push({ ...mark, start: newEnd, end: mark.end + delta });
    }
  }
  block[field] = text;
  block.marks[field] = next.filter((mark) => mark.end > mark.start);
}
export function removeBreaks(block) {
  if (!block || typeof block.title !== 'string') return;
  if (!block.marks || typeof block.marks !== 'object') block.marks = { title: [], subtitle: [] };
  if (!Array.isArray(block.marks.title)) block.marks.title = [];
  const runs = runsFor(block.title, block.marks.title);
  let text = '',
    marks = [];
  for (const run of runs) {
    const replacement = run.text.replace(/\n/g, ' ');
    const start = text.length;
    text += replacement;
    const style = { ...run };
    delete style.text;
    delete style.start;
    delete style.end;
    if (Object.keys(style).length) marks.push({ start, end: text.length, ...style });
  }
  block.title = text;
  block.marks.title = marks;
}
export const styleOf = (block) => Object.fromEntries(styleKeys.map((key) => [key, block[key]]));
export function validStyle(value) {
  if (!value || typeof value !== 'object') return false;
  const choices = {
    align: ['left', 'center', 'right', 'justify'],
    vertical: ['start', 'center', 'end'],
  };
  const bounds = {
    bgAlpha: [0, 100],
    gap: [0, 2],
    padding: [0, 80],
    lineHeight: [1, 1.6],
    subtitleLineHeight: [1.1, 2],
    opacity: [30, 100],
    radius: [0, 32],
  };
  return styleKeys.every((key) => {
    const item = value[key];
    if (choices[key]) return choices[key].includes(item);
    if (bounds[key])
      return typeof item === 'number' && Number.isFinite(item) && item >= bounds[key][0] && item <= bounds[key][1];
    if (['balanced', 'border'].includes(key)) return typeof item === 'boolean';
    return typeof item === 'string' && (item === '' || /^#[0-9a-f]{6}$/i.test(item));
  });
}
export function historyStore(initial) {
  let state = clone(initial),
    past = [],
    future = [],
    lastGroup = '',
    lastAt = 0;
  return {
    get state() {
      return state;
    },
    get canUndo() {
      return past.length > 0;
    },
    get canRedo() {
      return future.length > 0;
    },
    commit(mutator, group = '') {
      const next = clone(state);
      mutator(next);
      if (JSON.stringify(next) === JSON.stringify(state)) return false;
      const now = Date.now();
      if (!group || group !== lastGroup || now - lastAt > 900) {
        past.push(clone(state));
        if (past.length > 80) past.shift();
      }
      state = next;
      future = [];
      lastGroup = group;
      lastAt = now;
      return true;
    },
    undo() {
      if (!past.length) return;
      future.push(clone(state));
      state = past.pop();
      lastGroup = '';
    },
    redo() {
      if (!future.length) return;
      past.push(clone(state));
      state = future.pop();
      lastGroup = '';
    },
    endGroup() {
      lastGroup = '';
    },
    reset(next) {
      state = clone(next);
      past = [];
      future = [];
      lastGroup = '';
    },
  };
}
