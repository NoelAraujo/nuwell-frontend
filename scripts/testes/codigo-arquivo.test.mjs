// MEMÓRIA: não remover este import. Execute via npm test -- scripts/codigo-arquivo.test.mjs.
import '../exigir-limite-memoria.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  interpretarArquivoCodigo,
  linguagemDoArquivo,
  LIMITE_BYTES_ARQUIVO_CODIGO,
} from '../../src/lib/blocos/codigo/arquivoCodigo.ts';

const bytes = (texto) => new TextEncoder().encode(texto);

test('a extensão define a linguagem; desconhecida devolve null', () => {
  assert.equal(linguagemDoArquivo('busca.py'), 'python');
  assert.equal(linguagemDoArquivo('A.CPP'), 'cpp');
  assert.equal(linguagemDoArquivo('notas.txt'), '');
  assert.equal(linguagemDoArquivo('Makefile'), null);
  assert.equal(linguagemDoArquivo('x.desconhecida'), null);
  assert.equal(linguagemDoArquivo('constructor'), null);
});

test('texto vira código preservando acentos, tabs e normalizando CRLF e BOM', () => {
  const r = interpretarArquivoCodigo('a.py', bytes('﻿print("ação")\r\n\tx = 1\r\n'));
  assert.equal(r.ok, true);
  assert.equal(r.arquivo.codigo, 'print("ação")\n\tx = 1\n');
  assert.equal(r.arquivo.linguagem, 'python');
});

test('recusa arquivo grande, binário e vazio', () => {
  assert.deepEqual(interpretarArquivoCodigo('a.py', new Uint8Array(LIMITE_BYTES_ARQUIVO_CODIGO + 1)), {
    ok: false,
    erro: 'grande',
  });
  assert.deepEqual(interpretarArquivoCodigo('a.bin', new Uint8Array([65, 0, 66])), { ok: false, erro: 'binario' });
  assert.deepEqual(interpretarArquivoCodigo('a.py', bytes('  \n')), { ok: false, erro: 'vazio' });
});
