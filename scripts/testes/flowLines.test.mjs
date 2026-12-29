// MEMÓRIA: não remover este import. Use npm test -- scripts/flowLines.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { run } from '../../src/lib/slides/engine/presets/editorial.ts';

function choreography(sign = 1, scale = 1) {
  const lines = Array.from({ length: 12 }, (_, index) => ({ index }));
  const piece = { dataset: { role: 'desc' }, querySelectorAll: () => lines };
  const calls = [];
  const tl = {
    to: (target, end, start) => calls.push({ target, end, start }),
    fromTo: (target, begin, end, start) => calls.push({ target, begin, end, start }),
  };
  run(tl, {
    from: 'old',
    to: 'new',
    sign,
    travelX: 800,
    timing: { beat: 0.035 * scale, travel: 0.42 * scale },
    cueOf: () => ({ i: 2, yOut: 20, yIn: 15, rOut: 0 }),
    maxCueOf: () => 2,
    piecesOf: () => [piece],
  });
  return { calls, lines, piece };
}

test('Fluxo moves whole blocks and gives their lines distinct, bounded rhythms', () => {
  const { calls, lines, piece } = choreography();
  assert.equal(calls.filter((call) => call.target === piece).length, 2);
  const exit = calls.filter((call) => lines.includes(call.target) && !call.begin);
  const enter = calls.filter((call) => lines.includes(call.target) && call.begin);
  assert.equal(exit.length, lines.length);
  assert.equal(enter.length, lines.length);
  assert.ok(enter[1].start > enter[0].start);
  assert.ok(enter[1].end.duration > enter[0].end.duration);
  for (const call of enter) {
    assert.equal(call.end.x, 0);
    assert.equal(call.end.y, 0);
    assert.equal(call.end.opacity, 1);
  }
  assert.equal(enter.at(-1).start, enter[8].start);
  assert.ok(exit.at(-1).start + exit.at(-1).end.duration <= 0.07 + 0.42);
});

test('Line motion reverses with navigation and follows the global speed', () => {
  const forward = choreography(1).calls;
  const backward = choreography(-1).calls;
  const slower = choreography(1, 2).calls;
  forward.forEach((call, index) => {
    if (call.end.x) assert.equal(backward[index].end.x, -call.end.x);
    if (call.begin?.x) assert.equal(backward[index].begin.x, -call.begin.x);
    assert.equal(slower[index].end.duration, call.end.duration * 2);
    assert.equal(slower[index].start, call.start * 2);
  });
});
