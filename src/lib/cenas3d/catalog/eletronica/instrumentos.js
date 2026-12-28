// Instrumentos de bancada. Contrato em ../../circuits/CONTRATO.md; visual em ../../circuits/LOOK.md.
// A aquisição (histórico, gatilho e medidas) são funções puras, testadas em scripts/eletronica-instrumentos.test.mjs.
import {
  analogMeter,
  bananaJack,
  contactShadow,
  faceplate,
  glow,
  instrumentCase,
  knob,
  lead,
  material,
  put,
  sevenSegment,
} from '../../circuits/look.js';
import { RoundedBoxGeometry, T } from '../../three.js';

/* ================= Aquisição e medidas (puras) ================= */

const HISTORY = 20000;
/** Trecho recente (s simulados) que o visor dos medidores considera quando não há período: segue a mudança logo. */
const JANELA_DO_VISOR = 0.05;
const EPS = 1e-9;

/** Índice do primeiro tempo >= x. */
function lowerBound(t, x) {
  let a = 0,
    b = t.length;
  while (a < b) {
    const m = (a + b) >> 1;
    if (t[m] < x) a = m + 1;
    else b = m;
  }
  return a;
}

/** Valor em x por interpolação linear; fora dos dados, repete a ponta. */
export function valueAt(t, y, x) {
  const n = t.length;
  if (!n) return 0;
  const i = lowerBound(t, x);
  if (i <= 0) return y[0];
  if (i >= n) return y[n - 1];
  const span = t[i] - t[i - 1];
  return span > 0 ? y[i - 1] + ((y[i] - y[i - 1]) * (x - t[i - 1])) / span : y[i];
}

export const createHistory = (names) => ({
  names,
  t: [],
  data: Object.fromEntries(names.map((n) => [n, []])),
  last: 0,
});

/**
 * Junta as amostras de um quadro. `map(samples, i)` devolve um valor por nome do histórico.
 * Se o tempo voltou (a simulação recomeçou), o histórico é apagado.
 */
export function pushSamples(history, samples, map, now) {
  const clear = () => {
    history.t.length = 0;
    for (const n of history.names) history.data[n].length = 0;
  };
  if (now !== undefined && now < history.last - 1e-12) clear();
  if (now !== undefined) history.last = now;
  const times = samples?.t ?? [];
  for (let i = 0; i < times.length; i++) {
    const end = history.t[history.t.length - 1];
    if (end !== undefined && times[i] <= end) {
      if (times[i] < end - 1e-12) clear();
      else continue;
    }
    const values = map(samples, i);
    history.t.push(times[i]);
    history.names.forEach((n, k) => history.data[n].push(values[k]));
  }
  if (history.t.length > HISTORY * 1.2) {
    const cut = history.t.length - HISTORY;
    history.t.splice(0, cut);
    for (const n of history.names) history.data[n].splice(0, cut);
  }
  return history;
}

/**
 * Instantes (interpolados) em que y cruza `level` subindo ou descendo, a partir de `from`.
 * O sinal precisa antes afastar-se `hysteresis` para o outro lado, como o comparador de gatilho.
 */
export function crossings(t, y, level, { rising = true, hysteresis = 0, from = -Infinity } = {}) {
  const out = [],
    sign = rising ? 1 : -1;
  let armed = false;
  for (let i = Math.max(0, lowerBound(t, from)); i < t.length; i++) {
    const d = sign * (y[i] - level);
    if (d < -hysteresis - EPS) armed = true;
    else if (armed && d >= 0) {
      const before = sign * (y[i - 1] - level);
      // `armed` garante um ponto anterior abaixo do nível; o trecho do cruzamento é o último negativo.
      const f = d - before > 0 ? -before / (d - before) : 1;
      out.push(t[i - 1] + (t[i] - t[i - 1]) * Math.max(0, Math.min(1, f)));
      armed = false;
    }
  }
  return out;
}

/** Média, eficaz, eficaz da parte alternada, mínimo e máximo entre t0 e t1, ponderados pelo tempo. */
export function statistics(t, y, t0 = t[0], t1 = t[t.length - 1]) {
  if (!t.length) return null;
  t0 = Math.max(t0, t[0]);
  t1 = Math.min(t1, t[t.length - 1]);
  let a = t0,
    va = valueAt(t, y, t0),
    min = va,
    max = va,
    sum = 0,
    square = 0;
  const add = (b, vb) => {
    const h = b - a;
    sum += (h * (va + vb)) / 2;
    square += (h * (va * va + va * vb + vb * vb)) / 3; // integral exata do trecho linear
    if (vb < min) min = vb;
    if (vb > max) max = vb;
    a = b;
    va = vb;
  };
  for (let i = lowerBound(t, t0); i < t.length && t[i] < t1; i++) add(t[i], y[i]);
  if (t1 > a) add(t1, valueAt(t, y, t1));
  const span = t1 - t0;
  const mean = span > 0 ? sum / span : va;
  const ms = span > 0 ? square / span : va * va;
  return { min, max, mean, rms: Math.sqrt(Math.max(0, ms)), ac: Math.sqrt(Math.max(0, ms - mean * mean)) };
}

/**
 * Medidas de um canal. Procura períodos inteiros nas últimas amostras (ampliando o trecho a partir de `span`
 * até achar três bordas); sem sinal periódico recente, mede os últimos `span` segundos.
 */
export function measure(t, y, span = Infinity) {
  const n = t.length;
  if (!n) return null;
  const end = t[n - 1];
  let window = Number.isFinite(span) && span > 0 ? span : end - t[0];
  let edges = [],
    period = 0;
  for (;;) {
    const from = end - window;
    let min = Infinity,
      max = -Infinity;
    for (let i = Math.max(0, lowerBound(t, from)); i < n; i++) {
      if (y[i] < min) min = y[i];
      if (y[i] > max) max = y[i];
    }
    const vpp = max - min;
    edges =
      vpp > 1e-6 + 1e-6 * Math.abs(max + min) ? crossings(t, y, (max + min) / 2, { hysteresis: vpp * 0.1, from }) : [];
    if (edges.length >= 3 || from <= t[0] || !(window > 0)) break;
    window *= 2;
  }
  if (edges.length >= 2) {
    const use = edges.slice(-9);
    period = (use[use.length - 1] - use[0]) / (use.length - 1);
    // Bordas antigas de um sinal que já parou não valem.
    if (end - use[use.length - 1] > 1.6 * period) period = 0;
    else edges = use;
  }
  const t0 = period ? edges[0] : end - (Number.isFinite(span) ? span : end - t[0]);
  const t1 = period ? edges[edges.length - 1] : end;
  const s = statistics(t, y, t0, t1);
  return { ...s, vpp: s.max - s.min, freq: period ? 1 / period : null, period: period || null, t0, t1 };
}

/**
 * Escolhe o trecho da tela. `window` é a largura em segundos e `pre` o trecho antes do gatilho.
 * auto: sem gatilho recente, varre livre. normal: sem gatilho, mantém `previous`.
 * Devolve { t0, t1, trigger, status: 'trig' | 'armado' | 'auto' | 'espera' }.
 */
