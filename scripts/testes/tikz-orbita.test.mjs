// MEMÓRIA: não remover este import. Use npm test -- scripts/tikz-orbita.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { orbitarCamera } from '../../src/lib/tikz/proprio/orbita.ts';

const norma = (v) => Math.hypot(...v);
const dot = (a, b) => a.reduce((s, n, i) => s + n * b[i], 0);
const distancia = (camera) => norma(camera.posicao.map((n, i) => n - camera.alvo[i]));

test('orbit keeps target, distance and normalized up without mutating input', () => {
  for (const camera of [
    { posicao: [4, -2, 7], alvo: [1, 2, 3], cima: [0, 0, 2] },
    { posicao: [4, 7, -2], alvo: [1, 3, 2], cima: [0, 2, 0] },
  ]) {
    const original = structuredClone(camera);
    const result = orbitarCamera(camera, 47, -23);
    assert.deepEqual(camera, original);
    assert.deepEqual(result.alvo, camera.alvo);
    assert.ok(Math.abs(distancia(result) - distancia(camera)) < 1e-10);
    assert.ok(Math.abs(norma(result.cima) - 1) < 1e-10);
    assert.notDeepEqual(result.posicao, camera.posicao);
  }
});

test('yaw preserves elevation around either camera up axis and pole cases stay finite', () => {
  for (const cima of [
    [0, 1, 0],
    [0, 0, 1],
  ]) {
    const camera = { posicao: [4, 3, 5], alvo: [1, 2, 1], cima };
    const rotated = orbitarCamera(camera, 90, 0);
    const before = camera.posicao.map((n, i) => n - camera.alvo[i]);
    const after = rotated.posicao.map((n, i) => n - rotated.alvo[i]);
    assert.ok(Math.abs(dot(before, cima) - dot(after, cima)) < 1e-10);
    assert.ok([...rotated.posicao, ...rotated.alvo, ...rotated.cima].every(Number.isFinite));
  }
  const pole = orbitarCamera({ posicao: [0, 0, 3], alvo: [0, 0, 0], cima: [0, 0, 1] }, 25, 20);
  assert.ok([...pole.posicao, ...pole.alvo, ...pole.cima].every(Number.isFinite));
});
