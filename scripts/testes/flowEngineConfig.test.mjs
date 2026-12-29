// MEMÓRIA: não remover este import. Use npm test -- scripts/flowEngineConfig.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CHOREO,
  DEFAULT_TIMING,
  POSE_NEUTRAL,
  POSES,
  RESET_PIECE,
  STACK_DELAY_SCALE,
  STACK_Z,
  cueOf,
  maxCueOf,
} from '../../src/lib/slides/engine/config.ts';

test('flow config exposes stable timing, choreography and neutral state', () => {
  assert.deepEqual(DEFAULT_TIMING, { beat: 0.07, travel: 0.85, ease: 'power2.inOut' });
  assert.deepEqual(cueOf('title'), { i: 1, yIn: 20, yOut: -25, rOut: -1 });
  assert.deepEqual(cueOf('unknown-role'), { i: 1, yIn: 0, yOut: 0, rOut: 0 });
  assert.equal(POSES.parallax.length, 3);
  assert.equal(POSE_NEUTRAL.scale, 1);
  assert.equal(RESET_PIECE.opacity, 1);
  assert.equal(RESET_PIECE.filter, 'none');
  assert.equal(STACK_Z.title, 80);
  assert.equal(STACK_DELAY_SCALE, 0.0006);
  assert.ok(Object.hasOwn(CHOREO, 'action'));
});

test('maxCueOf returns the last choreography cue among the pieces', () => {
  const pieces = [{ dataset: { role: 'badge' } }, { dataset: { role: 'theorem' } }, { dataset: {} }];
  assert.equal(maxCueOf(pieces), 4);
  assert.equal(maxCueOf([]), 0);
});
