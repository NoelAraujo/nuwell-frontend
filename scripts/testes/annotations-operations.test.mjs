// MEMÓRIA: não remover este import. Use npm test -- scripts/annotations-operations.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { transacao } from '../../src/lib/deck/operacoes.ts';
import { abrir, paraNDJSON } from '../../src/lib/deck/ndjson.ts';

const documento = () => ({
  estilo: 'proximos',
  alvos: [{ id: 'segundo', seletor: { tipo: 'trecho', inicio: 2, fim: 3, latex: 'x' } }],
  comentarios: [{ id: 'nota', alvo: 'segundo', titulo: 'Segunda ocorrência' }],
});
const fixture = () => ({
  titulo: 'Regressão',
  slides: [
    {
      id: 1,
      layout: 'coluna',
      square: false,
      category: 'Anotações',
      number: '1',
      footer: '',
      blocks: [{ id: 'eq', type: 'equacao', data: { latex: 'x+x', legenda: '', anotacoesEquacao: documento() } }],
      grid: { colunas: [1], linhas: [1], areas: [['eq']] },
    },
  ],
});
const alterar = (latex) => ({ op: 'set', s: 's0000001', i: 'eq', d: { latex } });

test('operações externas deslocam a ocorrência correta e sobrevivem à gravação', () => {
  for (const prefix of ['a+', '😀+', '\\alpha+']) {
    const original = fixture(),
      before = JSON.stringify(original);
    const result = transacao(original, [alterar(prefix + 'x+x')]);
    assert.equal(result.ok, true, result.erro);
    const reopened = abrir(paraNDJSON(result.deck));
    assert.equal(reopened.ok, true, reopened.erro);
    const target = reopened.deck.slides[0].blocks[0].data.anotacoesEquacao.alvos[0];
    assert.deepEqual(target.seletor, {
      tipo: 'trecho',
      inicio: Array.from(prefix).length + 2,
      fim: Array.from(prefix).length + 3,
      latex: 'x',
    });
    assert.equal(JSON.stringify(original), before);
  }
});

test('remoção do termo preserva a nota como pendência explícita', () => {
  const result = transacao(fixture(), [alterar('x+')]);
  assert.equal(result.ok, true, result.erro);
  const doc = result.deck.slides[0].blocks[0].data.anotacoesEquacao;
  assert.equal(doc.alvos[0].seletor.tipo, 'pendente');
  assert.deepEqual(doc.comentarios, documento().comentarios);
  assert.equal(abrir(paraNDJSON(result.deck)).ok, true);
});

test('referência inválida em transação composta não modifica nenhum dado da origem', () => {
  const original = fixture(),
    before = JSON.stringify(original);
  const invalid = documento();
  invalid.comentarios[0].alvo = 'inexistente';
  const result = transacao(original, [
    alterar('y+x+x'),
    { op: 'set', s: 's0000001', i: 'eq', d: { anotacoesEquacao: invalid } },
  ]);
  assert.equal(result.ok, false);
  assert.equal(JSON.stringify(original), before);
});

test('editor enviando dados completos reconcilia o documento que ainda não foi alterado', () => {
  const deck = fixture();
  const result = transacao(deck, [
    { op: 'set', s: 's0000001', i: 'eq', d: { ...deck.slides[0].blocks[0].data, latex: 'a+x+x' } },
  ]);
  assert.equal(result.ok, true, result.erro);
  assert.equal(result.deck.slides[0].blocks[0].data.anotacoesEquacao.alvos[0].seletor.inicio, 4);
});
