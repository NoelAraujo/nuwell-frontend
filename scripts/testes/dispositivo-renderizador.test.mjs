// MEMÓRIA: não remover este import. Execute via npm test -- scripts/dispositivo-renderizador.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reservarCenaViva } from '../../src/lib/three/cena-viva.ts';
import {
  dimensoesCanvasTela,
  MAX_RESOLUCAO_CANVAS_TELA,
  retanguloImagemTela,
} from '../../src/lib/blocos/dispositivo/textura-tela.ts';

test('lease da cena ativa a última reserva e restaura a anterior ao liberar', () => {
  const eventos = [];
  const a = {},
    b = {};
  const liberarA = reservarCenaViva(
    a,
    () => eventos.push('a+'),
    () => eventos.push('a-'),
  );
  const liberarB = reservarCenaViva(
    b,
    () => eventos.push('b+'),
    () => eventos.push('b-'),
  );
  assert.deepEqual(eventos, ['a+', 'a-', 'b+']);
  liberarB();
  liberarB(); // idempotente
  assert.deepEqual(eventos, ['a+', 'a-', 'b+', 'b-', 'a+']);
  liberarA();
  assert.deepEqual(eventos, ['a+', 'a-', 'b+', 'b-', 'a+', 'a-']);
});

test('liberar uma reserva suspensa não interrompe nem ressuscita a cena ativa', () => {
  const eventos = [];
  const a = reservarCenaViva(
    {},
    () => eventos.push('a+'),
    () => eventos.push('a-'),
  );
  const b = reservarCenaViva(
    {},
    () => eventos.push('b+'),
    () => eventos.push('b-'),
  );
  a();
  assert.deepEqual(eventos, ['a+', 'a-', 'b+']);
  b();
  assert.deepEqual(eventos, ['a+', 'a-', 'b+', 'b-']);
});

test('reservas com o mesmo id substituem a antiga sem deixar duas cenas vivas', () => {
  const eventos = [];
  const id = {};
  const liberarAntiga = reservarCenaViva(
    id,
    () => eventos.push('old+'),
    () => eventos.push('old-'),
  );
  const liberarNova = reservarCenaViva(
    id,
    () => eventos.push('new+'),
    () => eventos.push('new-'),
  );
  liberarAntiga();
  assert.deepEqual(eventos, ['old+', 'old-', 'new+']);
  liberarNova();
  assert.deepEqual(eventos, ['old+', 'old-', 'new+', 'new-']);
});

test('callback de descarte pode liberar reserva sem ativação duplicada', () => {
  const eventos = [];
  let liberarA;
  liberarA = reservarCenaViva(
    {},
    () => eventos.push('a+'),
    () => {
      eventos.push('a-');
      liberarA();
    },
  );
  const liberarB = reservarCenaViva(
    {},
    () => eventos.push('b+'),
    () => eventos.push('b-'),
  );
  assert.deepEqual(eventos, ['a+', 'a-', 'b+']);
  liberarB();
  assert.deepEqual(eventos, ['a+', 'a-', 'b+', 'b-']);
});

test('dimensões da textura girada preservam aspecto e limitam somente o canvas a 2048 px', () => {
  assert.deepEqual(dimensoesCanvasTela(0.712, 1.532, false), { largura: 952, altura: MAX_RESOLUCAO_CANVAS_TELA });
  assert.deepEqual(dimensoesCanvasTela(0.712, 1.532, true), { largura: MAX_RESOLUCAO_CANVAS_TELA, altura: 952 });
  assert.deepEqual(dimensoesCanvasTela(400, 800, false), { largura: 1024, altura: 2048 });
  assert.deepEqual(dimensoesCanvasTela(400, 800, true), { largura: 2048, altura: 1024 });
  assert.deepEqual(dimensoesCanvasTela(9000, 16000, true), { largura: MAX_RESOLUCAO_CANVAS_TELA, altura: 1152 });
  assert.throws(() => dimensoesCanvasTela(0, 10, false), /largura e altura positivas/);
  assert.throws(() => dimensoesCanvasTela(Infinity, 10, false), /largura e altura positivas/);
});

test('encaixe cover centraliza e corta; contain mostra a imagem inteira', () => {
  assert.deepEqual(retanguloImagemTela(200, 100, 100, 100, 'preencher'), { x: -50, y: 0, largura: 200, altura: 100 });
  assert.deepEqual(retanguloImagemTela(200, 100, 100, 100, 'inteira'), { x: 0, y: 25, largura: 100, altura: 50 });
  assert.throws(() => retanguloImagemTela(NaN, 100, 100, 100, 'preencher'), /dimensões positivas/);
});
