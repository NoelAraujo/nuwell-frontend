// MEMÓRIA: não remover este import. Execute via npm test -- scripts/circuitos-solver.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { connect } from '../../src/lib/cenas3d/circuits/netlist.js';
import { createCircuit } from '../../src/lib/cenas3d/circuits/solver.js';
import { buildPiece, createSim } from '../../src/lib/cenas3d/circuits/sim.js';
import { fit } from '../../src/lib/cenas3d/circuits/encaixe.js';
import { boardLayout, dipPins } from '../../src/lib/cenas3d/circuits/look.js';
import passivos from '../../src/lib/cenas3d/catalog/eletronica/passivos.js';
import semicondutores from '../../src/lib/cenas3d/catalog/eletronica/semicondutores.js';
import integrados from '../../src/lib/cenas3d/catalog/eletronica/integrados.js';
import saidas from '../../src/lib/cenas3d/catalog/eletronica/saidas-controle.js';

// Netlist direta: nós por nome ('0' é o terra).
function build(list) {
  const ids = new Map([['0', 0]]);
  const net = (name) => {
    if (!ids.has(name)) ids.set(name, ids.size);
    return ids.get(name);
  };
  const elements = list.map(([key, type, nodes, fields = {}]) => ({
    ...fields,
    key,
    type,
    nodes: nodes.split(' ').map(net),
  }));
  elements.push({ key: 'gnd', type: 'GND', nodes: [0] });
  const c = createCircuit({ elements, count: ids.size });
  c.v = (name) => c.voltage(net(name));
  c.net = net;
  return c;
}

const near = (value, expected, tol, label = '') =>
  assert.ok(Math.abs(value - expected) <= tol, `${label} ${value} ≠ ${expected} ± ${tol}`);

function run(c, seconds, frame, each) {
  const frames = Math.round(seconds / frame);
  for (let k = 0; k < frames; k += 1) {
    c.step(frame);
    each?.(k);
  }
}

// Amostra uma tensão em passos fixos.
function trace(c, name, seconds, frame) {
  const out = [];
  run(c, seconds, frame, () => out.push([c.t, c.v(name)]));
  return out;
}

function frequency(samples, level) {
  const rises = [];
  for (let i = 1; i < samples.length; i += 1) {
    const [t0, a] = samples[i - 1];
    const [t1, b] = samples[i];
    if (a < level && b >= level) rises.push(t0 + ((level - a) / (b - a)) * (t1 - t0));
  }
  assert.ok(rises.length >= 3, `poucas bordas: ${rises.length}`);
  return (rises.length - 1) / (rises.at(-1) - rises[0]);
}

test('netlist: junta terminais próximos, mantém nós internos e resolve controlledBy', () => {
  const pieces = [
    {
      id: 'f',
      terminals: { a: [-50, 0, 4], b: [50, 0, 4] },
      elements: [{ id: 'v', type: 'V', nodes: ['a', 'b'], V: 9 }],
    },
    {
      id: 'r',
      terminals: { a: [-50, 3, 4], b: [50, 4, 4] },
      elements: [
        { id: 'r1', type: 'R', nodes: ['a', 'meio'], R: 100 },
        { id: 'r2', type: 'R', nodes: ['meio', 'b'], R: 200 },
        { id: 'k', type: 'SW', nodes: ['a', 'b'], controlledBy: 'r1', pickup: 1 },
      ],
    },
  ];
  const n = connect(pieces);
  assert.equal(n.nets['f.a'], n.nets['r.a']);
  assert.equal(n.nets['f.b'], n.nets['r.b']);
  assert.equal(n.count, 3);
  assert.equal(n.elements.find((e) => e.key === 'r:k').controlledBy, 'r:r1');
  // Sem GND: a referência é o terminal − da fonte.
  const c = createCircuit(n).dc();
  near(c.voltage(n.nets['f.b']), 0, 1e-12);
  near(c.voltage(n.nets['f.a']), 9, 1e-4);
});

test('divisor, KCL/KVL em malhas e conservação de potência', () => {
  const c = build([
    ['v1', 'V', 'a 0', { V: 10 }],
    ['r1', 'R', 'a b', { R: 1000 }],
    ['r2', 'R', 'b 0', { R: 2000 }],
    ['r3', 'R', 'b c', { R: 3000 }],
    ['v2', 'V', 'c 0', { V: 5 }],
    ['i1', 'I', '0 b', { I: 1e-3 }],
  ]).dc();
  const vb = (10 / 1000 + 5 / 3000 + 1e-3) / (1 / 1000 + 1 / 2000 + 1 / 3000);
  near(c.v('b'), vb, 1e-4);
  near(c.current('r1') + 1e-3, c.current('r2') + c.current('r3'), 1e-6, 'KCL');
  near(c.current('v1'), c.current('r1'), 1e-6);
  const total = ['v1', 'v2', 'r1', 'r2', 'r3', 'i1'].reduce((s, k) => s + c.power(k), 0);
  near(total, 0, 1e-6, 'potência');
  assert.ok(c.power('v1') < 0);
  assert.deepEqual(
    c.currents('r1').map((i) => i > 0),
    [true, false],
  );
});

test('carga de RC e indutor RL contra a solução analítica', () => {
  const c = build([
    ['v', 'V', 'a 0', { V: 5 }],
    ['r', 'R', 'a b', { R: 1000 }],
    ['c', 'C', 'b 0', { C: 1e-6 }],
    ['r2', 'R', 'a d', { R: 100 }],
    ['l', 'L', 'd 0', { L: 0.1 }],
  ]);
  run(c, 1e-3, 1e-4);
  near(c.v('b'), 5 * (1 - Math.exp(-1)), 0.03);
  near(c.current('l'), 0.05 * (1 - Math.exp(-1)), 3e-4);
  run(c, 9e-3, 1e-3);
  near(c.v('b'), 5, 0.01);
  near(c.t, 0.01, 1e-12);
});

