// MEMÓRIA: não remover este import. Use npm test -- scripts/flowEngine.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';

import { PRESETS } from '../../src/lib/slides/engine/presets/index.ts';
import { cueOf } from '../../src/lib/slides/engine/config.ts';
import { coverCycle, staggerByCue } from '../../src/lib/slides/engine/motion.ts';
import { PROFILES, release } from '../../src/lib/slides/engine/particles.ts';

function timeline() {
  const calls = [];
  return {
    calls,
    set(target, vars, at) {
      calls.push({ method: 'set', target, vars, at });
      return this;
    },
    to(target, vars, at) {
      calls.push({ method: 'to', target, vars, at });
      return this;
    },
    fromTo(target, fromVars, vars, at) {
      calls.push({ method: 'fromTo', target, fromVars, vars, at });
      return this;
    },
  };
}

function piece(role) {
  return {
    dataset: { role },
    querySelectorAll: () => [],
  };
}

function scene(...pieces) {
  return { querySelectorAll: (selector) => (selector === '.piece' ? pieces : []) };
}

function makeContext(from = scene(piece('title'), piece('hero')), to = scene(piece('title'), piece('action'))) {
  return {
    from,
    to,
    sign: 1,
    travelX: 300,
    travelY: 500,
    fromPose: { x: 0, y: 0, scale: 1, rotationZ: 0 },
    toPose: { x: 0, y: 0, scale: 1.04, rotationZ: 0 },
    timing: { beat: 0.05, travel: 0.4, ease: 'power2.inOut' },
    cueOf,
    maxCueOf: (items) => Math.max(0, ...items.map((item) => cueOf(item.dataset.role).i)),
    piecesOf: (target) => (target ? target.querySelectorAll('.piece') : []),
    camera: {},
    background: {},
    transitionLayer: {},
    cover: {},
    particles: [],
    viewportWidth: 800,
    viewportHeight: 600,
    resetPiece: {},
  };
}

test('registry exposes all built-in presets with runnable modules', () => {
  assert.deepEqual(Object.keys(PRESETS).sort(), [
    'burn',
    'editorial',
    'fade',
    'morph',
    'none',
    'parallax',
    'proof-scroll',
    'slide-x',
    'slide-y',
  ]);
  for (const preset of Object.values(PRESETS)) assert.equal(typeof preset.run, 'function');
});

test('cover choreography returns the covered frame and handles instant modes', () => {
  const cover = {};
  const tl = timeline();
  assert.equal(coverCycle(tl, { cover }, { mode: 'curtain', close: 0.3, open: 0.4, hold: 0.1, at: 2 }), 2.4);
  assert.equal(tl.calls.length, 4);
  assert.equal(tl.calls[0].method, 'set');
  assert.equal(coverCycle(timeline(), { cover }, { mode: 'flash', hold: 0.2, at: 1 }), 1.2);
  assert.equal(coverCycle(timeline(), {}, { at: 3 }), 3);
});

test('stagger choreography follows reading cues and returns the pieces', () => {
  const items = [piece('badge'), piece('title'), piece('hero')];
  const ctx = makeContext(scene(...items));
  const tl = timeline();
  const result = staggerByCue(tl, ctx, ctx.from, { from: { opacity: 0 }, vars: { opacity: 1 }, at: 1, beat: 0.1 });
  assert.deepEqual(result, items);
  assert.deepEqual(
    tl.calls.map(({ at }) => at),
    [1, 1.1, 1.3],
  );
  assert.ok(tl.calls.every(({ method }) => method === 'fromTo'));
});

test('non-burn presets produce their expected timeline choreography without a DOM', () => {
  const expectations = new Map([
    ['none', 'set'],
    ['fade', 'fromTo'],
    ['editorial', 'fromTo'],
    ['morph', 'fromTo'],
    ['parallax', 'fromTo'],
    ['proof-scroll', 'fromTo'],
  ]);
  for (const [id, method] of expectations) {
    const tl = timeline();
    PRESETS[id].run(tl, makeContext());
    assert.ok(tl.calls.length > 0, `${id} should add timeline steps`);
    assert.ok(
      tl.calls.some((call) => call.method === method),
      `${id} should use ${method}`,
    );
  }
});

test('particle profiles are deterministic and release normalized steps to pixel coordinates', () => {
  for (const profile of Object.values(PROFILES)) {
    const first = profile.path(() => 0.37, 2, 8);
    const second = profile.path(() => 0.37, 2, 8);
    assert.deepEqual(first, second);
    assert.equal(first.steps.at(-1).opacity, 0);
  }

  const tl = timeline();
  release(tl, { particles: [{}, {}], viewportWidth: 200, viewportHeight: 100 }, 'ember');
  assert.equal(tl.calls.length, 6);
  assert.equal(tl.calls[0].method, 'set');
  assert.equal(tl.calls[1].vars.keyframes.length, 3);
  assert.equal(tl.calls[2].vars.autoAlpha, 0);
  let seed = 1001;
  seed = (seed * 1103515245 + 12345) & 0x7fffffff;
  const randomX = seed / 0x7fffffff;
  assert.equal(tl.calls[0].vars.x, (0.08 + randomX * 0.84 - 0.5) * 200);
});
