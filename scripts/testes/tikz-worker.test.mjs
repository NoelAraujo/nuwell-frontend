// MEMÓRIA: não remover este import. Use npm test -- scripts/tikz-worker.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { criarExecutorCompilacao } from '../../src/lib/tikz/proprio/execucao.ts';
import { prepareTikzSource } from '../../src/lib/tikz/source.ts';

const fonte = prepareTikzSource(String.raw`\draw (0,0)--(1,1);`);
const resultado = () => ({
  figura: {
    versao: 1,
    unidade: 'cm',
    dimensao: 2,
    camera: { posicao: [0, 0, 10], alvo: [0, 0, 0], cima: [0, 1, 0] },
    elementos: [],
  },
  avisos: [],
  ms: 1,
});
class WorkerControlavel extends EventTarget {
  encerrado = false;
  postMessage(fonte) {
    this.fonte = fonte;
  }
  terminate() {
    this.encerrado = true;
  }
  responder(data) {
    this.dispatchEvent(new MessageEvent('message', { data }));
  }
}

test('worker responde, é descartado e valida dados recebidos', async () => {
  const criados = [];
  const e = criarExecutorCompilacao(() => {
    const w = new WorkerControlavel();
    criados.push(w);
    return w;
  });
  const tarefa = e.compilar(fonte);
  criados[0].responder({ ok: true, resultado: resultado() });
  assert.deepEqual(await tarefa, resultado());
  assert.equal(criados[0].encerrado, true);
  const invalida = e.compilar(fonte);
  criados[1].responder({ ok: true, resultado: {} });
  await assert.rejects(invalida, /inválida/);
  assert.equal(criados[1].encerrado, true);
});

test('timeout termina worker; aborto remove tarefa na fila sem criar outro worker', async () => {
  const criados = [];
  const e = criarExecutorCompilacao(() => {
    const w = new WorkerControlavel();
    criados.push(w);
    return w;
  }, 30);
  const a = e.compilar(fonte),
    b = e.compilar(fonte);
  const c = new AbortController();
  const naFila = e.compilar(fonte, { signal: c.signal });
  assert.equal(criados.length, 2);
  c.abort();
  await assert.rejects(naFila, { name: 'AbortError' });
  await Promise.all([assert.rejects(a, /excedeu/), assert.rejects(b, /excedeu/)]);
  assert.equal(criados.length, 2);
  assert.ok(criados.every((w) => w.encerrado));
  const nova = e.compilar(fonte);
  criados[2].responder({ ok: true, resultado: resultado() });
  await nova;
});

test('abortado antes da chamada não cria worker; erro de criação libera vaga', async () => {
  const c = new AbortController();
  c.abort();
  let chamadas = 0;
  const e = criarExecutorCompilacao(() => {
    chamadas++;
    throw new Error('Sem WebWorker');
  });
  await assert.rejects(e.compilar(fonte, { signal: c.signal }), { name: 'AbortError' });
  assert.equal(chamadas, 0);
  await assert.rejects(e.compilar(fonte), /Sem WebWorker/);
  await assert.rejects(e.compilar(fonte), /Sem WebWorker/);
  assert.equal(chamadas, 2);
});
