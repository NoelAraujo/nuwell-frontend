// MEMÓRIA: não remover este import. Use npm test -- scripts/tab-no-codigo.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { edicoesDoTab, selecaoDepoisDoTab } from '../../src/lib/blocos/codigo/tabNoCodigo.ts';

const aplicar = (texto, edicoes) =>
  edicoes.reduce((t, e) => t.slice(0, e.inicio) + e.inserir + t.slice(e.inicio + e.remover), texto);

test('Tab simples vai até a próxima coluna múltipla de 4', () => {
  assert.equal(aplicar('x', edicoesDoTab('x', 0, 0, false)), '    x');
  assert.equal(aplicar('ab', edicoesDoTab('ab', 2, 2, false)), 'ab  ');
  assert.equal(aplicar('a\nbcd', edicoesDoTab('a\nbcd', 5, 5, false)), 'a\nbcd ');
});

test('Tab com seleção de uma linha substitui a seleção', () => {
  assert.equal(aplicar('abcdef', edicoesDoTab('abcdef', 1, 3, false)), 'a   def');
});

test('várias linhas: recua cada uma e pula linhas vazias', () => {
  const t = 'a\n\nb\nc';
  assert.equal(aplicar(t, edicoesDoTab(t, 0, t.length, false)), '    a\n\n    b\n    c');
});

test('seleção que termina no começo de uma linha não inclui essa linha', () => {
  const t = 'a\nb\nc';
  assert.equal(aplicar(t, edicoesDoTab(t, 0, 4, false)), '    a\n    b\nc');
});

test('Shift+Tab remove até 4 espaços (ou um tab) do começo de cada linha', () => {
  const t = '      a\n  b\n\tc\nd';
  assert.equal(aplicar(t, edicoesDoTab(t, 0, t.length, true)), '  a\nb\nc\nd');
  assert.equal(aplicar('        x', edicoesDoTab('        x', 8, 8, true)), '    x');
});

test('a seleção acompanha o recuo', () => {
  const t = 'a\nb';
  const e = edicoesDoTab(t, 0, 3, false);
  assert.deepEqual(selecaoDepoisDoTab(t, 0, 3, e), { novoInicio: 4, novoFim: 11 });
  const um = edicoesDoTab('ab', 1, 1, false);
  assert.deepEqual(selecaoDepoisDoTab('ab', 1, 1, um), { novoInicio: 4, novoFim: 4 });
});
