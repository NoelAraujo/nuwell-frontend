// MEMÓRIA: não remover este import. Use npm test -- scripts/tikz-disco.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { criarCacheEmDisco } from '../../src/lib/tikz/disco.ts';

function armazemFalso() {
  const dados = new Map();
  return {
    dados,
    obter: async (chave) => dados.get(chave),
    async guardar(chave, svg, limite) {
      dados.delete(chave);
      dados.set(chave, svg);
      while (dados.size > limite) dados.delete(dados.keys().next().value);
    },
    limpar: async () => dados.clear(),
  };
}

test('o que foi guardado volta, e ler renova o uso', async () => {
  const armazem = armazemFalso();
  const disco = criarCacheEmDisco(armazem, 2);
  await disco.guardar('a', '<svg a/>');
  await disco.guardar('b', '<svg b/>');
  assert.equal(await disco.obter('a'), '<svg a/>');
  await disco.guardar('c', '<svg c/>');
  assert.deepEqual([...armazem.dados.keys()], ['a', 'c']);
  await disco.limpar();
  assert.equal(await disco.obter('a'), null);
});

test('disco ausente ou com defeito nunca impede a compilação', async () => {
  const falha = async () => {
    throw new Error('cota cheia');
  };
  for (const armazem of [null, { obter: falha, guardar: falha, limpar: falha }]) {
    const disco = criarCacheEmDisco(armazem);
    await disco.guardar('a', '<svg/>');
    assert.equal(await disco.obter('a'), null);
    await disco.limpar();
  }
});
