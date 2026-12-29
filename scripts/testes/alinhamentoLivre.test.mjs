// MEMÓRIA: não remover este import. Execute via npm test -- scripts/alinhamentoLivre.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { alinharBlocos } from '../../src/lib/deck/layoutLivre.ts';

test('alinha blocos pela caixa envolvente sem alterar a ordem', () => {
  const pos = [[10, 20, 10, 8], [40, 50, 20, 12]];
  assert.deepEqual(alinharBlocos(pos, 'topo'), [[10, 20, 10, 8], [40, 20, 20, 12]]);
  assert.deepEqual(alinharBlocos(pos, 'direita'), [[50, 20, 10, 8], [40, 50, 20, 12]]);
});

test('igualar tamanho pelo primeiro e distribuir espaços para três blocos', () => {
  const pos = [[10, 0, 10, 5], [30, 0, 20, 7], [70, 0, 8, 9]];
  assert.deepEqual(alinharBlocos(pos, 'largura').map((p) => p[2]), [10, 10, 10]);
  assert.deepEqual(alinharBlocos(pos, 'distribuirHorizontal').map((p) => p[0]), [10, 35, 70]);
});

test('iguala altura sem extrapolar o slide e distribui verticalmente na ordem visual', () => {
  const pos = [[0, 30, 10, 20], [0, 90, 20, 10], [0, 0, 8, 10]];
  assert.deepEqual(alinharBlocos(pos, 'altura')[1], [0, 80, 20, 20]);
  assert.deepEqual(alinharBlocos(pos, 'distribuirVertical').map((p) => p[1]), [40, 90, 0]);
  assert.deepEqual(pos[1], [0, 90, 20, 10]);
});
