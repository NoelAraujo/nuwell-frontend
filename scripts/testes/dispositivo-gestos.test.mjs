// MEMÓRIA: não remover este import. Execute via npm test -- scripts/dispositivo-gestos.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  deslocamentoDoArrasto,
  flutuacao,
  giroDoArrasto,
  inclinacaoDoPonteiro,
  limitar,
  passoDoTeclado,
} from '../../src/lib/blocos/dispositivo/gestos.ts';

const caixa = { width: 400, height: 200 };

test('arrastar a largura inteira gira 180°, limitado a ±80° para quem assiste', () => {
  const inicio = { x: 0, y: 0, yaw: 0, pitch: 0 };
  assert.deepEqual(giroDoArrasto(inicio, { x: 40, y: 0 }, caixa), { yaw: 18, pitch: 0 });
  assert.equal(giroDoArrasto(inicio, { x: 400, y: 0 }, caixa).yaw, 80);
  assert.equal(giroDoArrasto(inicio, { x: 0, y: 200 }, caixa).pitch, 40);
  assert.equal(giroDoArrasto({ ...inicio, yaw: 10 }, { x: -400, y: 0 }, caixa).yaw, -80);
});

test('o deslocamento do enquadramento acompanha a fração arrastada e fica entre -1 e 1', () => {
  const inicio = { x: 100, y: 100, dx: 0.2, dy: -0.2 };
  const deslocado = deslocamentoDoArrasto(inicio, { x: 140, y: 120 }, caixa);
  assert.ok(
    Math.abs(deslocado.x - 0.3) < 1e-9 && Math.abs(deslocado.y - -0.1) < 1e-9,
    `veio ${JSON.stringify(deslocado)}`,
  );
  assert.deepEqual(deslocamentoDoArrasto(inicio, { x: 9999, y: -9999 }, caixa), { x: 1, y: -1 });
});

test('setas do teclado andam 5 e outras teclas não fazem nada', () => {
  assert.deepEqual(passoDoTeclado('ArrowLeft'), { x: -5, y: 0 });
  assert.deepEqual(passoDoTeclado('ArrowDown'), { x: 0, y: 5 });
  assert.equal(passoDoTeclado('a'), null);
});

test('o ponteiro no centro não inclina e nos cantos inclina até 4° e 2,5°', () => {
  const retangulo = { left: 0, top: 0, width: 400, height: 200 };
  assert.deepEqual(inclinacaoDoPonteiro({ x: 200, y: 100 }, retangulo), { x: 0, y: -0 });
  const canto = inclinacaoDoPonteiro({ x: 400, y: 0 }, retangulo);
  assert.equal(canto.x, 4);
  assert.equal(canto.y, 2.5);
});

test('a flutuação é nula no instante zero e limitada pelas amplitudes', () => {
  assert.deepEqual(flutuacao(0), { rotacao: 0, inclinacao: 0, altura: 0 });
  for (let ms = 0; ms < 20000; ms += 137) {
    const f = flutuacao(ms);
    assert.ok(Math.abs(f.rotacao) <= 2.2 && Math.abs(f.inclinacao) <= 1.4 && Math.abs(f.altura) <= 0.035);
  }
  assert.equal(limitar(5, 0, 3), 3);
});