export function acquire(
  t,
  y,
  { level = 0, rising = true, hysteresis = 0, window, pre, mode = 'auto', period = 0, previous = null },
) {
  const n = t.length;
  if (!n) return { t0: 0, t1: window, trigger: null, status: mode === 'normal' ? 'espera' : 'auto' };
  const end = t[n - 1];
  const recent = Math.max(2 * window, 2.5 * period);
  const found = crossings(t, y, level, { rising, hysteresis, from: end - recent - 2 * window });
  const last = found[found.length - 1];
  if (last !== undefined && end - last <= recent) {
    const post = window - pre;
    // O gatilho mais novo com a tela inteira já gravada; senão o mais antigo, que vai sendo desenhado.
    let pick = null;
    for (let i = found.length - 1; i >= 0 && pick === null; i--)
      if (found[i] + post <= end && found[i] - pre >= t[0] - 1e-12) pick = found[i];
    pick ??= found.find((x) => x - pre >= t[0] - 1e-12) ?? last;
    return { t0: pick - pre, t1: pick - pre + window, trigger: pick, status: 'trig' };
  }
  if (mode === 'normal') {
    if (previous === null) return { t0: end - window, t1: end - window, trigger: null, status: 'espera' };
    return { t0: previous - pre, t1: previous - pre + window, trigger: previous, status: 'armado' };
  }
  return { t0: end - window, t1: end, trigger: null, status: 'auto' };
}

/** Pontos [fração da tela 0..1, valor] do trecho; com muitas amostras, guarda mínimo e máximo de cada coluna. */
export function tracePoints(t, y, t0, t1, columns = 500) {
  const span = t1 - t0;
  if (!t.length || !(span > 0)) return [];
  const a = Math.max(t0, t[0]),
    b = Math.min(t1, t[t.length - 1]);
  if (b < a) return [];
  const i0 = lowerBound(t, a),
    i1 = lowerBound(t, b);
  const out = [[(a - t0) / span, valueAt(t, y, a)]];
  if (i1 - i0 <= columns * 2) for (let i = i0; i < i1; i++) out.push([(t[i] - t0) / span, y[i]]);
  else {
    let column = -1,
      min = 0,
      max = 0,
      x = 0;
    const flush = () => column >= 0 && out.push([x, min], [x, max]);
    for (let i = i0; i < i1; i++) {
      const at = (t[i] - t0) / span,
        c = Math.floor(at * columns);
      if (c !== column) {
        flush();
        column = c;
        min = max = y[i];
        x = at;
      } else if (y[i] < min) min = y[i];
      else if (y[i] > max) max = y[i];
    }
    flush();
  }
  out.push([(b - t0) / span, valueAt(t, y, b)]);
  return out;
}

/** 0.001234, 'V' → '1,23 mV'. Ruído numérico vira zero. */
export function format(x, unit = '', digits = 3) {
  if (x === null || x === undefined || !Number.isFinite(x)) return '—';
  if (Math.abs(x) < 1e-6) return `0 ${unit}`.trim();
  const rounded = Number(x.toPrecision(digits));
  const e = Math.max(-3, Math.min(3, Math.floor(Math.log10(Math.abs(rounded)) / 3)));
  const n = Number((rounded / 1000 ** e).toPrecision(digits)).toLocaleString('pt-BR', { maximumFractionDigits: 6 });
  return `${n} ${['n', 'µ', 'm', '', 'k', 'M', 'G'][e + 3]}${unit}`.trim();
}

/** Visor de 4000 contagens com escala automática: { digits: '12.34', unit: 'mV' }. */
export function digital(x, unit = '') {
  if (!Number.isFinite(x)) return { digits: 'OL', unit };
  let e = 0;
  const size = Math.abs(x);
  if (size >= 3999.5e3) e = 2;
  else if (size >= 3999.5) e = 1;
  else if (size > 0 && size < 0.39995) e = -1;
  if (e === -1 && size < 0.00039995 && unit !== 'Ω') e = -2;
  if (unit === 'Ω' && e < 0) e = 0;
  const v = x / 1000 ** e,
    a = Math.abs(v);
  const decimals = a < 3.9995 ? 3 : a < 39.995 ? 2 : a < 399.95 ? 1 : 0;
  let digits = v.toFixed(decimals);
  if (Number(digits) === 0) digits = digits.replace('-', '');
  return { digits, unit: ['µ', 'm', '', 'k', 'M'][e + 2] + unit };
}

/** Estado lógico de uma tensão: 1, 0 ou null (faixa indefinida). */
export function logicLevel(volts, family = 'ttl', vcc = 5) {
  const [low, high] = family === 'ttl' ? [0.8, 2] : [0.3 * vcc, 0.7 * vcc];
  return volts >= high ? 1 : volts <= low ? 0 : null;
}

/* ================= Memória e montagem comum ================= */

// `build` é chamado de novo a cada mudança de parâmetro; o histórico fica preso ao objeto da cena.
const memories = new WeakMap();
function memoryOf(o, names) {
  let m = o && memories.get(o);
  if (!m) {
    m = { history: createHistory(names), previous: null, capture: null };
    if (o) memories.set(o, m);
  }
  return m;
}
const now = () => (typeof performance === 'undefined' ? 0 : performance.now());
/** Redesenha no máximo ~15 vezes por segundo (o primeiro desenho é imediato). */
function throttled(draw, gap = 66) {
  let last = -Infinity;
  return (...args) => {
    const at = now();
    if (at - last < gap) return;
    last = at;
    draw(...args);
  };
}

const box = (k, w, d, h, r, mat, at, to) =>
  put(k, new RoundedBoxGeometry(w, d, h, 3, Math.min(r, w / 2.1, d / 2.1, h / 2.1)), mat, { at, to });

/** Avental com os bornes na frente: os furos ficam em z = 4, onde os fios se ligam. */
function jacks(k, list, { y = -50, back = -25, pad = 22, ink = '#eef1f5' } = {}) {
  const xs = list.map(([x]) => x);
  const left = Math.min(...xs) - pad,
    right = Math.max(...xs) + pad,
    w = right - left,
    center = (left + right) / 2;
  const front = y + 7,
    d = back - front + 4;
  box(k, w, d, 26, 4, material('#20242c', 'plastic'), [center, front + d / 2, 13]);
  for (const [x, color] of list) bananaJack(k, { at: [x, y, 4], color });
  faceplate(k, {
    w: w - 4,
    h: 10,
    at: [center, front - 0.4, 20],
    color: '#20242c',
    ink,
    screws: false,
    key: `jacks:${list.map((j) => j.join(':')).join()}:${w}`,
    paint: (g) => list.forEach(([x, , text]) => g.text(text, x - center, 0, { size: 7 })),
  });
}

/** Gabinete com a sombra limitada: a de fábrica é 1,75 × a largura e estouraria o tamanho máximo de uma peça. */
function cabinet(k, { w, d, h, at, color }) {
  instrumentCase(k, { w, d, h, at, color, shadow: false });
  contactShadow(k, Math.min(w, 232), d, { at, opacity: 0.4 });
}

const screenFont = (size, weight = 700) => `${weight} ${size}px ui-monospace, "DejaVu Sans Mono", monospace`;

/* ================= Osciloscópio ================= */

const VDIV = ['0.01', '0.02', '0.05', '0.1', '0.2', '0.5', '1', '2', '5', '10', '20'];
const TDIV = [
  '0.000005',
  '0.00001',
  '0.00002',
  '0.00005',
  '0.0001',
  '0.0002',
  '0.0005',
  '0.001',
  '0.002',
  '0.005',
  '0.01',
  '0.02',
  '0.05',
  '0.1',
  '0.2',
  '0.5',
  '1',
];
const options = (list, unit) => list.map((v) => [v, format(Number(v), unit) + '/div']);
const SCREENS = {
  lcd: {
    back: '#04070f',
    grid: '#5b6b8c55',
    axis: '#93a3c499',
    ch1: '#ffe24a',
    ch2: '#46e0ff',
    xy: '#8dff6a',
    ink: '#e8eefc',
    trig: '#ff9d2e',
  },
  crt: {
    back: '#03140b',
    grid: '#6fbf8a40',
    axis: '#a5e8bd80',
    ch1: '#7dff9a',
    ch2: '#d6ff7a',
    xy: '#7dff9a',
    ink: '#c9ffdb',
    trig: '#f0ffd0',
  },
};
const STATUS = { trig: 'Trig’d', auto: 'Auto', armado: 'Parado (normal)', espera: 'Aguardando gatilho' };
const SCREEN = { w: 230, h: 208, gx: 7, gy: 11, div: 21.6 };

