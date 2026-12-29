// MEMÓRIA: não remover este import. Use npm test -- scripts/unirEquacoes.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { equacoesParaUnir, linhaAligned, unirEquacoes } from '../../src/lib/deck/unirEquacoes.ts';
import { validarGrade } from '../../src/lib/deck/grade.ts';
import { validarDocumentoAnotacoes } from '../../src/lib/math/annotations/document.ts';
import katex from 'katex';
import { analisarEstruturaEquacao } from '../../src/lib/math/annotations/structure.ts';
const fixture = () => ({
  id: 1,
  blocks: [
    { id: 'a', type: 'equacao', data: { latex: 'y=1/t', legenda: 'Primeira' } },
    { id: 'b', type: 'equacao', data: { latex: 'z=t^2', legenda: 'Segunda' } },
  ],
  grid: { colunas: [1], linhas: [1, 1], areas: [['a'], ['b']], rolagem: true },
});
test('une na ordem do slide, mantém identidade selecionada, legendas e grade retangular', () => {
  const source = fixture(),
    before = JSON.stringify(source),
    result = unirEquacoes(source, 'b', 'a');
  assert.equal(result.blocks.length, 1);
  assert.equal(result.blocks[0].id, 'b');
  assert.equal(result.blocks[0].data.latex, '\\begin{aligned}\ny&=1/t \\\\\nz&=t^2\n\\end{aligned}');
  assert.equal(result.blocks[0].data.legenda, 'Primeira\nSegunda');
  assert.deepEqual(result.grid.areas, [['b'], ['b']]);
  assert.equal(JSON.stringify(source), before);
  assert.deepEqual(validarGrade(result.grid), []);
});
test('só oferece vizinhos retangulares e não une gráficos', () => {
  const s = fixture();
  assert.equal(equacoesParaUnir(s, 'a').length, 1);
  s.blocks[1].data.grafico = { ativo: true };
  assert.equal(unirEquacoes(s, 'a', 'b'), null);
  s.blocks[1].data.grafico = undefined;
  s.grid.areas = [
    ['a', '.'],
    ['.', 'b'],
  ];
  s.grid.colunas = [1, 1];
  assert.equal(unirEquacoes(s, 'a', 'b'), null);
});
test('união preserva ocorrências e IDs locais iguais sem perder comentários', () => {
  const source = fixture();
  source.blocks.forEach(
    (block) =>
      (block.data.anotacoesEquacao = {
        estilo: 'margem',
        alvos: [{ id: 'variavel', seletor: { tipo: 'trecho', inicio: 0, fim: 1, latex: block.data.latex[0] } }],
        comentarios: [{ id: 'nota', alvo: 'variavel', titulo: block.id }],
      }),
  );
  const before = JSON.stringify(source),
    result = unirEquacoes(source, 'b', 'a');
  const { latex, anotacoesEquacao: documento } = result.blocks[0].data;
  assert.equal(validarDocumentoAnotacoes(documento, latex), null);
  assert.deepEqual(
    documento.comentarios.map((note) => note.titulo),
    ['a', 'b'],
  );
  assert.equal(new Set(documento.alvos.map((target) => target.id)).size, 2);
  documento.alvos.forEach((target) =>
    assert.equal(Array.from(latex).slice(target.seletor.inicio, target.seletor.fim).join(''), target.seletor.latex),
  );
  assert.equal(JSON.stringify(source), before);
});
test('união acima do limite de comentários é recusada sem modificar a fonte', () => {
  const source = fixture();
  source.blocks.forEach(
    (block) =>
      (block.data.anotacoesEquacao = {
        estilo: 'proximos',
        alvos: [],
        comentarios: Array.from({ length: 4 }, (_, i) => ({ id: String(i), alvo: 'a', titulo: 'Nota' })),
      }),
  );
  const before = JSON.stringify(source);
  assert.equal(unirEquacoes(source, 'a', 'b'), null);
  assert.equal(JSON.stringify(source), before);
});
test('aligned existente e relações dentro de grupos preservam a estrutura', () => {
  assert.equal(linhaAligned('\\begin{aligned}a&=b\\\\c&=d\\end{aligned}'), 'a&=b\\\\c&=d');
  assert.equal(linhaAligned('f_{a=b}=c'), 'f_{a=b}&=c');
  assert.equal(linhaAligned('\\frac{1}{t}'), '&\\frac{1}{t}');
  assert.equal(linhaAligned('a\\leq b'), 'a&\\leq b');
});

