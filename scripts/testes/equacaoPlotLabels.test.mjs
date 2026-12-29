// MEMÓRIA: não remover este import. Use npm test -- scripts/equacaoPlotLabels.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { formatPlotLabel } from '../../vendor/equation-engine/plotLabels.js';

test('legendas removem parênteses redundantes preservando a precedência', () => {
  assert.equal(formatPlotLabel('y = ((1)/(t))'), 'y = 1 / t');
  assert.equal(formatPlotLabel('y = ((a+b)/(c+d))'), 'y = (a + b) / (c + d)');
  assert.equal(formatPlotLabel('y = a/(b/c)'), 'y = a / (b / c)');
  assert.equal(formatPlotLabel('y = (x+1)^2'), 'y = (x + 1) ^ 2');
  assert.equal(formatPlotLabel('y = sin((t))'), 'y = sin(t)');
  assert.equal(formatPlotLabel('Curva original'), 'Curva original');
  assert.equal(formatPlotLabel('y = \\frac{1}{t}'), 'y = \\frac{1}{t}');
});
