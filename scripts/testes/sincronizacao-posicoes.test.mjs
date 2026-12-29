// MEMÓRIA: não remover este import. Use npm test -- scripts/sincronizacao-posicoes.test.mjs.
import '../exigir-limite-memoria.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { abrir, paraNDJSON } from '../../src/lib/deck/ndjson.ts';
import { diferenciarDecks, transacao } from '../../src/lib/deck/operacoes.ts';

const deck = (bloco) =>
  abrir(
    [
      { f: 'nuwell/deck/1', v: 3, t: 'Posições' },
      { i: 's0000001', T: 'slide', d: {}, g: { base: 'coluna', colunas: [1], linhas: [1], areas: [['.']] } },
      { i: 'a', T: 'texto', d: { texto: 'um' }, ...bloco },
    ]
      .map((r) => JSON.stringify(r))
      .join('\n') + '\n',
  ).deck;

test('mover, soltar da posição livre e fixar um bloco chegam ao arquivo', () => {
  const casos = [
    [{ pos: [10, 10, 30, 30] }, { pos: [50, 20, 30, 30] }],
    [{ pos: [10, 10, 30, 30] }, {}],
    [{ pos: [10, 10, 30, 30] }, { pos: [10, 10, 30, 30], pinned: true }],
  ];
  for (const [de, para] of casos) {
    const antes = deck(de),
      depois = deck(para);
    const gravado = transacao(antes, diferenciarDecks(antes, depois));
    assert.ok(gravado.ok, gravado.erro);
    assert.equal(paraNDJSON(gravado.deck), paraNDJSON(depois));
  }
});
