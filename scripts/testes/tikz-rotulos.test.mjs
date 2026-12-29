// MEMÓRIA: não remover este import. Use npm test -- scripts/tikz-rotulos.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { dividirRotulo, renderizarRotulo } from '../../src/lib/tikz/proprio/rotulos.ts';

test('preserva a mistura de texto e math inline/display', () => {
  assert.deepEqual(dividirRotulo('Ponto $A_1$ e \\(x^2\\), $$\\frac{1}{2}$$'), [
    { tipo: 'texto', fonte: 'Ponto ' },
    { tipo: 'matematica', fonte: 'A_1' },
    { tipo: 'texto', fonte: ' e ' },
    { tipo: 'matematica', fonte: 'x^2' },
    { tipo: 'texto', fonte: ', ' },
    { tipo: 'matematica', fonte: '\\frac{1}{2}', display: true },
  ]);
});

test('mantém delimitador de dólar escapado como texto', () => {
  assert.deepEqual(dividirRotulo('Preço \\$5 e $x$'), [
    { tipo: 'texto', fonte: 'Preço \\$5 e ' },
    { tipo: 'matematica', fonte: 'x' },
  ]);
});

test('escapa HTML textual e renderiza matemática com trust desligado', async () => {
  const html = await renderizarRotulo('<img src=x> $\\href{javascript:alert(1)}{x}$');
  assert.match(html, /&lt;img src=x&gt;/);
  assert.doesNotMatch(html, /<img/);
  assert.doesNotMatch(html, /<a\b|href=/);
  assert.match(html, /katex/);
});

test('preserva comandos de texto corrido e quebra controlada sem aceitar HTML', async () => {
  const html = await renderizarRotulo('\\textbf{A < B} \\\\ \\emph{texto} <img>');
  assert.match(html, /<strong>A &lt; B<\/strong>/);
  assert.match(html, /<br>/);
  assert.match(html, /<em>texto<\/em>/);
  assert.match(html, /&lt;img&gt;/);
  assert.doesNotMatch(html, /<img/);
});
