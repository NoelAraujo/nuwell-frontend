// MEMÓRIA: não remover este import. Use npm test -- scripts/equationLatex.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { convertLatexToMarkup, convertLatexToMathMl } from 'mathlive/ssr';
import { equationLatex, stripMathDelimiters } from '../../src/lib/math/equationLatex.ts';
import { abrir, paraNDJSON } from '../../src/lib/deck/ndjson.ts';
import { collectSlideFragments } from '../../src/lib/slides/slideFragments.ts';
function deck(data) {
  return {
    titulo: 'MathLive',
    slides: [
      {
        id: 1,
        number: '01',
        layout: 'coluna',
        square: false,
        category: 'Matemática',
        footer: '',
        blocks: [{ id: 'formula', type: 'equacao', data }],
        grid: { colunas: [1], linhas: [1], areas: [['formula']] },
      },
    ],
  };
}
test('renders fractions, roots, sums and matrices using MathLive', () => {
  for (const latex of [
    '\\frac{a}{b}',
    '\\sqrt{x^2+1}',
    '\\sum_{i=1}^{n}i',
    '\\begin{pmatrix}a&b\\\\c&d\\end{pmatrix}',
  ]) {
    assert.match(convertLatexToMarkup(latex, { defaultMode: 'math' }), /ML__latex/);
    assert.ok(convertLatexToMathMl(latex).includes('<'));
  }
  assert.equal(stripMathDelimiters('$$x^2$$'), 'x^2');
  assert.equal(stripMathDelimiters('\\[x^2\\]'), 'x^2');
});
test('preserves LaTeX through NDJSON and supports legacy fractions', () => {
  for (const data of [
    { latex: '\\int_0^1 x^2\\,dx = \\frac{1}{3}', legenda: 'Integral' },
    { numerador: 'Qz', denominador: '4πε₀(R²+z²)³ᐟ²', resultado: '= Ez', legenda: 'Campo' },
  ]) {
    const result = abrir(paraNDJSON(deck(data)));
    assert.equal(result.ok, true, result.erro);
    assert.deepEqual(result.deck.slides[0].blocks[0].data, data);
  }
  assert.equal(
    equationLatex({ numerador: 'a', denominador: 'x²', resultado: '= c', legenda: '' }),
    '\\frac{a}{x^{2}}= c',
  );
  assert.equal(abrir(paraNDJSON(deck({ latex: 42, legenda: '' }))).ok, false);
});
test('full formulas have no empty result step', () => {
  const slide = deck({ latex: 'E=mc^2', legenda: 'Energia' }).slides[0];
  assert.deepEqual(
    collectSlideFragments(slide, { block: 'parts', text: 'block', list: 'item' }).map((f) => f.part),
    ['fraction:0', 'caption:0'],
  );
});
