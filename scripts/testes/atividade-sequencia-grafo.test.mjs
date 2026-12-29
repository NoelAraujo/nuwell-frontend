import '../exigir-limite-memoria.mjs';
// Memória: rode só com `npm test -- scripts/atividade-sequencia-grafo.test.mjs`.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  gabaritoDoAlgoritmo,
  htmlDoMapa,
  lerMapa,
  lerSequencia,
  mapaDoGrafo,
  agruparRespostas,
  acessosPorVertice,
  faixasDeCalor,
} from '../../src/lib/blocos/atividade/sequenciaGrafo.ts';
import { serializarEnunciadoAtividade, montarPedidoAtividade } from '../../src/lib/blocos/atividade/enunciado.ts';
import { sanitizarEnunciadoHtml } from '../../src/lib/blocos/atividade/aluno/sanitizarEnunciado.ts';
import { validarDadosAtividade } from '../../src/lib/blocos/atividade/modelo.ts';
import { parsearBlocoAtividadeMarkdown } from '../../src/lib/blocos/atividade/parserMarkdown.ts';
import { completarDadosGrafos } from '../../src/lib/blocos/grafos/modelo.ts';

// Mapa da aula "Como um drone encontra o caminho até o destino usando grafos".
const posicoes = { A: [-7, 0], B: [-4, 3], C: [-4, -3], D: [-1, 3], E: [2, 3], F: [5, 3], G: [2, -3], H: [6, 0] };
const grafo = completarDadosGrafos({
  dirigido: false,
  pesos: false,
  origem: 'A',
  destino: 'H',
  vertices: Object.entries(posicoes).map(([id, [x, y]]) => ({ id, x, y, z: 0 })),
  arestas: 'AB AC BD DE EF EH CG GH'.split(' ').map((e) => ({ de: e[0], para: e[1], peso: 1 })),
});
const gabarito = ['A', 'B', 'C', 'D', 'G', 'E', 'H'];
const slide = {
  id: 's1',
  blocks: [
    { id: 'rede', type: 'grafos', data: grafo },
    {
      id: 'desafio',
      type: 'atividade',
      data: { modalidade: 'sequencia-grafo', pergunta: 'Toque em ordem.', referencias: ['rede'], gabarito },
    },
  ],
};
const bloco = slide.blocks[1];

test('gabarito vem do algoritmo do bloco de grafos', () => {
  assert.deepEqual(gabaritoDoAlgoritmo(grafo, 'BFS', 'ordem'), gabarito);
  assert.deepEqual(gabaritoDoAlgoritmo(grafo, 'BFS', 'caminho'), ['A', 'C', 'G', 'H']);
  assert.deepEqual(gabaritoDoAlgoritmo(grafo, 'DFS', 'caminho'), ['A', 'B', 'D', 'E', 'H']);
});

test('o grafo vai no enunciado, sobrevive à limpeza e o gabarito não vai', async () => {
  const pedido = await montarPedidoAtividade({ slide, bloco });
  assert.equal(pedido.kind, 'open-response.text');
  assert.equal(pedido.allowImage, false);
  assert.ok(pedido.promptHtml.length <= 8192);
  assert.ok(!pedido.promptHtml.includes('gabarito'));
  assert.ok(!JSON.stringify(pedido).includes(JSON.stringify(gabarito)));
  const lido = lerMapa(sanitizarEnunciadoHtml(pedido.promptHtml));
  assert.equal(lido.mapa.v.length, 8);
  assert.equal(lido.mapa.a.length, 8);
  assert.equal(lido.mapa.inicio, 'A');
  assert.ok(!lido.html.includes('atv-grafo'));
});

test('sem bloco de grafo vinculado a atividade não começa', async () => {
  const semGrafo = { ...bloco, data: { ...bloco.data, referencias: [] } };
  await assert.rejects(serializarEnunciadoAtividade({ slide, bloco: semGrafo }), /bloco de grafo/);
});

test('rótulos com marcação não viram HTML', () => {
  const html = htmlDoMapa(mapaDoGrafo({ ...grafo, vertices: [{ id: '</pre><img>', x: 0, y: 0, z: 0 }], arestas: [] }));
  assert.ok(!html.includes('<img>'));
  assert.equal(lerMapa(html).mapa.v[0].id, '</pre><img>');
  assert.equal(lerMapa('<pre class="atv-grafo">{"v":1}</pre>'), null);
});

test('respostas iguais se juntam e os vértices marcados são contados', () => {
  assert.deepEqual(lerSequencia('A → B -> C, D'), ['A', 'B', 'C', 'D']);
  const grupos = agruparRespostas([
    { aluno: 'Ana', texto: 'A → B' },
    { aluno: 'Bia', texto: 'A, B' },
    { aluno: 'Caio', texto: 'A → C' },
  ]);
  assert.deepEqual(grupos.map((g) => [g.texto, g.alunos.length]), [['A → B', 2], ['A → C', 1]]);
  assert.deepEqual([...acessosPorVertice([['A', 'B', 'C'], ['A', 'B']])], [['A', 2], ['B', 2], ['C', 1]]);
});

test('escala de calor: um degrau por valor com poucos alunos, 5 faixas inteiras com muitos', () => {
  assert.deepEqual(faixasDeCalor(0), []);
  assert.deepEqual(faixasDeCalor(1), [{ de: 1, ate: 1, tom: 4 }]);
  assert.deepEqual(faixasDeCalor(3).map((f) => [f.de, f.ate, f.tom]), [[1, 1, 0], [2, 2, 2], [3, 3, 4]]);
  assert.deepEqual(faixasDeCalor(5).map((f) => [f.de, f.ate]), [[1, 1], [2, 2], [3, 3], [4, 4], [5, 5]]);
  for (let total = 6; total <= 200; total++) {
    const faixas = faixasDeCalor(total);
    assert.equal(faixas.length, 5);
    assert.equal(faixas[0].de, 1);
    assert.equal(faixas.at(-1).ate, total);
    faixas.forEach((f, i) => assert.ok(f.ate >= f.de && (!i || f.de === faixas[i - 1].ate + 1), `${total}`));
    const larguras = faixas.map((f) => f.ate - f.de + 1);
    assert.ok(Math.max(...larguras) - Math.min(...larguras) <= 1, `${total}`);
  }
});

test('validação e Markdown', () => {
  assert.equal(validarDadosAtividade(bloco.data), null);
  assert.match(validarDadosAtividade({ ...bloco.data, opcoes: ['a', 'b'] }), /sequência no grafo/);
  assert.match(validarDadosAtividade({ modalidade: 'quiz', pergunta: 'p', opcoes: ['a', 'b'], indiceCorreto: 0, gabarito }), /gabarito/);
  const lido = parsearBlocoAtividadeMarkdown(':::graph-sequence\nToque em ordem.\n:::');
  assert.equal(lido.ok, true);
  assert.equal(lido.dados.modalidade, 'sequencia-grafo');
});