test('RLC em série: ressonância e LC livre', () => {
  const L = 10e-3;
  const C = 1e-6;
  const f0 = 1 / (2 * Math.PI * Math.sqrt(L * C));
  const amplitude = (freq) => {
    const c = build([
      ['v', 'V', 'a 0', { wave: 'sine', amp: 1, freq }],
      ['r', 'R', 'a b', { R: 20 }],
      ['l', 'L', 'b d', { L }],
      ['c', 'C', 'd 0', { C }],
    ]);
    run(c, 40 / freq, 1 / freq);
    let peak = 0;
    run(c, 2 / freq, 1 / freq / 200, () => (peak = Math.max(peak, Math.abs(c.current('r')))));
    return peak;
  };
  near(amplitude(f0), 1 / 20, 0.002, 'na ressonância');
  const w = 2 * Math.PI * f0 * 2;
  near(amplitude(2 * f0), 1 / Math.hypot(20, w * L - 1 / (w * C)), 3e-4, 'fora');

  const free = build([
    ['c', 'C', 'a 0', { C, ic: 5 }],
    ['l', 'L', 'a 0', { L }],
  ]);
  const samples = trace(free, 'a', 10 / f0, 1 / f0 / 100);
  near(frequency(samples, 0), f0, f0 * 0.01);
  assert.ok(Math.max(...samples.slice(-100).map((s) => s[1])) > 4.3, 'amortecimento numérico pequeno');
});

test('retificador de meia onda com capacitor', () => {
  const c = build([
    ['v', 'V', 'a 0', { wave: 'sine', amp: 10, freq: 60 }],
    ['d', 'D', 'a b', { Is: 1e-12, n: 1 }],
    ['c', 'C', 'b 0', { C: 470e-6 }],
    ['r', 'R', 'b 0', { R: 1000 }],
  ]);
  run(c, 0.1, 1 / 600);
  const v = trace(c, 'b', 1 / 30, 1 / 60 / 100).map((s) => s[1]);
  assert.ok(c.converged);
  near(Math.max(...v), 9.3, 0.25);
  near(Math.max(...v) - Math.min(...v), Math.max(...v) / (60 * 1000 * 470e-6), 0.08, 'ripple');
});

test('zener regula e LED conduz', () => {
  const zener = (V) =>
    build([
      ['v', 'V', 'a 0', { V }],
      ['r', 'R', 'a b', { R: 470 }],
      ['z', 'D', '0 b', { vz: 5.1 }],
    ]).dc();
  const low = zener(9);
  const high = zener(15);
  near(low.v('b'), 5.1, 0.15);
  near(high.v('b'), 5.1, 0.2);
  assert.ok(high.v('b') - low.v('b') < 0.06);
  const led = build([
    ['v', 'V', 'a 0', { V: 5 }],
    ['r', 'R', 'a b', { R: 330 }],
    ['d', 'D', 'b 0', { Is: 1e-18, n: 2, rs: 5, imax: 0.02 }],
  ]).dc();
  assert.ok(led.v('b') > 1.7 && led.v('b') < 2.3, `${led.v('b')}`);
  near(led.current('d'), (5 - led.v('b')) / 330, 1e-6);
  assert.ok(led.converged && led.stress('d') < 1);
});

test('BJT: polarização e ganho de emissor comum (npn e pnp)', () => {
  const stage = (amp) =>
    build([
      ['vcc', 'V', 'vcc 0', { V: 12 }],
      ['vin', 'V', 'in 0', { wave: 'sine', amp, freq: 1000 }],
      ['ci', 'C', 'in b', { C: 10e-6 }],
      ['r1', 'R', 'vcc b', { R: 47000 }],
      ['r2', 'R', 'b 0', { R: 10000 }],
      ['rc', 'R', 'vcc c', { R: 4700 }],
      ['re', 'R', 'e 0', { R: 1000 }],
      ['q', 'Q', 'c b e', { kind: 'npn', beta: 200 }],
    ]);
  const op = stage(0).dc();
  const ic = op.current('q');
  const [, ib, ie] = op.currents('q');
  near(ic / ib, 200, 2);
  near(ic + ib + ie, 0, 1e-12);
  assert.ok(op.v('c') > 3 && op.v('c') < 10, `${op.v('c')}`);
  const c = stage(0.05);
  run(c, 0.5, 0.01);
  const out = trace(c, 'c', 2e-3, 1e-5).map((s) => s[1]);
  const gain = (Math.max(...out) - Math.min(...out)) / 0.1;
  near(gain, 4700 / (1000 + 0.025852 / ic), 0.15, 'ganho');

  const pnp = build([
    ['vcc', 'V', 'vcc 0', { V: 5 }],
    ['rb', 'R', 'b 0', { R: 10000 }],
    ['q', 'Q', 'c b vcc', { kind: 'pnp', beta: 100 }],
    ['rc', 'R', 'c 0', { R: 1000 }],
  ]).dc();
  near(pnp.v('c'), 5, 0.2, 'saturado');
  assert.ok(pnp.current('q') < 0);
});

test('MOSFET como chave (nmos e pmos) e lei quadrática', () => {
  const sw = (vg) =>
    build([
      ['v', 'V', 'a 0', { V: 12 }],
      ['g', 'V', 'g 0', { V: vg }],
      ['r', 'R', 'a d', { R: 1000 }],
      ['m', 'M', 'd g 0', { kind: 'nmos', vth: 2, k: 0.2 }],
    ]).dc();
  near(sw(0).v('d'), 12, 1e-3);
  assert.ok(sw(10).v('d') < 0.02);
  near(sw(2.1).current('m'), 0.1 * 0.01, 2e-5);
  const p = build([
    ['v', 'V', 'a 0', { V: 12 }],
    ['m', 'M', 'd 0 a', { kind: 'pmos', vth: 2, k: 0.2 }],
    ['r', 'R', 'd 0', { R: 1000 }],
  ]).dc();
  near(p.v('d'), 12, 0.02);
});

