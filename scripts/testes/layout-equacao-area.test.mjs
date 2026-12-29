// MEMÓRIA: não remover este import. Use npm test -- scripts/layout-equacao-area.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LAYOUTS } from '../../src/lib/data/layouts.ts';
import { PRESETS, gradeDoLayout, TIPO_DA_VAGA } from '../../src/lib/deck/presets.ts';
import { retangulos, validarGrade } from '../../src/lib/deck/grade.ts';

/** Quanto do slide uma área ocupa (fração de coluna × fração de linha). */
const soma = (v) => v.reduce((t, x) => t + x, 0);
const peso = (grade, caixa) =>
  soma(grade.colunas.slice(caixa.c0, caixa.c1)) * soma(grade.linhas.slice(caixa.l0, caixa.l1));
const eq = (id) => ({ id, type: 'equacao' });
const bloco = (id, type) => ({ id, type });
const layoutsComVagas = LAYOUTS.map((l) => l.key).filter((k) => !PRESETS[k].rolagem);

for (const layout of layoutsComVagas) {
  test(`${layout}: com as áreas mantidas, a equação sozinha fica com a MAIOR área`, () => {
    const grade = gradeDoLayout(layout, [eq('e')], ['e'], true);
    assert.deepEqual(validarGrade(grade), [], 'grade válida');
    const dela = retangulos(grade).get('e');
    const reservadas = grade.vagas ?? [];
    assert.ok(reservadas.length > 0, 'as outras vagas ficam reservadas');
    for (const vaga of reservadas)
      assert.ok(
        peso(grade, dela) >= peso(grade, vaga) - 1e-9,
        `a equação (${peso(grade, dela).toFixed(3)}) não é menor que uma vaga reservada (${peso(grade, vaga).toFixed(3)})`,
      );
  });

  test(`${layout}: sem manter as áreas nada muda (as vagas vazias somem)`, () => {
    const grade = gradeDoLayout(layout, [eq('e')], ['e'], false);
    assert.equal(grade.vagas, undefined);
    assert.ok(
      grade.areas.flat().every((nome) => nome === 'e' || nome === '.'),
      'só a equação ocupa o slide',
    );
  });
}

test('a equação deixa a vaga pequena que seria dela livre para o próximo bloco', () => {
  const grade = gradeDoLayout('bento', [eq('e')], ['e'], true);
  const pequena = retangulos(PRESETS.bento).get('equation');
  assert.ok(
    grade.vagas.some((v) => v.c0 === pequena.c0 && v.c1 === pequena.c1 && v.l0 === pequena.l0 && v.l1 === pequena.l1),
    'a vaga original da equação fica reservada',
  );
  assert.equal(grade.vagas.length, 7, '8 vagas no preset: 7 reservadas + 1 com a equação');
});

test('os outros tipos continuam na vaga do próprio tipo (a regra é só para blocos pesados)', () => {
  for (const [tipo, vaga] of [
    ['texto', 'intro'],
    ['titulo', 'title'],
    ['lista', 'list'],
    ['citacao', 'quote'],
  ]) {
    const grade = gradeDoLayout('bento', [bloco('b', tipo)], ['b'], true);
    const esperado = retangulos(PRESETS.bento).get(vaga);
    assert.deepEqual(retangulos(grade).get('b'), esperado, `${tipo} fica em ${vaga}`);
  }
});

test('título + equação: o título mantém a vaga dele e a equação pega a maior livre', () => {
  for (const layout of ['bento', 'split', 'center', 'photo', 'stack']) {
    const grade = gradeDoLayout(layout, [bloco('t', 'titulo'), eq('e')], ['t', 'e'], true);
    const caixas = retangulos(grade);
    assert.deepEqual(caixas.get('t'), retangulos(PRESETS[layout]).get('title'), `${layout}: o título não sai do lugar`);
    for (const vaga of grade.vagas)
      assert.ok(
        peso(grade, caixas.get('e')) >= peso(grade, vaga) - 1e-9,
        `${layout}: a equação não é menor que uma vaga livre`,
      );
    assert.deepEqual(validarGrade(grade), [], layout);
  }
});

test('duas equações: cada uma fica com uma das maiores vagas livres', () => {
  const grade = gradeDoLayout('bento', [eq('a'), eq('b')], ['a', 'b'], true);
  const caixas = retangulos(grade);
  const ordenadas = [...retangulos(PRESETS.bento).entries()]
    .map(([n, c]) => [n, peso(PRESETS.bento, c)])
    .sort((x, y) => y[1] - x[1]);
  const pesos = [peso(grade, caixas.get('a')), peso(grade, caixas.get('b'))].sort((x, y) => y - x);
  assert.ok(
    Math.abs(pesos[0] - ordenadas[0][1]) < 1e-9 && Math.abs(pesos[1] - ordenadas[1][1]) < 1e-9,
    'as duas maiores vagas do preset',
  );
});

test('se a vaga do próprio tipo já é a maior, a equação não muda de lugar', () => {
  // Só uma vaga de equação cabe no preset; nenhum preset tem vaga livre 25% maior que ela? Então fica onde está.
  for (const layout of layoutsComVagas) {
    const preset = PRESETS[layout];
    const caixas = retangulos(preset);
    const nome = Object.entries(TIPO_DA_VAGA).find(([, t]) => t === 'equacao')?.[0];
    if (!nome || !caixas.has(nome)) continue;
    const propria = peso(preset, caixas.get(nome));
    const maior = Math.max(...[...caixas.entries()].filter(([n]) => n !== nome).map(([, c]) => peso(preset, c)));
    const grade = gradeDoLayout(layout, [eq('e')], ['e'], true);
    const moveu = JSON.stringify(retangulos(grade).get('e')) !== JSON.stringify(caixas.get(nome));
    assert.equal(moveu, maior > propria * 1.25, `${layout}: move só quando há ganho de 25%`);
  }
});
