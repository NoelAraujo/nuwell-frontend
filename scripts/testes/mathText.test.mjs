// MEMÓRIA: não remover este import. Use npm test -- scripts/mathText.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validateLatex } from 'mathlive/ssr';
import { parseMathText, parseRichText, maskMathText } from '../../src/lib/math/mathText.ts';
import { mathLiveLatex } from '../../src/lib/math/equationLatex.ts';
import { splitText } from '../../src/lib/slides/slideFragments.ts';
import { abrir } from '../../src/lib/deck/ndjson.ts';
import { converterBeamer } from '../../src/lib/importacao/beamer.ts';

test('recognizes all four math delimiters and preserves text exactly', () => {
  const input = 'Texto $x^2$ e \\(\\frac{a}{b}\\).\n$$\\sum_i x_i$$\n\\[\\sqrt{x}\\]';
  const parts = parseMathText(input);
  assert.equal(parts.map((p) => p.text).join(''), input);
  assert.deepEqual(
    parts.filter((p) => p.latex !== undefined).map((p) => p.display),
    [false, false, true, true],
  );
});

test('preserves literal dollars, escaped delimiters and unmatched formulas', () => {
  for (const input of ['Preço: $20 e $30.', 'Uma fórmula \\(x sem fechar', 'Literal \\$x\\$']) {
    assert.equal(
      parseMathText(input).some((p) => p.latex !== undefined),
      false,
    );
    assert.equal(
      parseMathText(input)
        .map((p) => p.text)
        .join(''),
      input,
    );
  }
});

test('presentation never splits inside formulas, even at commas or decimals', () => {
  const input = 'Considere \\(a=1.5, b=2; c=3\\), depois calcule.\nFim.';
  for (const granularity of ['sentence', 'clause']) {
    const fragments = splitText(input, granularity);
    assert.equal(fragments.join(''), input);
    assert.equal(fragments.filter((f) => f.includes('\\(a=1.5, b=2; c=3\\)')).length, 1);
  }
});

// Amostra fixa: o deck de exemplo de física como foi gerado do TeX (a50c336), antes de
// projetos/cidade-de-15-minutos virar projeto de trabalho e ser editado à mão.
test('physics example opens and every explicit formula is valid LaTeX', () => {
  const result = abrir(readFileSync(new URL('../fixtures/fisica-passo-a-passo.deck.ndjson', import.meta.url), 'utf8'));
  assert.equal(result.ok, true, result.erro);
  let count = 0;
  for (const slide of result.deck.slides)
    for (const block of slide.blocks) {
      for (const value of Object.values(block.data).flat()) {
        if (typeof value !== 'string') continue;
        const formulas =
          block.type === 'equacao' && value === block.data.latex
            ? [value]
            : parseMathText(value).flatMap((part) => (part.latex === undefined ? [] : [part.latex]));
        for (const latex of formulas) {
          assert.deepEqual(validateLatex(mathLiveLatex(latex)), [], latex);
          count++;
        }
      }
    }
  assert.ok(count > 40, `Expected the full example, got ${count} formulas`);
});

test('aligned environments are centered display formulas even without delimiters', () => {
  const latex = '\\begin{aligned}a &= b+c\\\\d &= e\\end{aligned}';
  const parts = parseMathText(`Antes\n${latex}\nDepois`);
  assert.deepEqual(parts[1], { text: latex, latex, display: true });
  assert.equal(parts.map((p) => p.text).join(''), `Antes\n${latex}\nDepois`);
  assert.equal(parseMathText(`\\[${latex}\\]`).filter((p) => p.latex !== undefined).length, 1);
  assert.equal(
    parseMathText('\\begin{aligned}a=b\\end{gathered}').some((p) => p.latex !== undefined),
    false,
  );
});