test('amp-op: inversor, não inversor, saturação e Schmitt', () => {
  const amp = (vin) =>
    build([
      ['v', 'V', 'in 0', { V: vin }],
      ['r1', 'R', 'in m', { R: 1000 }],
      ['rf', 'R', 'm o', { R: 10000 }],
      ['u', 'OPAMP', '0 m o', { gain: 1e5, vmin: -12, vmax: 12 }],
      ['r3', 'R', 'm2 0', { R: 1000 }],
      ['r4', 'R', 'm2 o2', { R: 4000 }],
      ['u2', 'OPAMP', 'in m2 o2', { gain: 1e5, vmin: -12, vmax: 12 }],
    ]).dc();
  near(amp(0.5).v('o'), -5, 0.01);
  near(amp(0.5).v('o2'), 2.5, 0.01);
  near(amp(-0.5).v('o'), 5, 0.01);
  near(amp(3).v('o'), -12, 0.5);
  near(amp(3).v('o2'), 12, 0.25); // queda em rout = 75 Ω
  near(amp(-3).v('o'), 12, 0.5);

  // Oscilador de relaxação: f = 1 / (2RC ln((1+β)/(1−β))).
  const c = build([
    ['r1', 'R', 'o p', { R: 10000 }],
    ['r2', 'R', 'p 0', { R: 10000 }],
    ['r', 'R', 'o m', { R: 10000 }],
    ['c', 'C', 'm 0', { C: 1e-7 }],
    ['u', 'OPAMP', 'p m o', { gain: 1e5, vmin: -12, vmax: 12, rout: 1 }],
  ]);
  // O ruído de partida vem da assimetria: força um estado inicial.
  c.set('c', { ic: 0.1 });
  c.reset();
  const samples = trace(c, 'o', 0.02, 1e-5);
  near(frequency(samples, 0), 1 / (2 * 1e-3 * Math.log(3)), 8);
});

test('555 astável: frequência 1,44/((Ra+2Rb)C), limiares e pino ctrl', () => {
  const astable = (Ra, Rb, C, extra = []) =>
    build([
      ['v', 'V', 'vcc 0', { V: 9 }],
      ['ra', 'R', 'vcc dis', { R: Ra }],
      ['rb', 'R', 'dis th', { R: Rb }],
      ['c', 'C', 'th 0', { C }],
      ['t', 'TIMER555', '0 th out vcc ctrl th dis vcc'],
      ['rl', 'R', 'out 0', { R: 1000 }],
      ...extra,
    ]);
  for (const [Ra, Rb, C, frame] of [
    [1000, 10000, 1e-6, 1 / 600],
    [10000, 47000, 10e-9, 1 / 60 / 100],
  ]) {
    const c = astable(Ra, Rb, C);
    const f = 1.44 / ((Ra + 2 * Rb) * C);
    run(c, 3 / f, frame);
    const out = [];
    const cap = [];
    run(c, 8 / f, 1 / f / 200, () => {
      out.push([c.t, c.v('out')]);
      cap.push(c.v('th'));
    });
    // Ra ainda alimenta o pino de descarga (≈ 10 Ω): com Ra = 1 kΩ a fase baixa dura 2% a mais.
    near(frequency(out, 4), f, f * 0.015);
    near(Math.max(...cap), 6, 0.08);
    near(Math.min(...cap), 3, 0.08);
  }
  // Mesmo com quadros grandes (muitos períodos por chamada) a frequência não muda.
  const coarse = astable(1000, 10000, 1e-6);
  const probe = coarse.probe({ out: coarse.net('out') }, { max: 4000 });
  run(coarse, 0.3, 0.05);
  const { t, out } = probe.take();
  const settled = t.map((x, i) => [x, out[i]]).filter(([x]) => x > 0.05); // sem a primeira carga
  near(frequency(settled, 4), 1.44 / 0.021, 1.5);

  const ctrl = astable(1000, 10000, 1e-6, [['vc', 'V', 'ctrl 0', { V: 4 }]]);
  run(ctrl, 0.05, 1e-3);
  const cap = trace(ctrl, 'th', 0.05, 1e-4).map((s) => s[1]);
  near(Math.max(...cap), 4, 0.08);
  near(Math.min(...cap), 2, 0.08);
});

test('555: reset e monoestável', () => {
  const c = build([
    ['v', 'V', 'vcc 0', { V: 5 }],
    ['r', 'R', 'vcc th', { R: 100000 }],
    ['c', 'C', 'th 0', { C: 10e-6 }],
    ['pu', 'R', 'vcc trig', { R: 10000 }],
    ['s', 'SW', 'trig 0', { closed: false }],
    ['rs', 'R', 'vcc rst', { R: 10000 }],
    ['sr', 'SW', 'rst 0', { closed: false }],
    ['t', 'TIMER555', '0 trig out rst ctrl th th vcc'],
  ]);
  run(c, 0.05, 0.01);
  assert.ok(c.v('out') < 0.5);
  c.set('s', { closed: true });
  c.step(0.01);
  c.set('s', { closed: false });
  let high = 0.01;
  while (c.v('out') > 2 && high < 3) {
    c.step(0.01);
    high += 0.01;
  }
  near(high, 1.1 * 100000 * 10e-6, 0.03, 'largura do pulso');
  c.set('s', { closed: true });
  c.step(0.01);
  c.set('sr', { closed: true });
  c.step(0.01);
  assert.ok(c.v('out') < 0.5, 'reset');
});

test('transformador: relação de espiras e isolamento', () => {
  const c = build([
    ['v', 'V', 'p 0', { wave: 'sine', amp: 100, freq: 60 }],
    ['t', 'K', 'p 0 s1 s2', { ratio: 10, L1: 10, coupling: 0.999 }],
    ['r', 'R', 's1 s2', { R: 100 }],
  ]);
  run(c, 2, 1 / 60);
  let vs = 0;
  let pin = 0;
  let pout = 0;
  let ip = 0;
  run(c, 1 / 60, 1 / 60 / 200, () => {
    vs = Math.max(vs, Math.abs(c.v('s1') - c.v('s2')));
    ip = Math.max(ip, Math.abs(c.current('t')));
    pin -= c.power('v');
    pout += c.power('r');
  });
  near(vs, 10, 0.1);
  near(pout / pin, 1, 0.02, 'conservação');
  assert.ok(ip < 0.04 && ip > 0.009);
});

test('regulador 7805, dropout e limite de corrente', () => {
  const reg = (V, R) =>
    build([
      ['v', 'V', 'i 0', { V }],
      ['u', 'REG', 'i 0 o', { vout: 5, dropout: 2, imax: 1 }],
      ['r', 'R', 'o 0', { R }],
    ]).dc();
  near(reg(12, 100).v('o'), 5, 0.01);
  near(reg(6, 100).v('o'), 4, 0.01);
  near(reg(1, 100).v('o'), 0, 0.01);
  near(reg(12, 2).current('u'), 1, 1e-6);
  near(reg(12, 100).current('v'), 0.05 + 12 / 3000, 1e-4);
});

