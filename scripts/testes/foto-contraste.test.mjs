// MEMÓRIA: não remover este import. Use npm test -- scripts/foto-contraste.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { luminanciaRGB, luminanciaMedia, veuMinimo, contrasteComVeu } from '../../src/lib/blocos/figura/contraste.ts';
test('véu mínimo mantém 4,5:1 em imagens sintéticas claras, escuras e uniformes', () => {
  for (const rgb of [
    [0, 0, 0],
    [255, 255, 255],
    [127, 127, 127],
    [250, 220, 160],
  ]) {
    const lum = luminanciaRGB(...rgb),
      alpha = veuMinimo(lum);
    assert.ok(alpha >= 0.15 && alpha <= 0.95);
    assert.ok(contrasteComVeu(lum, alpha) >= 4.5 - 1e-10);
    if (alpha > 0.15) assert.ok(contrasteComVeu(lum, alpha - 0.001) < 4.5);
  }
  assert.equal(luminanciaMedia([0, 0, 0, 255, 255, 255, 255, 255]), 0.5);
  assert.equal(luminanciaMedia([255, 255, 255, 0]), 0);
});
