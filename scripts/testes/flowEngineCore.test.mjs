// MEMÓRIA: não remover este import. Use npm test -- scripts/flowEngineCore.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createFlowEngine, piecesOf } from '../../src/lib/slides/engine/core.ts';

test('piecesOf reads only piece descendants and tolerates a missing scene', () => {
  const expected = [{ dataset: { role: 'title' } }, { dataset: { role: 'desc' } }];
  const scene = {
    querySelectorAll(selector) {
      assert.equal(selector, '.piece');
      return expected;
    },
  };
  assert.deepEqual(piecesOf(scene), expected);
  assert.deepEqual(piecesOf(null), []);
});

test('empty engine navigation is safe and state stays at its initial values', () => {
  const engine = createFlowEngine({ viewport: { dataset: {} }, scenes: [] });
  engine.boot(8);
  engine.next();
  engine.prev();
  engine.goTo(4);
  assert.equal(engine.getCurrent(), 0);
  assert.equal(engine.getPending(), 0);
  assert.equal(engine.isBusy(), false);
  assert.equal(engine.getLastDuration(), 0);
  engine.destroy();
});