test('portas, flip-flops, contador, SEG7 e latch NOR', () => {
  const c = build([
    ['clk', 'V', 'clk 0', { wave: 'square', amp: 2.5, offset: 2.5, freq: 100, phase: Math.PI }],
    ['cnt', 'COUNTER', 'clk 0 q0 q1 q2 q3', { modulo: 10, vhigh: 5 }],
    ['seg', 'SEG7', 'q0 q1 q2 q3'],
    ['not', 'GATE', 'clk nclk', { fn: 'not', vhigh: 5 }],
    ['and', 'GATE', 'q0 q1 y', { fn: 'and', vhigh: 5 }],
    // Divisores em cascata (ondulação) e registrador de deslocamento no mesmo relógio.
    ['f1', 'FF', 'd1 clk a1 d1', { fn: 'd', vhigh: 5 }],
    ['h', 'V', 'h 0', { V: 5 }],
    ['s1', 'FF', 'h clk m1 n1', { fn: 'd', vhigh: 5 }],
    ['s2', 'FF', 'm1 clk m2 n2', { fn: 'd', vhigh: 5 }],
    ['j', 'FF', 'h h clk j nj', { fn: 'jk', vhigh: 5 }],
    ['tf', 'FF', 'h clk tq ntq', { fn: 't', vhigh: 5 }],
  ]);
  c.step(0.007); // primeira subida em 5 ms
  assert.equal(c.state('seg').digit, 1);
  assert.deepEqual([c.state('s1').q, c.state('s2').q], [true, false]);
  assert.ok(c.state('f1').q && c.state('j').q && c.state('tf').q);
  c.step(0.01);
  assert.equal(c.state('seg').digit, 2);
  assert.deepEqual([c.state('s2').q, c.state('f1').q, c.state('j').q], [true, false, false]);
  c.step(0.01);
  assert.equal(c.state('seg').digit, 3);
  near(c.v('y'), 5, 0.01);
  c.step(0.08);
  assert.equal(c.state('seg').digit, 1, 'módulo 10');

  const latch = build([
    ['s', 'V', 's 0', { V: 0 }],
    ['r', 'V', 'r 0', { V: 0 }],
    ['g1', 'GATE', 'r qn q', { fn: 'nor', vhigh: 5 }],
    ['g2', 'GATE', 's q qn', { fn: 'nor', vhigh: 5 }],
    ['sr', 'FF', 's r x nx', { fn: 'sr', vhigh: 5 }],
  ]);
  const pulse = (key) => {
    latch.set(key, { V: 5 });
    latch.step(0.001);
    latch.set(key, { V: 0 });
    latch.step(0.001);
  };
  pulse('s');
  near(latch.v('q'), 5, 0.01);
  near(latch.v('x'), 5, 0.01);
  pulse('r');
  near(latch.v('q'), 0, 0.01);
  near(latch.v('qn'), 5, 0.01);
  near(latch.v('x'), 0, 0.01);
});

test('relé com bobina e diodo de roda livre', () => {
  const c = build([
    ['v', 'V', 'a 0', { V: 12 }],
    ['s', 'SW', 'a b', { closed: false }],
    ['coil', 'L', 'b m', { L: 0.1 }],
    ['rc', 'R', 'm 0', { R: 400 }],
    ['d', 'D', '0 b'],
    ['k', 'SW', 'a o', { controlledBy: 'coil', pickup: 0.02, drop: 0.008 }],
    ['r', 'R', 'o 0', { R: 1000 }],
  ]);
  c.step(0.01);
  assert.equal(c.state('k').closed, false);
  c.set('s', { closed: true });
  run(c, 0.01, 0.001);
  assert.equal(c.state('k').closed, true);
  near(c.v('o'), 12, 0.01);
  c.set('s', { closed: false });
  c.step(0.0001);
  assert.ok(c.v('b') < -0.5 && c.v('b') > -1.2, `roda livre ${c.v('b')}`);
  assert.equal(c.state('k').closed, true);
  run(c, 0.01, 0.001);
  assert.equal(c.state('k').closed, false);
});

test('stress, queima após 0,5 s, reset e herança de estado', () => {
  const list = [
    ['v', 'V', 'a 0', { V: 10 }],
    ['r', 'R', 'a 0', { R: 100, pmax: 0.25 }],
    ['rs', 'R', 'a b', { R: 1e5 }],
    ['c', 'C', 'b 0', { C: 1e-5 }],
  ];
  const c = build(list);
  run(c, 0.45, 0.05);
  near(c.stress('r'), 4, 0.01);
  assert.deepEqual(c.burnt(), {});
  run(c, 0.2, 0.05);
  assert.deepEqual(c.burnt(), { r: true });
  near(c.current('r'), 0, 1e-12);

  const again = createCircuit(
    {
      elements: [
        { key: 'v', type: 'V', nodes: [1, 0], V: 10 },
        { key: 'r', type: 'R', nodes: [1, 0], R: 100, pmax: 0.25 },
        { key: 'rs', type: 'R', nodes: [1, 2], R: 1e5 },
        { key: 'c', type: 'C', nodes: [2, 0], C: 1e-5 },
      ],
      count: 3,
    },
    { from: c },
  );
  near(again.t, c.t, 1e-12);
  assert.deepEqual(again.burnt(), { r: true });
  again.step(0.001);
  near(again.voltage(2), c.v('b'), 0.05);
  c.reset();
  assert.deepEqual(c.burnt(), {});
  assert.equal(c.t, 0);
});

