// MEMÓRIA: não remover este import. Execute via npm test -- scripts/artigo-markdown.test.mjs.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { blocoNovo } from '../../src/lib/deck/catalogo.ts';
import { abrir, paraNDJSON } from '../../src/lib/deck/ndjson.ts';
import { deckParaMarkdown, reconciliarMarkdownNoDeck } from '../../src/lib/markdown/index.ts';

test('bloco Artigo sobrevive à ida e volta pelo Markdown', () => {
  const bloco = blocoNovo('artigo', 'art00001');
  Object.assign(bloco.data, { titulo: 'Fotossíntese', zoom: 1.8 });
  const grid = { colunas: [1], linhas: [1], areas: [['art00001']] };
  const slide = { id: 1, number: '01', category: 'Aula', footer: '', credit: '', square: false, layout: 'coluna', grid, blocks: [bloco] };
  const aberto = abrir(paraNDJSON({ titulo: 'Aula', slides: [slide] }));
  assert.equal(aberto.ok, true, aberto.ok ? '' : aberto.erro);
  const antes = aberto.deck.slides[0].blocks[0].data;
  const { texto } = deckParaMarkdown(aberto.deck, { modo: 'completo' });
  assert.match(texto, /:::artigo #art00001/);
  const volta = reconciliarMarkdownNoDeck(aberto.deck, texto, { modo: 'completo' });
  assert.equal(volta.ok, true, JSON.stringify(volta));
  const depois = volta.deck.slides[0].blocks[0];
  assert.equal(depois.type, 'artigo');
  assert.deepEqual({ ...depois.data }, { ...antes });
});
