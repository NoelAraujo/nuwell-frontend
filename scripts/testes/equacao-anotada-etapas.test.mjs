import '../exigir-limite-memoria.mjs';
// Memória: rode só pelo limitador (`npm test -- scripts/equacao-anotada-etapas.test.mjs`).
import test from 'node:test';
import assert from 'node:assert/strict';
import { revelacaoAnotada } from '../../src/lib/math/annotations/etapas.ts';
import { abrir } from '../../src/lib/deck/ndjson.ts';
import { spawnSync } from 'node:child_process';

const fonte = String.raw`\begin{aligned} a &= 1 \\ b &= R\gamma \end{aligned}`;
const inicio = fonte.indexOf(String.raw`R\gamma`);
const documento = {
  estilo: 'proximos',
  alvos: [{ id: 'a1', seletor: { tipo: 'trecho', inicio, fim: inicio + 7, latex: String.raw`R\gamma` } }],
  comentarios: [{ id: 'n1', alvo: 'a1', titulo: 'tangencial' }],
};

test('a anotação espera a linha do alvo', () => {
  const antes = revelacaoAnotada(fonte, documento, 1);
  assert.equal(antes.linhasOcultas.length, 1);
  assert.deepEqual([...antes.comentariosOcultos], ['n1']);
  const depois = revelacaoAnotada(fonte, documento, 2);
  assert.equal(depois.linhasOcultas.length, 0);
  assert.equal(depois.comentariosOcultos.size, 0);
});

test('o editor abre a equação anotada que o conversor de PDF monta', () => {
  const python = spawnSync(
    'python3',
    [
      '-B',
      '-c',
      String.raw`import json
from harness import pdfmat
linhas = [r'\vec a &= R\gamma\hat\theta - R\omega^2\hat r', r'b &= \frac{1}{2}']
notas = [(r'R\gamma\hat\theta', 'tangencial'), (r'R\omega^2\hat r', 'normal'), (r'\frac{1}{2}', 'metade')]
print(json.dumps(pdfmat.equacao((linhas, notas))))`,
    ],
    { env: { ...process.env, PYTHONPATH: 'harness' }, encoding: 'utf8' },
  );
  assert.equal(python.status, 0, python.stderr);
  const dados = JSON.parse(python.stdout);
  assert.equal(dados.anotacoesEquacao.alvos.length, 3);
  const deck = [
    { f: 'nuwell/deck/1', v: 3, t: 'a' },
    { i: 's0000001', T: 'slide', d: {}, g: { base: 'stack', linhas: [1], areas: [['b1']], colunas: [1] } },
    { i: 'b1', T: 'equacao', d: dados },
  ];
  const resultado = abrir(deck.map((linha) => JSON.stringify(linha)).join('\n'));
  assert.equal(resultado.ok, true, JSON.stringify(resultado));
});
