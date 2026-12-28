import './exigir-limite-memoria.mjs';
// Memória: rode só pelo limitador (`npm test -- scripts/abre-espaco.test.mjs`).
import test from 'node:test';
import assert from 'node:assert/strict';
import { abrir, serializar } from '../src/lib/deck/ndjson.ts';

test('a marca "abre espaço" sobrevive a abrir e salvar', () => {
  const linhas = [
    { f: 'nuwell/deck/1', v: 3, t: 'a' },
    { i: 's0000001', T: 'slide', d: {}, g: { base: 'stack', linhas: [1], areas: [['b1']], colunas: [1] } },
    { i: 'b1', T: 'texto', d: { texto: 'x' }, abreEspaco: true },
  ];
  const aberto = abrir(linhas.map((l) => JSON.stringify(l)).join('\n'));
  assert.equal(aberto.ok, true, JSON.stringify(aberto));
  assert.equal(aberto.deck.slides[0].blocks[0].abreEspaco, true);
  assert.match(JSON.stringify(serializar(aberto.deck)), /"abreEspaco":true/);
});
