// MEMÓRIA: não remover este import. Use npm test -- scripts/workspace-search.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { searchScore } from '../../src/lib/workspace/search.ts';

test('texto exato mantém caixa, acento e trecho literal', () => {
  assert.equal(searchScore('Introdução à Física', 'Introdução', 'exact'), 90);
  assert.equal(searchScore('Introdução à Física', 'introdução', 'exact'), 0);
  assert.equal(searchScore('Introdução à Física', 'Introducao', 'exact'), 0);
});

test('busca aproximada ignora acentos e corrige erros pequenos', () => {
  assert.ok(searchScore('Introdução à Física', 'introducao', 'fuzzy') > 0);
  assert.ok(searchScore('Introdução à Física', 'introduco', 'fuzzy') > 0);
  assert.ok(searchScore('Introdução à Física', 'intorducao', 'fuzzy') > 0);
});
