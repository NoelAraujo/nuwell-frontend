// MEMÓRIA: não remover este import. Use npm test -- scripts/comparacao-reproducao.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { criarReproducaoComparacao } from '../../src/lib/blocos/comparacao/reproducao.ts';

function criarScheduler() {
  let tempo = 0;
  let proximo = 0;
  const pendentes = new Map();
  const cancelados = new Set();
  return {
    ambiente: {
      agora: () => tempo,
      solicitar: (callback) => {
        const id = ++proximo;
        pendentes.set(id, callback);
        return id;
      },
      cancelar: (id) => {
        cancelados.add(id);
        pendentes.delete(id);
      },
    },
    avancar(ms) {
      tempo += ms;
      const tarefas = [...pendentes.entries()];
      pendentes.clear();
      for (const [id, callback] of tarefas) if (!cancelados.has(id)) callback(tempo);
      cancelados.clear();
    },
    dispararMesmoCancelado(id, callback, timestamp = tempo) {
      callback(timestamp);
    },
    get pendentes() {
      return pendentes;
    },
    get tempo() {
      return tempo;
    },
  };
}

test('reproduz suavemente do percentual inicial até zero e respeita a duração', () => {
  const scheduler = criarScheduler();
  const valores = [];
  const estados = [];
  const motor = criarReproducaoComparacao(
    (v) => valores.push(v),
    (v) => estados.push(v),
    scheduler.ambiente,
  );
  motor.iniciar(100, 2);
  assert.equal(valores[0], 100);
  assert.equal(motor.tocando, true);
  scheduler.avancar(1000);
  assert.equal(valores.at(-1), 50);
  scheduler.avancar(1000);
  assert.equal(valores.at(-1), 0);
  assert.equal(motor.tocando, false);
  assert.deepEqual(estados, [true, false]);
  assert.equal(scheduler.pendentes.size, 0);
});

test('pausar mantém o último percentual; reiniciar parte do ponto escolhido', () => {
  const scheduler = criarScheduler();
  const valores = [];
  const motor = criarReproducaoComparacao((v) => valores.push(v), undefined, scheduler.ambiente);
  motor.iniciar(80, 4);
  scheduler.avancar(1000);
  const pausado = valores.at(-1);
  motor.pausar();
  assert.equal(motor.tocando, false);
  assert.equal(valores.at(-1), pausado);
  scheduler.avancar(3000);
  assert.equal(valores.at(-1), pausado);
  motor.iniciar(40, 1);
  assert.equal(valores.at(-1), 40);
  scheduler.avancar(1000);
  assert.equal(valores.at(-1), 0);
});

test('ignora callback antigo de RAF depois de reiniciar', () => {
  const scheduler = criarScheduler();
  const valores = [];
  const motor = criarReproducaoComparacao((v) => valores.push(v), undefined, scheduler.ambiente);
  motor.iniciar(90, 5);
  const [idAntigo, callbackAntigo] = [...scheduler.pendentes.entries()][0];
  motor.iniciar(30, 1);
  scheduler.dispararMesmoCancelado(idAntigo, callbackAntigo, 1000);
  assert.deepEqual(valores, [90, 30]);
  scheduler.avancar(1000);
  assert.equal(valores.at(-1), 0);
});

test('descartar cancela RAF e silencia callbacks, inclusive os que já estavam enfileirados', () => {
  const scheduler = criarScheduler();
  const valores = [];
  const estados = [];
  const motor = criarReproducaoComparacao(
    (v) => valores.push(v),
    (v) => estados.push(v),
    scheduler.ambiente,
  );
  motor.iniciar(50, 2);
  const [id, callback] = [...scheduler.pendentes.entries()][0];
  motor.descartar();
  motor.descartar();
  scheduler.dispararMesmoCancelado(id, callback, 1000);
  assert.deepEqual(valores, [50]);
  assert.deepEqual(estados, [true]);
  assert.equal(motor.tocando, false);
  motor.iniciar(80, 1);
  motor.pausar();
  assert.deepEqual(valores, [50]);
  assert.deepEqual(estados, [true]);
});

test('clampa extremos e saneia valores fora do contrato', () => {
  const scheduler = criarScheduler();
  const valores = [];
  const motor = criarReproducaoComparacao((v) => valores.push(v), undefined, scheduler.ambiente);
  motor.iniciar(140, 0);
  assert.equal(valores.at(-1), 100);
  scheduler.avancar(1000);
  assert.equal(valores.at(-1), 0);
  motor.iniciar(-20, 31);
  assert.equal(valores.at(-1), 0);
  scheduler.avancar(30000);
  assert.equal(valores.at(-1), 0);
  motor.iniciar(Infinity, NaN);
  assert.equal(valores.at(-1), 0);
  scheduler.avancar(1000);
  assert.equal(valores.at(-1), 0);
});
