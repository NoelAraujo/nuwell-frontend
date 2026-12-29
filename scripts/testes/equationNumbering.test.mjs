// MEMÓRIA: não remover este import. Use npm test -- scripts/equationNumbering.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { labelsDasEquacoes, numerarEquacoes } from '../../src/lib/math/equationNumbering.ts';

function slide(id, blocks) {
  return {
    id,
    number: String(id).padStart(2, '0'),
    layout: 'coluna',
    square: false,
    category: 'Matemática',
    footer: '',
    blocks,
    grid: { colunas: [1], linhas: [1], areas: [blocks.map((b) => b.id)] },
  };
}
function equacao(id, extra = {}) {
  return { id, type: 'equacao', data: { latex: 'x=1', legenda: '', ...extra } };
}

test('numera só equações com `numerada`, na ordem do documento e entre slides', () => {
  const slides = [
    slide(1, [equacao('a', { numerada: true }), { id: 't', type: 'texto', data: { texto: 'oi' } }, equacao('b')]),
    slide(2, [equacao('c', { numerada: true }), equacao('d', { numerada: true })]),
  ];
  const numeros = numerarEquacoes(slides);
  assert.deepEqual(
    [...numeros.entries()],
    [
      ['a', 1],
      ['c', 2],
      ['d', 3],
    ],
  );
});

test('equação com gráfico ativo é figura e não consome número', () => {
  const slides = [
    slide(1, [equacao('a', { numerada: true, grafico: { ativo: true } }), equacao('b', { numerada: true })]),
  ];
  assert.deepEqual([...numerarEquacoes(slides).entries()], [['b', 1]]);
});

test('o rascunho do estúdio substitui os dados persistidos do mesmo bloco', () => {
  const slides = [slide(1, [equacao('a', { numerada: true }), equacao('b')])];
  const rascunho = equacao('b', { numerada: true });
  assert.equal(numerarEquacoes(slides).get('b'), undefined);
  assert.equal(numerarEquacoes(slides, rascunho).get('b'), 2);
});

test('labels: primeiro bloco reivindica o rótulo; duplicatas apontam o dono', () => {
  const slides = [
    slide(1, [equacao('a', { label: 'eq:um' }), equacao('b', { label: ' eq:um ' })]),
    slide(2, [equacao('c', { label: 'eq:dois' })]),
  ];
  const labels = labelsDasEquacoes(slides);
  assert.equal(labels.get('eq:um'), 'a');
  assert.equal(labels.get('eq:dois'), 'c');
  assert.equal(labels.size, 2);
});
