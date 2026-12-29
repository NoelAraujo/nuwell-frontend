// MEMÓRIA: não remover este import. Use npm test -- scripts/janelas.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
// Testes da memória das janelas flutuantes (src/lib/windows/).
// Rodar: node --test scripts/janelas.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { centralizar, encaixar, mesmoRetangulo } from '../../src/lib/windows/retangulo.ts';
import {
  chaveDaMemoria,
  chaveDaSessao,
  ehRetangulo,
  escreverMemoria,
  escreverSessao,
  janelaDaSessao,
  lerMemoria,
  lerSessao,
} from '../../src/lib/windows/memoria.ts';
import { armazenamentoEmMemoria, criarArmazenamento } from '../../src/lib/windows/armazenamento.ts';

const tela = { largura: 1000, altura: 800 };

test('encaixar mantém o que cabe e prende o que vaza', () => {
  assert.deepEqual(encaixar({ x: 100, y: 200, largura: 400, altura: 300 }, tela), {
    x: 100,
    y: 200,
    largura: 400,
    altura: 300,
  });
  // Arrastada para fora: volta para dentro, na margem.
  assert.deepEqual(encaixar({ x: 5000, y: -5000, largura: 400, altura: 300 }, tela), {
    x: 592,
    y: 8,
    largura: 400,
    altura: 300,
  });
});

test('encaixar respeita o piso, mas o piso encolhe se o viewport for menor', () => {
  const minimo = { largura: 280, altura: 600 };
  assert.equal(encaixar({ x: 0, y: 0, largura: 10, altura: 10 }, tela, minimo).largura, 280);
  assert.equal(encaixar({ x: 0, y: 0, largura: 10, altura: 10 }, tela, minimo).altura, 600);
  // Viewport de 200×150: não há piso que caiba — vence a margem, não o piso.
  const pequeno = encaixar({ x: 0, y: 0, largura: 900, altura: 900 }, { largura: 200, altura: 150 }, minimo);
  assert.deepEqual(pequeno, { x: 8, y: 8, largura: 184, altura: 134 });
});

test('centralizar usa o tamanho pedido e cai dentro da tela', () => {
  assert.deepEqual(centralizar({ largura: 400, altura: 300 }, tela), { x: 300, y: 250, largura: 400, altura: 300 });
  // Tamanho maior que a tela: encolhe até a margem.
  assert.deepEqual(centralizar({ largura: 5000, altura: 5000 }, tela), { x: 8, y: 8, largura: 984, altura: 784 });
});

test('ehRetangulo recusa lixo e aceita só os quatro números finitos', () => {
  assert.equal(ehRetangulo({ x: 1, y: 2, largura: 3, altura: 4 }), true);
  for (const ruim of [
    null,
    undefined,
    'nada',
    [],
    { x: 1, y: 2, largura: 3 },
    { x: 1, y: 2, largura: 3, altura: NaN },
    { x: 1, y: 2, largura: 3, altura: Infinity },
  ]) {
    assert.equal(ehRetangulo(ruim), false, JSON.stringify(ruim));
  }
});

test('mesmoRetangulo trata ausência e compara os quatro números', () => {
  const um = { x: 1, y: 2, largura: 3, altura: 4 };
  assert.equal(mesmoRetangulo(null, null), true);
  assert.equal(mesmoRetangulo(null, um), false);
  assert.equal(mesmoRetangulo(um, { ...um }), true);
  assert.equal(mesmoRetangulo(um, { ...um, x: 9 }), false);
});

test('lerMemoria tolera texto vazio, lixo, versão antiga e geometria corrompida', () => {
  assert.deepEqual(lerMemoria(null), { versao: 1, geometria: null });
  assert.deepEqual(lerMemoria('não é json'), { versao: 1, geometria: null });
  assert.deepEqual(lerMemoria(JSON.stringify({ versao: 0, geometria: null })), { versao: 1, geometria: null });
  assert.deepEqual(lerMemoria(JSON.stringify({ versao: 1, geometria: { x: 'a', y: 1, largura: 2, altura: 3 } })), {
    versao: 1,
    geometria: null,
  });
});

test('memória faz round-trip da geometria', () => {
  const retangulo = { x: 12, y: 34, largura: 500, altura: 400 };
  assert.deepEqual(lerMemoria(escreverMemoria(retangulo)), { versao: 1, geometria: retangulo });
});

test('memória guarda a visão lembrada e ignora visão inválida', () => {
  assert.deepEqual(lerMemoria(escreverMemoria(null, { secao: 'timer' })), {
    versao: 1,
    geometria: null,
    visao: { secao: 'timer' },
  });
  assert.deepEqual(lerMemoria(JSON.stringify({ versao: 1, geometria: null, visao: 'timer' })), {
    versao: 1,
    geometria: null,
  });
});

test('lerSessao descarta entradas inválidas e preserva a visão', () => {
  const bruto = JSON.stringify({
    versao: 1,
    abertas: [{ id: 'slide-settings', visao: { secao: 'appearance' } }, { id: '' }, { visao: {} }, 'nada', 7],
  });
  const sessao = lerSessao(bruto);
  assert.equal(sessao.abertas.length, 1);
  assert.deepEqual(sessao.abertas[0], { id: 'slide-settings', visao: { secao: 'appearance' } });
  assert.equal(janelaDaSessao(sessao, 'slide-settings')?.visao.secao, 'appearance');
  assert.equal(janelaDaSessao(sessao, 'global-settings'), null);
});

test('sessão faz round-trip e texto ausente vira sessão vazia', () => {
  const abertas = [
    { id: 'a', visao: { secao: 'x' } },
    { id: 'b', visao: {} },
  ];
  assert.deepEqual(lerSessao(escreverSessao(abertas)).abertas, abertas);
  assert.deepEqual(lerSessao(null), { versao: 1, abertas: [] });
  assert.deepEqual(lerSessao('{"versao":2,"abertas":[{"id":"a","visao":{}}]}'), { versao: 1, abertas: [] });
});

test('as chaves ficam no namespace do projeto', () => {
  assert.equal(chaveDaMemoria('slide-settings'), 'nuwell-novo-frontend:janela:slide-settings');
  assert.equal(chaveDaSessao, 'nuwell-novo-frontend:sessao');
});

test('o armazenamento em memória lê, grava e remove', () => {
  const area = armazenamentoEmMemoria({ pronto: 'sim' });
  assert.equal(area.ler('pronto'), 'sim');
  assert.equal(area.ler('nada'), null);
  area.gravar('novo', 'valor');
  assert.equal(area.ler('novo'), 'valor');
  area.remover('novo');
  assert.equal(area.ler('novo'), null);
});

test('criarArmazenamento nunca lança, mesmo com a área quebrada', () => {
  const quebrada = {
    getItem() {
      throw new Error('modo restrito');
    },
    setItem() {
      throw new Error('cota cheia');
    },
    removeItem() {
      throw new Error('modo restrito');
    },
  };
  const area = criarArmazenamento(quebrada);
  assert.equal(area.ler('x'), null);
  assert.doesNotThrow(() => area.gravar('x', 'y'));
  assert.doesNotThrow(() => area.remover('x'));
  assert.equal(criarArmazenamento(null).ler('x'), null);
});
