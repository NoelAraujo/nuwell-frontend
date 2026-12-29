// MEMÓRIA: não remover este import. Execute via npm test -- scripts/grafos-tikz.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { converterBeamer } from '../../src/lib/importacao/beamer.ts';
import { aplicarAcaoGrafo, candidatoGrafo } from '../../src/lib/deck/acoesGrafo.ts';
import { parsear, paraNDJSON } from '../../src/lib/deck/ndjson.ts';

const { deck } = converterBeamer(readFileSync(new URL('../../docs/guias/aula-grafos/rotas.tex', import.meta.url), 'utf8'));
const figura = (slide) => slide.blocks.find((b) => b.type === 'figura');
const slide = deck.slides[1];
const original = figura(slide);
const agir = (acao, inicio = 'A', fim = 'T') => aplicarAcaoGrafo(slide, original.id, acao, inicio, fim);
function reabrir(s) {
  const r = parsear(paraNDJSON({ ...deck, slides: [deck.slides[0], s, deck.slides[2]] }));
  assert.ok(r.ok, r.erro);
  return r.deck.slides[1];
}

test('Beamer mantém figuras até o gesto e restaura o TikZ após reabrir', () => {
  assert.equal(deck.slides.length, 3);
  assert.equal(candidatoGrafo(figura(deck.slides[0])).pesos, false);
  assert.equal(figura(deck.slides[2]), undefined);
  const novo = agir('Dijkstra');
  assert.deepEqual(novo.grid, slide.grid);
  const salvo = reabrir(novo);
  const g = salvo.blocks.find((b) => b.id === original.id);
  assert.equal(g.type, 'grafos');
  assert.equal(g.data.algoritmo, 'Dijkstra');
  assert.equal(g.data.vertices.length, 5);
  assert.equal(g.data.vertices[1].y, 1.5);
  assert.deepEqual(
    g.data.arestas.map((a) => a.peso),
    [1, 9, 2, 2, 2],
  );
  assert.equal(figura(aplicarAcaoGrafo(salvo, g.id, 'restaurar', '', '')).data.tikz, original.data.tikz);
  assert.equal(original.type, 'figura');
});

test('perguntas vinculadas e gabaritos sobrevivem ao codec', () => {
  for (const [acao, esperado] of [
    ['trechos', 'ABT'],
    ['custo', 'ACDT'],
    ['ordem', 'ABCT'],
  ]) {
    const salvo = reabrir(agir(acao));
    const atividade = salvo.blocks.find((b) => b.type === 'atividade');
    assert.deepEqual(atividade.data.referencias, [original.id]);
    assert.equal(atividade.data.gabarito.join(''), esperado);
    assert.equal(aplicarAcaoGrafo(salvo, original.id, 'restaurar', '', ''), null);
  }
  assert.equal(agir('DFS', 'T', 'A').blocks.find((b) => b.type === 'grafos').data.origem, 'T');
});

test('direção, peso zero e recusa integral de desenhos ambíguos', () => {
  const ler = (tikz) => candidatoGrafo({ ...original, data: { ...original.data, tikz } });
  const src = original.data.tikz;
  const setas = src.replaceAll('\\draw ', '\\draw[<-] ').replace('{9}', '{0}');
  const g = ler(setas);
  assert.equal(g.dirigido, true);
  assert.deepEqual(g.arestas[1], { de: 'T', para: 'B', peso: 0 });
  for (const erro of [
    src.replace('\\draw ', '\\draw[->] '),
    src.replace('{9}', '{x}'),
    src.replace('{9}', '{9};\\macro'),
    src.replace('(T);', '(X);'),
    src.replace('node[above] {9}', ''),
  ])
    assert.equal(ler(erro), null);
});

test('cores acompanham o fundo, respeitam exceções e mantêm contraste', async () => {
  const { temaGrafo, corVertice } = await import('../../src/lib/blocos/grafos/tema.ts');
  const { contrastRatio } = await import('../../src/lib/block-studio/cores.ts');
  const { verticesTematicosTikz } = await import('../../src/lib/blocos/grafos/tikz.ts');
  assert.equal(verticesTematicosTikz(original.data.tikz), 5);
  assert.equal(verticesTematicosTikz(original.data.tikz.replace('circle,draw', 'circle,draw,fill=red')), 0);
  for (const fundo of ['#ffffff', '#171b20', '#345678', '#888888']) {
    for (const acento of ['#2055bb', '#ffcc00', '#254231']) {
      const tema = temaGrafo(fundo, acento);
      assert.ok(contrastRatio(tema.vertice, fundo) >= 4.5);
      assert.ok(contrastRatio(tema.letra, tema.vertice) >= 4.5);
      assert.ok(contrastRatio(tema.aresta, fundo) >= 3);
      assert.ok(contrastRatio(tema.texto, fundo) >= 4.5);
      assert.equal(corVertice({ cor: '#ef6334' }, tema), '#ef6334');
    }
  }
});