/** Calcula o que a tela mostra, a partir do histórico. */
export function scopeFrame(memory, v) {
  const { history } = memory;
  const t = history.t;
  const tdiv = Number(v.tdiv),
    window = 10 * tdiv;
  const channels = ['ch1', 'ch2'].map((name, i) => {
    const on = !!v[`on${i + 1}`],
      coupling = v[`acop${i + 1}`],
      raw = history.data[name];
    const dc = measure(t, raw, window);
    let y = raw;
    if (coupling === 'gnd') y = raw.map(() => 0);
    else if (coupling === 'ac' && dc) y = raw.map((x) => x - dc.mean);
    const m = !dc ? null : coupling === 'dc' ? dc : measure(t, y, window);
    return { name, on, y, m, vdiv: Number(v[`vdiv${i + 1}`]), pos: v[`pos${i + 1}`] };
  });
  const source = channels[v.fonte === 'ch2' ? 1 : 0];
  const period = source.m?.period ?? 0;
  const settings = {
    level: v.nivel,
    rising: v.borda === 'subida',
    hysteresis: source.vdiv * 0.06,
    window,
    pre: (5 + v.hpos) * tdiv,
    mode: v.modo,
    period,
  };
  // Em modo normal, sem gatilho novo a tela mostra a última captura guardada.
  const frame = acquire(t, source.y, { ...settings, previous: memory.capture?.trigger ?? null });
  let data = { t, y: channels.map((c) => c.y) };
  if (frame.status === 'trig') {
    const a = Math.max(0, lowerBound(t, frame.t0) - 1),
      b = lowerBound(t, frame.t1) + 1;
    memory.capture = { trigger: frame.trigger, t: t.slice(a, b), y: channels.map((c) => c.y.slice(a, b)) };
  } else if (frame.status === 'armado') data = memory.capture;
  return { channels, frame, data, window, tdiv, period };
}

function paintScope(ctx, W, H, v, view) {
  const s = W / SCREEN.w;
  const X = (mm) => mm * s,
    style = SCREENS[v.tela];
  const left = X(SCREEN.gx),
    top = X(SCREEN.gy),
    d = X(SCREEN.div),
    gw = 10 * d,
    gh = 8 * d,
    cy = top + gh / 2;
  ctx.fillStyle = style.back;
  ctx.fillRect(0, 0, W, H);
  // Retículo 10 × 8 com subdivisões nos eixos centrais.
  ctx.lineWidth = 1.3;
  ctx.strokeStyle = style.grid;
  ctx.beginPath();
  for (let i = 0; i <= 10; i++) {
    ctx.moveTo(left + i * d, top);
    ctx.lineTo(left + i * d, top + gh);
  }
  for (let i = 0; i <= 8; i++) {
    ctx.moveTo(left, top + i * d);
    ctx.lineTo(left + gw, top + i * d);
  }
  ctx.stroke();
  ctx.strokeStyle = style.axis;
  ctx.beginPath();
  for (let i = 0; i <= 50; i++) {
    ctx.moveTo(left + (i * d) / 5, cy - X(1.4));
    ctx.lineTo(left + (i * d) / 5, cy + X(1.4));
  }
  for (let i = 0; i <= 40; i++) {
    ctx.moveTo(left + gw / 2 - X(1.4), top + (i * d) / 5);
    ctx.lineTo(left + gw / 2 + X(1.4), top + (i * d) / 5);
  }
  ctx.stroke();

  const Y = (divs) => cy - divs * d;
  const stroke = (points, color) => {
    if (points.length < 2) return;
    ctx.beginPath();
    for (const [x, y] of points) ctx.lineTo(x, y);
    for (const [width, alpha] of v.tela === 'crt'
      ? [
          [3.4, 0.1],
          [1.7, 0.3],
          [0.65, 1],
        ]
      : [
          [1.9, 0.2],
          [0.8, 1],
        ]) {
      ctx.lineWidth = X(width);
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = color;
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  };
  const text = (str, x, y, color = style.ink, align = 'left', size = 6.2) => {
    ctx.font = screenFont(X(size));
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.fillText(str, x, y);
  };
  const tag = (label, y, color, side = 'left') => {
    const x = side === 'left' ? left : left + gw,
      dir = side === 'left' ? 1 : -1,
      at = Math.max(top + X(3), Math.min(top + gh - X(3), y));
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x + dir * X(8), at);
    ctx.lineTo(x + dir * X(5), at - X(3.4));
    ctx.lineTo(x, at - X(3.4));
    ctx.lineTo(x, at + X(3.4));
    ctx.lineTo(x + dir * X(5), at + X(3.4));
    ctx.closePath();
    ctx.fill();
    text(label, x + dir * X(2.8), at + 1, style.back, 'center', 5);
  };

  const [c1, c2] = view.channels;
  const { frame, data, tdiv } = view;
  ctx.save();
  ctx.beginPath();
  ctx.rect(left, top, gw, gh);
  ctx.clip();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineJoin = ctx.lineCap = 'round';
  if (v.xy) {
    const t = view.data.t,
      end = t[t.length - 1] ?? 0,
      span = Math.max(view.window, 1.2 * (view.period || 0), 1.2 * (c2.m?.period || 0));
    const a = lowerBound(t, end - span),
      step = Math.max(1, Math.floor((t.length - a) / 1500)),
      points = [];
    for (let i = a; i < t.length; i += step)
      points.push([
        left + gw / 2 + (view.data.y[0][i] / c1.vdiv + v.hpos) * d,
        Y(view.data.y[1][i] / c2.vdiv + c2.pos),
      ]);
    stroke(points, style.xy);
    const tip = points[points.length - 1];
    if (tip) {
      ctx.fillStyle = style.ink;
      ctx.beginPath();
      ctx.arc(tip[0], tip[1], X(1.6), 0, 7);
      ctx.fill();
    }
  } else if (frame.status !== 'espera') {
    view.channels.forEach((c, i) => {
      if (!c.on) return;
      const points = tracePoints(data.t, data.y[i], frame.t0, frame.t1);
      stroke(
        points.map(([x, volts]) => [left + x * gw, Y(volts / c.vdiv + c.pos)]),
        style[c.name],
      );
    });
  }
  ctx.restore();

  if (!v.xy) {
    for (const [i, c] of view.channels.entries()) if (c.on) tag(String(i + 1), Y(c.pos), style[c.name]);
    const source = v.fonte === 'ch2' ? c2 : c1;
    tag('T', Y(v.nivel / source.vdiv + source.pos), style.trig, 'right');
    const tx = left + (5 + v.hpos) * d;
    ctx.fillStyle = style.trig;
    ctx.beginPath();
    ctx.moveTo(tx - X(3), top);
    ctx.lineTo(tx + X(3), top);
    ctx.lineTo(tx, top + X(4.5));
    ctx.fill();
  }

  // Barra de cima: estado, base de tempo e gatilho.
  const head = X(SCREEN.gy / 2);
  text(STATUS[frame.status], left, head, frame.status === 'trig' ? '#63f08a' : style.trig);
  text(v.xy ? 'XY  (X = CH1, Y = CH2)' : `M ${format(tdiv, 's')}/div`, X(118), head, style.ink, 'center');
  text(
    `T ${v.fonte.toUpperCase()} ${v.borda === 'subida' ? '↗' : '↘'} ${format(v.nivel, 'V')}`,
    left + gw,
    head,
    style.trig,
    'right',
  );
  // Barra de baixo: escala e medidas de cada canal, em duas linhas grandes.
  view.channels.forEach((c, i) => {
    const y = top + gh + X(6.4 + i * 11.8);
    if (!c.on) return text(`CH${i + 1} desligado`, left, y, style.axis);
    const color = style[c.name];
    ctx.fillStyle = color;
    ctx.fillRect(left, y - X(4.6), X(33), X(9.4));
    text(`${i + 1}  ${format(c.vdiv, 'V')}`, left + X(2), y, style.back);
    const coupling = { dc: '⎓', ac: '~', gnd: '⏚' }[v[`acop${i + 1}`]];
    text(coupling, left + X(35), y, color, 'left', 7);
    const m = c.m;
    if (!m) return;
    text(`Vpp ${format(m.vpp, 'V')}`, left + X(44), y - X(2.6), color, 'left', 4.9);
    text(`ef ${format(m.rms, 'V')}`, left + X(100), y - X(2.6), color, 'left', 4.9);
    text(`méd ${format(m.mean, 'V')}`, left + X(44), y + X(2.8), color, 'left', 4.9);
    text(`f ${format(m.freq, 'Hz', 4)}`, left + X(100), y + X(2.8), color, 'left', 4.9);
    if (m.period) text(`T ${format(m.period, 's')}`, left + X(160), y - X(2.6), color, 'left', 4.9);
  });
  // Reflexo do vidro.
  const shine = ctx.createLinearGradient(0, 0, W * 0.6, H);
  shine.addColorStop(0, '#ffffff12');
  shine.addColorStop(0.4, '#ffffff05');
  shine.addColorStop(0.41, '#ffffff00');
  ctx.fillStyle = shine;
  ctx.fillRect(0, 0, W, H);
}

