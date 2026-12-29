// MEMÓRIA: não remover este import. Use npm test -- scripts/proporcao-apresentacao.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { armazenamentoEmMemoria } from '../../src/lib/windows/armazenamento.ts';
import {
  PRESENTATION_PROPORTION_KEY,
  gravarProporcaoApresentacao,
  lerProporcaoApresentacao,
  normalizarProporcaoApresentacao,
} from '../../src/lib/state/presentationProportion.ts';

test('proporção da apresentação: padrão "tela" e entradas inválidas voltam ao padrão', () => {
  for (const raw of [
    null,
    '',
    '{broken',
    '[]',
    '"slide"',
    '{}',
    'null',
    '{"mode":"janela"}',
    '{"mode":1}',
    '{"mode":null}',
    '{"modo":"slide"}',
  ])
    assert.equal(normalizarProporcaoApresentacao(raw), 'tela', `entrada ${JSON.stringify(raw)}`);
  assert.equal(normalizarProporcaoApresentacao('{"mode":"tela"}'), 'tela');
  assert.equal(normalizarProporcaoApresentacao('{"mode":"slide"}'), 'slide');
});

test('proporção da apresentação persiste pelo adaptador e recusa valor inválido sem sobrescrever', () => {
  const storage = armazenamentoEmMemoria();
  assert.equal(lerProporcaoApresentacao(storage), 'tela');
  assert.equal(gravarProporcaoApresentacao(storage, 'slide'), 'slide');
  assert.equal(storage.ler(PRESENTATION_PROPORTION_KEY), '{"mode":"slide"}');
  assert.equal(lerProporcaoApresentacao(storage), 'slide');
  assert.throws(() => gravarProporcaoApresentacao(storage, 'janela'), /Invalid presentation proportion/);
  assert.equal(storage.ler(PRESENTATION_PROPORTION_KEY), '{"mode":"slide"}');
  assert.equal(gravarProporcaoApresentacao(storage, 'tela'), 'tela');
  assert.equal(lerProporcaoApresentacao(storage), 'tela');
});