test('casos degenerados: aberto, curto, flutuante, valores ruins; nunca NaN', () => {
  const c = build([
    ['v', 'V', 'a 0', { V: 9, imax: 1 }],
    ['s', 'SW', 'a 0', { closed: true }],
    ['v1', 'V', 'b 0', { V: 5 }],
    ['v2', 'V', 'b 0', { V: 6 }],
    ['i', 'I', '0 open', { I: 0.01 }],
    ['cf', 'C', 'f1 f2', { C: 1e-6 }],
    ['rz', 'R', 'a z', { R: 0 }],
    ['rn', 'R', 'z 0', { R: NaN }],
    ['lp', 'L', 'b 0', { L: 1e-3 }],
    ['d', 'D', 'a 0'],
  ]);
  for (const solve of [() => c.dc(), () => run(c, 0.01, 0.001)]) {
    solve();
    for (let n = 0; n < 8; n += 1) assert.ok(Number.isFinite(c.voltage(n)));
    for (const key of ['v', 's', 'v1', 'v2', 'i', 'cf', 'd', 'lp']) {
      assert.ok(Number.isFinite(c.current(key)) && Number.isFinite(c.power(key)), key);
    }
    near(Math.abs(c.current('v')), 1, 1e-6, 'limite da fonte');
    near(c.v('open'), 1000, 2, 'conformidade');
    const types = c.warnings.map((w) => w.type);
    assert.ok(types.includes('short') && types.includes('open') && types.includes('floating'), `${types}`);
  }
  c.set('s', { closed: false });
  c.dc();
  assert.ok(c.state('v').mode === 'cc' || c.state('v').mode === 'cv');
  createCircuit({ elements: [], count: 0 }).dc().step(0.1);
});

test('multivibrador com dois transistores parte e oscila', () => {
  const c = build([
    ['v', 'V', 'v 0', { V: 9 }],
    ['rc1', 'R', 'v c1', { R: 1000 }],
    ['rc2', 'R', 'v c2', { R: 1000 }],
    ['rb1', 'R', 'v b1', { R: 47000 }],
    ['rb2', 'R', 'v b2', { R: 47000 }],
    ['c1', 'C', 'c1 b2', { C: 10e-6 }],
    ['c2', 'C', 'c2 b1', { C: 10e-6 }],
    ['q1', 'Q', 'c1 b1 0', { kind: 'npn', beta: 100 }],
    ['q2', 'Q', 'c2 b2 0', { kind: 'npn', beta: 100 }],
  ]);
  run(c, 2, 1 / 60);
  const f = frequency(trace(c, 'c1', 3, 1 / 200), 4.5);
  assert.ok(f > 0.9 && f < 2.2, `${f}`);
});

test('sondas: no máximo 400 amostras novas, tempo crescente', () => {
  const c = build([
    ['v', 'V', 'a 0', { wave: 'triangle', amp: 2, freq: 1000 }],
    ['r', 'R', 'a 0', { R: 1000 }],
  ]);
  const probe = c.probe({ ch1: c.net('a'), gnd: 0 });
  c.step(0.02);
  const s = probe.take();
  assert.ok(s.t.length > 100 && s.t.length <= 400);
  assert.equal(s.ch1.length, s.t.length);
  assert.ok(s.t.every((t, i) => i === 0 || t > s.t[i - 1]));
  near(Math.max(...s.ch1), 2, 0.1);
  assert.equal(probe.take().t.length, 0);
});

test('tempo real: dezenas de elementos, centenas de passos por quadro', () => {
  const list = [['v', 'V', 'n0 0', { wave: 'sine', amp: 10, freq: 1000 }]];
  for (let i = 0; i < 12; i += 1) {
    list.push([`w${i}`, 'R', `n${i} n${i + 1}`, { R: 0.01 }]);
    list.push([`r${i}`, 'R', `n${i + 1} m${i}`, { R: 1000, pmax: 1 }]);
    list.push([`c${i}`, 'C', `m${i} 0`, { C: 1e-7 }]);
    list.push([`d${i}`, 'D', `m${i} 0`]);
  }
  const c = build(list);
  c.step(0.001);
  const start = performance.now();
  run(c, 0.02, 0.002); // 2 períodos ≈ 200 passos por quadro
  const perFrame = (performance.now() - start) / 10;
  assert.ok(c.converged);
  console.log(`# ${list.length} elementos: ${perFrame.toFixed(1)} ms por quadro de ~200 passos`);
  assert.ok(perFrame < 60, `${perFrame} ms`);
});

test('OPAMP com alimentação: satura nos trilhos, puxa corrente deles e solta a saída sem energia', () => {
  const amp = (V) =>
    build([
      ['vp', 'V', 'p 0', { V }],
      ['vn', 'V', '0 n', { V }],
      ['in', 'V', 'in 0', { V: 1 }],
      ['u', 'OPAMP', 'in 0 o p n', { gain: 1e5, rout: 1 }],
      ['r', 'R', 'o 0', { R: 1000 }],
    ]).dc();
  const on = amp(9);
  near(on.v('o'), 7.5, 0.02);
  near(on.current('vp'), on.current('r'), 1e-6, 'corrente vem de V+');
  near(on.current('vn'), 0, 1e-6);
  near(amp(0).v('o'), 0, 1e-6);
});

test('FF com set e clear assíncronos; contato invertido', () => {
  const c = build([
    ['h', 'V', 'h 0', { V: 5 }],
    ['s', 'V', 's 0', { V: 0 }],
    ['r', 'V', 'r 0', { V: 0 }],
    ['f', 'FF', 'h clk q qn s r', { fn: 'd', vhigh: 5, setClear: true }],
    ['sw', 'SW', 'a b', { closed: false }],
    ['va', 'V', 'a 0', { V: 5 }],
    ['coil', 'R', 'b 0', { R: 100 }],
    ['nf', 'SW', 'h o', { controlledBy: 'coil', pickup: 0.02, drop: 0.01, invert: true }],
    ['ro', 'R', 'o 0', { R: 1000 }],
  ]);
  c.step(0.001);
  near(c.v('o'), 5, 0.01);
  c.set('s', { V: 5 });
  c.step(0.001);
  near(c.v('q'), 5, 0.01);
  c.set('s', { V: 0 });
  c.set('r', { V: 5 });
  c.set('sw', { closed: true });
  c.step(0.001);
  near(c.v('q'), 0, 0.01);
  near(c.v('qn'), 5, 0.01);
  near(c.v('o'), 0, 0.01);
});