test('não insere alinhamento dentro de left/right nem de parênteses e delimitadores angulares', () => {
  assert.equal(linhaAligned(String.raw`\left(x=k\right)`), String.raw`&\left(x=k\right)`);
  assert.equal(linhaAligned(String.raw`\left<x<y\right>`), String.raw`&\left<x<y\right>`);
  assert.equal(linhaAligned('(x=k)'), '&(x=k)');
  assert.equal(linhaAligned(String.raw`\left(x=k\right)=z`), String.raw`\left(x=k\right)&=z`);
});

test('ignora comentários % ao localizar relação e insere newline antes do separador de linhas', () => {
  assert.equal(linhaAligned('x% = não é relação\n=1'), 'x% = não é relação\n&=1');
  const source = fixture();
  source.blocks[0].data.latex = 'x=1% comentário final';
  source.blocks[1].data.latex = 'y=2';
  const result = unirEquacoes(source, 'a', 'b');
  assert.match(result.blocks[0].data.latex, /x&=1% comentário final\n \\\\\ny&=2/);
  assert.doesNotThrow(() =>
    katex.renderToString(result.blocks[0].data.latex, { displayMode: true, throwOnError: true }),
  );
});

test('remapeia offsets da fonte bruta com espaços e delimitadores externos', () => {
  const source = fixture();
  source.blocks[0].data.latex = '  $$ x = 1 $$  ';
  source.blocks[1].data.latex = 'z=2';
  const raw = source.blocks[0].data.latex,
    position = Array.from(raw).indexOf('1');
  source.blocks[0].data.anotacoesEquacao = {
    estilo: 'proximos',
    alvos: [{ id: 'valor', seletor: { tipo: 'trecho', inicio: position, fim: position + 1, latex: '1' } }],
    comentarios: [{ id: 'nota', alvo: 'valor', titulo: 'Um' }],
  };
  const result = unirEquacoes(source, 'a', 'b');
  const formula = result.blocks[0].data.latex,
    doc = result.blocks[0].data.anotacoesEquacao,
    target = doc.alvos[0];
  assert.equal(validarDocumentoAnotacoes(doc, formula), null);
  assert.equal(Array.from(formula).slice(target.seletor.inicio, target.seletor.fim).join(''), '1');
  assert.doesNotThrow(() => katex.renderToString(formula, { displayMode: true, throwOnError: true }));
});

test('retira somente o invólucro aligned e preserva seletores internos com o deslocamento exato', () => {
  const source = fixture();
  source.blocks[0].data.latex = ' \\begin{aligned}x&=a\\\\y&=b\\end{aligned} ';
  const raw = source.blocks[0].data.latex,
    position = Array.from(raw).lastIndexOf('b');
  source.blocks[0].data.anotacoesEquacao = {
    estilo: 'chamadas',
    alvos: [{ id: 'b', seletor: { tipo: 'trecho', inicio: position, fim: position + 1, latex: 'b' } }],
    comentarios: [{ id: 'note', alvo: 'b', titulo: 'B' }],
  };
  const result = unirEquacoes(source, 'a', 'b'),
    latex = result.blocks[0].data.latex,
    document = result.blocks[0].data.anotacoesEquacao;
  assert.equal((latex.match(/\\begin\{aligned\}/g) ?? []).length, 1);
  assert.equal(validarDocumentoAnotacoes(document, latex), null);
  const target = document.alvos[0];
  assert.equal(Array.from(latex).slice(target.seletor.inicio, target.seletor.fim).join(''), 'b');
});

test('remapeia alvo de matriz e mantém referências de regiões por ID compacto', () => {
  const source = fixture(),
    latex = String.raw`\begin{matrix}a&b\\c&d\end{matrix}=x`;
  const matrix = analisarEstruturaEquacao(latex).matrizes[0];
  source.blocks[0].data.latex = latex;
  source.blocks[0].data.anotacoesEquacao = {
    estilo: 'chaves',
    alvos: [
      { id: 'a-'.repeat(50), seletor: { tipo: 'matriz', inicio: matrix.inicio, fim: matrix.fim, latex: matrix.latex } },
      { id: 'region', seletor: { tipo: 'regiaoMatriz', matriz: 'a-'.repeat(50), linhas: [0, 1], colunas: [0, 2] } },
    ],
    comentarios: [{ id: 'c', alvo: 'region', titulo: 'Linha' }],
  };
  const result = unirEquacoes(source, 'a', 'b');
  const merged = result.blocks[0].data,
    annotations = merged.anotacoesEquacao;
  assert.equal(validarDocumentoAnotacoes(annotations, merged.latex), null);
  assert.equal(annotations.alvos[1].seletor.matriz, annotations.alvos[0].id);
  assert.equal(annotations.alvos[0].id, 'a0');
  assert.equal(annotations.alvos[1].id, 'a1');
});