const channelParams = (n) => [
  { key: `on${n}`, label: `CH${n} ligado`, value: true },
  { key: `vdiv${n}`, label: `CH${n} volts/div`, options: options(VDIV, 'V'), value: '1' },
  { key: `pos${n}`, label: `CH${n} posição`, unit: 'div', min: -4, max: 4, step: 0.5, value: n === 1 ? 1 : -2 },
  {
    key: `acop${n}`,
    label: `CH${n} acoplamento`,
    options: [
      ['dc', 'CC'],
      ['ac', 'CA'],
      ['gnd', 'Terra'],
    ],
    value: 'dc',
  },
];

const fraction = (list, value) => Math.max(0, list.indexOf(value)) / (list.length - 1);

const scope = {
  id: 'elx-osciloscopio',
  name: 'Osciloscópio',
  words: 'oscilloscope scope forma de onda gatilho trigger lissajous canal',
  icon: 'M3 5h18v14H3zM5 12c2-6 4-6 6 0s4 6 6 0M19 8h0',
  size: 80,
  params: [
    { key: 'tdiv', label: 'Base de tempo', options: options(TDIV, 's'), value: '0.0005' },
    { key: 'hpos', label: 'Posição horizontal', unit: 'div', min: -5, max: 5, step: 0.5, value: 0 },
    ...channelParams(1),
    ...channelParams(2),
    {
      key: 'fonte',
      label: 'Gatilho: canal',
      options: [
        ['ch1', 'CH1'],
        ['ch2', 'CH2'],
      ],
      value: 'ch1',
    },
    { key: 'nivel', label: 'Gatilho: nível', unit: 'V', min: -20, max: 20, step: 0.1, value: 0 },
    {
      key: 'borda',
      label: 'Gatilho: borda',
      options: [
        ['subida', 'Subida'],
        ['descida', 'Descida'],
      ],
      value: 'subida',
    },
    {
      key: 'modo',
      label: 'Gatilho: modo',
      options: [
        ['auto', 'Auto'],
        ['normal', 'Normal'],
      ],
      value: 'auto',
    },
    { key: 'xy', label: 'Modo XY', value: false },
    {
      key: 'tela',
      label: 'Tela',
      options: [
        ['lcd', 'LCD colorido'],
        ['crt', 'Fósforo (CRT)'],
      ],
      value: 'lcd',
    },
  ],
  model:
    'Entradas de 1 MΩ em relação ao borne de terra. Medidas sobre períodos inteiros; o acoplamento CA retira o valor médio (sem o filtro passa-altas real).',
  circuit: () => ({
    terminals: { ch1: [75, -50, 4], ch2: [125, -50, 4], gnd: [175, -50, 4] },
    elements: [
      { id: 'in1', type: 'R', nodes: ['ch1', 'gnd'], R: 1e6 },
      { id: 'in2', type: 'R', nodes: ['ch2', 'gnd'], R: 1e6 },
    ],
    probes: ['ch1', 'ch2', 'gnd'],
  }),
  readings(v, state) {
    const m = state?.medidas;
    if (!m)
      return [
        ['CH1', '—'],
        ['CH2', '—'],
      ];
    const [a, b] = m;
    return [
      ['CH1 Vpp', format(a?.vpp, 'V')],
      ['CH1 eficaz · média', `${format(a?.rms, 'V')} · ${format(a?.mean, 'V')}`],
      ['CH1 frequência', format(a?.freq, 'Hz', 4)],
      ['CH2 Vpp', format(b?.vpp, 'V')],
      ['CH2 eficaz · frequência', `${format(b?.rms, 'V')} · ${format(b?.freq, 'Hz', 4)}`],
    ];
  },
  build(k, v, o) {
    const memory = memoryOf(o, ['ch1', 'ch2']);
    cabinet(k, { w: 380, d: 90, h: 232, at: [0, 20, 0], color: '#c9c6bc' });
    const front = -25;
    faceplate(k, {
      w: 368,
      h: 222,
      at: [0, front - 0.8, 122],
      color: '#2b303a',
      ink: '#e8ecf2',
      key: 'scope',
      screws: false,
      paint: (g) => {
        g.text('NUWELL  DSO-2102', 75, 103, { size: 9, align: 'left' });
        g.text('2 CANAIS', 176, 90, { size: 6, align: 'right', bold: false });
        g.box(98, 46, 52, 82, { r: 4 });
        g.box(154, 46, 52, 82, { r: 4 });
        g.box(126, -52, 108, 98, { r: 4 });
        g.text('CH1', 98, 81, { size: 8, color: '#ffe24a' });
        g.text('CH2', 154, 81, { size: 8, color: '#46e0ff' });
        for (const x of [98, 154]) {
          g.text('VOLTS/DIV', x, 71, { size: 5 });
          g.text('POSIÇÃO', x, 30, { size: 5 });
        }
        g.text('BASE DE TEMPO', 100, -12, { size: 5 });
        g.text('NÍVEL GATILHO', 154, -12, { size: 5 });
        g.text('s/div', 100, -58, { size: 5, bold: false });
        g.text('POS. HORIZ.', 126, -63, { size: 5 });
      },
    });
    const screen = k.panel(SCREEN.w, SCREEN.h, (ctx, W, H) => paintScope(ctx, W, H, v, scopeFrame(memory, v)), {
      at: [-62, front - 3, 122],
      density: 4.8,
    });
    // Moldura da tela.
    const frame = material('#14161b', 'gloss');
    for (const s of [-1, 1]) {
      box(k, SCREEN.w + 12, 7, 6, 2, frame, [-62, front - 3, 122 + s * (SCREEN.h / 2 + 3)]);
      box(k, 6, 7, SCREEN.h, 2, frame, [-62 + s * (SCREEN.w / 2 + 3), front - 3, 122]);
    }
    const face = front - 1.2,
      ink = '#e8ecf2';
    for (const [n, x, color] of [
      [1, 98, '#c99a12'],
      [2, 154, '#1686a8'],
    ]) {
      knob(k, { at: [x, face, 170], r: 14, color, value: fraction(VDIV, v[`vdiv${n}`]), ink });
      knob(k, { at: [x, face, 130], r: 9, value: (v[`pos${n}`] + 4) / 8, ink });
    }
    knob(k, { at: [100, face, 86], r: 16, value: fraction(TDIV, v.tdiv), ink });
    knob(k, { at: [154, face, 86], r: 12, color: '#b8651c', value: (v.nivel + 20) / 40, ink });
    knob(k, { at: [126, face, 42], r: 9, value: (v.hpos + 5) / 10, ink });
    jacks(
      k,
      [
        [75, 'yellow', 'CH1'],
        [125, 'blue', 'CH2'],
        [175, 'black', '⏚'],
      ],
      { pad: 18 },
    );

    const redraw = throttled((view) => screen.redraw((ctx, W, H) => paintScope(ctx, W, H, v, view)));
    k.onCircuit((state) => {
      pushSamples(memory.history, state.samples, (s, i) => [s.ch1[i] - s.gnd[i], s.ch2[i] - s.gnd[i]], state.t);
      const view = scopeFrame(memory, v);
      state.medidas = view.channels.map((c) => (c.on ? c.m : null));
      redraw(view);
    });
  },
};

