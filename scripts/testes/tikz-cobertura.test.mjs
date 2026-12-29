// MEMÓRIA: não remover este import. Use npm test -- scripts/tikz-cobertura.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareTikzSource } from '../../src/lib/tikz/source.ts';
import { precisaDeTex } from '../../src/lib/tikz/proprio/cobertura.ts';

const reason = (source, extras = {}) => precisaDeTex(prepareTikzSource(source, extras));

test('detects every declared or syntactic feature outside comments and labels', () => {
  const cases = [
    ['\\begin{tikzpicture}\\begin{axis}\\end{axis}\\end{tikzpicture}', 'pgfplots'],
    ['\\begin{tikzpicture}\\begin{circuitikz}\\end{circuitikz}\\end{tikzpicture}', 'circuitikz'],
    ['\\tdplotsetmaincoords{60}{120}', 'tdplot'],
    ['\\draw (0,0) [canvas is xz plane at y=0] circle (1);', 'canvas-plane'],
    ['\\draw [rotate around={30:(0,0)}] (1,0)--(2,0);', 'rotate-around'],
    ['\\begin{tikzpicture}[x={(1cm,0cm)}]\\draw (0,0)--(1,1);\\end{tikzpicture}', 'vista-propria'],
    ['\\pic {angle};', 'pic'],
    ['\\matrix of nodes {a & b \\\\ c & d};', 'matrix'],
    ['\\draw[decorate] (0,0)--(1,1);', 'decorate'],
    ['\\fill[pattern=north east lines] (0,0) rectangle (1,1);', 'pattern'],
    ['\\node {tree} child { node {leaf} };', 'child'],
  ];
  for (const [source, code] of cases) assert.equal(reason(source)?.codigo, code, source);
  assert.equal(reason('\\draw (0,0)--(1,1);', { packages: ['pgfplots'] })?.codigo, 'pgfplots');
  assert.equal(
    reason('\\draw (0,0)--(1,1);', { libraries: ['decorations.pathmorphing'] })?.codigo,
    'biblioteca-avancada',
  );
});

test('comments and node text do not produce false positives, including multiline labels', () => {
  const source = [
    '% \\begin{axis} \\pic decorate pattern child matrix',
    '\\node {\\texttt{\n      \\begin{axis} canvas is xz plane rotate around pic matrix decorate pattern child\n    }};',
    '\\draw (0,0)--(1,1);',
  ].join('\n');
  assert.equal(reason(source), null);
  assert.equal(reason('\\draw (0,0)--(1,1); % \\tdplotsetmaincoords{1}{2}\n'), null);
  assert.equal(reason('\\draw (0,0) node {matrix child decorate pattern};'), null);
  assert.equal(reason('\\node[pattern=north east lines] {A};')?.codigo, 'pattern');
  assert.equal(
    reason(
      '\\node[\n label={\n  matrix child decorate pattern circuitikz rotate around\n }] {\n emoji 😀 matrix child decorate pattern circuitikz rotate around\n};',
    ),
    null,
  );
  assert.equal(reason('\\draw (0,0) node[pin={matrix child decorate pattern circuitikz}] {};'), null);
});

test('recognizes matrix commands, all custom axes and tdplot options', () => {
  for (const source of [
    '\\matrix (m) {a & b \\\\ c & d};',
    '\\begin{tikzpicture}[y={(0,1,0)}]\\draw (0,0)--(1,1);\\end{tikzpicture}',
    '\\begin{tikzpicture}[z={(0,0,1)}]\\draw (0,0)--(1,1);\\end{tikzpicture}',
    '\\begin{tikzpicture}[tdplot_main_coords]\\draw (0,0)--(1,1);\\end{tikzpicture}',
  ]) {
    assert.ok(precisaDeTex(prepareTikzSource(source)), source);
  }
});

test('structured result warnings and empty output require TeX', () => {
  const prepared = prepareTikzSource('\\draw (0,0)--(1,1);');
  assert.equal(precisaDeTex(prepared, { figura: { elementos: [{}] }, avisos: ['warning'] })?.codigo, 'avisos');
  assert.equal(precisaDeTex(prepared, { figura: { elementos: [] }, avisos: [] })?.codigo, 'figura-vazia');
  assert.equal(precisaDeTex(prepared, { figura: { elementos: [{}] }, avisos: [] }), null);
});