test('câmera lenta: sobrecarga periódica queima em segundos reais; pico curto não', () => {
  const circuit = (R) =>
    build([
      ['v', 'V', 'a 0', { wave: 'sine', amp: 10, freq: 1000 }],
      ['r', 'R', 'a 0', { R, pmax: 0.25 }],
    ]);
  const hot = circuit(100); // média 0,5 W: razão 2
  let real = 0;
  while (!hot.burnt().r && real < 10) {
    hot.step(1 / 60000, 1 / 60);
    real += 1 / 60;
  }
  assert.ok(real > 1 && real < 5, `${real} s`);
  const fine = circuit(1000);
  for (let k = 0; k < 600; k += 1) fine.step(1 / 60000, 1 / 60);
  assert.deepEqual(fine.burnt(), {});
  // Carga de um capacitor por resistor pequeno: pico forte, que não se repete.
  const inrush = build([
    ['v', 'V', 'a 0', { V: 10 }],
    ['r', 'R', 'a b', { R: 10, pmax: 0.25 }],
    ['c', 'C', 'b 0', { C: 100e-6 }],
    ['vs', 'V', 's 0', { wave: 'sine', amp: 1, freq: 1000 }],
    ['rs', 'R', 's 0', { R: 1000 }],
  ]);
  for (let k = 0; k < 600; k += 1) inrush.step(1 / 60000, 1 / 60);
  assert.deepEqual(inrush.burnt(), {});
});

const piece = (id, terminals, elements, probes = null) => ({ id, terminals, elements, probes });
const source = (id, x, freq, extra = {}) =>
  piece(id, { a: [x, 0, 4], b: [x + 100, 0, 4] }, [
    { id: 'v', type: 'V', nodes: ['a', 'b'], wave: 'sine', amp: 5, freq, ...extra },
    { id: 'r', type: 'R', nodes: ['a', 'b'], R: 1000 },
  ]);
const blinker = (C) =>
  piece('t', { gnd: [0, 500, 4] }, [
    { id: 'g', type: 'GND', nodes: ['gnd'] },
    { id: 'v', type: 'V', nodes: ['vcc', 'gnd'], V: 9 },
    { id: 'ra', type: 'R', nodes: ['vcc', 'dis'], R: 1000 },
    { id: 'rb', type: 'R', nodes: ['dis', 'th'], R: 10000 },
    { id: 'c', type: 'C', nodes: ['th', 'gnd'], C },
    { id: 'u', type: 'TIMER555', nodes: ['gnd', 'th', 'out', 'vcc', 'ctrl', 'th', 'dis', 'vcc'] },
    { id: 'rl', type: 'R', nodes: ['out', 'gnd'], R: 1000 },
  ]);

test('velocidade automática: fontes, osciladores e sinal lento ao lado de rápido', () => {
  const speedOf = (...pieces) => {
    const sim = createSim();
    sim.load(pieces);
    sim.advance(1e-6);
    assert.equal(sim.stateOf(pieces[0].id).speed, sim.speed, 'state.speed');
    return sim.speed;
  };
  near(speedOf(source('f', 0, 1000)), 1e-3, 1e-6);
  near(speedOf(blinker(1e-7)), 1 / 686, 3e-4, '555 de áudio');
  assert.equal(speedOf(blinker(33e-6)), 1, 'pisca-pisca em tempo real');
  near(speedOf(source('f', 0, 1000), source('g', 0, 1, { wave: 'square' })), 0.25, 0.03, 'duas fontes');
  // 555 a ~2,1 Hz: o ciclo lento dura 4 s.
  near(speedOf(source('f', 0, 1000), blinker(33e-6)), 0.12, 0.01, 'fonte rápida e 555 lento');
});

test('avanço fatiado entrega as amostras de todas as fatias', () => {
  const sim = createSim();
  sim.load([{ ...source('f', 0, 1000), probes: ['a', 'b'] }]);
  sim.advance(3e-3, { slices: 20 });
  const { t } = sim.stateOf('f').samples;
  assert.ok(t[0] < 1.5e-4 && t.at(-1) > 2.9e-3, `${t[0]} … ${t.at(-1)}`);
});

// ───────────── Protoboard ─────────────
const boardDef = {
  circuit: (v) => {
    const { holes, links } = boardLayout(v.tamanho);
    return { terminals: Object.fromEntries(holes.map((h) => [h.name, [h.x, h.y, 4]])), links, elements: [] };
  },
};
const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const board = (tamanho = 'media') => buildPiece('pb', boardDef, { tamanho }, {}, identity);
const holeAt = (piece, name) => piece.terminals[name];
/** Peça de dois terminais com as pontas nos furos dados. */
const between = (id, b, x, y, element) => ({
  id,
  terminals: { a: holeAt(b, x), b: holeAt(b, y) },
  elements: [{ id: 'e', nodes: ['a', 'b'], ...element }],
});

test('protoboard: furos nas coordenadas do contrato, 400 e 830 pontos', () => {
  assert.equal(boardLayout('media').holes.length, 400);
  assert.equal(boardLayout('grande').holes.length, 830);
  for (const size of ['pequena', 'media', 'grande']) {
    const { holes, links } = boardLayout(size);
    assert.equal(new Set(holes.map((h) => h.name)).size, holes.length);
    assert.equal(links.flat().length, holes.length);
    for (const { x, y } of holes) {
      assert.ok(Number.isInteger(x / 12.5), `x ${x}`);
      assert.ok(Number.isInteger((Math.abs(y) - 18.75) / 12.5), `y ${y}`);
    }
  }
});

test('protoboard: tiras ligam por dentro, canal separa e tira vazia não vira nó', () => {
  const b = board('grande');
  assert.equal(connect([b]).count, 0);
  const { nets, count } = connect([
    b,
    between('r1', b, 'a1', 'a5', { type: 'R', R: 100 }),
    between('r2', b, 'e1', 'f1', { type: 'R', R: 100 }),
  ]);
  assert.equal(nets['r1.a'], nets['r2.a'], 'mesma coluna e metade');
  assert.notEqual(nets['r2.a'], nets['r2.b'], 'o canal separa');
  assert.equal(count, 3);
  assert.equal(nets['pb.c1'], nets['r1.a']);
  assert.equal(nets['pb.a2'], undefined);
});