/* ================= Visores de cristal líquido ================= */

/** Fundo de LCD com dígitos de sete segmentos grandes. */
function paintDigits(ctx, W, H, { digits, unit, mode = '', extra = '' }) {
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, '#b4c4ae');
  grad.addColorStop(1, '#97a892');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);
  const ink = '#15200f';
  const size = H * 0.5;
  const cells = [...digits].filter((c) => c !== '.' && c !== '-').length;
  const step = size * 0.74;
  const x = W * 0.96 - Math.max(cells, 1) * step;
  sevenSegment(ctx, digits.replace('-', ''), x, H * 0.24, size, { color: ink, off: '#15200f10', glow: false });
  ctx.fillStyle = ink;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  if (digits.startsWith('-')) ctx.fillRect(Math.max(4, x - step * 0.7), H * 0.48, step * 0.5, size * 0.11);
  ctx.font = screenFont(H * 0.14);
  ctx.fillText(mode, W * 0.04, H * 0.12);
  ctx.textAlign = 'right';
  ctx.fillText(extra, W * 0.96, H * 0.12);
  ctx.font = screenFont(H * 0.19);
  ctx.fillText(unit, W * 0.96, H * 0.88);
}

/* ================= Multímetro ================= */

const MODES = [
  ['vdc', 'V contínua'],
  ['vac', 'V alternada'],
  ['ohm', 'Resistência'],
  ['cont', 'Continuidade'],
  ['diodo', 'Diodo'],
  ['ma', 'mA (fusível 400 mA)'],
  ['a', 'A (fusível 10 A)'],
];
const MODE_TEXT = { vdc: 'DC V', vac: 'AC V', ohm: 'Ω', cont: 'CONT', diodo: 'DIODO', ma: 'DC mA', a: 'DC A' };
const SHUNT_MA = 1.8,
  SHUNT_A = 0.01,
  R_VOLT = 10e6;
const TEST = { ohm: [0.4, 1000], cont: [0.4, 1000], diodo: [3, 2000] };

/** Leitura do multímetro. `m` são as medidas do canal usado pelo modo (tensões nos bornes). */
export function multimeterReading(mode, m, instant = 0, burnt = false) {
  if (mode === 'ma' || mode === 'a') {
    if (burnt) return { ...digital(0, mode === 'a' ? 'A' : 'mA'), value: 0, fuse: true };
    const value = (m?.mean ?? instant) / (mode === 'a' ? SHUNT_A : SHUNT_MA);
    return { ...digital(value, 'A'), value };
  }
  if (mode === 'vdc' || mode === 'vac') {
    const value = !m ? (mode === 'vdc' ? instant : 0) : mode === 'vdc' ? m.mean : m.ac;
    return { ...digital(Math.abs(value) < 1e-6 ? 0 : value, 'V'), value };
  }
  const [voc, rs] = TEST[mode];
  // Tensão fora do que a própria fonte de teste produz: o circuito medido está energizado.
  if (instant > voc + 0.01 || instant < -0.01) return { digits: 'Err', unit: 'V no circuito', value: NaN };
  if (mode === 'diodo') {
    const open = instant > voc * 0.93;
    return { ...(open ? { digits: 'OL', unit: 'V' } : digital(instant, 'V')), value: open ? Infinity : instant };
  }
  const value = instant >= voc * (1 - rs / 40e6) ? Infinity : (instant * rs) / (voc - instant);
  return { ...digital(value, 'Ω'), value, beep: mode === 'cont' && value < 50 };
}

function multimeterText(mode, r) {
  if (r.fuse) return 'fusível queimado';
  if (r.digits === 'OL') return 'OL (circuito aberto)';
  if (r.digits === 'Err') return 'há tensão: desligue a fonte';
  return `${r.digits.replace('.', ',')} ${r.unit}`;
}

