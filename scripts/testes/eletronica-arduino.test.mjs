// MEMÓRIA: não remover este import. Execute via npm test -- scripts/eletronica-arduino.test.mjs.
// systemd-run limita a árvore inteira; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import kit from '../../src/lib/cenas3d/catalog/eletronica/arduino.js';
import { createCircuit } from '../../src/lib/cenas3d/circuits/solver.js';
import { buildPiece, createSim } from '../../src/lib/cenas3d/circuits/sim.js';

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg ?? ''} ${a} ≠ ${b}`);
const defs = Object.fromEntries(kit.groups.flatMap((g) => g.parts).map((p) => [p.id, p]));
const padrao = (id, extra) => ({ ...Object.fromEntries(defs[id].params.map((p) => [p.key, p.value])), ...extra });
const IDENTIDADE = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

/**
 * Monta o circuito ligando por nome, sem depender de posições: cada peça fica longe das outras e os jumpers são
 * resistores de 0,01 Ω entre os terminais ('peça.terminal').
 */
function montar(pecas, ligacoes) {
  const pieces = pecas.map(([id, tipo, params], n) => {
    const m = [...IDENTIDADE];
    m[12] = n * 5000;
    if (typeof tipo !== 'string') return { id, ...tipo(m) };
    return buildPiece(id, defs[tipo], padrao(tipo, params), {}, m);
  });
  const onde = (nome) => {
    const [id, terminal] = nome.split('.');
    const at = pieces.find((p) => p.id === id).terminals[terminal];
    assert.ok(at, `terminal ${nome}`);
    return at;
  };
  ligacoes.forEach(([a, b], n) =>
    pieces.push({
      id: 'fio' + n,
      terminals: { a: onde(a), b: onde(b) },
      elements: [{ id: 'r', type: 'R', nodes: ['a', 'b'], R: 0.01 }],
    }),
  );
  const sim = createSim();
  sim.load(pieces);
  assert.equal(sim.error, null);
  return sim;
}
/** Componente de dois terminais solto (resistor, LED, chave). */
const dois = (y, element) => (m) => ({
  terminals: { a: [m[12], y, 4], b: [m[12] + 100, y, 4] },
  elements: [{ ...element, id: 'e', nodes: ['a', 'b'] }],
});
const LED = { type: 'D', Is: 1e-18, n: 2 };
const avancar = (sim, segundos, passo = 0.016) => {
  for (let t = 0; t < segundos - 1e-9; t += passo) sim.advance(Math.min(passo, segundos - t));
  assert.ok(sim.converged, 'convergiu');
};
const v = (sim, id, a, b = 'gnd') => sim.stateOf(id).v[a] - sim.stateOf(id).v[b];
const i = (sim, id, e = 'e') => sim.stateOf(id).i[e];
const comLed = (programa, pino, extra, pecas = [], ligacoes = []) =>
  montar(
    [
      ['uno', 'elx-arduino', { programa, ...extra }],
      ['r', dois(10, { type: 'R', R: 220 })],
      ['led', dois(20, LED)],
      ...pecas,
    ],
    [[`uno.${pino}`, 'r.a'], ['r.b', 'led.a'], ['led.b', 'uno.gnd'], ...ligacoes],
  );

test('elemento MCU: saída, entrada com pull-up e espera', () => {
  const lidos = [];
  const c = createCircuit({
    count: 4,
    elements: [
      { key: 'v', type: 'V', nodes: [1, 0], V: 5 },
      {
        key: 'm',
        type: 'MCU',
        nodes: [0, 1, 2, 3],
        pins: ['out', 'in'],
        run(io) {
          io.write('out', io.t >= 0.1);
          io.input('in', true);
          lidos.push(io.read('in'));
          return 0.1 - (io.t % 0.1) || 0.1;
        },
      },
      { key: 'r', type: 'R', nodes: [2, 0], R: 975 },
    ],
  });
  c.step(0.05);
  near(c.voltage(2), 0, 1e-6);
  c.step(0.1);
  near(c.voltage(2), 4.875, 1e-3);
  near(c.current('m'), 0.005, 1e-5);
  near(lidos.at(-1), 5, 1e-3);
});

test('piscar: LED no D13 acende e apaga no intervalo, e queima sem resistor', () => {
  const sim = comLed('piscar', 'd13', { intervalo: 200 });
  avancar(sim, 0.1);
  near(i(sim, 'led'), 0.0128, 0.002);
  avancar(sim, 0.2);
  near(i(sim, 'led'), 0, 1e-6);
  avancar(sim, 0.2);
  assert.ok(i(sim, 'led') > 0.01);
  const direto = montar(
    [
      ['uno', 'elx-arduino'],
      ['led', dois(20, { ...LED, imax: 0.03 })],
    ],
    [
      ['uno.d13', 'led.a'],
      ['led.b', 'uno.gnd'],
    ],
  );
  avancar(direto, 0.3);
  assert.ok(direto.stateOf('uno').i.mcu > 0.04);
});

test('sem USB fica desligado; com 9 V no VIN funciona', () => {
  const solto = comLed('piscar', 'd13', { usb: false });
  avancar(solto, 0.1);
  near(i(solto, 'led'), 0, 1e-6);
  const sim = comLed(
    'piscar',
    'd13',
    { usb: false },
    [['bat', 'elx-clipe-9v']],
    [
      ['bat.mais', 'uno.vin'],
      ['bat.menos', 'uno.gnd2'],
    ],
  );
  avancar(sim, 0.1);
  near(v(sim, 'uno', '5v'), 5, 0.05);
  near(v(sim, 'uno', '3v3'), 3.3, 0.05);
  assert.ok(i(sim, 'led') > 0.01);
});

test('semáforo: uma cor por vez no módulo', () => {
  const sim = montar(
    [
      ['uno', 'elx-arduino', { programa: 'semaforo', sinal: 1 }],
      ['s', 'elx-led-semaforo'],
    ],
    [
      ['uno.d12', 's.r'],
      ['uno.d11', 's.y'],
      ['uno.d10', 's.g'],
      ['uno.gnd', 's.gnd'],
    ],
  );
  const acesas = () => ['r', 'y', 'g'].filter((c) => i(sim, 's', c) > 0.005).join('');
  avancar(sim, 0.5);
  assert.equal(acesas(), 'g');
  avancar(sim, 1);
  assert.equal(acesas(), 'y');
  avancar(sim, 1);
  assert.equal(acesas(), 'r');
});

test('botão: LED acompanha a chave entre D2 e GND', () => {
  for (const closed of [false, true]) {
    const sim = comLed(
      'botao',
      'd13',
      {},
      [['b', dois(40, { type: 'SW', closed })]],
      [
        ['uno.d2', 'b.a'],
        ['b.b', 'uno.gnd2'],
      ],
    );
    avancar(sim, 0.1);
    assert.equal(i(sim, 'led') > 0.01, closed);
  }
});

test('PWM: corrente média do LED e tensão média sem carga acompanham o potenciômetro', () => {
  const rodar = (pos) => {
    const sim = comLed(
      'potenciometro',
      'd9',
      {},
      [
        ['cima', dois(40, { type: 'R', R: 10000 * (1 - pos) + 1 })],
        ['baixo', dois(50, { type: 'R', R: 10000 * pos + 1 })],
      ],
      [
        ['uno.5v', 'cima.a'],
        ['cima.b', 'uno.a0'],
        ['uno.a0', 'baixo.a'],
        ['baixo.b', 'uno.gnd2'],
      ],
    );
    avancar(sim, 0.1);
    return i(sim, 'led');
  };
  const cheio = rodar(1);
  near(cheio, 0.0128, 0.002);
  near(rodar(0.25) / cheio, 0.25, 0.02);
  near(rodar(0), 0, 1e-6);
  const aberto = montar(
    [
      ['uno', 'elx-arduino', { programa: 'servo' }],
      ['s', 'elx-sg90'],
    ],
    [
      ['uno.5v', 's.vcc'],
      ['uno.gnd', 's.gnd'],
      ['uno.d9', 's.sinal'],
    ],
  );
  avancar(aberto, 0.1);
  near(defs['elx-sg90'].readings({}, aberto.stateOf('s'))[0][1].replace('°', ''), 0, 1);
  avancar(aberto, 3);
  near(parseFloat(defs['elx-sg90'].readings({}, aberto.stateOf('s'))[0][1]), 180, 3);
});

test('luz noturna: acende só no escuro', () => {
  for (const [ldr, aceso] of [
    [2000, false],
    [100000, true],
  ]) {
    const sim = comLed(
      'luz',
      'd13',
      {},
      [
        ['ldr', dois(40, { type: 'R', R: ldr })],
        ['r10k', dois(50, { type: 'R', R: 10000 })],
      ],
      [
        ['uno.5v', 'ldr.a'],
        ['ldr.b', 'uno.a0'],
        ['uno.a0', 'r10k.a'],
        ['r10k.b', 'uno.gnd2'],
      ],
    );
    avancar(sim, 0.2);
    assert.equal(i(sim, 'led') > 0.01, aceso);
  }
});

test('sensores: distância, temperatura e presença no monitor', () => {
  const lido = (sim, params) => defs['elx-arduino'].readings(padrao('elx-arduino', params), sim.stateOf('uno'))[1][1];
  const base = (programa) => ['uno', 'elx-arduino', { programa }];
  const hc = montar(
    [base('distancia'), ['s', 'elx-hcsr04', { distancia: 137 }]],
    [
      ['uno.5v', 's.vcc'],
      ['uno.gnd', 's.gnd'],
      ['uno.d7', 's.trig'],
      ['uno.d6', 's.echo'],
    ],
  );
  avancar(hc, 0.3);
  near(parseFloat(lido(hc, { programa: 'distancia' }).replace(',', '.')), 137, 1);
  const semTrig = montar(
    [base('distancia'), ['s', 'elx-hcsr04']],
    [
      ['uno.5v', 's.vcc'],
      ['uno.gnd', 's.gnd'],
      ['uno.d6', 's.echo'],
    ],
  );
  avancar(semTrig, 0.3);
  assert.match(lido(semTrig, { programa: 'distancia' }), /sem eco/);
  const lm = montar(
    [base('temperatura'), ['s', 'elx-lm35', { temperatura: 42 }]],
    [
      ['uno.5v', 's.vs'],
      ['uno.gnd', 's.gnd'],
      ['uno.a0', 's.out'],
    ],
  );
  avancar(lm, 0.3);
  near(parseFloat(lido(lm, { programa: 'temperatura' }).replace(',', '.')), 42, 0.6);
  assert.equal(lm.stateOf('uno').v.d13 > 4, true);
  const pir = montar(
    [base('presenca'), ['s', 'elx-pir', { movimento: true }]],
    [
      ['uno.5v', 's.vcc'],
      ['uno.gnd', 's.gnd'],
      ['uno.d2', 's.out'],
    ],
  );
  avancar(pir, 0.3);
  assert.equal(lido(pir, { programa: 'presenca' }), 'movimento!');
});

test('melodia: D8 em 50 % durante a nota', () => {
  const sim = montar(
    [
      ['uno', 'elx-arduino', { programa: 'melodia' }],
      ['bz', dois(10, { type: 'R', R: 1000 })],
    ],
    [
      ['uno.d8', 'bz.a'],
      ['bz.b', 'uno.gnd'],
    ],
  );
  avancar(sim, 0.1);
  near(i(sim, 'bz'), 5 / 1025 / 2, 1e-4);
  avancar(sim, 0.18);
  near(i(sim, 'bz'), 0, 1e-6);
});

test('fonte MB102: 5 V e 3,3 V com negativo comum; dc() roda o programa', () => {
  const sim = montar(
    [
      ['f', 'elx-fonte-mb102', { baixo: '3.3' }],
      ['r', dois(10, { type: 'R', R: 1000 })],
    ],
    [
      ['f.mais2', 'r.a'],
      ['f.menos1', 'r.b'],
    ],
  );
  avancar(sim, 0.05);
  near(i(sim, 'r'), 0.0033, 1e-5);
  const parado = comLed('piscar', 'd13', {});
  parado.dc();
  near(i(parado, 'led'), 0.0128, 0.002);
});

test('toda peça monta circuito e leituras sem estado', () => {
  for (const def of Object.values(defs)) {
    const valores = padrao(def.id);
    assert.ok(def.circuit(valores).elements.length, def.id);
    assert.ok(def.readings(valores, undefined).length <= 5, def.id);
    for (const [x, y] of Object.values(def.circuit(valores).terminals))
      assert.ok(Number.isInteger(x / 6.25) && Number.isInteger(y / 6.25), `${def.id} ${x} ${y}`);
  }
});

test('servo: 544 a 2400 µs, como a biblioteca Servo do Arduino', () => {
  const braco = (us) => {
    const s = { v: { sinal: (us / 20000) * 5, vcc: 5, gnd: 0 }, linked: true };
    return defs['elx-sg90'].readings({}, s)[0][1];
  };
  near(parseFloat(braco(544)), 0, 1);
  near(parseFloat(braco(1472)), 90, 1);
  near(parseFloat(braco(2400)), 180, 1);
  const sim = montar(
    [
      ['uno', 'elx-arduino', { programa: 'servo' }],
      ['s', 'elx-sg90'],
    ],
    [
      ['uno.5v', 's.vcc'],
      ['uno.gnd', 's.gnd'],
      ['uno.d9', 's.sinal'],
    ],
  );
  avancar(sim, 3.1);
  near(sim.stateOf('s').v.sinal, (2400 / 20000) * 5, 0.01, 'pulso máximo');
});
