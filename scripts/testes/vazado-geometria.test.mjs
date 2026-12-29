// MEMÓRIA: não remover este import. Execute via npm test -- scripts/vazado-geometria.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  calcularGeometriaTextoVazado,
  quebrarTextoVazado,
  cqwParaPx,
  latexDeLinhaVazado,
  linhaVazadoTemFormulaMista,
  pxParaCqw,
} from '../../src/lib/blocos/vazado/geometria.ts';

test('converte cqw e pixels com a largura real do quadro', () => {
  assert.equal(cqwParaPx(12, 1600), 192);
  assert.equal(pxParaCqw(192, 1600), 12);
  assert.equal(cqwParaPx(12, 0), null);
  assert.equal(pxParaCqw(Infinity, 1600), null);
});

test('só reconhece fórmula isolada entre cifrões e identifica texto misturado', () => {
  assert.equal(latexDeLinhaVazado('$\\frac{a}{b}$'), '\\frac{a}{b}');
  assert.equal(latexDeLinhaVazado('texto $x$'), '');
  assert.equal(latexDeLinhaVazado('$x$ + $y$'), '');
  assert.equal(linhaVazadoTemFormulaMista('texto $x$'), true);
  assert.equal(linhaVazadoTemFormulaMista('$x$ + $y$'), true);
  assert.equal(linhaVazadoTemFormulaMista('$x$'), false);
  assert.equal(linhaVazadoTemFormulaMista('texto literal'), false);
});

test('reduz a fonte até a linha mais larga caber e preserva posição e alinhamento', () => {
  const geometria = calcularGeometriaTextoVazado({
    larguraQuadro: 1000,
    alturaQuadro: 562.5,
    largurasLinhasPx: [500, 1200],
    tamanhoCqw: 12,
    larguraMaxima: 0.8,
    posicaoVertical: 0.25,
    alinhamento: 'direita',
  });
  assert.deepEqual(geometria, {
    tamanhoCqw: 8,
    larguraMaximaPx: 800,
    centroYpx: 140.625,
    alinhamento: 'direita',
  });
});

test('não aumenta fonte de texto curto e rejeita medidas ou frações inválidas', () => {
  const entrada = {
    larguraQuadro: 1000,
    alturaQuadro: 500,
    largurasLinhasPx: [80, 120],
    tamanhoCqw: 10,
    larguraMaxima: 0.9,
    posicaoVertical: 1,
    alinhamento: 'centro',
  };
  assert.equal(calcularGeometriaTextoVazado(entrada)?.tamanhoCqw, 10);
  assert.equal(calcularGeometriaTextoVazado({ ...entrada, larguraMaxima: 1.1 }), null);
  assert.equal(calcularGeometriaTextoVazado({ ...entrada, largurasLinhasPx: [NaN] }), null);
});

test('com a altura do texto, satura também na vertical e mantém o texto dentro do quadro', () => {
  const entrada = {
    larguraQuadro: 1000,
    alturaQuadro: 200,
    largurasLinhasPx: [300, 300],
    tamanhoCqw: 20,
    larguraMaxima: 0.9,
    posicaoVertical: 1,
    alinhamento: 'centro',
    alturaTextoPx: 376,
  };
  const geometria = calcularGeometriaTextoVazado(entrada);
  assert.equal(geometria?.tamanhoCqw, 10);
  assert.equal(geometria?.centroYpx, 106);
  assert.equal(calcularGeometriaTextoVazado({ ...entrada, alturaTextoPx: 100 })?.tamanhoCqw, 20);
});

test('texto vazado quebra como parágrafo e só encolhe quando não há como quebrar', () => {
  const base = {
    linhas: ['um dois tres'],
    medir: (texto) => texto.length * 10,
    inteira: () => false,
    larguraMaximaPx: 80,
    alturaDeUmaLinhaPx: 20,
    passoLinhaPx: 20,
  };
  const solto = quebrarTextoVazado(base);
  assert.deepEqual(solto.linhas.map((l) => l.texto), ['um dois', 'tres']);
  assert.equal(solto.escala, 1);
  const palavraLonga = quebrarTextoVazado({ ...base, linhas: ['inconstitucional'] });
  assert.equal(palavraLonga.escala, 0.5);
  const alturaFixa = quebrarTextoVazado({ ...base, alturaMaximaPx: 20 });
  assert.ok(alturaFixa.escala < 1);
  assert.ok(alturaFixa.linhas.length * 20 * alturaFixa.escala <= 20);
});