const multimeter = {
  id: 'elx-multimetro',
  name: 'Multímetro digital',
  words: 'multimetro voltimetro amperimetro ohmimetro continuidade dmm tensão corrente resistência',
  icon: 'M6 2h12v20H6zM9 5h6v4H9zM12 12a3 3 0 1 0 0 6 3 3 0 0 0 0-6M12 15l2-2',
  size: 80,
  params: [{ key: 'modo', label: 'Seletor', options: MODES, value: 'vdc' }],
  model:
    'Voltímetro com 10 MΩ; correntes pela queda no derivador (1,8 Ω em mA, 10 mΩ em A). Ω injeta corrente própria: meça com o circuito desligado.',
  circuit(v) {
    const elements = [{ id: 'shunt10a', type: 'R', nodes: ['a10', 'com'], R: SHUNT_A, pmax: 100 * SHUNT_A }];
    const nodes = ['vma', 'com'];
    if (v.modo === 'ma') elements.push({ id: 'fusivel', type: 'R', nodes, R: SHUNT_MA, pmax: 0.4 ** 2 * SHUNT_MA });
    else if (TEST[v.modo]) {
      const [voc, rs] = TEST[v.modo];
      elements.push({ id: 'teste', type: 'V', nodes, V: voc, rs });
    } else elements.push({ id: 'entrada', type: 'R', nodes, R: R_VOLT });
    return {
      terminals: { a10: [-50, -50, 4], com: [0, -50, 4], vma: [50, -50, 4] },
      elements,
      probes: ['a10', 'com', 'vma'],
    };
  },
  readings(v, state) {
    const r = state?.leitura ?? (state && multimeterReading(v.modo, null, state.v.vma - state.v.com));
    return [[MODES.find(([id]) => id === v.modo)[1], r ? multimeterText(v.modo, r) : '—']];
  },
  build(k, v, o) {
    const memory = memoryOf(o, ['vma', 'a10']);
    // Capa emborrachada amarela e frente cinza-escura.
    box(k, 150, 46, 228, 18, material('#e3a81c', 'rubber'), [0, -2, 116]);
    box(k, 132, 12, 210, 8, material('#2a2f38', 'plastic'), [0, -22, 116]);
    box(k, 112, 8, 64, 3, material('#111318', 'gloss'), [0, -28, 180]);
    contactShadow(k, 150, 60, { opacity: 0.4 });
    let shown = { digits: v.modo === 'ohm' || v.modo === 'cont' ? 'OL' : '0.000', unit: '', mode: MODE_TEXT[v.modo] };
    const screen = k.panel(102, 54, (ctx, W, H) => paintDigits(ctx, W, H, shown), { at: [0, -33, 180], density: 6 });
    faceplate(k, {
      w: 120,
      h: 116,
      at: [0, -28.6, 80],
      color: '#2a2f38',
      ink: '#e8ecf2',
      screws: false,
      key: 'dmm',
      paint: (g) => {
        g.text('NUWELL DM-40', 0, 52, { size: 7 });
        g.text('10A: 10 A máx.   VΩmA: 400 mA máx.', 0, -44, { size: 4.6, bold: false });
      },
    });
    knob(k, {
      at: [0, -30, 80],
      r: 22,
      color: '#454b57',
      value: MODES.findIndex(([id]) => id === v.modo) / (MODES.length - 1),
      labels: ['V⎓', 'V~', 'Ω', '•))', '▷|', 'mA', '10A'],
      ink: '#ffd45a',
    });
    const beeper = glow(k, { at: [52, -36, 142], color: '#57ff7a', size: 34, level: 0 });
    jacks(
      k,
      [
        [-50, 'red', '10A'],
        [0, 'black', 'COM'],
        [50, 'red', 'VΩmA'],
      ],
      { back: -22 },
    );
    const redraw = throttled(() => screen.redraw((ctx, W, H) => paintDigits(ctx, W, H, shown)), 150);
    k.onCircuit((state) => {
      pushSamples(memory.history, state.samples, (s, i) => [s.vma[i] - s.com[i], s.a10[i] - s.com[i]], state.t);
      const channel = v.modo === 'a' ? 'a10' : 'vma';
      const m = TEST[v.modo] ? null : measure(memory.history.t, memory.history.data[channel], JANELA_DO_VISOR);
      const reading = multimeterReading(
        v.modo,
        m,
        state.v[channel] - state.v.com,
        !!state.burnt?.[v.modo === 'a' ? 'shunt10a' : 'fusivel'],
      );
      state.leitura = reading;
      beeper.set(reading.beep ? 1 : 0);
      shown = {
        ...reading,
        mode: MODE_TEXT[v.modo],
        extra: reading.fuse ? 'FUSE!' : reading.beep ? 'BIP •)))' : 'AUTO',
      };
      redraw();
    });
  },
};

/* ================= Medidores analógicos ================= */

const VOLT_SCALES = ['1', '3', '10', '30', '100', '300'];
const AMP_SCALES = ['0.001', '0.01', '0.1', '1', '5'];

function analog({ id, name, words, icon, unit, scales, value, resistance, limit, model }) {
  return {
    id,
    name,
    words,
    icon,
    size: 80,
    params: [
      { key: 'escala', label: 'Fundo de escala', options: scales.map((s) => [s, format(Number(s), unit)]), value },
      {
        key: 'tipo',
        label: 'Corrente',
        options: [
          ['dc', 'Contínua'],
          ['ac', 'Alternada (eficaz)'],
        ],
        value: 'dc',
      },
    ],
    model,
    circuit(v) {
      const full = Number(v.escala),
        R = resistance(full);
      return {
        terminals: { pos: [-50, -50, 4], neg: [50, -50, 4] },
        elements: [
          { id: 'bobina', type: 'R', nodes: ['pos', 'neg'], R, pmax: (limit * full) ** 2 * (unit === 'A' ? R : 1 / R) },
        ],
        probes: ['pos', 'neg'],
      };
    },
    readings(v, state) {
      const full = Number(v.escala),
        x = state?.medida ?? (state ? (state.v.pos - state.v.neg) / (unit === 'A' ? resistance(full) : 1) : null);
      return [
        [unit === 'A' ? 'Corrente' : 'Tensão', state?.burnt ? 'bobina queimada' : format(x, unit)],
        ['Resistência interna', format(resistance(full), 'Ω')],
        [
          'Ponteiro',
          x === null
            ? '—'
            : x > full * 1.02
              ? 'fim de escala'
              : x < -full * 0.02
                ? 'invertido (troque as pontas)'
                : 'na escala',
        ],
      ];
    },
    build(k, v, o) {
      const memory = memoryOf(o, ['v']);
      const full = Number(v.escala);
      // A escala usa o submúltiplo mais legível (mA abaixo de 1 A).
      const milli = full < 1,
        factor = milli ? 1000 : 1;
      const meter = analogMeter(k, {
        w: 160,
        h: 130,
        d: 50,
        max: full * factor,
        unit: (milli ? 'm' : '') + unit + (v.tipo === 'ac' ? ' ~' : ' ⎓'),
        color: unit === 'A' ? '#3a2b2b' : '#252f3f',
      });
      jacks(
        k,
        [
          [-50, 'red', '+'],
          [50, 'black', '−'],
        ],
        { back: -24 },
      );
      k.onCircuit((state) => {
        const divide = unit === 'A' ? resistance(full) : 1;
        pushSamples(memory.history, state.samples, (s, i) => [(s.pos[i] - s.neg[i]) / divide], state.t);
        const m = measure(memory.history.t, memory.history.data.v, JANELA_DO_VISOR);
        const instant = (state.v.pos - state.v.neg) / divide;
        const x = state.burnt ? 0 : !m ? instant : v.tipo === 'ac' ? m.ac : m.mean;
        state.medida = x;
        meter.set(x * factor);
      });
    },
  };
}

const voltmeter = analog({
  id: 'elx-voltimetro',
  name: 'Voltímetro analógico',
  words: 'voltimetro ponteiro galvanômetro tensão',
  icon: 'M3 4h18v16H3zM7 14a6 6 0 0 1 10 0M12 15l3-5M9 17l1.5 2 1.5-2',
  unit: 'V',
  scales: VOLT_SCALES,
  value: '10',
  resistance: (full) => 20000 * full,
  limit: 5,
  model:
    'Bobina móvel de 20 kΩ/V, ligada em paralelo. O ponteiro mostra o valor médio (CC) ou o eficaz da parte alternada.',
});
const ammeter = analog({
  id: 'elx-amperimetro',
  name: 'Amperímetro analógico',
  words: 'amperimetro miliamperimetro ponteiro galvanômetro corrente',
  icon: 'M3 4h18v16H3zM7 14a6 6 0 0 1 10 0M12 15l-3-5M10 19h4',
  unit: 'A',
  scales: AMP_SCALES,
  value: '0.1',
  resistance: (full) => 0.1 / full,
  limit: 3,
  model: 'Ligado em série, com queda de 100 mV no fundo de escala. Queima acima de 3 vezes a escala.',
});

/* ================= Ponta lógica ================= */

