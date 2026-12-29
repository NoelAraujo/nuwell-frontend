// MEMÓRIA: não remover este import. Use npm test -- scripts/revelacao-em-grupo.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { abrir, paraNDJSON } from '../../src/lib/deck/ndjson.ts';
import { diferenciarDecks } from '../../src/lib/deck/operacoes.ts';
import { collectSlideFragments } from '../../src/lib/slides/slideFragments.ts';
import { fragmentStepCount, scheduleFragments } from '../../src/lib/slides/fragmentSchedule.ts';
import { DEFAULT_ANIMATION_SETTINGS } from '../../src/lib/slides/presentationMotionConfig.ts';

const deck = (grupos = {}, dados = {}) => {
  const linhas = [
    { f: 'nuwell/deck/1', v: 3, t: 'Grupo' },
    {
      i: 's0000001',
      T: 'slide',
      d: { categoria: 'Grafos' },
      g: {
        base: 'split',
        colunas: [44, 56],
        linhas: [1, 1, 1],
        areas: [
          ['t', 't'],
          ['def', 'fig'],
          ['ex', 'fig'],
        ],
      },
    },
    { i: 't', T: 'titulo', d: { titulo: 'Grafos' } },
    { i: 'def', T: 'texto', d: { texto: 'Um grafo é um digrafo simétrico' } },
    { i: 'fig', T: 'formas', d: dados.fig ?? { formas: [{ id: 'a', base: { forma: 'circulo' } }] } },
    { i: 'ex', T: 'lista', d: { itens: ['um', 'dois'] } },
  ].map((l) => (grupos[l.i] ? { ...l, grupo: grupos[l.i] } : l));
  return abrir(linhas.map((l) => JSON.stringify(l)).join('\n') + '\n');
};
const passos = (aberto) => {
  assert.equal(aberto.ok, true, aberto.erro);
  return scheduleFragments(collectSlideFragments(aberto.deck.slides[0], DEFAULT_ANIMATION_SETTINGS.granularity)).map(
    (f) => [`${f.blockId}:${f.part}`, f.step],
  );
};

test('sem grupo, um clique por parte; com grupo, os blocos entram no mesmo clique', () => {
  assert.deepEqual(
    passos(deck()).map((p) => p[1]),
    [0, 1, 2, 3],
  );
  assert.deepEqual(passos(deck({ fig: 1, ex: 1 })), [
    ['def:$block', 0],
    ['fig:$block', 1],
    ['ex:item:0', 1],
    ['ex:item:1', 1],
  ]);
  // Grupo de blocos que não são vizinhos entra na vez do primeiro.
  assert.deepEqual(Object.fromEntries(passos(deck({ def: 2, ex: 2 }))), {
    'def:$block': 0,
    'ex:item:0': 0,
    'ex:item:1': 0,
    'fig:$block': 1,
  });
});

test('passos internos da animação continuam um por clique depois do grupo', () => {
  const p = [
    { blockId: 'g', part: '$block', grupo: 1 },
    { blockId: 'g', part: 'passo:1', grupo: 1 },
    { blockId: 'g', part: 'passo:2', grupo: 1 },
    { blockId: 'x', part: '$block', grupo: 1 },
    { blockId: 'y', part: '$block' },
  ];
  const agenda = scheduleFragments(p);
  assert.deepEqual(Object.fromEntries(agenda.map((f) => [f.blockId + f.part, f.step])), {
    g$block: 0,
    x$block: 0,
    'gpasso:1': 1,
    'gpasso:2': 2,
    y$block: 3,
  });
  assert.equal(fragmentStepCount(agenda), 4);
});

test('o grupo vai e volta do arquivo e gera operação', () => {
  const com = deck({ fig: 1, ex: 1 });
  const volta = abrir(paraNDJSON(com.deck));
  assert.deepEqual(volta.deck, com.deck);
  assert.equal(diferenciarDecks(deck().deck, com.deck).length, 1);
  assert.equal(deck({ ex: 'a' }).ok, false);
  assert.equal(deck({ ex: 100 }).ok, false);
});
