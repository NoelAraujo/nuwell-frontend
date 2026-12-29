// MEMÓRIA: não remover este import. Execute via npm test -- scripts/cena3d-deck.test.mjs.
// systemd-run limita Node; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { CENAS } from '../../src/lib/cenas3d/indice.ts';
import { NOME_DO_TIPO, TIPOS, blocoNovo } from '../../src/lib/deck/catalogo.ts';
import { ESQUEMA_REGISTROS } from '../../src/lib/deck/esquema.ts';
import { abrir, paraNDJSON } from '../../src/lib/deck/ndjson.ts';
import { deckParaMarkdown, reconciliarMarkdownNoDeck } from '../../src/lib/markdown/index.ts';
import { collectSlideFragments } from '../../src/lib/slides/slideFragments.ts';

const granularidade = { text: 'word', list: 'item', code: 'line', table: 'row', equation: 'line' };
const comEtapas = CENAS.find((c) => c.etapas.length >= 3);

function deckCom(dados, extras = {}) {
  const bloco = { ...blocoNovo('cena3d', 'cena'), ...extras };
  bloco.data = { ...bloco.data, ...dados };
  return {
    titulo: 'Cenas',
    slides: [{ id: 1, blocks: [bloco], grid: { base: 'coluna', colunas: [1], linhas: [1], areas: [['cena']] } }],
  };
}
const aberto = (texto) => {
  const r = abrir(texto);
  assert.ok(r.ok, r.erro);
  return r.deck;
};
const blocoDe = (deck) => deck.slides[0].blocks[0];

test('cena3d existe como tipo, com nome e esquema que traz o índice de cenas', () => {
  assert.ok(TIPOS.includes('cena3d'));
  assert.equal(NOME_DO_TIPO.cena3d, 'Cena 3D');
  const d = ESQUEMA_REGISTROS.oneOf.find((r) => r.properties?.T?.const === 'cena3d').properties.d;
  assert.deepEqual(d['x-nuwell-cenas'], CENAS);
  assert.ok(d['x-nuwell-disciplinas'].every((x) => x.id && x.nome));
});

test('ndjson: padrões são omitidos na gravação e completados na leitura', () => {
  const deck = deckCom({ cena: comEtapas.id });
  const texto = paraNDJSON(deck);
  const registro = JSON.parse(texto.trim().split('\n').at(-1));
  assert.deepEqual(registro.d, { cena: comEtapas.id });
  assert.deepEqual(blocoDe(aberto(texto)).data, deckCom({ cena: comEtapas.id }).slides[0].blocks[0].data);
  const alterado = paraNDJSON(deckCom({ cena: comEtapas.id, etapa: 1, porEtapas: false, titulo: 'Aula' }));
  assert.deepEqual(JSON.parse(alterado.trim().split('\n').at(-1)).d, {
    cena: comEtapas.id,
    titulo: 'Aula',
    etapa: 1,
    porEtapas: false,
  });
  assert.equal(blocoDe(aberto(alterado)).data.notas, true);
});

test('ndjson recusa cena desconhecida e etapa fora do alcance', () => {
  for (const dados of [{ cena: 'opt-nao-existe' }, { cena: comEtapas.id, etapa: comEtapas.etapas.length }]) {
    const texto = paraNDJSON(deckCom({ cena: comEtapas.id })).replace(
      `"d":{"cena":"${comEtapas.id}"}`,
      `"d":${JSON.stringify(dados)}`,
    );
    assert.equal(abrir(texto).ok, false, JSON.stringify(dados));
  }
});

test('markdown: ida e volta com :::cena3d, alias :::scene3d', () => {
  const deck = aberto(paraNDJSON(deckCom({ cena: comEtapas.id, etapa: 1, titulo: 'Aula' })));
  const { texto } = deckParaMarkdown(deck, { modo: 'completo' });
  assert.match(texto, /:::cena3d #cena/);
  const volta = reconciliarMarkdownNoDeck(deck, texto, { modo: 'completo' });
  assert.equal(volta.ok, true, JSON.stringify(volta));
  assert.deepEqual(blocoDe(volta.deck).data, blocoDe(deck).data);
  const limpo = deckParaMarkdown(deck).texto;
  assert.match(limpo, /:::cena3d\n/);
  assert.match(limpo, /"etapa": ?1/);
  assert.doesNotMatch(limpo, /porEtapas/);
  const alias = reconciliarMarkdownNoDeck(deck, limpo.replace(':::cena3d', ':::scene3d'), { modo: 'limpo' });
  assert.equal(alias.ok, true, JSON.stringify(alias));
  assert.equal(blocoDe(alias.deck).type, 'cena3d');
});

test('fragmentos: cada clique é uma etapa a partir de dados.etapa, sem baixar o catálogo', () => {
  const total = comEtapas.etapas.length;
  const cliques = (dados, autoFragment) =>
    collectSlideFragments({ ...deckCom(dados).slides[0], autoFragment }, granularidade).map((f) => f.part);
  const esperado = (inicio) => ['$block', ...Array.from({ length: total - 1 - inicio }, (_, i) => `passo:${i + 1}`)];
  assert.deepEqual(cliques({ cena: comEtapas.id }), esperado(0));
  assert.deepEqual(cliques({ cena: comEtapas.id, etapa: 1 }), esperado(1));
  assert.deepEqual(cliques({ cena: comEtapas.id }, false), esperado(0));
  assert.deepEqual(cliques({ cena: comEtapas.id, porEtapas: false }), ['$block']);
  assert.deepEqual(cliques({ cena: comEtapas.id, porEtapas: false }, false), []);
  const montagem = {
    pecas: [{ id: 'a', peca: 'opt-laser', x: 0, y: 0 }],
    marcas: [],
    etapas: ['um', 'dois', 'três'].map((nome) => ({ nome, vista: { giro: 0, inclinacao: 0, zoom: 100 } })),
  };
  assert.equal(cliques({ cena: '', montagem }).length, 3);
});
