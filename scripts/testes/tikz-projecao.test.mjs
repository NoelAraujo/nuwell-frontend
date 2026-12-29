// MEMÓRIA: não remover este import. Use npm test -- scripts/tikz-projecao.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  projetarElementos,
  selecionarNaImagem,
  deslocamentoNaVista,
} from '../../src/lib/block-studio/figura/tikz/projecao.ts';

const quadro = (overrides = {}) => ({
  larguraBase: 200,
  alturaBase: 200,
  centro: [0, 0, 0],
  deslocX: 0,
  deslocY: 0,
  largura: 200,
  altura: 200,
  ...overrides,
});
const figura2d = () => ({
  versao: 1,
  unidade: 'cm',
  dimensao: 2,
  camera: { posicao: [0, 0, 10], alvo: [0, 0, 0], cima: [0, 1, 0] },
  elementos: [
    {
      id: 'line',
      tipo: 'traco',
      papel: 'azul',
      trechos: [
        {
          pontos: [
            [-1, 0, 0],
            [1, 0, 0],
          ],
          fechado: false,
        },
      ],
      traco: true,
      peso: 1,
      tracejado: 'solido',
      setaInicio: false,
      setaFim: false,
      preenchimento: null,
      opacidade: 1,
    },
    {
      id: 'fill',
      tipo: 'traco',
      papel: 'azul',
      trechos: [
        {
          pontos: [
            [2, 0, 0],
            [4, 0, 0],
            [3, 2, 0],
          ],
          fechado: true,
        },
      ],
      traco: true,
      peso: 1,
      tracejado: 'solido',
      setaInicio: false,
      setaFim: false,
      preenchimento: { papel: 'azul' },
      opacidade: 1,
    },
    { id: 'pt', tipo: 'ponto', papel: 'vermelho', pos: [0, 2, 0], tamanho: 2 },
    { id: 'txt', tipo: 'texto', papel: 'tinta', pos: [0, -2, 0], tex: 'x', escala: 1 },
    { id: 'hidden', tipo: 'ponto', papel: 'tinta', pos: [5, 5, 0], tamanho: 1, oculto: true },
  ],
});
const imagem = (rotulos = []) => ({
  png: '',
  largura: 200,
  altura: 200,
  larguraPt: 0,
  alturaPt: 0,
  resolucao: 1,
  camera: { posicao: [0, 0, 10], alvo: [0, 0, 0], cima: [0, 1, 0] },
  rotulos,
  quadro: quadro(),
});

test('projects 2D geometry, respects offsets, and picks lines, filled polygons, points and label bounds', () => {
  const f = figura2d(),
    im = imagem([{ id: 'txt', x: 80, y: 155, largura: 40, altura: 24 }]);
  im.quadro.deslocX = 7;
  im.quadro.deslocY = 9;
  const alvos = projetarElementos(f, im);
  assert.deepEqual(
    alvos.map((a) => a.id),
    ['line', 'fill', 'pt', 'txt'],
  );
  assert.ok(Math.abs(alvos[0].trechos[0].pontos[0][0] - 69.20472440944881) < 1e-10);
  assert.deepEqual(alvos[0].trechos[0].pontos[1], [144.79527559055117, 109]);
  assert.equal(selecionarNaImagem(alvos, 107, 109), 'line');
  assert.equal(selecionarNaImagem(alvos, 220, 90), 'fill');
  assert.equal(selecionarNaImagem(alvos, 107, 33), 'pt');
  assert.equal(selecionarNaImagem(alvos, 100, 165), 'txt');
  assert.equal(selecionarNaImagem(alvos, 199, 199), null);
});

test('picking tests filled area interiors and closed polygon edges', () => {
  const alvos = projetarElementos(figura2d(), imagem());
  assert.equal(selecionarNaImagem(alvos, 100 + (3 * 96) / 2.54, 100 - (0.5 * 96) / 2.54), 'fill');
  assert.equal(selecionarNaImagem(alvos, 100 + (3 * 96) / 2.54, 100), 'fill');
  const f = figura2d();
  f.elementos[1].trechos[0].fechado = false;
  f.elementos[1].traco = false;
  const area = projetarElementos(f, imagem());
  assert.equal(selecionarNaImagem(area, 100 + (3 * 96) / 2.54, 100 - (0.5 * 96) / 2.54), 'fill');
});

test('3D projection uses persisted camera and sphere radius for pick targets', () => {
  const f = {
    ...figura2d(),
    dimensao: 3,
    elementos: [
      { id: 's', tipo: 'esfera', papel: 'azul', centro: [0, 0, 0], raio: 1, opacidade: 1 },
      { id: 'p3', tipo: 'ponto', papel: 'vermelho', pos: [1, 0, 0], tamanho: 1 },
    ],
  };
  const a = projetarElementos(f, imagem());
  assert.equal(a[0].x, 100);
  assert.equal(a[0].y, 100);
  assert.ok(a[0].raio > 0);
  assert.equal(selecionarNaImagem(a, 100, 100), 's');
  assert.equal(selecionarNaImagem(a, a[1].x, a[1].y), 'p3');
  const moved = { ...imagem(), camera: { posicao: [10, 0, 0], alvo: [0, 0, 0], cima: [0, 1, 0] } };
  const b = projetarElementos(f, moved);
  assert.notEqual(b[1].x, a[1].x);
});

test('screen movement maps to planar XY and camera right/up axes in 3D', () => {
  const f = figura2d(),
    im = imagem();
  const xy = deslocamentoNaVista(f, im, 96 / 2.54, 96 / 2.54);
  assert.ok(Math.abs(xy[0] - 1) < 1e-12);
  assert.ok(Math.abs(xy[1] + 1) < 1e-12);
  assert.equal(xy[2], 0);
  const f3 = { ...f, dimensao: 3 };
  const d = deslocamentoNaVista(f3, im, 20, 20);
  assert.ok(d[0] > 0);
  assert.ok(d[1] < 0);
  assert.ok(Math.abs(d[2]) < 1e-12);
  const rotated = { ...im, camera: { posicao: [10, 0, 0], alvo: [0, 0, 0], cima: [0, 1, 0] } };
  const r = deslocamentoNaVista(f3, rotated, 20, 0);
  assert.ok(Math.abs(r[0]) < 1e-12);
  assert.ok(Math.abs(r[2]) > 0);
});

test('empty figures project to no pick targets and invalid pick values are ignored', () => {
  const f = figura2d();
  f.elementos = [];
  assert.deepEqual(projetarElementos(f, imagem()), []);
  assert.equal(selecionarNaImagem([], NaN, 0), null);
});