test('every display equation from the physics TeX survives the current import', () => {
  const source = readFileSync(
    new URL('../../test-fixtures/corpus-importacao/fisica-passo-a-passo/exercicios-fisica.tex', import.meta.url),
    'utf8',
  );
  const frames = [...source.matchAll(/\\begin\{frame\}([\s\S]*?)\\end\{frame\}/g)];
  const resultado = converterBeamer(source, { filename: 'exercicios-fisica.tex' });
  assert.equal(
    resultado.diagnosticos.some((d) => d.nivel === 'erro'),
    false,
    JSON.stringify(resultado.diagnosticos),
  );
  assert.equal(resultado.deck.slides.length, frames.length);
  const expected = frames.flatMap((frame) =>
    parseMathText(frame[1])
      .filter((part) => part.display)
      .map((part) => part.latex.trim()),
  );
  const actual = resultado.deck.slides.flatMap((slide) =>
    slide.blocks.flatMap((block) =>
      Object.entries(block.data).flatMap(([key, value]) => {
        if (block.type === 'equacao' && key === 'latex') return [value.trim()];
        return [value]
          .flat()
          .filter((value) => typeof value === 'string')
          .flatMap((value) =>
            parseMathText(value)
              .filter((part) => part.display)
              .map((part) => part.latex.trim()),
          );
      }),
    ),
  );
  const formulasEsperadas = new Map();
  for (const formula of expected) formulasEsperadas.set(formula, (formulasEsperadas.get(formula) ?? 0) + 1);
  const formulasEncontradas = new Map();
  for (const formula of actual) formulasEncontradas.set(formula, (formulasEncontradas.get(formula) ?? 0) + 1);
  for (const [formula, quantidade] of formulasEsperadas) {
    assert.ok((formulasEncontradas.get(formula) ?? 0) >= quantidade, `Deck perdeu equação do TeX: ${formula}`);
  }
  const forca = resultado.deck.slides[9].blocks.find(
    (block) => block.type === 'equacao' && block.data.latex.includes('1{,}99'),
  );
  assert.ok(forca, 'O slide do resultado da gravitação deveria manter a equação em bloco próprio.');
  assert.match(forca.data.latex, /F\s*&=\s*6\{,\}674/);
  assert.match(forca.data.latex, /\\approx 1\{,\}99/);
});

test('formatação de texto: textbf, emph, textit, underline e texttt, aninhados e com fórmula', () => {
  const entrada = 'A \\textbf{forte} e \\emph{leve \\underline{sob} $x^{2}$} e \\textit{it} em \\texttt{slerp.py}.';
  const partes = parseRichText(entrada);
  assert.equal(partes.map((p) => p.text).join(''), entrada, 'refaz a fonte');
  const formatos = partes.filter((p) => 'formato' in p);
  assert.deepEqual(
    formatos.map((p) => p.formato),
    ['negrito', 'italico', 'italico', 'codigo'],
  );
  const leve = formatos[1].partes;
  assert.equal(leve.find((p) => 'formato' in p).formato, 'sublinhado');
  assert.equal(leve.find((p) => p.latex !== undefined).latex, 'x^{2}', 'chaves dentro da fórmula não fecham o grupo');
});

test('formatação sem fechar, escapada ou com chaves internas continua correta', () => {
  assert.equal(
    parseRichText('sem \\textbf{fechar').some((p) => 'formato' in p),
    false,
  );
  assert.equal(
    parseRichText('sem \\textbf{fechar')
      .map((p) => p.text)
      .join(''),
    'sem \\textbf{fechar',
  );
  assert.equal(
    parseRichText('a \\\\textbf{x}').some((p) => 'formato' in p),
    false,
    '\\\\ é quebra de linha, não comando',
  );
  const chaves = parseRichText('\\textbf{a {b} c} d');
  assert.equal(chaves[0].partes[0].text, 'a {b} c');
  assert.equal(chaves[1].text, ' d');
});

test('revelar por frase não corta dentro de um grupo formatado', () => {
  const entrada = 'Início. \\textbf{Uma frase. Outra frase.} Fim.';
  assert.equal(maskMathText(entrada).length, entrada.length);
  const fragmentos = splitText(entrada, 'sentence');
  assert.equal(fragmentos.join(''), entrada);
  assert.equal(fragmentos.filter((f) => f.includes('\\textbf{Uma frase. Outra frase.}')).length, 1);
});
