// MEMÓRIA: não remover este import. Use npm test -- scripts/vagas.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
// Áreas reservadas da composição ("manter áreas vazias"): `Grade.vagas`.
// Rodar: node --test scripts/vagas.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  VAZIO,
  distribuir,
  inserirJunto,
  moverParaVaga,
  ordemDeLeitura,
  remover,
  retangulos,
  semVagas,
  validarGrade,
} from '../../src/lib/deck/grade.ts';
import { PRESETS, gradeDoLayout } from '../../src/lib/deck/presets.ts';
import { apagarBloco, criarBloco } from '../../src/lib/deck/editar.ts';
import { abrir, paraNDJSON, validar } from '../../src/lib/deck/ndjson.ts';

const titulo = { id: 'title', type: 'titulo', data: { titulo: 'Um título', subtitulo: '' } };
const linhas = (g) => g.areas.map((l) => l.join(' '));
const slideCom = (grid, blocks = [titulo], layout = 'grid-four') => ({
  id: 1,
  layout,
  square: false,
  category: '',
  number: '01',
  footer: '',
  blocks,
  grid,
});

test('layout com um bloco só: sem a opção ele ocupa tudo; com ela as outras áreas ficam reservadas', () => {
  const cheio = gradeDoLayout('grid-four', [titulo], ['title']);
  assert.deepEqual(linhas(cheio), ['title title', 'title title']);
  assert.equal(cheio.vagas, undefined);

  const reservado = gradeDoLayout('grid-four', [titulo], ['title'], true);
  assert.deepEqual(linhas(reservado), ['title .', '. .']);
  assert.deepEqual(reservado.vagas, [
    { c0: 1, c1: 2, l0: 0, l1: 1 },
    { c0: 0, c1: 1, l0: 1, l1: 2 },
    { c0: 1, c1: 2, l0: 1, l1: 2 },
  ]);
  assert.deepEqual(validarGrade(reservado), []);
});

test('a vaga do mesmo tipo recebe o bloco; as áreas reservadas guardam o desenho do preset', () => {
  const g = gradeDoLayout('bento', [titulo], ['title'], true);
  const preset = retangulos(PRESETS.bento);
  assert.deepEqual(retangulos(g).get('title'), preset.get('title'));
  assert.equal(g.vagas.length, 7);
  assert.deepEqual(
    g.vagas.find((v) => v.c0 === 3 && v.l0 === 1),
    preset.get('photo'),
  );
  assert.deepEqual(validarGrade(g), []);
});

test('bloco novo ocupa a próxima área reservada, sem dividir a do vizinho', () => {
  let g = gradeDoLayout('grid-four', [titulo], ['title'], true);
  g = inserirJunto(g, 'texto', 'title', true);
  assert.deepEqual(linhas(g), ['title texto', '. .']);
  g = inserirJunto(g, 'figura', null, false, 1);
  assert.deepEqual(linhas(g), ['title texto', '. figura']);
  g = inserirJunto(g, 'lista', 'figura', true);
  assert.deepEqual(linhas(g), ['title texto', 'lista figura']);
  assert.deepEqual(g.vagas, []);
  // Acabaram as áreas: volta a dividir a do vizinho, e a composição continua "mantida".
  g = inserirJunto(g, 'extra', 'lista', true);
  assert.deepEqual(validarGrade(g), []);
  assert.ok(retangulos(g).has('extra'));
  assert.deepEqual(g.vagas, []);
});

test('apagar um bloco deixa a área dele reservada; trocar e arrastar não mexem nas reservas', () => {
  let g = gradeDoLayout('grid-four', [titulo], ['title'], true);
  g = inserirJunto(g, 'texto', 'title', true);
  const antes = g.vagas;
  assert.deepEqual(distribuir(g, ['texto', 'title']).vagas, antes);
  g = remover(g, 'title');
  assert.deepEqual(linhas(g), ['. texto', '. .']);
  assert.deepEqual(g.vagas[0], { c0: 0, c1: 1, l0: 0, l1: 1 });
  assert.equal(g.vagas.length, 3);
  assert.deepEqual(validarGrade(g), []);
});

