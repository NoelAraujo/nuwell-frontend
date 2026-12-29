// MEMÓRIA: não remover este import. Use npm test -- scripts/comparacao-dimensoes.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { dimensoesRaster } from '../../src/lib/blocos/comparacao/dimensoes.ts';
const bytes = (size) => new Uint8Array(size);
const text = (array, offset, value) => array.set(new TextEncoder().encode(value), offset);
const box = (type, payload) => {
  const out = bytes(payload.length + 8);
  new DataView(out.buffer).setUint32(0, out.length);
  text(out, 4, type);
  out.set(payload, 8);
  return out;
};
const dims = [{ largura: 640, altura: 480 }];
test('PNG e GIF leem largura/altura sem decodificar pixels', () => {
  const png = bytes(24);
  text(png, 12, 'IHDR');
  const p = new DataView(png.buffer);
  p.setUint32(16, 640);
  p.setUint32(20, 480);
  assert.deepEqual(dimensoesRaster(png, 'png'), dims);
  const gif = bytes(10);
  const g = new DataView(gif.buffer);
  g.setUint16(6, 640, true);
  g.setUint16(8, 480, true);
  assert.deepEqual(dimensoesRaster(gif, 'gif'), dims);
});
test('JPEG percorre segmentos e lê SOF, recusando comprimentos truncados', () => {
  const jpeg = Uint8Array.of(255, 216, 255, 224, 0, 4, 0, 0, 255, 192, 0, 11, 8, 1, 224, 2, 128, 1, 1, 17, 0, 255, 217);
  assert.deepEqual(dimensoesRaster(jpeg, 'jpg'), dims);
  assert.deepEqual(dimensoesRaster(jpeg.slice(0, 16), 'jpg'), []);
  const broken = jpeg.slice();
  broken[4] = 255;
  assert.deepEqual(dimensoesRaster(broken, 'jpg'), []);
});
test('WebP lê VP8X, VP8 lossless e VP8 lossy com dimensões corretas', () => {
  for (const type of ['VP8X', 'VP8L', 'VP8 ']) {
    const payload = bytes(type === 'VP8L' ? 5 : 10);
    const v = new DataView(payload.buffer);
    if (type === 'VP8X') {
      payload[4] = 127;
      payload[5] = 2;
      payload[7] = 223;
      payload[8] = 1;
    } else if (type === 'VP8L') {
      payload[0] = 47;
      v.setUint32(1, 639 | (479 << 14), true);
    } else {
      payload.set([157, 1, 42], 3);
      v.setUint16(6, 640, true);
      v.setUint16(8, 480, true);
    }
    const chunk = box(type, payload);
    new DataView(chunk.buffer).setUint32(4, payload.length, true);
    text(chunk, 0, type);
    const webp = bytes(12 + chunk.length);
    webp.set(chunk, 12);
    assert.deepEqual(dimensoesRaster(webp, 'webp'), dims);
  }
});
test('AVIF lê ispe somente dentro das caixas conhecidas, inclusive header64', () => {
  const property = bytes(12);
  const v = new DataView(property.buffer);
  v.setUint32(4, 640);
  v.setUint32(8, 480);
  const iprp = box('iprp', box('ipco', box('ispe', property)));
  const metaPayload = bytes(4 + iprp.length);
  metaPayload.set(iprp, 4);
  const file = box('meta', metaPayload);
  assert.deepEqual(dimensoesRaster(file, 'avif'), dims);
  const large = bytes(file.length + 8);
  new DataView(large.buffer).setUint32(0, 1);
  text(large, 4, 'meta');
  new DataView(large.buffer).setBigUint64(8, BigInt(large.length));
  large.set(file.slice(8), 16);
  assert.deepEqual(dimensoesRaster(large, 'avif'), dims);
  const fake = box('mdat', box('ispe', property));
  assert.deepEqual(dimensoesRaster(fake, 'avif'), []);
  assert.deepEqual(dimensoesRaster(file.slice(0, -1), 'avif'), []);
});
test('cabeçalhos curtos e tamanhos inválidos não lançam exceções nem entram em loop', () => {
  for (const ext of ['png', 'gif', 'jpg', 'webp', 'avif'])
    for (const size of [0, 1, 2, 7, 8, 10, 12, 15]) assert.doesNotThrow(() => dimensoesRaster(bytes(size), ext));
  const invalid = box('meta', bytes(4));
  new DataView(invalid.buffer).setUint32(0, 2);
  assert.deepEqual(dimensoesRaster(invalid, 'avif'), []);
});