const probe = {
  id: 'elx-ponta-logica',
  name: 'Ponta lógica',
  words: 'logic probe nível alto baixo pulso ttl cmos digital',
  icon: 'M2 16l5-2M7 12l11-5 2 4-11 5zM14 6h0M19 17v4M17 21h4',
  size: 80,
  params: [
    {
      key: 'familia',
      label: 'Família lógica',
      options: [
        ['ttl', 'TTL'],
        ['cmos', 'CMOS'],
      ],
      value: 'ttl',
    },
    {
      key: 'vcc',
      label: 'Alimentação',
      unit: 'V',
      min: 3,
      max: 15,
      step: 0.5,
      value: 5,
      when: (v) => v.familia === 'cmos',
    },
  ],
  model: 'TTL: baixo até 0,8 V, alto a partir de 2 V. CMOS: 30 % e 70 % da alimentação. Entrada de 1 MΩ.',
  circuit: () => ({
    terminals: { ponta: [-100, 0, 4], gnd: [75, 0, 4] },
    elements: [{ id: 'entrada', type: 'R', nodes: ['ponta', 'gnd'], R: 1e6 }],
    probes: ['ponta', 'gnd'],
  }),
  readings(v, state) {
    if (!state) return [['Nível', '—']];
    const volts = state.v.ponta - state.v.gnd,
      level = logicLevel(volts, v.familia, v.vcc);
    return [
      ['Nível', !state.linked ? 'ponta solta' : level === 1 ? 'ALTO (1)' : level === 0 ? 'BAIXO (0)' : 'indefinido'],
      ['Tensão', format(volts, 'V')],
      ['Pulsos', state.pulsando ? 'detectados' : 'não'],
    ];
  },
  build(k, v, o) {
    const memory = memoryOf(o, ['v']);
    // Ponta metálica fina até o terminal e corpo em forma de caneta, apoiado na bancada.
    lead(
      k,
      [
        [-100, 0, 4],
        [-78, 0, 8],
        [-62, 0, 16],
      ],
      { radius: 2.2, color: '#d8dde3' },
    );
    const body = material('#20252e', 'gloss');
    put(k, new T.CylinderGeometry(13, 5, 28, 32).rotateZ(-Math.PI / 2), material('#c0211b', 'plastic'), {
      at: [-50, 0, 16],
    });
    put(k, new T.CylinderGeometry(14, 13, 90, 40).rotateZ(-Math.PI / 2), body, { at: [9, 0, 16] });
    box(k, 74, 16, 6, 2, material('#d7dbe1', 'brushed'), [6, 0, 29]);
    lead(
      k,
      [
        [54, 0, 16],
        [64, 0, 12],
        [75, 0, 4],
      ],
      { radius: 2.6, color: '#1b1d22' },
    );
    put(k, new T.CylinderGeometry(5, 5, 8, 20).rotateX(Math.PI / 2), material('#1b1d22', 'plastic'), {
      at: [75, 0, 6],
    });
    contactShadow(k, 150, 34);
    const lamps = [
      [-18, '#ff3b30', 'H'],
      [6, '#2fe26a', 'L'],
      [30, '#ffc21a', 'P'],
    ].map(([x, color]) => {
      const mat = material(color, 'gloss', { emissive: color, emissiveIntensity: 0.05 });
      put(k, new T.SphereGeometry(5.5, 24, 16), mat, { at: [x, 0, 32] });
      const halo = glow(k, { at: [x, 0, 36], color, size: 36, level: 0 });
      return (on) => {
        mat.emissiveIntensity = on ? 1.3 : 0.05;
        halo.set(on ? 1 : 0);
      };
    });
    faceplate(k, {
      w: 74,
      h: 8,
      at: [6, -10, 29.6],
      flat: true,
      screws: false,
      color: '#d7dbe1',
      key: 'probe',
      paint: (g) =>
        [
          ['ALTO', -24],
          ['BAIXO', 0],
          ['PULSO', 24],
        ].forEach(([s, x]) => g.text(s, x, 0, { size: 5.5 })),
    });
    let lastPulse = -Infinity,
      level = null;
    k.onCircuit((state) => {
      pushSamples(memory.history, state.samples, (s, i) => [s.ponta[i] - s.gnd[i]], state.t);
      for (const volts of state.samples?.ponta ?? []) {
        const next = logicLevel(volts - (state.v.gnd ?? 0), v.familia, v.vcc);
        if (next === null) continue;
        if (level !== null && next !== level) lastPulse = now();
        level = next;
      }
      const current = state.linked ? logicLevel(state.v.ponta - state.v.gnd, v.familia, v.vcc) : null;
      // O LED de pulso fica aceso tempo suficiente para ser visto.
      state.pulsando = now() - lastPulse < 1200;
      lamps[0](current === 1);
      lamps[1](current === 0);
      lamps[2](state.pulsando);
    });
  },
};

/* ================= Wattímetro ================= */

/** Potência ativa, aparente e fator de potência a partir das amostras de tensão e corrente. */
export function power(t, volts, amps) {
  const u = measure(t, volts);
  if (!u) return null;
  const i = measure(t, amps);
  const from = u.period ? u.t0 : i.t0,
    to = u.period ? u.t1 : i.t1;
  // Produto em cada amostra, integrado no mesmo trecho das grandezas eficazes.
  const p = statistics(
    t,
    volts.map((x, n) => x * amps[n]),
    from,
    to,
  ).mean;
  const vrms = statistics(t, volts, from, to).rms,
    irms = statistics(t, amps, from, to).rms,
    s = vrms * irms;
  return { p, s, vrms, irms, fp: s > 1e-9 ? Math.max(-1, Math.min(1, p / s)) : null };
}

const paintWatt = (ctx, W, H, m) => {
  paintDigits(ctx, W, H * 0.66, { ...digital(m?.p ?? 0, 'W'), mode: 'POTÊNCIA ATIVA' });
  ctx.fillStyle = '#97a892';
  ctx.fillRect(0, H * 0.66, W, H * 0.34);
  ctx.fillStyle = '#15200f';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.font = screenFont(H * 0.11);
  ctx.fillText(`${format(m?.vrms ?? 0, 'V')}   ${format(m?.irms ?? 0, 'A')}`, W * 0.04, H * 0.76);
  ctx.fillText(`S ${format(m?.s ?? 0, 'VA')}   fp ${m?.fp == null ? '—' : format(m.fp)}`, W * 0.04, H * 0.91);
};

const wattmeter = {
  id: 'elx-wattimetro',
  name: 'Wattímetro',
  words: 'wattimetro potência ativa aparente fator de potência',
  icon: 'M3 4h18v16H3zM6 9l2 7 2-5 2 5 2-7M16 9h2',
  size: 80,
  params: [],
  model:
    'P é a média de v·i e S o produto dos eficazes. Bobina de corrente (I+ → I−, 10 mΩ) em série; bobina de tensão (V+, V−, 1 MΩ) em paralelo com a carga.',
  circuit: () => ({
    terminals: { ip: [-75, -50, 4], io: [-25, -50, 4], vp: [25, -50, 4], vn: [75, -50, 4] },
    elements: [
      { id: 'corrente', type: 'R', nodes: ['ip', 'io'], R: SHUNT_A, pmax: 100 * SHUNT_A },
      { id: 'tensao', type: 'R', nodes: ['vp', 'vn'], R: 1e6 },
    ],
    probes: ['ip', 'io', 'vp', 'vn'],
  }),
  readings(v, state) {
    const m = state?.potencia;
    if (!m) return [['Potência', '—']];
    return [
      ['Potência ativa', format(m.p, 'W')],
      ['Potência aparente', format(m.s, 'VA')],
      ['Fator de potência', m.fp == null ? '—' : format(m.fp)],
      ['Tensão eficaz', format(m.vrms, 'V')],
      ['Corrente eficaz', format(m.irms, 'A')],
    ];
  },
  build(k, v, o) {
    const memory = memoryOf(o, ['v', 'i']);
    cabinet(k, { w: 210, d: 80, h: 130, at: [0, 15, 0], color: '#56606f' });
    faceplate(k, {
      w: 198,
      h: 120,
      at: [0, -25.8, 71],
      key: 'watt',
      paint: (g) => {
        g.text('WATTÍMETRO', 0, 50, { size: 8 });
        g.text('CORRENTE (série)', -50, -44, { size: 6 });
        g.text('TENSÃO (paralelo)', 50, -44, { size: 6 });
      },
    });
    let last = null;
    const screen = k.panel(164, 68, (ctx, W, H) => paintWatt(ctx, W, H, last), { at: [0, -28, 74], density: 5 });
    jacks(
      k,
      [
        [-75, 'red', 'I+'],
        [-25, 'black', 'I−'],
        [25, 'red', 'V+'],
        [75, 'black', 'V−'],
      ],
      { pad: 20 },
    );
    const redraw = throttled(() => screen.redraw((ctx, W, H) => paintWatt(ctx, W, H, last)), 150);
    k.onCircuit((state) => {
      pushSamples(memory.history, state.samples, (s, i) => [s.vp[i] - s.vn[i], (s.ip[i] - s.io[i]) / SHUNT_A], state.t);
      last = power(memory.history.t, memory.history.data.v, memory.history.data.i);
      state.potencia = last;
      redraw();
    });
  },
};

