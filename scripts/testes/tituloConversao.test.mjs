// MEMÓRIA: não remover este import. Use npm test -- scripts/tituloConversao.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { textoDoTituloConvertido } from '../../src/lib/blocos/titulo/adaptador.ts';

test('converter título em texto separa título e subtítulo por quebra real', () => {
  const texto = textoDoTituloConvertido({ title: 'Título', subtitle: 'Subtítulo' });
  assert.equal(texto, 'Título\n\nSubtítulo');
  assert.ok(!texto.includes('\\n'), 'não pode conter a sequência literal \\n');
});

test('converter título sem subtítulo não deixa linhas em branco no fim', () => {
  assert.equal(textoDoTituloConvertido({ title: 'Só título', subtitle: '' }), 'Só título');
});
