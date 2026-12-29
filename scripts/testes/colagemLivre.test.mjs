import '../exigir-limite-memoria.mjs';
// MEMÓRIA: não remover este import. Execute via npm test -- scripts/colagemLivre.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import test from 'node:test';
import assert from 'node:assert/strict';
import { classificarColagem, posicaoParaColagem } from '../../src/lib/deck/classificarColagem.ts';

test('reconhece equações e preserva linguagem e indentação do código', () => {
  assert.equal(classificarColagem('$$ x^2 $$').data.latex, 'x^2');
  assert.equal(classificarColagem('\\frac{1}{2}').type, 'equacao');
  assert.deepEqual(classificarColagem('```python\n  print(1)\n```').data, { linguagem: 'python', codigo: '  print(1)' });
});

test('distingue lista, vídeo e texto comum', () => {
  assert.deepEqual(classificarColagem('1. A\n2. B').data.itens, ['A', 'B']);
  assert.equal(classificarColagem('https://youtu.be/abcdefghijk').type, 'video');
  assert.equal(classificarColagem('https://vimeo.com/123456789').type, 'video');
  assert.equal(classificarColagem('# título').type, 'texto');
});

test('encaixa o bloco no espaço restante do slide', () => {
  assert.deepEqual(posicaoParaColagem('texto', [[0, 0, 60, 100], [60, 0, 40, 80]]), [60, 80, 40, 20]);
});

test('Excel: preserva células vazias, vírgulas decimais e quebras dentro de aspas', () => {
  const texto = 'Produto\tPreço\tNota\r\nArroz\t12,50\t"duas\nlinhas"\r\nFeijão\t\t\r\n';
  assert.deepEqual(classificarColagem(texto), {
    type: 'tabela',
    data: {
      cabecalhos: ['Produto', 'Preço', 'Nota'],
      linhas: [['Arroz', '12,50', 'duas\nlinhas'], ['Feijão', '', '']],
    },
  });
  assert.equal(classificarColagem('Uma frase, com vírgula').type, 'texto');
  assert.equal(classificarColagem('```ts\n\treturn 1;\n```').type, 'codigo');
});