test('protoboard: LED montado pelas trilhas acende; furo vazio não conta como ligado', () => {
  const b = board();
  const sim = createSim();
  const src = {
    id: 'v',
    terminals: { p: holeAt(b, '+cima1'), n: holeAt(b, '−cima1') },
    elements: [{ id: 'e', type: 'V', nodes: ['p', 'n'], V: 5 }],
  };
  const wire = (id, x, y) => ({ ...between(id, b, x, y, { type: 'R', R: 0.01 }), wire: true });
  sim.load([b, src, between('r', b, 'c5', 'c9', { type: 'R', R: 300 })]);
  assert.equal(sim.linked('r', 'a'), false, 'resistor sozinho na tira');
  assert.deepEqual(sim.links(), []);
  sim.load([
    b,
    src,
    wire('w1', '+cima2', 'a5'),
    between('r', b, 'c5', 'c9', { type: 'R', R: 300 }),
    between('d', b, 'e9', 'e12', { type: 'D', Is: 1e-18, n: 2, rs: 8 }),
    wire('w2', 'a12', '−cima3'),
  ]);
  sim.dc();
  const i = sim.stateOf('d').i.e;
  assert.ok(i > 0.008 && i < 0.012, `corrente ${i}`);
  near(sim.stateOf('r').i.e, i, 1e-9);
  assert.equal(sim.linked('r', 'b'), true);
  assert.equal(sim.stateOf('pb'), undefined);
  assert.ok(sim.links().every((g) => g.every((label) => !label.startsWith('pb.'))));
  assert.equal(sim.stripOf('r.b'), sim.stripOf('pb.a9'));
});

test('protoboard: ~830 furos ligam e resolvem sem pesar', () => {
  const b = board('grande');
  const pieces = [b];
  for (let n = 1; n <= 50; n += 1) pieces.push(between('r' + n, b, 'a' + n, 'a' + (n + 8), { type: 'R', R: 1000 }));
  const t0 = performance.now();
  for (let k = 0; k < 20; k += 1) connect(pieces);
  assert.ok((performance.now() - t0) / 20 < 25, 'connect lento');
  assert.equal(connect(pieces).count, 58);
});

test('protoboard: encaixe leva todos os terminais a furos, sem curto na mesma tira', () => {
  const b = board();
  const holes = Object.entries(b.terminals).map(([name, point]) => ({
    point,
    strip: String(b.links.findIndex((g) => g.includes(name))),
  }));
  const plug = (local, at, options) => {
    const points = local.map(([x, y]) => [x + at[0], y + at[1], 4]);
    const by = fit(points, holes, options);
    if (!by) return null;
    return points.map((p) => holes.find((h) => Math.hypot(h.point[0] - p[0] - by[0], h.point[1] - p[1] - by[1]) < 1));
  };
  const resistor = [
    [-50, 0],
    [50, 0],
  ];
  const transistor = [
    [-25, 0],
    [0, 0],
    [25, 0],
  ];
  for (const local of [resistor, transistor, dipPins(8), dipPins(14), dipPins(16)])
    for (const at of [
      [3, 2],
      [-40, -51],
      [20, 80],
    ]) {
      const found = plug(local, at);
      assert.ok(found?.every(Boolean), `${local.length} pinos em ${at}`);
      assert.equal(new Set(found.map((h) => h.strip)).size, local.length);
    }
  // O DIP fica a cavalo no canal.
  assert.deepEqual(
    plug(dipPins(8), [1, 9]).map((h) => Math.sign(h.point[1])),
    [-1, -1, -1, -1, 1, 1, 1, 1],
  );
  // Pontos na mesma coluna e metade dariam curto; longe da placa não há encaixe.
  assert.equal(
    plug(
      [
        [0, 0],
        [0, 25],
      ],
      [0, 30],
      { reach: 5 },
    ),
    null,
  );
  assert.equal(plug(resistor, [0, 400]), null);
});

/* ================= Achados de revisão ================= */

// Peças do catálogo, cada uma longe das outras, com os terminais ligados por nome ('peça.terminal').
const defs = Object.fromEntries(
  [passivos, semicondutores, integrados, saidas].flatMap((k) => k.groups.flatMap((g) => g.parts)).map((p) => [p.id, p]),
);
function bench(parts, links) {
  const pieces = parts.map(([id, type, params], n) => {
    const m = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, n * 5000, 0, 0, 1];
    if (type === 'V') return piece(id, { p: [m[12], 0, 4], n: [m[12] + 100, 0, 4] }, [{ id: 'v', type, nodes: ['p', 'n'], ...params }]); // prettier-ignore
    const values = Object.fromEntries((defs[type].params ?? []).map((p) => [p.key, p.value]));
    return buildPiece(id, defs[type], { ...values, ...params }, {}, m);
  });
  const at = (name) => {
    const [id, terminal] = name.split('.');
    const point = pieces.find((p) => p.id === id).terminals[terminal];
    assert.ok(point, name);
    return point;
  };
  links.forEach(([a, b], n) =>
    pieces.push(piece('w' + n, { a: at(a), b: at(b) }, [{ id: 'r', type: 'R', nodes: ['a', 'b'], R: 0.01 }])),
  );
  const sim = createSim();
  sim.load(pieces);
  assert.equal(sim.error, null);
  sim.run = (seconds, frame = 0.01) => {
    for (let k = 0; k < Math.round(seconds / frame); k += 1) sim.advance(frame);
    assert.equal(sim.error, null);
    assert.ok(sim.converged, 'convergiu');
    return sim;
  };
  sim.volts = (a, b) => sim.voltageAt(...a.split('.')) - sim.voltageAt(...b.split('.'));
  sim.rows = (id) => {
    const p = parts.find((x) => x[0] === id);
    const values = Object.fromEntries((defs[p[1]].params ?? []).map((x) => [x.key, x.value]));
    return Object.fromEntries(defs[p[1]].readings({ ...values, ...p[2] }, sim.stateOf(id)));
  };
  return sim;
}

test('PWM do MCU é fonte média com resistência: filtro RC chega a 2,5 V mesmo com 1 MΩ', () => {
  const c = build([
    ['v', 'V', 'vcc 0', { V: 5 }],
    ['m', 'MCU', '0 vcc out', { pins: ['out'], run: (io) => (io.pwm('out', 0.5), 0.01) }],
    ['r', 'R', 'out f', { R: 1000 }],
    ['c', 'C', 'f 0', { C: 100e-6 }],
    ['rl', 'R', 'f 0', { R: 1e6 }],
  ]);
  run(c, 1, 0.01);
  near(c.v('f'), 2.5, 0.02);
});

