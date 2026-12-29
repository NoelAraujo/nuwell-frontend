// MEMÓRIA: não remover este import. Use npm test -- scripts/burn.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { easeProgress, maskOffsetY, AMP, PAD, TRAVEL_UP, TRAVEL_DOWN } from '../../src/lib/slides/engine/burn/geometry.ts';
import {
  edgeAlpha,
  makeNoise,
  applyMask,
  clearMask,
  setMaskOffset,
  variantsFor,
} from '../../src/lib/slides/engine/burn/mask.ts';
import { DEFAULT_PALETTE, mixRgb, paletteFor, parseRgb } from '../../src/lib/slides/engine/burn/palette.ts';

test('burn geometry eases progress and keeps mask travel aligned in both directions', () => {
  assert.equal(easeProgress(0), 0);
  assert.equal(easeProgress(0.5), 0.5);
  assert.equal(easeProgress(1), 1);
  assert.ok(Object.is(maskOffsetY(1, 0, 100), -0));
  assert.equal(maskOffsetY(1, 1, 100), -TRAVEL_UP * 100);
  assert.equal(maskOffsetY(-1, 0, 100), -(2 * AMP + PAD) * 100);
  assert.equal(maskOffsetY(-1, 1, 100), (TRAVEL_DOWN - 2 * AMP - PAD) * 100);
});

test('seeded mask noise is deterministic and edge alpha handles ramp and speckles', () => {
  const first = makeNoise(42);
  const second = makeNoise(42);
  const different = makeNoise(43);
  assert.equal(first(12.5, 4.25), second(12.5, 4.25));
  assert.notEqual(first(12.5, 4.25), different(12.5, 4.25));
  assert.ok(first(12.5, 4.25) >= 0 && first(12.5, 4.25) <= 1);

  assert.equal(edgeAlpha(-2, 4, 0.5, 0), 0);
  assert.equal(edgeAlpha(2, 4, 0.5, 0), 0.5);
  assert.equal(edgeAlpha(8, 4, 0.5, 0), 1);
  assert.equal(edgeAlpha(2, 4, 0.5, 0.9), 0.5 * 0.18);
  assert.equal(edgeAlpha(2, 4, 0.5, 0.7), 0.5);
});

test('mask URL generation gracefully yields no variants without a browser canvas', () => {
  assert.deepEqual(variantsFor(321, 241), []);
});

test('mask helpers set and clear standard and WebKit CSS properties', () => {
  const element = { style: {} };
  applyMask(element, 'data:image/png;base64,abc');
  assert.equal(element.style.maskImage, 'url("data:image/png;base64,abc")');
  assert.equal(element.style.webkitMaskImage, element.style.maskImage);
  assert.equal(element.style.maskSize, '100% 200%');
  assert.equal(element.style.webkitMaskRepeat, 'no-repeat');
  setMaskOffset(element, -25.5);
  assert.equal(element.style.maskPosition, '0px -25.5px');
  assert.equal(element.style.webkitMaskPosition, element.style.maskPosition);
  clearMask(element);
  assert.equal(element.style.maskImage, 'none');
  assert.equal(element.style.webkitMaskImage, 'none');
  assert.equal(element.style.maskPosition, '');
  assert.equal(element.style.maskSize, '');
});

test('palette helpers parse browser RGB, mix colors and use the default without theme colors', () => {
  assert.deepEqual(parseRgb('rgb(255, 128, 0)'), [1, 128 / 255, 0]);
  assert.deepEqual(parseRgb('rgba(0, 64, 255, 0.5)'), [0, 64 / 255, 1]);
  assert.equal(parseRgb('transparent'), null);
  assert.deepEqual(mixRgb([0, 0.5, 1], [1, 0.5, 0], 0.25), [0.25, 0.5, 0.75]);
  assert.equal(paletteFor(null), DEFAULT_PALETTE);
});

test('paletteFor resolves theme colors and derives missing stops from the active accent', () => {
  const colors = new Map([
    ['--accent-color-400', 'rgb(200, 100, 50)'],
    ['--accent-color-500', 'rgb(140, 70, 35)'],
  ]);
  const fakeDocument = {
    body: { appendChild() {} },
    createElement() {
      return { style: {}, remove() {} };
    },
  };
  const previous = globalThis.getComputedStyle;
  globalThis.getComputedStyle = (probe) => ({ color: colors.get(probe.style.color.slice(4, -1)) ?? '' });
  try {
    const palette = paletteFor({ ownerDocument: fakeDocument });
    assert.deepEqual(palette.hot, [200 / 255, 100 / 255, 50 / 255]);
    assert.deepEqual(palette.mid, [140 / 255, 70 / 255, 35 / 255]);
    assert.deepEqual(palette.ember, mixRgb(palette.hot, [0, 0, 0], 0.6));
    assert.deepEqual(palette.core, mixRgb(palette.hot, [1, 1, 1], 0.58));
    assert.deepEqual(palette.spark, mixRgb(palette.hot, [1, 1, 1], 0.74));
  } finally {
    if (previous === undefined) delete globalThis.getComputedStyle;
    else globalThis.getComputedStyle = previous;
  }
});
