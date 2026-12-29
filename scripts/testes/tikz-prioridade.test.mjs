// MEMÓRIA: não remover este import. Use npm test -- scripts/tikz-prioridade.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  prepararEdicaoFiguraImagem,
  prepararEdicaoFiguraModelo,
  resolverPrioridadeFigura,
} from '../../src/lib/tikz/proprio/prioridade.ts';

const figura = {
  versao: 1,
  unidade: 'cm',
  dimensao: 2,
  camera: { posicao: [0, 0, 10], alvo: [0, 0, 0], cima: [0, 1, 0] },
  elementos: [],
};

test('edição raster mantém precedência e informa conflito sem apagar nenhum dado', () => {
  const dados = { edicaoFigura: { pixels: 'p' }, figuraModelo: figura, tikz: '\\draw;' };
  const resolvido = resolverPrioridadeFigura(dados);
  assert.equal(resolvido.tipo, 'edicao-imagem');
  assert.equal(resolvido.conflitoModelo, true);
  assert.equal(dados.figuraModelo, figura);
});

test('modelo válido tem prioridade sobre TikZ', () => {
  const resolvido = resolverPrioridadeFigura({ figuraModelo: figura, tikz: '\\draw;', tikzMotor: 'tex' });
  assert.equal(resolvido.tipo, 'modelo');
});

test('sem modelo, os três motores são respeitados; ausente usa auto', () => {
  for (const motor of ['auto', 'proprio', 'tex']) {
    assert.equal(resolverPrioridadeFigura({ tikz: 'x', tikzMotor: motor }).motor, motor);
  }
  assert.equal(resolverPrioridadeFigura({ tikz: 'x' }).motor, 'auto');
  for (const tikzMotor of [null, 'futuro']) {
    assert.equal(resolverPrioridadeFigura({ tikz: 'x', tikzMotor }).tipo, 'erro-motor');
  }
});

test('modelo inválido ou de versão futura produz erro recuperável sem cair para TikZ', () => {
  for (const figuraModelo of [null, { ...figura, versao: 99 }]) {
    const resolvido = resolverPrioridadeFigura({ figuraModelo, tikz: '\\draw;' });
    assert.equal(resolvido.tipo, 'erro-modelo');
    assert.equal(resolvido.recuperavel, true);
  }
});

test('gravações de edição são imutáveis, exclusivas e preservam TikZ e opções', () => {
  const dados = {
    edicaoFigura: {},
    figuraModelo: { anterior: true },
    tikz: 'x',
    tikzBibliotecas: ['a'],
    opcoesLatex: 'scale=2',
  };
  const geometria = prepararEdicaoFiguraModelo(dados, figura);
  assert.equal('edicaoFigura' in geometria, false);
  assert.equal(geometria.tikz, 'x');
  assert.deepEqual(geometria.tikzBibliotecas, ['a']);
  assert.equal(geometria.opcoesLatex, 'scale=2');
  assert.notEqual(geometria.figuraModelo.camera, figura.camera);
  geometria.figuraModelo.camera.posicao[0] = 3;
  assert.equal(figura.camera.posicao[0], 0);
  geometria.tikzBibliotecas.push('nova');
  assert.deepEqual(dados.tikzBibliotecas, ['a']);
  assert.equal('edicaoFigura' in dados, true);

  const raster = prepararEdicaoFiguraImagem(geometria, { pixels: 'novo' });
  assert.equal('figuraModelo' in raster, false);
  assert.equal(raster.tikz, 'x');
});

test('bibliotecas malformadas não são descartadas em silêncio', () => {
  assert.equal(resolverPrioridadeFigura({ tikz: 'x', tikzBibliotecas: ['ok', null] }).tipo, 'erro-fonte');
  assert.equal(resolverPrioridadeFigura({ tikz: 'x', tikzBibliotecas: null }).tipo, 'erro-fonte');
});
