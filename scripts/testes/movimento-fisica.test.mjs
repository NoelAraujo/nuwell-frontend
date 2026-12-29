// MEMÓRIA: não remover este import. Use npm test -- scripts/movimento-fisica.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { anguloRampa, marcasRedondas, RAMPA, simular } from '../../src/lib/blocos/movimento/fisica.ts';
import {
  CENAS_MOVIMENTO,
  CORPOS_MOVIMENTO,
  ajustesAoTrocarCena,
  compilarMovimento3d,
  completarDadosMovimento,
  tirarPadroesMovimento,
} from '../../src/lib/blocos/movimento/modelo.ts';
import { NOMES_DOS_CORPOS } from '../../src/lib/cenas3d/catalog/corpos.js';

const cena = (cena, extra = {}) => completarDadosMovimento({ cena, ...extra });
const perto = (a, b, erro, msg) => assert.ok(Math.abs(a - b) <= erro, `${msg}: ${a} ≠ ${b}`);

test('em toda cena, v é a derivada da posição e a é a derivada de v', () => {
  const h = 1e-4;
  for (const nome of CENAS_MOVIMENTO) {
    const sim = simular(cena(nome));
    for (const f of [0.13, 0.37, 0.61, 0.88]) {
      const t = sim.T * f;
      const [a, m, b] = [sim.em(t - h), sim.em(t), sim.em(t + h)];
      perto((b.x - a.x) / (2 * h), m.vx, 0.03, `${nome} vx`);
      perto((b.y - a.y) / (2 * h), m.vy, 0.03, `${nome} vy`);
      perto((b.vx - a.vx) / (2 * h), m.ax, 0.08, `${nome} ax`);
      perto((b.vy - a.vy) / (2 * h), m.ay, 0.08, `${nome} ay`);
    }
  }
});

test('lançamento: alcance, altura e tempo de voo das fórmulas, sensíveis a v0 e g', () => {
  for (const [v0, angulo, gravidade] of [
    [18, 42, 9.8],
    [30, 60, 1.6],
  ]) {
    const sim = simular(cena('obliquo', { v0, angulo, gravidade }));
    const q = (angulo * Math.PI) / 180;
    perto(sim.em(sim.T).x, (v0 ** 2 * Math.sin(2 * q)) / gravidade, 1e-6, 'alcance');
    perto(sim.em(sim.T / 2).y, (v0 * Math.sin(q)) ** 2 / (2 * gravidade), 1e-6, 'altura');
    perto(sim.em(sim.T).y, 0, 1e-6, 'volta ao chão');
  }
});

test('pêndulo: período exato, energia conservada e ciclo que emenda', () => {
  const d = cena('pendulo', { angulo: 60, raio: 100 });
  const sim = simular(d);
  // Para 60°, o período é 7,318% maior que 2π√(L/g).
  perto(sim.T / (2 * Math.PI * Math.sqrt(1 / 9.8)), 1.07318, 1e-4, 'período');
  const energia = (t) => ((e) => (e.vx ** 2 + e.vy ** 2) / 2 + 9.8 * e.y)(sim.em(t));
  for (const f of [0.1, 0.25, 0.5, 0.9]) perto(energia(sim.T * f), energia(0), 1e-3, 'energia');
  perto(sim.em(sim.T).x, sim.em(0).x, 1e-4, 'emenda');
});

test('rampa: chega à base com v² = 2·g·h; freada passa da parada e inverte', () => {
  const d = cena('plano-inclinado');
  const fim = simular(d).em(simular(d).T);
  perto(fim.vx ** 2 + fim.vy ** 2, 2 * 9.8 * RAMPA * Math.sin(anguloRampa(d)), 1e-6, 'energia');
  perto(fim.y, 0, 1e-9, 'base');
  const freada = simular(cena('mruv', { v0: 12, aceleracao: -4 }));
  assert.ok(freada.em(freada.T).vx < 0);
});

test('valores extremos nunca geram posição inválida', () => {
  for (const nome of CENAS_MOVIMENTO)
    for (const extremo of [
      { v0: 0, aceleracao: 0, angulo: 5, raio: 60 },
      { v0: 100, aceleracao: -40, angulo: 85, raio: 200 },
    ]) {
      const sim = simular(cena(nome, extremo));
      assert.ok(sim.T > 0 && Number.isFinite(sim.T), nome);
      for (const v of Object.values(sim.em(sim.T))) assert.ok(Number.isFinite(v), nome);
    }
});

test('cada cena tem padrões próprios e o arquivo guarda só o que difere deles', () => {
  for (const nome of CENAS_MOVIMENTO) {
    const d = cena(nome);
    assert.deepEqual(tirarPadroesMovimento(d), { cena: nome });
    assert.deepEqual(completarDadosMovimento(tirarPadroesMovimento({ ...d, v0: 7.5 })), { ...d, v0: 7.5 });
  }
  assert.equal(ajustesAoTrocarCena('circular').v0, 3);
});

test('marcas do eixo são redondas e cobrem o intervalo', () => {
  assert.deepEqual(marcasRedondas(0, 30, 6), [0, 5, 10, 15, 20, 25, 30]);
  assert.deepEqual(marcasRedondas(-4, 9, 3), [0, 5]);
});

test('todo objeto do 2D tem um modelo no 3D', () => {
  const modelos = new Set(NOMES_DOS_CORPOS.map(([id]) => id));
  for (const corpo of CORPOS_MOVIMENTO) {
    const { params } = compilarMovimento3d({ cena: 'mru', corpo }).montagem.pecas[0];
    assert.ok(modelos.has(params.corpo), `${corpo} → ${params.corpo}`);
  }
});
