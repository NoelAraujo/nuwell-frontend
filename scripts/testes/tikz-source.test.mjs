// MEMÓRIA: não remover este import. Use npm test -- scripts/tikz-source.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareTikzSource } from '../../src/lib/tikz/source.ts';
import { etapasDaFigura } from '../../src/lib/tikz/etapas.ts';
import { collectSlideFragments } from '../../src/lib/slides/slideFragments.ts';
import { DEFAULT_ANIMATION_SETTINGS } from '../../src/lib/slides/presentationMotionConfig.ts';

test('TikZ commands are wrapped in a picture environment', () => {
  const prepared = prepareTikzSource('\\draw (0,0) -- (1,1);');
  assert.equal(prepared.source, ['\\begin{tikzpicture}', '\\draw (0,0) -- (1,1);', '\\end{tikzpicture}'].join('\n'));
});

test('an existing picture and standalone preamble are preserved selectively', () => {
  const prepared = prepareTikzSource(
    [
      '\\documentclass{standalone}',
      '\\usepackage{pgfplots}',
      '\\usetikzlibrary{positioning,arrows.meta}',
      '\\begin{document}',
      '\\begin{tikzpicture}',
      '\\node (a) {A};',
      '\\end{tikzpicture}',
      '\\end{document}',
    ].join('\n'),
  );
  assert.ok(prepared.source.includes('\\begin{tikzpicture}'));
  assert.doesNotMatch(prepared.source, /documentclass|usepackage|usetikzlibrary|end\\{document\\}/);
  assert.deepEqual(prepared.libraries, ['positioning', 'arrows.meta']);
  assert.deepEqual(prepared.packages, ['pgfplots']);
});

test('specialized diagram environments request their packages', () => {
  const circuit = prepareTikzSource('\\begin{circuitikz}\\draw (0,0) to[R] (2,0);\\end{circuitikz}');
  const plot = prepareTikzSource('\\begin{tikzpicture}\\begin{axis}\\addplot {x};\\end{axis}\\end{tikzpicture}');
  assert.deepEqual(circuit.packages, ['circuitikz']);
  assert.deepEqual(plot.packages, ['pgfplots']);
});

test('blank or excessive source returns a recovery-oriented error', () => {
  assert.throws(() => prepareTikzSource('  '), /Adicione código TikZ/);
  assert.throws(() => prepareTikzSource('x'.repeat(50_001)), /50 mil caracteres/);
});

test('metadata supplied by the caller is merged and layout options stay separate', () => {
  const prepared = prepareTikzSource('\\usetikzlibrary{arrows.meta}\n\\usepackage{pgfplots}\n\\draw (0,0)--(1,1);', {
    libraries: ['positioning', 'arrows.meta'],
    packages: ['xcolor', 'pgfplots'],
    opcoesLatex: 'width=0.7\\linewidth',
  });
  assert.deepEqual(prepared.libraries, ['positioning', 'arrows.meta']);
  assert.deepEqual(prepared.packages, ['xcolor', 'pgfplots']);
  assert.equal(prepared.opcoesLatex, 'width=0.7\\linewidth');
});

test('multiline declarations retain declared resources and remove comments safely', () => {
  const prepared = prepareTikzSource(
    '% \\usepackage{circuitikz}\n\\usetikzlibrary{\n  positioning,\n  calc\n}\n\\draw (0,0)--(1,1);',
  );
  assert.deepEqual(prepared.libraries, ['positioning', 'calc']);
  assert.deepEqual(prepared.packages, []);
  assert.doesNotMatch(prepared.source, /usetikzlibrary|% \\usepackage/);
});

test('\\etapa vira um clique por etapa e define a macro só quando é usada', () => {
  const fonte = '\\draw (0,0)--(1,1);\n\\etapa{1}{\\node {A};}\n\\etapa{2-3}{\\node {B};}\n% \\etapa{9}{comentário}';
  assert.equal(etapasDaFigura(fonte), 3);
  assert.equal(etapasDaFigura('\\draw (0,0)--(1,1);'), 0);
  assert.match(prepareTikzSource(fonte).source, /\\def\\etapa/);
  assert.doesNotMatch(prepareTikzSource('\\draw (0,0)--(1,1);').source, /etapa/);
  const slide = {
    id: 's',
    autoFragment: true,
    blocks: [{ id: 'f', type: 'figura', data: { tipo: 'imagem', imagem: '', legenda: '', tikz: fonte } }],
    grid: { colunas: [1], linhas: [1], areas: [['f']] },
  };
  const partes = collectSlideFragments(slide, DEFAULT_ANIMATION_SETTINGS.granularity).map((f) => f.part);
  assert.deepEqual(partes, ['$block', 'passo:1', 'passo:2', 'passo:3']);
});
