import '../exigir-limite-memoria.mjs';
// MEMÓRIA: não remover este import. Execute via npm test -- scripts/colagemDocumento.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import { opcoesColagem, deslocarGrupo } from '../../src/lib/deck/opcoesColagem.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { separarDocumento } from '../../src/lib/deck/colagemDocumento.ts';

test('separa títulos, parágrafos e lista sem quebrar seus itens', () => {
  const blocos = separarDocumento('# Aula\n\nIntrodução.\nContinua.\n\n- Um\n- Dois');
  assert.deepEqual(blocos.map((b) => b.type), ['titulo', 'texto', 'lista']);
  assert.deepEqual(blocos[2]?.data.itens, ['Um', 'Dois']);
});

test('mantém código cercado como bloco único e não divide colagem simples', () => {
  const blocos = separarDocumento('Antes\n\n```js\nconst x = 1;\nconst y = 2;\n```\n\nDepois');
  assert.deepEqual(blocos.map((b) => b.type), ['texto', 'codigo', 'texto']);
  assert.equal(blocos[1]?.data.codigo, 'const x = 1;\nconst y = 2;');
  assert.deepEqual(separarDocumento('Uma frase só.'), []);
});

test('CSV com aspas e decimais preserva os dados nas quatro alternativas', () => {
  const opcoes = opcoesColagem('Item;Preço\n"A;B";1,50\nC;2,70', '');
  assert.deepEqual(opcoes.map((o) => o.blocos[0].type), ['tabela', 'tabela', 'figura', 'texto']);
  assert.equal(opcoes[1].blocos[0].data.grafico.ativo, true);
  assert.deepEqual(opcoes[1].blocos[0].data.linhas[0], ['A;B', '1,50']);
});

test('oferece acrescentar linhas preservando a tabela e gráfico originais', () => {
  const alvo = { id: 'x', type: 'tabela', data: { cabecalhos: ['A', 'B'], linhas: [['a','1']], grafico: { ativo: true, tipo: 'pizza' } } };
  const opcoes = opcoesColagem('A\tB\nb\t2', '', alvo);
  assert.equal(opcoes[0].nome, 'Atualizar gráfico');
  assert.deepEqual(opcoes[1].blocos[0].data.linhas, [['a','1'],['b','2']]);
  assert.equal(alvo.data.linhas.length, 1);
});

test('cópias sucessivas movem o grupo sem alterar o espaçamento', () => {
  const blocos = [{pos:[10,20,30,10]}, {pos:[50,20,20,10]}];
  assert.deepEqual(deslocarGrupo(blocos, 2).map((b) => b.pos), [[16,26,30,10],[56,26,20,10]]);
});

test('reconhece listas aninhadas, Markdown, linguagens, diagramas e séries', () => {
  const dados = (texto) => opcoesColagem(texto, '')[0].blocos[0].data;
  assert.equal(dados('- A\n  - B').estrutura[0].filhos[0].texto, 'B');
  assert.deepEqual(dados('| A | B |\n| --- | --- |\n| x | 2 |').linhas, [['x','2']]);
  assert.equal(dados('print(42)').linguagem, 'python');
  assert.equal(dados('const x = 2;').linguagem, 'javascript');
  assert.equal(dados('“Oi” — Ana').fonte, 'Ana');
  assert.ok(dados('flowchart TD\nA-->B').mermaid);
  assert.ok(dados('\\begin{tikzpicture}\\end{tikzpicture}').tikz);
  for (const v of ['y = sin(x)', '(1,2), (3,4)', '1, 2, 3']) {
    assert.ok(opcoesColagem(v, '').some((o) => o.nome === 'Gráfico'), v);
  }
});

test('oferece slides e preserva fórmula multilinha num documento longo', () => {
  const opcoes = opcoesColagem('# Aula\n\nA\n\n$$\nx+y\n$$\n\nB\n\nC', '');
  assert.equal(opcoes[0].blocos[2].data.latex, 'x+y');
  assert.ok(opcoes.some((o) => o.slides));
});
