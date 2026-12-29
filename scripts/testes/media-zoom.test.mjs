// MEMÓRIA: não remover este import. Use npm test -- scripts/media-zoom.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateMediaZoomSize,
  fitIntrinsicMediaSize,
  normalizeMediaZoom,
  readMediaBaseSize,
  scaleMediaSizeToSlide,
} from '../../src/lib/deck/mediaZoom.ts';

test('media zoom usa uma base original estável, aplica zoom e limita apenas a largura disponível', () => {
  assert.deepEqual(calculateMediaZoomSize(1200, 800, 1.5, 900), { width: 900, height: 600 });
  assert.deepEqual(calculateMediaZoomSize(1200, 800, 0.5, 900), { width: 600, height: 400 });
  assert.deepEqual(calculateMediaZoomSize(400, 200, 2, null), { width: 800, height: 400 });
  assert.deepEqual(calculateMediaZoomSize(400, 200, 2, 900, 300), { width: 600, height: 300 });
});

test('métricas declaradas têm precedência sobre pixels intrínsecos e retângulo é último recurso', () => {
  assert.deepEqual(readMediaBaseSize({ width: 341, height: 341, naturalWidth: 1204, naturalHeight: 804 }), {
    width: 341,
    height: 341,
  });
  assert.deepEqual(readMediaBaseSize({ naturalWidth: 1204, naturalHeight: 804, renderedWidth: 1, renderedHeight: 2 }), {
    width: 1204,
    height: 804,
  });
  assert.deepEqual(readMediaBaseSize({ renderedWidth: 12, renderedHeight: 8 }), { width: 12, height: 8 });
  assert.equal(readMediaBaseSize({ naturalWidth: 0, naturalHeight: 0 }), null);
});

test('base intrinsic small stays natural while oversized source is clamped before applying zoom', () => {
  assert.deepEqual(calculateMediaZoomSize(200, 800, 2, 832), { width: 400, height: 1600 });
  assert.deepEqual(calculateMediaZoomSize(832, 3328, 0.5, 832), { width: 416, height: 1664 });
});

test('normalização mantém zoom mínimo e fallback neutro para valores inválidos', () => {
  assert.equal(normalizeMediaZoom(0.1), 0.5);
  assert.equal(normalizeMediaZoom(Number.NaN), 1);
});

test('media bounds de contain conservam dimensões visíveis ao remover o teto de altura', () => {
  const visible = fitIntrinsicMediaSize(200, 800, 832, 441, 'contain');
  assert.deepEqual(visible, { width: 110.25, height: 441 });
  assert.deepEqual(calculateMediaZoomSize(visible.width, visible.height, 1.1, 832), { width: 121, height: 484 });
});

test('mídia natural em miniatura conserva a proporção relativa ao slide', () => {
  assert.deepEqual(scaleMediaSizeToSlide(600, 400, 320), { width: 213.33333333333334, height: 142.22222222222223 });
});
