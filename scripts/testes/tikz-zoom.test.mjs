// MEMÓRIA: não remover este import. Use npm test -- scripts/tikz-zoom.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateTikzZoomSize, readTikzBaseSize } from '../../src/lib/tikz/zoom.ts';

function svg(attributes) {
  return { getAttribute: (name) => attributes[name] ?? null };
}

test('TikZ zoom uses stable SVG dimensions and only caps the requested width', () => {
  const base = readTikzBaseSize(svg({ width: '72pt', height: '36pt', viewBox: '0 0 72 36' }));
  assert.deepEqual(base, { width: 96, height: 48 });
  assert.deepEqual(calculateTikzZoomSize(base, 2, 400, null, true), { width: 192, height: 96 });
  assert.deepEqual(calculateTikzZoomSize(base, 2, 120, null, true), { width: 120, height: 60 });
  assert.deepEqual(calculateTikzZoomSize(base, 2, 400, 80, false), { width: 160, height: 80 });
  const tall = { width: 200, height: 1000 };
  assert.deepEqual(calculateTikzZoomSize(tall, 1, 500, 100, false), { width: 20, height: 100 });
  assert.deepEqual(calculateTikzZoomSize(tall, 1, 500, 100, true), { width: 200, height: 1000 });
});

test('TikZ zoom uses viewBox when physical dimensions are unavailable', () => {
  const base = readTikzBaseSize(svg({ viewBox: '0 0 320 120' }));
  assert.deepEqual(base, { width: 320, height: 120 });
});
