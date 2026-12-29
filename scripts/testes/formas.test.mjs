import '../exigir-limite-memoria.mjs';
// AVISO DE MEMÓRIA: rode somente via `npm test -- scripts/formas.test.mjs` (limitador compartilhado).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  apagarPasso,
  completarDadosFormas,
  criarModelo,
  estado,
  inserirPasso,
  remover,
  tirarPadroesFormas,
  validarDadosFormas,
} from '../../src/lib/blocos/formas/modelo.ts';
import { BASES, N } from '../../src/lib/blocos/formas/geometria.ts';
import { cena, fotos, transicao } from '../../src/lib/blocos/formas/desenho.ts';

const MODELOS = ['vazio', 'venn', 'fluxo', 'decisao', 'metamorfose'];

test('todo formato tem N pontos finitos', () => {
  for (const [nome, pontos] of Object.entries(BASES)) {
    assert.equal(pontos.length, N, nome);
    assert.ok(pontos.flat().every(Number.isFinite), nome);
  }
});

test('modelos são válidos e sobrevivem à ida e volta pelo arquivo', () => {
  for (const modelo of MODELOS) {
    const d = criarModelo(modelo);
    assert.equal(validarDadosFormas(d), null, modelo);
    const arquivo = JSON.parse(JSON.stringify(tirarPadroesFormas(d)));
    assert.equal(validarDadosFormas(arquivo), null, modelo);
    assert.deepEqual(tirarPadroesFormas(completarDadosFormas(arquivo)), arquivo, modelo);
  }
});

test('inserir e apagar passo preserva o que vem depois', () => {
  const d = criarModelo('venn');
  const antes = estado(d.formas[0], 2);
  const k = inserirPasso(d, 0);
  assert.equal(d.passos, 4);
  assert.deepEqual(estado(d.formas[0], 3), antes);
  apagarPasso(d, k);
  assert.deepEqual(estado(d.formas[0], 2), antes);
});

test('excluir depois do nascimento esconde; excluir de todos remove as ligações', () => {
  const d = criarModelo('fluxo');
  const id = d.formas[0].id;
  remover(d, 2, new Set([id]), false);
  assert.equal(estado(d.formas[0], 2).oculto, true);
  assert.equal(estado(d.formas[0], 1).oculto, false);
  remover(d, 0, new Set([id]), true);
  assert.equal(d.formas.length, 2);
  assert.equal(d.ligacoes.length, 1);
  assert.equal(validarDadosFormas(d), null);
});

test('o codec recusa o que iria cru para o SVG', () => {
  const ruim = (base) => validarDadosFormas({ passos: 1, formas: [{ id: 'a', base }] });
  assert.ok(ruim({ cor: '"><script>' }));
  assert.ok(ruim({ x: '1"' }));
  assert.ok(ruim({ forma: 'toString' }));
  assert.ok(validarDadosFormas({ passos: 1, formas: [], ligacoes: [{ id: 'l', de: 'a', para: 'b' }] }));
  const d = completarDadosFormas({ passos: 1, formas: [{ id: 'a', base: { rotulo: '<img src=x>' } }] });
  assert.ok(!cena(d, fotos(d, 0), { uid: 't' }).includes('<img'));
});

test('a transição interpola contornos', () => {
  const d = criarModelo('metamorfose');
  const meio = transicao(fotos(d, 0), fotos(d, 1), 0.5)[d.formas[0].id];
  assert.equal(meio.pts.length, N);
  assert.match(meio.cor, /^#[0-9a-f]{6}$/);
});