test('74HC e CD seguem o VCC, com limiar proporcional; 74HC queima acima de 7 V', () => {
  const inverter = (vcc, input) =>
    bench(
      [
        ['s', 'V', { V: vcc }],
        ['e', 'V', { V: input }],
        ['u', 'elx-7404', {}],
        ['rl', 'elx-resistor', { R: 100000 }],
      ],
      [
        ['s.p', 'u.p14'],
        ['s.n', 'u.p7'],
        ['e.p', 'u.p1'],
        ['e.n', 's.n'],
        ['u.p2', 'rl.a'],
        ['rl.b', 's.n'],
      ],
    ).run(0.05);
  near(inverter(3.3, 0).volts('u.p2', 'u.p7'), 3.3, 0.05, 'saída em 3,3 V');
  near(inverter(3.3, 2).volts('u.p2', 'u.p7'), 0, 0.05, '2 V é nível 1 em 3,3 V');
  near(inverter(6, 2.8).volts('u.p2', 'u.p7'), 6, 0.05, '2,8 V é nível 0 em 6 V');

  const hot = inverter(9, 0).run(1);
  assert.equal(hot.stateOf('u').burnt?.sup, true);
  assert.match(hot.rows('u')['Situação'], /7 V/);

  const counter = bench(
    [
      ['s', 'V', { V: 12 }],
      ['u', 'elx-contador', {}],
      ['clk', 'V', { wave: 'square', amp: 6, offset: 6, freq: 100, V: 0 }],
      ['rl', 'elx-resistor', { R: 100000 }],
    ],
    [
      ['s.p', 'u.p16'],
      ['s.n', 'u.p8'],
      ['clk.p', 'u.p1'],
      ['clk.n', 's.n'],
      ['u.p7', 's.n'],
      ['u.p3', 'rl.a'],
      ['rl.b', 's.n'],
    ],
  ).run(0.012, 0.001);
  near(counter.volts('u.p3', 'u.p8'), 12, 0.1, 'CD4518 em 12 V');
  assert.deepEqual(counter.burnt, []);
});

test('o GND de cada CI é um nó comum: chips em alimentações empilhadas não entram em curto', () => {
  const sim = bench(
    [
      ['a', 'V', { V: 5, imax: 1 }],
      ['b', 'V', { V: 5, imax: 1 }],
      ['u', 'elx-7404', {}],
      ['w', 'elx-7404', {}],
    ],
    [
      ['a.p', 'u.p14'],
      ['a.n', 'u.p7'],
      ['b.n', 'a.p'],
      ['b.p', 'w.p14'],
      ['w.p7', 'a.p'],
    ],
  ).run(0.05);
  near(sim.volts('w.p7', 'u.p7'), 5, 0.05, 'GND do segundo chip');
  near(sim.volts('w.p14', 'w.p7'), 5, 0.05);
  assert.ok(!sim.warnings.some((w) => w.type === 'short'));
});

test('capacitor rompe pelo pico da tensão alternada', () => {
  const circuit = (amp) =>
    build([
      ['v', 'V', 'a 0', { wave: 'sine', amp, freq: 60 }],
      ['r', 'R', 'a b', { R: 1 }],
      ['c', 'C', 'b 0', { C: 1e-6, vmax: 16 }],
    ]);
  const over = circuit(19);
  run(over, 1.5, 0.01);
  assert.deepEqual(over.burnt(), { c: true });
  const under = circuit(15);
  run(under, 1.5, 0.01);
  assert.deepEqual(under.burnt(), {});
});

test('leituras em CA: valores rotulados como instantâneos e potência média com sinal', () => {
  const circuit = (V) =>
    bench(
      [
        ['s', 'V', V],
        ['r', 'elx-resistor', { R: 100, potencia: '5' }],
        ['c', 'elx-capacitor-ceramico', { C: 1000, tensao: '500' }],
      ],
      [
        ['s.p', 'r.a'],
        ['r.b', 's.n'],
        ['s.p', 'c.a'],
        ['c.b', 's.n'],
      ],
    ).run(0.1, 0.001);
  const ac = circuit({ wave: 'sine', amp: 10, freq: 100, V: 0 });
  const rows = ac.rows('r');
  assert.ok('Tensão (instantânea)' in rows && 'Corrente (instantânea)' in rows, Object.keys(rows).join());
  assert.ok(!('Potência' in rows));
  assert.equal(rows['Potência média'], '500 mW');
  near(ac.stateOf('c').pm.c, 0, 0.02, 'capacitor não dissipa em média');
  const dc = circuit({ V: 10 }).rows('r');
  assert.equal(dc['Potência'], '1 W');
  assert.ok('Tensão' in dc);
});

test('menores: algarismos do CD4511, seis portas do 7404, BTA06 de três quadrantes e corrente do BS250P', () => {
  assert.equal(defs['elx-display7'].segments(6), '0011111');
  assert.equal(defs['elx-display7'].segments(9), '1110011');
  const sim = bench([['s', 'V', { V: 5 }], ['u', 'elx-7404', {}]], [['s.p', 'u.p14'], ['s.n', 'u.p7']]).run(0.02); // prettier-ignore
  assert.ok('Porta 6' in sim.rows('u'));
  assert.match(defs['elx-triac'].model, /BTA06-600CW/);
  const rd = defs['elx-mosfet-p'].circuit({ modelo: 'bs250' }).elements.find((e) => e.id === 'rd');
  assert.equal(rd.imax, 0.23);
});

test('PWM sem carga não consome corrente do VCC', () => {
  const c = build([
    ['v', 'V', 'vcc 0', { V: 5 }],
    ['m', 'MCU', '0 vcc out', { pins: ['out'], run: (io) => (io.pwm('out', 0.5), 0.01) }],
  ]);
  run(c, 0.1, 0.01);
  near(c.v('out'), 2.5, 0.001);
  near(c.current('v'), 0, 1e-6);
});
