// MEMÓRIA: não remover este import. Execute via npm test -- scripts/eletronica-instrumentos.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import instrumentos, {
  acquire,
  createHistory,
  crossings,
  digital,
  format,
  logicLevel,
  measure,
  multimeterReading,
  power,
  pushSamples,
  scopeFrame,
  tracePoints,
} from '../../src/lib/cenas3d/catalog/eletronica/instrumentos.js';
import { createSim, buildPiece } from '../../src/lib/cenas3d/circuits/sim.js';

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg ?? ''} ${a} ≠ ${b}`);
const wave = (f, n, dt) => {
  const t = Array.from({ length: n }, (_, i) => i * dt);
  return [t, t.map(f)];
};
const sine =
  (amp, freq, offset = 0, phase = 0) =>
  (t) =>
    offset + amp * Math.sin(2 * Math.PI * freq * t + phase);

test('medidas de senoide com deslocamento, sobre períodos inteiros', () => {
  const [t, y] = wave(sine(2, 1000, 1), 3700, 1e-5);
  const m = measure(t, y, 5e-3);
  near(m.freq, 1000, 0.5);
  near(m.vpp, 4, 0.01);
  near(m.mean, 1, 0.002);
  near(m.rms, Math.sqrt(1 + 2), 0.002);
  near(m.ac, Math.SQRT2, 0.002);
});

test('trecho menor que um período ainda acha a frequência; sinal contínuo não tem', () => {
  const [t, y] = wave(sine(1, 50), 8000, 2e-5);
  near(measure(t, y, 1e-4).freq, 50, 0.1);
  const [td, yd] = wave(() => 5, 100, 1e-3);
  const dc = measure(td, yd, 1e-2);
  assert.equal(dc.freq, null);
  near(dc.mean, 5, 1e-9);
  near(dc.vpp, 0, 1e-9);
  // Sinal que parou: as bordas antigas não contam.
  const [ts, ys] = wave((x) => (x < 0.02 ? sine(1, 500)(x) : 0), 6000, 1e-5);
  assert.equal(measure(ts, ys, 5e-3).freq, null);
});

test('cruzamentos com histerese ignoram ruído', () => {
  const t = [0, 1, 2, 3, 4, 5, 6];
  const y = [-1, 0.05, -0.05, 0.05, 1, -1, 1];
  assert.equal(crossings(t, y, 0, { hysteresis: 0.2 }).length, 2);
  assert.equal(crossings(t, y, 0, { hysteresis: 0 }).length, 3);
  near(crossings(t, y, 0, { rising: false, hysteresis: 0.2 })[0], 4.5, 1e-9);
});

test('gatilho: borda, nível, posição, auto e normal', () => {
  const [t, y] = wave(sine(1, 1000), 2000, 1e-5);
  const base = { window: 2e-3, pre: 1e-3, hysteresis: 0.05 };
  const up = acquire(t, y, { ...base, level: 0.5 });
  assert.equal(up.status, 'trig');
  near(Math.sin(2 * Math.PI * 1000 * up.trigger), 0.5, 0.01);
  assert.ok(Math.cos(2 * Math.PI * 1000 * up.trigger) > 0, 'subida');
  near(up.trigger - up.t0, 1e-3, 1e-9);
  assert.ok(up.t1 <= t.at(-1), 'tela completa');
  assert.ok(Math.cos(2 * Math.PI * 1000 * acquire(t, y, { ...base, level: 0.5, rising: false }).trigger) < 0);
  const free = acquire(t, y, { ...base, level: 3 });
  assert.equal(free.status, 'auto');
  near(free.t1, t.at(-1), 1e-12);
  assert.equal(acquire(t, y, { ...base, level: 3, mode: 'normal' }).status, 'espera');
  const held = acquire(t, y, { ...base, level: 3, mode: 'normal', previous: 0.004 });
  assert.equal(held.status, 'armado');
  assert.equal(held.trigger, 0.004);
});

test('tela ainda incompleta: a varredura avança a partir do gatilho mais antigo', () => {
  const [t, y] = wave(sine(1, 1000), 350, 1e-5);
  const frame = acquire(t, y, { window: 0.01, pre: 0.001, hysteresis: 0.05 });
  assert.equal(frame.status, 'trig');
  near(frame.trigger, 0.001, 2e-5);
});

test('histórico: ignora repetidas, apaga no reinício e a decimação guarda os picos', () => {
  const h = createHistory(['v']);
  pushSamples(h, { t: [1, 2], v: [1, 2] }, (s, i) => [s.v[i]], 2);
  pushSamples(h, { t: [2, 3], v: [2, 3] }, (s, i) => [s.v[i]], 3);
  assert.deepEqual(h.t, [1, 2, 3]);
  pushSamples(h, { t: [0.5], v: [7] }, (s, i) => [s.v[i]], 0.5);
  assert.deepEqual(h.data.v, [7]);
  const [t, y] = wave((x) => (Math.abs(x - 0.5) < 1e-6 ? 9 : 0), 100001, 1e-5);
  const points = tracePoints(t, y, 0, 1, 200);
  assert.ok(points.length < 500);
  assert.equal(Math.max(...points.map((p) => p[1])), 9);
});

test('formatos, visor e níveis lógicos', () => {
  assert.equal(format(0.001234, 'V'), '1,23 mV');
  assert.equal(format(999.9999, 'Hz'), '1 kHz');
  assert.equal(format(1e-12, 'V'), '0 V');
  assert.deepEqual(digital(5, 'V'), { digits: '5.00', unit: 'V' });
  assert.equal(digital(1.5, 'V').digits, '1.500');
  assert.deepEqual(digital(0.012, 'A'), { digits: '12.00', unit: 'mA' });
  assert.deepEqual(digital(4700, 'Ω'), { digits: '4.70', unit: 'kΩ' });
  assert.equal(digital(Infinity, 'Ω').digits, 'OL');
  assert.equal(logicLevel(2.4), 1);
  assert.equal(logicLevel(1.4), null);
  assert.equal(logicLevel(2.4, 'cmos', 5), null);
});

test('potência com tensão e corrente defasadas de 60°', () => {
  const [t, v] = wave(sine(10, 60), 5000, 2e-5);
  const i = t.map(sine(1, 60, 0, -Math.PI / 3));
  const m = power(t, v, i);
  near(m.p, 2.5, 0.01);
  near(m.s, 5, 0.01);
  near(m.fp, 0.5, 0.002);
});

/* Peças ligadas ao solver de verdade. */
const part = (id) => instrumentos.groups.flatMap((g) => g.parts).find((p) => p.id === id);
const valuesOf = (def, extra) => ({ ...Object.fromEntries(def.params.map((p) => [p.key, p.value])), ...extra });
const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
function bench(id, params, map, source, extra = []) {
  const def = part(id),
    values = valuesOf(def, params),
    piece = buildPiece(id, def, values, {}, identity);
  const at = (name) => piece.terminals[name];
  const terminals = Object.fromEntries(Object.entries(map).map(([node, name]) => [node, at(name)]));
  // A fonte e as cargas ficam numa peça com terminais sobre os do instrumento.
  const load = { id: 'carga', terminals, elements: [source, ...extra].filter(Boolean), probes: null };
  const sim = createSim();
  sim.load([piece, load]);
  return { sim, values, state: () => sim.stateOf(id) };
}

test('osciloscópio no circuito: senoide de 1 kHz', () => {
  const run = bench(
    'elx-osciloscopio',
    {},
    { p: 'ch1', n: 'gnd' },
    {
      id: 'f',
      type: 'V',
      nodes: ['p', 'n'],
      wave: 'sine',
      amp: 2,
      freq: 1000,
    },
  );
  const memory = { history: createHistory(['ch1', 'ch2']), capture: null };
  for (let i = 0; i < 600; i++) {
    run.sim.advance(1 / 60 / 1000);
    const s = run.state();
    pushSamples(memory.history, s.samples, (x, k) => [x.ch1[k] - x.gnd[k], x.ch2[k] - x.gnd[k]], s.t);
  }
  const view = scopeFrame(memory, run.values);
  assert.equal(view.frame.status, 'trig');
  const [a, b] = view.channels;
  near(a.m.vpp, 4, 0.02);
  near(a.m.rms, Math.SQRT2, 0.01);
  near(a.m.freq, 1000, 2);
  near(b.m.vpp, 0, 1e-6, 'canal solto');
});

test('multímetro no circuito: tensão com 10 MΩ, resistência e corrente', () => {
  const volts = bench(
    'elx-multimetro',
    { modo: 'vdc' },
    { p: 'vma', n: 'com' },
    {
      id: 'f',
      type: 'V',
      nodes: ['p', 'n'],
      V: 9,
      rs: 1e6,
    },
  );
  volts.sim.dc();
  near(volts.state().v.vma - volts.state().v.com, (9 * 10) / 11, 0.001);
  const ohms = bench(
    'elx-multimetro',
    { modo: 'ohm' },
    { p: 'vma', n: 'com' },
    {
      id: 'r',
      type: 'R',
      nodes: ['p', 'n'],
      R: 4700,
    },
  );
  ohms.sim.dc();
  const s = ohms.state();
  near(multimeterReading('ohm', null, s.v.vma - s.v.com).value, 4700, 5);
  const amps = bench(
    'elx-multimetro',
    { modo: 'ma' },
    { p: 'vma', n: 'com' },
    {
      id: 'f',
      type: 'V',
      nodes: ['p', 'n'],
      V: 5,
      rs: 1000,
    },
  );
  amps.sim.dc();
  const a = amps.state();
  near(multimeterReading('ma', null, a.v.vma - a.v.com).value, 5 / 1001.8, 1e-6);
});

test('fusível de mA queima em curto na fonte', () => {
  const run = bench(
    'elx-multimetro',
    { modo: 'ma' },
    { p: 'vma', n: 'com' },
    {
      id: 'f',
      type: 'V',
      nodes: ['p', 'n'],
      V: 9,
      rs: 1,
    },
  );
  for (let i = 0; i < 200; i++) run.sim.advance(0.01);
  assert.equal(run.state().burnt?.fusivel, true);
});
