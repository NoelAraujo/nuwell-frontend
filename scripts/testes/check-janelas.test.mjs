// MEMÓRIA: não remover este import. Use npm test -- scripts/check-janelas.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findStorageViolations } from '../checks/check-janelas.mjs';

test('reprova acesso direto ao armazenamento, inclusive por janela e por texto', () => {
  for (const source of [
    "const bruto = localStorage.getItem('x');",
    "sessionStorage.setItem('x', 'y');",
    "window.localStorage.removeItem('x');",
    "globalThis['sessionStorage'].clear();",
    "const area = window['localStorage'];",
  ])
    assert.equal(findStorageViolations(source).length, 1, source);
});

test('não acusa quem só cita o armazenamento na documentação', () => {
  for (const source of [
    '// mora no localStorage, com o recorte do overlay-pos\nconst area = adaptador;',
    '/* geometria = preferência no `localStorage`; sessão no `sessionStorage` */\nconst x = 1;',
    'const area = armazenamentoLocal();',
  ])
    assert.deepEqual(findStorageViolations(source), [], source);
});

test('reporta a linha certa depois de um comentário de várias linhas', () => {
  assert.equal(findStorageViolations('/* nota\n   longa */\nlocalStorage.clear()')[0].line, 3);
});