/* ================= Analisador lógico ================= */

const CHANNELS = ['d0', 'd1', 'd2', 'd3'];
const LOGIC_COLORS = ['#ffe24a', '#46e0ff', '#ff72c8', '#8dff6a'];

/** Trecho e níveis (0/1) dos quatro canais; o gatilho é uma borda no canal escolhido. */
export function logicFrame(memory, v) {
  const { t, data } = memory.history;
  const tdiv = Number(v.tdiv),
    window = 10 * tdiv;
  const source = data[v.fonte];
  const period = measure(t, source, window)?.period ?? 0;
  const frame = acquire(t, source, {
    level: v.limiar,
    rising: v.borda === 'subida',
    hysteresis: 0.1,
    window,
    pre: tdiv,
    period,
  });
  const traces = CHANNELS.map((name) =>
    tracePoints(t, data[name], frame.t0, frame.t1).map(([x, volts]) => [x, volts >= v.limiar ? 1 : 0]),
  );
  return { frame, traces, tdiv, freq: CHANNELS.map((name) => measure(t, data[name], window)?.freq ?? null) };
}

function paintLogic(ctx, W, H, v, view) {
  const s = W / 220,
    X = (mm) => mm * s;
  ctx.fillStyle = '#04070f';
  ctx.fillRect(0, 0, W, H);
  const left = X(16),
    width = W - left - X(3);
  ctx.strokeStyle = '#5b6b8c55';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  for (let i = 0; i <= 10; i++) {
    ctx.moveTo(left + (i * width) / 10, X(12));
    ctx.lineTo(left + (i * width) / 10, H - X(2));
  }
  ctx.stroke();
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.font = screenFont(X(6));
  ctx.fillStyle = '#e8eefc';
  ctx.fillText(
    `${format(view.tdiv, 's')}/div   gatilho ${v.fonte.toUpperCase()} ${v.borda === 'subida' ? '↗' : '↘'}`,
    X(3),
    X(6),
  );
  const row = (H - X(12)) / 4;
  CHANNELS.forEach((name, i) => {
    const base = X(12) + row * (i + 1) - row * 0.18,
      high = base - row * 0.58;
    ctx.fillStyle = LOGIC_COLORS[i];
    ctx.font = screenFont(X(7));
    ctx.fillText(name.toUpperCase(), X(2), (base + high) / 2);
    const points = view.traces[i];
    ctx.strokeStyle = LOGIC_COLORS[i];
    ctx.lineWidth = X(0.9);
    ctx.beginPath();
    let before = null;
    for (const [x, bit] of points) {
      const px = left + x * width,
        py = bit ? high : base;
      // Degrau: o nível se mantém até a amostra seguinte.
      if (before !== null) ctx.lineTo(px, before);
      ctx.lineTo(px, py);
      before = py;
    }
    ctx.stroke();
    if (view.freq[i]) {
      ctx.font = screenFont(X(4.6));
      ctx.textAlign = 'right';
      ctx.fillText(format(view.freq[i], 'Hz'), W - X(4), high - X(2.4));
      ctx.textAlign = 'left';
    }
  });
}

const analyzer = {
  id: 'elx-analisador-logico',
  name: 'Analisador lógico',
  words: 'logic analyzer digital contador flip-flop temporização bits',
  icon: 'M3 5h18v14H3zM5 9h3V7h4v2h3V7h4M5 16h6v-2h5v2h3',
  size: 80,
  params: [
    { key: 'tdiv', label: 'Base de tempo', options: options(TDIV, 's'), value: '0.001' },
    { key: 'limiar', label: 'Limiar lógico', unit: 'V', min: 0.4, max: 7.5, step: 0.1, value: 1.4 },
    { key: 'fonte', label: 'Gatilho: canal', options: CHANNELS.map((c) => [c, c.toUpperCase()]), value: 'd0' },
    {
      key: 'borda',
      label: 'Gatilho: borda',
      options: [
        ['subida', 'Subida'],
        ['descida', 'Descida'],
      ],
      value: 'subida',
    },
  ],
  model: 'Acima do limiar vale 1, abaixo vale 0. Entradas de 1 MΩ em relação ao terra do analisador.',
  circuit: () => ({
    terminals: { d0: [-100, -50, 4], d1: [-50, -50, 4], d2: [0, -50, 4], d3: [50, -50, 4], gnd: [100, -50, 4] },
    elements: CHANNELS.map((c) => ({ id: c, type: 'R', nodes: [c, 'gnd'], R: 1e6 })),
    probes: [...CHANNELS, 'gnd'],
  }),
  readings(v, state) {
    if (!state) return [['Canais', '—']];
    const bits = CHANNELS.map((c) => (state.v[c] - state.v.gnd >= v.limiar ? 1 : 0));
    return [
      ['D3 D2 D1 D0', [...bits].reverse().join(' ')],
      ['Valor', String(bits.reduce((sum, b, i) => sum + (b << i), 0))],
    ];
  },
  build(k, v, o) {
    const memory = memoryOf(o, CHANNELS);
    cabinet(k, { w: 262, d: 80, h: 150, at: [0, 15, 0], color: '#2e3a52' });
    faceplate(k, {
      w: 252,
      h: 140,
      at: [0, -25.8, 81],
      color: '#d7dbe1',
      key: 'logic',
      paint: (g) => g.text('ANALISADOR LÓGICO · 4 CANAIS', 0, 62, { size: 7.5 }),
    });
    const screen = k.panel(228, 110, (ctx, W, H) => paintLogic(ctx, W, H, v, logicFrame(memory, v)), {
      at: [0, -28.5, 78],
      density: 4.8,
    });
    jacks(
      k,
      [
        [-100, 'yellow', 'D0'],
        [-50, 'blue', 'D1'],
        [0, 'white', 'D2'],
        [50, 'green', 'D3'],
        [100, 'black', '⏚'],
      ],
      { pad: 20 },
    );
    const redraw = throttled(() => screen.redraw((ctx, W, H) => paintLogic(ctx, W, H, v, logicFrame(memory, v))));
    k.onCircuit((state) => {
      pushSamples(memory.history, state.samples, (s, i) => CHANNELS.map((c) => s[c][i] - s.gnd[i]), state.t);
      redraw();
    });
  },
};

/** Instrumentos não se encaixam na protoboard: ligam-se a ela com jumpers. */
const bancada = (grupos) => grupos.map((g) => ({ ...g, parts: g.parts.map((p) => Object.assign(p, { bench: true })) }));

export default {
  groups: bancada([
    { name: 'Osciloscópio e lógica', parts: [scope, analyzer, probe] },
    { name: 'Medidores', parts: [multimeter, voltmeter, ammeter, wattmeter] },
  ]),
  scenes: [],
};
