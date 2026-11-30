// MEMÓRIA: não remover este import. Use npm test -- scripts/grade.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
// Testes da grade do slide (src/lib/deck/grade.ts). Rodar: node --test scripts/grade.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  distribuir,
  gradeDeTexto,
  inserirJunto,
  ordemDeLeitura,
  remover,
  retangulos,
  trocar,
  validarGrade,
  cssDaGrade,
} from '../src/lib/deck/grade.ts';

const bento = () =>
  gradeDeTexto(
    [1.45, 0.95, 0.95, 1.05],
    [1, 1.2, 1],
    ['title intro intro intro', 'title percent time photo', 'equation list quote photo'],
  );
const linhas = (g) => g.areas.map((l) => l.join(' '));

test('valida retângulos e recusa área em L, pesos e tamanhos errados', () => {
  assert.deepEqual(validarGrade(bento()), []);
  assert.match(validarGrade(gradeDeTexto([1, 1], [1, 1], ['a a', 'a b'])).join(), /"a" não forma um retângulo/);
  assert.match(validarGrade(gradeDeTexto([1, 0], [1], ['a b'])).join(), /maior que zero/);
  assert.match(validarGrade(gradeDeTexto([1, 1], [1], ['a b c'])).join(), /3 nomes/);
});

test('ordem de leitura: de cima para baixo, da esquerda para a direita', () => {
  assert.deepEqual(ordemDeLeitura(bento()), [
    'title',
    'intro',
    'percent',
    'time',
    'photo',
    'equation',
    'list',
    'quote',
  ]);
});

test('trocar e distribuir só mudam quem ocupa cada área', () => {
  assert.deepEqual(linhas(trocar(bento(), 'title', 'photo'))[0], 'photo intro intro intro');
  const g = distribuir(bento(), ['intro', 'percent', 'title', 'time', 'photo', 'equation', 'list', 'quote']);
  assert.deepEqual(linhas(g), ['intro percent percent percent', 'intro title time photo', 'equation list quote photo']);
  assert.deepEqual(validarGrade(g), []);
});

test('remover passa a área para um vizinho que continua retângulo', () => {
  const g = remover(bento(), 'time');
  assert.deepEqual(linhas(g)[1], 'title percent percent photo');
  assert.deepEqual(validarGrade(g), []);
  assert.equal(retangulos(g).has('time'), false);
});

test('remover divide o buraco entre vizinhos empilhados', () => {
  const g = remover(bento(), 'photo'); // photo: coluna 4, linhas 2 e 3
  assert.deepEqual(linhas(g), ['title intro intro intro', 'title percent time time', 'equation list quote quote']);
  assert.deepEqual(validarGrade(g), []);
  const sozinho = remover(gradeDeTexto([1, 1], [1, 1], ['a b', 'a c']), 'a'); // b e c, cada um na sua linha
  assert.deepEqual(linhas(sozinho), ['b b', 'c c']);
});

test('inserir junto divide a área do vizinho, antes ou depois', () => {
  const depois = inserirJunto(bento(), 'novo', 'intro', true); // intro tem 3 colunas: divide 2 + 1
  assert.deepEqual(linhas(depois)[0], 'title intro intro novo');
  const antes = inserirJunto(bento(), 'novo', 'photo', false); // photo: 1 coluna x 2 linhas, mais alta que larga? decide pelo peso
  assert.deepEqual(validarGrade(antes), []);
  assert.ok(ordemDeLeitura(antes).indexOf('novo') < ordemDeLeitura(antes).indexOf('photo'));
  const celula = inserirJunto(bento(), 'novo', 'percent', true); // uma célula só: a faixa duplica
  assert.deepEqual(validarGrade(celula), []);
  assert.equal(celula.colunas.length, 5);
  assert.deepEqual(retangulos(celula).get('intro'), { c0: 1, c1: 5, l0: 0, l1: 1 });
});

test('inserir num slide vazio ocupa a grade', () => {
  assert.deepEqual(linhas(inserirJunto({ colunas: [], linhas: [], areas: [] }, 'a', null, true)), ['a']);
  assert.deepEqual(linhas(inserirJunto(gradeDeTexto([1, 1], [1], ['x .']), 'a', null, true)), ['x a']);
});

test('grade com rolagem: inserir abre linha, remover tira a linha, linhas na altura do conteúdo', () => {
  const coluna = { ...gradeDeTexto([1], [1, 1, 1], ['a', 'b', 'c']), rolagem: true };
  assert.deepEqual(linhas(inserirJunto(coluna, 'n', 'a', true)), ['a', 'n', 'b', 'c']);
  assert.deepEqual(linhas(inserirJunto(coluna, 'n', 'c', true)), ['a', 'b', 'c', 'n']);
  assert.deepEqual(linhas(inserirJunto(coluna, 'n', 'a', false)), ['n', 'a', 'b', 'c']);
  const sem = remover(coluna, 'b');
  assert.deepEqual(linhas(sem), ['a', 'c']);
  assert.equal(sem.linhas.length, 2);
  assert.equal(sem.rolagem, true);
  assert.equal(cssDaGrade(coluna).rows, 'max-content max-content max-content');
  assert.deepEqual(linhas(distribuir(coluna, ['c', 'a', 'b'])), ['c', 'a', 'b']);
});

test('css da grade', () => {
  assert.equal(cssDaGrade(bento()).areas.split('" "').length, 3);
  assert.equal(cssDaGrade(bento()).columns, '1.45fr 0.95fr 0.95fr 1.05fr');
});

test('rolagem: remover o único bloco visível deixa uma célula vazia, não uma grade sem linhas', async () => {
  const { remover, validarGrade, VAZIO } = await import('../src/lib/deck/grade.ts');
  const grade = { colunas: [1], linhas: [1], areas: [['a']], rolagem: true };
  const nova = remover(grade, 'a');
  assert.deepEqual(validarGrade(nova), []);
  assert.deepEqual(nova.areas, [[VAZIO]]);
  assert.deepEqual(nova.linhas, [1]);
  assert.equal(nova.rolagem, true);
  // com duas colunas a célula vazia ocupa a largura toda
  const larga = remover({ colunas: [1, 1], linhas: [1], areas: [['a', 'a']], rolagem: true }, 'a');
  assert.deepEqual(larga.areas, [[VAZIO, VAZIO]]);
  assert.deepEqual(validarGrade(larga), []);
});
