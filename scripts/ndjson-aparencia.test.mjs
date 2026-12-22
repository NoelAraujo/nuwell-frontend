// MEMÓRIA: não remover este import. Use npm test -- scripts/ndjson-aparencia.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import './exigir-limite-memoria.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blocoNovo } from '../src/lib/deck/catalogo.ts';
import { abrir, paraNDJSON } from '../src/lib/deck/ndjson.ts';
import { diferenciarDecks, transacao } from '../src/lib/deck/operacoes.ts';

const slide = {
  id: 1,
  layout: 'coluna',
  square: false,
  category: 'A',
  number: '01',
  footer: '',
  blocks: [blocoNovo('texto', 'a')],
  grid: { colunas: [1], linhas: [1], areas: [['a']] },
};
const deck = (aparencia) => ({ titulo: 'Aparência', slides: [slide], ...(aparencia ? { aparencia } : {}) });

test('aparência padrão não vai ao arquivo e volta como ausente', () => {
  const texto = paraNDJSON(deck({ raio: 0, espaco: 0.7, margem: 3 }));
  assert.ok(!texto.split('\n')[0].includes('"ap"'));
  assert.equal(abrir(texto).deck.aparencia, undefined);
});

test('raio e espaço fora do padrão fazem a viagem de ida e volta', () => {
  const texto = paraNDJSON(deck({ raio: 1.5, espaco: 0, margem: 1 }));
  assert.match(texto.split('\n')[0], /"ap":\{"raio":1\.5,"espaco":0,"margem":1\}/);
  assert.deepEqual(abrir(texto).deck.aparencia, { raio: 1.5, espaco: 0, margem: 1 });
});

test('valores inválidos são recusados com mensagem clara', () => {
  const base = paraNDJSON(deck()).split('\n');
  for (const [ap, trecho] of [
    [{ raio: -1 }, /raio/],
    [{ raio: 9 }, /raio/],
    [{ espaco: 'x' }, /espaço/],
    [{ margem: 7 }, /margem/],
    [{ cor: 1 }, /não previsto/],
  ]) {
    const cabecalho = { ...JSON.parse(base[0]), ap };
    const r = abrir([JSON.stringify(cabecalho), ...base.slice(1)].join('\n'));
    assert.equal(r.ok, false);
    assert.match(r.erro, trecho);
  }
});

test('transação edita a aparência do deck e a fragmentação do slide', () => {
  const resultado = transacao(deck(), [
    { op: 'set', d: { aparencia: { raio: 2, espaco: 0, margem: 1 } } },
    { op: 'set', s: 's0000001', d: { autoFragment: false } },
  ]);
  assert.equal(resultado.ok, true, resultado.erro);
  assert.deepEqual(resultado.deck.aparencia, { raio: 2, espaco: 0, margem: 1 });
  assert.equal(resultado.deck.slides[0].autoFragment, false);
  // O diff do editor para as mesmas mudanças também é aceito de volta.
  assert.equal(transacao(deck(), diferenciarDecks(deck(), resultado.deck)).ok, true);
});

test('mudar as configurações da apresentação sincroniza com o servidor', () => {
  const antes = deck();
  const depois = { ...deck(), config: { tema: 'dark', transicao: 'none' } };
  const resultado = transacao(antes, diferenciarDecks(antes, depois));
  assert.equal(resultado.ok, true, resultado.erro);
  assert.deepEqual(resultado.deck.config, depois.config);
  const semConfig = transacao(depois, diferenciarDecks(depois, antes));
  assert.equal(semConfig.ok, true, semConfig.erro);
  assert.equal(semConfig.deck.config, undefined);
  const invalida = transacao(antes, [{ op: 'set', d: { config: { tema: 'roxo' } } }]);
  assert.equal(invalida.ok, false);
  assert.match(invalida.erro, /tema inválido/);
});