test('mover para uma área reservada troca o bloco de lugar com ela', () => {
  const g = moverParaVaga(gradeDoLayout('grid-four', [titulo], ['title'], true), 'title', 2);
  assert.deepEqual(linhas(g), ['. .', '. title']);
  assert.equal(g.vagas.length, 3);
  assert.deepEqual(g.vagas[0], { c0: 0, c1: 1, l0: 0, l1: 1 });
  assert.deepEqual(validarGrade(g), []);
});

test('desligar entrega as áreas aos vizinhos', () => {
  let g = gradeDoLayout('grid-four', [titulo], ['title'], true);
  g = inserirJunto(g, 'texto', 'title', true);
  const fechado = semVagas(g);
  assert.equal(fechado.vagas, undefined);
  assert.deepEqual(linhas(fechado), ['title texto', 'title texto']);
  assert.deepEqual(validarGrade(fechado), []);
});

test('slide: criar, apagar o último bloco e recriar mantêm a composição', () => {
  let slide = slideCom(gradeDoLayout('grid-four', [titulo], ['title'], true));
  ({ slide } = criarBloco(slide, 'texto', null, {}, 'pt-BR', 2));
  assert.deepEqual(linhas(slide.grid), ['title .', '. texto']);
  ({ slide } = apagarBloco(slide, 'texto'));
  ({ slide } = apagarBloco(slide, 'title'));
  assert.equal(slide.blocks.length, 0);
  assert.equal(slide.grid.vagas.length, 4);
  assert.ok(slide.grid.areas.flat().every((nome) => nome === VAZIO));
  ({ slide } = criarBloco(slide, 'texto'));
  assert.deepEqual(linhas(slide.grid), ['texto .', '. .']);
  assert.deepEqual(ordemDeLeitura(slide.grid), ['texto']);
});

test('o arquivo guarda as áreas reservadas e recusa as que não são vazias', () => {
  const slide = slideCom(gradeDoLayout('grid-four', [titulo], ['title'], true));
  const texto = paraNDJSON({ titulo: 'Vagas', slides: [slide] });
  const lido = abrir(texto);
  assert.ok(lido.ok, lido.erro);
  assert.deepEqual(lido.deck.slides[0].grid.vagas, slide.grid.vagas);
  assert.equal(paraNDJSON(lido.deck), texto);

  const ruim = slideCom({ ...slide.grid, vagas: [{ c0: 0, c1: 1, l0: 0, l1: 1 }] });
  assert.match(validar({ titulo: 'Vagas', slides: [ruim] }).erros.join(), /cobre uma célula ocupada/);
  const fora = slideCom({ ...slide.grid, vagas: [{ c0: 1, c1: 5, l0: 0, l1: 1 }] });
  assert.match(validar({ titulo: 'Vagas', slides: [fora] }).erros.join(), /fora da grade/);
});

test('“Uma coluna” guarda a escolha (lista vazia) e a composição em grade seguinte já vem com as áreas', () => {
  const coluna = gradeDoLayout('coluna', [titulo], ['title'], true);
  assert.deepEqual(coluna.vagas, []);
  assert.deepEqual(validarGrade(coluna), []);
  const lido = abrir(paraNDJSON({ titulo: 'Vagas', slides: [slideCom(coluna, [titulo], 'coluna')] }));
  assert.ok(lido.ok, lido.erro);
  assert.deepEqual(lido.deck.slides[0].grid.vagas, []);
  assert.deepEqual(inserirJunto(coluna, 'texto', 'title', true).vagas, []);
  assert.deepEqual(remover(inserirJunto(coluna, 'texto', 'title', true), 'texto').vagas, []);
});
