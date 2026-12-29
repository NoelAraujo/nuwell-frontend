// MEMÓRIA: não remover este import. Use npm test -- scripts/global-settings-timer.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createLocalTimerEngine } from '../../src/lib/presentation/localTimerEngine.ts';
import { segundosAteHorario } from '../../src/lib/presentation/slideDimensions.ts';
import { MAX_TIMER_SECONDS, normalizarPreferenciasEditor } from '../../src/lib/state/editorViewPreferences.ts';

test('duração é limitada a 0..2h e horário final valida intervalo e cruza a meia-noite', () => {
  const loaded = normalizarPreferenciasEditor(JSON.stringify({ version: 1, timerSeconds: 999999 }));
  assert.equal(MAX_TIMER_SECONDS, 7200);
  assert.equal(loaded.timerSeconds, MAX_TIMER_SECONDS);
  assert.equal(normalizarPreferenciasEditor(JSON.stringify({ version: 1, timerSeconds: -10 })).timerSeconds, 0);
  assert.equal(segundosAteHorario('25:00', new Date('2026-10-21T12:00:00')), 0);
  assert.equal(segundosAteHorario('09:00', new Date('2026-10-21T08:00:00')), 3600);
  assert.equal(segundosAteHorario('08:00', new Date('2026-10-21T08:00:00')), 86400);
  assert.equal(segundosAteHorario('00:15', new Date('2026-10-21T23:45:00')), 1800);
});

test('engine start, pause e retomada derivam o restante do relógio sem drift', () => {
  let now = 1000;
  const timer = createLocalTimerEngine({ totalSeconds: 10, now: () => now });
  try {
    assert.deepEqual(timer.getSnapshot(), { secondsLeft: 10, totalSeconds: 10, running: false, finished: false });
    timer.start();
    now += 2500;
    assert.equal(timer.getMillisecondsLeft(), 7500);
    timer.pause();
    assert.deepEqual(timer.getSnapshot(), { secondsLeft: 8, totalSeconds: 10, running: false, finished: false });
    now += 50_000;
    assert.equal(timer.getMillisecondsLeft(), 7500);
    timer.start();
    now += 7500;
    assert.deepEqual(timer.getSnapshot(), { secondsLeft: 0, totalSeconds: 10, running: false, finished: true });
  } finally {
    timer.dispose();
  }
});

test('reset/setSeconds rearmam; subscribe recebe snapshots e finish chama callback uma vez', () => {
  let now = 0;
  let finishes = 0;
  const timer = createLocalTimerEngine({ totalSeconds: 1, now: () => now, onFinish: () => finishes++ });
  const seen = [];
  const unsubscribe = timer.subscribe((value) => seen.push(value));
  try {
    timer.start();
    now = 1000;
    assert.equal(timer.getSnapshot().finished, true);
    assert.equal(finishes, 1);
    assert.equal(timer.getSnapshot().finished, true);
    assert.equal(finishes, 1);
    timer.reset();
    assert.deepEqual(timer.getSnapshot(), { secondsLeft: 1, totalSeconds: 1, running: false, finished: false });
    timer.setSeconds(3.9);
    assert.deepEqual(timer.getSnapshot(), { secondsLeft: 3, totalSeconds: 3, running: false, finished: false });
    assert.ok(seen.length >= 5);
  } finally {
    unsubscribe();
    timer.dispose();
  }
});

test('tempo zero não inicia e duração negativa/NaN é normalizada para zero', () => {
  for (const totalSeconds of [0, -5, Number.NaN]) {
    const timer = createLocalTimerEngine({ totalSeconds });
    try {
      timer.start();
      assert.deepEqual(timer.getSnapshot(), { secondsLeft: 0, totalSeconds: 0, running: false, finished: false });
    } finally {
      timer.dispose();
    }
  }
});