test('compacta IDs longos em uniões repetidas e mantém referências e marcas', () => {
  const longTarget = 'a'.repeat(128),
    longComment = 'c'.repeat(128),
    longMark = 'm'.repeat(128);
  const slide = {
    id: 1,
    blocks: [],
    grid: {
      colunas: [1],
      linhas: Array(8).fill(1),
      areas: Array.from({ length: 8 }, (_, i) => [`b${i}`]),
      rolagem: true,
    },
  };
  for (let i = 0; i < 8; i++)
    slide.blocks.push({
      id: `b${i}`,
      type: 'equacao',
      data: {
        latex: `x=${i}`,
        legenda: '',
        anotacoesEquacao: {
          estilo: 'margem',
          alvos: [
            { id: longTarget, seletor: { tipo: 'trecho', inicio: 0, fim: 1, latex: 'x' } },
            {
              id: 'region',
              seletor: {
                tipo: 'pendente',
                motivo: 'old',
                anterior: { tipo: 'regiaoMatriz', matriz: longTarget, linhas: [0, 1], colunas: [0, 1] },
              },
            },
          ],
          comentarios: i === 0 ? [{ id: longComment, alvo: longTarget, titulo: 'x' }] : [],
          marcas: [{ id: longMark, alvo: longTarget, tipo: 'cor', cor: '#123abc' }],
        },
      },
    });
  let merged = slide;
  for (let i = 1; i < 8; i++) {
    merged = unirEquacoes(merged, 'b0', `b${i}`);
    assert.ok(merged);
    const block = merged.blocks.find((item) => item.id === 'b0');
    const doc = block.data.anotacoesEquacao;
    assert.equal(validarDocumentoAnotacoes(doc, block.data.latex), null);
    assert.ok(doc.alvos.every((item) => item.id.length <= 128));
    assert.ok(doc.comentarios.every((item) => item.id.length <= 128));
    assert.ok(doc.marcas.every((item) => item.id.length <= 128));
  }
  const final = merged.blocks.find((item) => item.id === 'b0').data.anotacoesEquacao;
  assert.deepEqual(
    final.alvos.slice(0, 2).map((item) => item.id),
    ['a0', 'a1'],
  );
  assert.equal(final.marcas.length, 8);
  assert.equal(final.comentarios.length, 1);
  assert.ok(
    final.alvos
      .filter((item) => item.seletor.tipo === 'pendente')
      .every((item) => item.seletor.anterior?.matriz === undefined || /^a\d+$/.test(item.seletor.anterior.matriz)),
  );
});

test('recusa merge acima do limite de marcas sem modificar entradas', () => {
  const source = fixture();
  source.blocks.forEach(
    (block) =>
      (block.data.anotacoesEquacao = {
        estilo: 'proximos',
        alvos: [],
        comentarios: [],
        marcas: Array.from({ length: 40 }, (_, i) => ({ id: `m${i}`, alvo: 'a', tipo: 'cor', cor: '#123abc' })),
      }),
  );
  const before = JSON.stringify(source);
  assert.equal(equacoesParaUnir(source, 'a').length, 0);
  assert.equal(unirEquacoes(source, 'a', 'b'), null);
  assert.equal(JSON.stringify(source), before);
});

test('alvo que passa pela nova âncora vira pendente sem remover comentário', () => {
  const source = fixture();
  source.blocks[0].data.latex = '$$x=1$$';
  source.blocks[0].data.anotacoesEquacao = {
    estilo: 'proximos',
    alvos: [{ id: 'delimiter', seletor: { tipo: 'trecho', inicio: 0, fim: 1, latex: '$' } }],
    comentarios: [{ id: 'whole-note', alvo: 'delimiter', titulo: 'Equação' }],
  };
  const result = unirEquacoes(source, 'a', 'b'),
    doc = result.blocks[0].data.anotacoesEquacao;
  assert.equal(validarDocumentoAnotacoes(doc, result.blocks[0].data.latex), null);
  assert.equal(doc.comentarios.length, 1);
  assert.equal(doc.alvos[0].seletor.tipo, 'pendente');
});

test('anotações inválidas na fonte original recusam a união em vez de descartá-las', () => {
  const source = fixture();
  source.blocks[0].data.anotacoesEquacao = {
    estilo: 'proximos',
    alvos: [{ id: 'x', seletor: { tipo: 'trecho', inicio: 0, fim: 1, latex: 'z' } }],
    comentarios: [{ id: 'n', alvo: 'x', titulo: 'Nota' }],
  };
  const before = JSON.stringify(source);
  assert.equal(unirEquacoes(source, 'a', 'b'), null);
  assert.equal(JSON.stringify(source), before);
});
