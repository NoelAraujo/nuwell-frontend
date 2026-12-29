// MEMÓRIA: não remover este import. Use npm test -- scripts/tikz-edicao.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { criarEstadoFigura } from '../../src/lib/block-studio/figura/tikz/estado.ts';

const modelo = () => ({
  versao: 1,
  unidade: 'cm',
  dimensao: 2,
  camera: { posicao: [0, 0, 10], alvo: [0, 0, 0], cima: [0, 1, 0] },
  elementos: [
    {
      id: 'a',
      tipo: 'traco',
      papel: 'azul',
      trechos: [
        {
          pontos: [
            [0, 0, 0],
            [1, 0, 0],
          ],
          fechado: false,
        },
      ],
      traco: true,
      peso: 1,
      tracejado: 'solido',
      setaInicio: false,
      setaFim: true,
      preenchimento: null,
      opacidade: 1,
    },
    {
      id: 'b',
      tipo: 'traco',
      papel: 'azul',
      trechos: [
        {
          pontos: [
            [2, 0, 0],
            [3, 0, 0],
          ],
          fechado: false,
        },
      ],
      traco: true,
      peso: 1,
      tracejado: 'solido',
      setaInicio: false,
      setaFim: true,
      preenchimento: null,
      opacidade: 1,
    },
    { id: 't', tipo: 'texto', papel: 'tinta', pos: [0, 1, 0], tex: 'x', escala: 1 },
    { id: 'p', tipo: 'ponto', papel: 'vermelho', pos: [0, 2, 0], tamanho: 1 },
  ],
});

test('selection supports click, additive toggle, clear and selecting similar styles', () => {
  const e = criarEstadoFigura(modelo());
  e.selecionar('a');
  e.selecionar('t', true);
  assert.deepEqual([...e.selecionados], ['a', 't']);
  e.selecionar('t', true);
  assert.deepEqual([...e.selecionados], ['a']);
  e.parecidos();
  assert.deepEqual([...e.selecionados], ['a', 'b']);
  e.selecionar(null);
  assert.equal(e.selecionados.size, 0);
});

test('drag gesture yields one undo step; redo restores it and snapshots cannot mutate state', () => {
  const e = criarEstadoFigura(modelo());
  e.selecionar('a');
  e.iniciarGesto();
  assert.equal(e.mover([1, 2, 0]), true);
  assert.equal(e.mover([1, 0, 0]), true);
  e.finalizarGesto();
  assert.deepEqual(e.figura.elementos[0].trechos[0].pontos[0], [2, 2, 0]);
  assert.equal(e.podeDesfazer, true);
  assert.equal(e.desfazer(), true);
  assert.deepEqual(e.figura.elementos[0].trechos[0].pontos[0], [0, 0, 0]);
  assert.equal(e.refazer(), true);
  assert.deepEqual(e.figura.elementos[0].trechos[0].pontos[0], [2, 2, 0]);
  const snapshot = e.figura;
  assert.throws(() => {
    snapshot.elementos[0].papel = 'rosa';
  });
  assert.equal(e.figura.elementos[0].papel, 'azul');
  const ids = e.selecionados;
  ids.clear();
  assert.equal(e.selecionados.size, 1);
});

test('camera updates inside a gesture share one history entry', () => {
  const e = criarEstadoFigura(modelo());
  e.iniciarGesto();
  assert.equal(e.camera({ posicao: [1, 0, 10], alvo: [0, 0, 0], cima: [0, 1, 0] }), true);
  assert.equal(e.camera({ posicao: [2, 0, 10], alvo: [0, 0, 0], cima: [0, 1, 0] }), true);
  e.finalizarGesto();
  assert.equal(e.desfazer(), true);
  assert.deepEqual(e.figura.camera.posicao, [0, 0, 10]);
  assert.equal(e.podeDesfazer, false);
});

test('property edits, camera, deletion and undo keep the empty figure valid', () => {
  const e = criarEstadoFigura(modelo());
  e.selecionar('t');
  assert.equal(e.alterar({ tex: 'y^2', escala: 2, papel: 'roxo' }), true);
  assert.deepEqual(
    [e.figura.elementos[2].tex, e.figura.elementos[2].escala, e.figura.elementos[2].papel],
    ['y^2', 2, 'roxo'],
  );
  const camera = { posicao: [1, 1, 10], alvo: [0, 0, 0], cima: [0, 1, 0] };
  assert.equal(e.camera(camera), true);
  camera.posicao[0] = 900;
  assert.equal(e.figura.camera.posicao[0], 1);
  e.selecionar('a');
  e.selecionar('b', true);
  assert.equal(e.excluir(), true);
  assert.deepEqual(
    e.figura.elementos.map((x) => x.id),
    ['t', 'p'],
  );
  e.desfazer();
  assert.deepEqual(
    e.figura.elementos.map((x) => x.id),
    ['a', 'b', 't', 'p'],
  );
  e.selecionar('a');
  e.selecionar('b', true);
  e.excluir();
  e.selecionar('t');
  e.excluir();
  e.selecionar('p');
  e.excluir();
  assert.deepEqual(e.figura.elementos, []);
});

test('invalid edits are rejected atomically and invalid models are surfaced without changes', () => {
  const e = criarEstadoFigura(modelo());
  e.selecionar('t');
  const antes = e.figura;
  assert.equal(e.alterar({ escala: 1000 }), false);
  assert.match(e.erro, /Texto inválido/);
  assert.deepEqual(e.figura, antes);
  const bad = modelo();
  bad.elementos[0].id = bad.elementos[1].id;
  const invalido = criarEstadoFigura(bad);
  assert.match(invalido.erro, /Elemento inválido/);
  assert.deepEqual(invalido.figura, bad);
  assert.equal(invalido.excluir(), false);
});

test('history is bounded to forty edits and each independent action has its own step', () => {
  const e = criarEstadoFigura(modelo());
  e.selecionar('t');
  for (let i = 0; i < 45; i++) assert.equal(e.alterar({ tex: `x${i}` }), true);
  let count = 0;
  while (e.desfazer()) count++;
  assert.equal(count, 40);
});
