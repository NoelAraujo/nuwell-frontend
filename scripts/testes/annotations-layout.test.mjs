// MEMÓRIA: não remover este import. Use npm test -- scripts/annotations-layout.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  organizarAnotacoes,
  moverAnotacao,
  posicionarAnotacoes,
  rotasAnotacoes,
} from '../../src/lib/math/annotations/layout.ts';
import { rotearConectoresMargem } from '../../src/lib/math/annotations/routing.ts';

function documento(count = 3, estilo = 'proximos') {
  const alvos = Array.from({ length: count }, (_, i) => ({
    id: `a${i}`,
    seletor: { tipo: 'trecho', inicio: i, fim: i + 1, latex: 'x' },
  }));
  const comentarios = alvos.map((alvo, i) => ({
    id: `c${i}`,
    alvo: alvo.id,
    titulo: `Nota ${i}`,
    ...(i === 0 ? { texto: 'Comentário com detalhe' } : {}),
  }));
  return { estilo, alvos, comentarios };
}

const caixasDistribuidas = (count) =>
  Object.fromEntries(
    Array.from({ length: count }, (_, i) => [
      `a${i}`,
      {
        x: 0.2 + (i % 3) * 0.28,
        y: 0.3 + Math.floor(i / 3) * 0.24,
        largura: 0.035,
        altura: 0.035,
      },
    ]),
  );
const sobrepoe = (a, b) =>
  a.x < b.x + b.largura && a.x + a.largura > b.x && a.y < b.y + b.altura && a.y + a.altura > b.y;

test('compõe até seis notas automáticas dentro do bloco sem colisões quando há espaço', () => {
  const doc = documento(6);
  const before = structuredClone(doc);
  const notes = posicionarAnotacoes(doc, caixasDistribuidas(6), 1200, 900);
  assert.deepEqual(doc, before);
  assert.equal(notes.length, 6);
  for (const note of notes) {
    assert.ok(note.x >= 0 && note.y >= 0);
    assert.ok(note.x + note.largura <= 1);
    assert.ok(note.y + note.altura <= 1);
    for (const [id, box] of Object.entries(caixasDistribuidas(6))) {
      assert.equal(sobrepoe(note, box), false, `note ${note.comentario.id} overlaps target ${id}`);
    }
  }
  for (let i = 0; i < notes.length; i++)
    for (let j = i + 1; j < notes.length; j++) assert.equal(sobrepoe(notes[i], notes[j]), false);
});

test('medidas reais orientam composição e notas longas impossíveis recebem estado de espaço', () => {
  const doc = documento(6, 'margem');
  doc.comentarios = doc.comentarios.map((item) => ({ ...item, texto: 'x'.repeat(240) }));
  const notes = posicionarAnotacoes(doc, caixasDistribuidas(6), 180, 120, {
    medidas: Object.fromEntries(doc.comentarios.map((item) => [item.id, { largura: 190, altura: 280 }])),
    formula: { x: 0.2, y: 0.2, largura: 0.6, altura: 0.6 },
  });
  assert.ok(notes.every((item) => item.composicao === 'sem-espaco'));
  assert.ok(notes.every((item) => item.largura > 1 || item.altura > 1 || item.x + item.largura <= 1));
});

test('posições manuais são projetadas para a caixa sem alterar coordenadas persistidas', () => {
  const doc = documento(1);
  doc.comentarios[0].posicoes = { proximos: { x: 0.98, y: 0.99 }, margem: { x: 0.4, y: 0.2 } };
  const before = structuredClone(doc);
  const rendered = posicionarAnotacoes(doc, caixasDistribuidas(1), 1000, 500);
  assert.ok(rendered[0].x + rendered[0].largura <= 1);
  assert.ok(rendered[0].y + rendered[0].altura <= 1);
  assert.deepEqual(doc, before);
  assert.equal(doc.comentarios[0].posicoes.proximos.x, 0.98);
});

test('organizar remove somente o override do estilo ativo e mover cria cópia', () => {
  const doc = documento(1, 'margem');
  doc.comentarios[0].posicoes = { margem: { x: 0.2, y: 0.3 }, chamadas: { x: 0.7, y: 0.8 } };
  const before = structuredClone(doc);
  const organized = organizarAnotacoes(doc, 'margem');
  assert.deepEqual(organized.comentarios[0].posicoes, { chamadas: { x: 0.7, y: 0.8 } });
  assert.deepEqual(doc, before);
  const moved = moverAnotacao(doc, 'c0', 'chaves', 0.5, -0.4);
  assert.deepEqual(moved.comentarios[0].posicoes, {
    margem: { x: 0.2, y: 0.3 },
    chamadas: { x: 0.7, y: 0.8 },
    chaves: { x: 0.5, y: 0 },
  });
  assert.deepEqual(doc, before);
});

test('posiciona alvo pendente com estado visível e retorna rotas marginadas em conjunto', () => {
  const doc = documento(2, 'margem');
  doc.alvos[1].seletor = { tipo: 'pendente', motivo: 'Reassociar' };
  const boxes = caixasDistribuidas(2);
  const notes = posicionarAnotacoes(doc, boxes, 1000, 800);
  assert.equal(notes[1].pendente, true);
  const routes = rotasAnotacoes('margem', notes, boxes, 1000, 800, { x: 0.2, y: 0.2, largura: 0.5, altura: 0.3 });
  assert.equal(routes.length, 1);
  assert.equal(routes[0].id, 'c0');
  assert.ok(routes[0].pontos.length >= 2);
});

test('roteador compartilhado preserva limites, pontos distintos e elimina cotovelos redundantes', () => {
  const input = [
    { id: 'r1', inicio: { x: 280, y: 290 }, fim: { x: 700, y: 100 }, lado: 'acima' },
    { id: 'r2', inicio: { x: 420, y: 310 }, fim: { x: 700, y: 170 }, lado: 'acima' },
    { id: 'r3', inicio: { x: 550, y: 530 }, fim: { x: 700, y: 720 }, lado: 'abaixo' },
  ];
  const routes = rotearConectoresMargem(
    input,
    { x: 250, y: 280, largura: 380, altura: 260 },
    [{ x: 390, y: 350, largura: 80, altura: 100 }],
    { limites: { x: 0, y: 0, largura: 1000, altura: 800 } },
  );
  assert.equal(routes.length, input.length);
  for (const route of routes) {
    assert.deepEqual(route.pontos[0], route.inicio);
    assert.deepEqual(route.pontos.at(-1), route.fim);
    assert.ok(route.pontos.every((point) => point.x >= 0 && point.x <= 1000 && point.y >= 0 && point.y <= 800));
    assert.ok(
      route.pontos.every(
        (point, i) => i === 0 || point.x !== route.pontos[i - 1].x || point.y !== route.pontos[i - 1].y,
      ),
    );
    for (let i = 2; i < route.pontos.length; i++) {
      const a = route.pontos[i - 2],
        b = route.pontos[i - 1],
        c = route.pontos[i];
      assert.equal((a.x === b.x && b.x === c.x) || (a.y === b.y && b.y === c.y), false);
    }
  }
});

test('zoom reposiciona overrides em conflito na exibição e restaura a intenção quando volta a caber', () => {
  const doc = documento(2, 'chamadas');
  doc.comentarios[0].posicoes = { chamadas: { x: 0.12, y: 0.13 } };
  doc.comentarios[1].posicoes = { chamadas: { x: 0.334, y: 0.81 } };
  const before = structuredClone(doc);
  const medidas = { c0: { largura: 560, altura: 140 }, c1: { largura: 560, altura: 180 } };
  const small = { x: 0.45, y: 0.35, largura: 0.15, altura: 0.3 };
  const large = { x: 0.3, y: 0.18, largura: 0.4, altura: 0.64 };
  const options = (formula) => ({ medidas, formula, adaptarPosicoesManuais: true });
  const original = posicionarAnotacoes(doc, caixasDistribuidas(2), 2000, 1200, options(small));
  assert.equal(original[0].x, 0.12);
  assert.equal(original[0].y, 0.13);
  const zoomed = posicionarAnotacoes(doc, caixasDistribuidas(2), 2000, 1200, options(large));
  for (const note of zoomed) {
    assert.equal(sobrepoe(note, large), false);
    assert.ok(note.x >= 0 && note.y >= 0 && note.x + note.largura <= 1 && note.y + note.altura <= 1);
  }
  assert.equal(sobrepoe(zoomed[0], zoomed[1]), false);
  assert.notDeepEqual({ x: zoomed[0].x, y: zoomed[0].y }, doc.comentarios[0].posicoes.chamadas);
  assert.deepEqual(posicionarAnotacoes(doc, caixasDistribuidas(2), 2000, 1200, options(small)), original);
  assert.deepEqual(doc, before, 'nenhuma posição projetada volta ao documento');
  const editing = posicionarAnotacoes(doc, caixasDistribuidas(2), 2000, 1200, { medidas, formula: large });
  assert.equal(editing[0].x, 0.12, 'editor mantém a posição explícita durante o arraste');
});

test('automático encontra espaço lateral pelo contorno da fórmula mesmo fora das fileiras fixas', () => {
  const doc = documento(2, 'proximos');
  const formula = { x: 0.31, y: 0.12, largura: 0.38, altura: 0.76 };
  const notes = posicionarAnotacoes(
    doc,
    { a0: { x: 0.34, y: 0.2, largura: 0.08, altura: 0.2 }, a1: { x: 0.34, y: 0.6, largura: 0.08, altura: 0.2 } },
    2000,
    1200,
    {
      formula,
      medidas: { c0: { largura: 560, altura: 160 }, c1: { largura: 560, altura: 190 } },
    },
  );
  assert.ok(notes.every((note) => !sobrepoe(note, formula) && !note.composicao));
  assert.equal(sobrepoe(notes[0], notes[1]), false);
});

test('escolhe largura medida alternativa quando a nominal não cabe ao lado da fórmula', () => {
  const doc = documento(1, 'chamadas');
  const formula = { x: 0.2, y: 0, largura: 0.6, altura: 1 };
  const options = {
    formula,
    medidas: { c0: { largura: 300, altura: 80 } },
    medidasAlternativas: {
      c0: [
        { largura: 150, altura: 130 },
        { largura: 400, altura: 60 },
      ],
    },
  };
  const before = structuredClone(doc);
  const [note] = posicionarAnotacoes(doc, { a0: { x: 0.4, y: 0.45, largura: 0.1, altura: 0.1 } }, 1000, 600, options);
  assert.equal(note.largura, 0.15);
  assert.equal(note.altura, 130 / 600);
  assert.equal(note.composicao, undefined);
  assert.ok(!sobrepoe(note, formula));
  assert.deepEqual(doc, before);
  assert.deepEqual(
    posicionarAnotacoes(doc, { a0: { x: 0.4, y: 0.45, largura: 0.1, altura: 0.1 } }, 1000, 600, options),
    [note],
  );
});

test('obstáculos de símbolos preservam notas acima/abaixo de termos curtos ao lado de operador alto', () => {
  const doc = {
    estilo: 'chaves',
    alvos: [
      { id: 'alvo-w', seletor: { tipo: 'trecho', inicio: 20, fim: 23, latex: 'w_j' } },
      { id: 'alvo-m', seletor: { tipo: 'trecho', inicio: 27, fim: 30, latex: 'M_j' } },
    ],
    comentarios: [
      {
        id: 'com-w',
        alvo: 'alvo-w',
        titulo: 'Peso do osso',
        texto: 'Influência entre 0 e 1',
        preferencia: 'acima',
        posicoes: { chaves: { x: 0.45, y: 0.16 } },
      },
      {
        id: 'com-m',
        alvo: 'alvo-m',
        titulo: 'Pose atual',
        texto: 'Matriz no instante t',
        preferencia: 'abaixo',
        posicoes: { chaves: { x: 0.48, y: 0.7 } },
      },
    ],
  };
  const boxes = {
    'alvo-w': { x: 0.46, y: 0.43, largura: 0.055, altura: 0.13 },
    'alvo-m': { x: 0.525, y: 0.43, largura: 0.068, altura: 0.13 },
  };
  // Operador alto (\sum_{j=1}^k) estica a caixa global da fórmula para y: 0.14..0.86,
  // mas acima de w_j e abaixo de M_j o espaço está livre de tinta.
  const formula = { x: 0.27, y: 0.14, largura: 0.46, altura: 0.72 };
  const obstaculos = [
    { id: 'sum', caixa: { x: 0.36, y: 0.14, largura: 0.08, altura: 0.72 } },
    { id: 'alvo-w', caixa: boxes['alvo-w'] },
    { id: 'alvo-m', caixa: boxes['alvo-m'] },
    { id: 'b', caixa: { x: 0.61, y: 0.42, largura: 0.12, altura: 0.14 } },
  ];
  const medidas = { 'com-w': { largura: 170, altura: 54 }, 'com-m': { largura: 170, altura: 54 } };
  const notes = posicionarAnotacoes(doc, boxes, 1000, 450, {
    formula,
    medidas,
    obstaculos,
    adaptarPosicoesManuais: true,
  });
  assert.equal(notes[0].x, 0.45);
  assert.equal(notes[0].y, 0.16);
  assert.equal(notes[1].x, 0.48);
  assert.equal(notes[1].y, 0.7);

  // Mesmo no modo automático (sem posições manuais), respeita preferência acima/abaixo sem jogar nas laterais.
  const autoDoc = { ...doc, comentarios: doc.comentarios.map(({ posicoes: _, ...c }) => c) };
  const autoNotes = posicionarAnotacoes(autoDoc, boxes, 1000, 450, { formula, medidas, obstaculos });
  assert.ok(autoNotes[0].y + autoNotes[0].altura <= boxes['alvo-w'].y, 'preferencia acima fica acima do termo');
  assert.ok(autoNotes[1].y >= boxes['alvo-m'].y + boxes['alvo-m'].altura, 'preferencia abaixo fica abaixo do termo');
  assert.ok(autoNotes[0].x + autoNotes[0].largura > formula.x, 'não joga na margem esquerda');
  assert.ok(autoNotes[1].x < formula.x + formula.largura, 'não joga na margem direita');

  const routes = rotasAnotacoes('chaves', notes, boxes, 1000, 450, formula, { obstaculos });
  assert.equal(routes.length, 2);
  assert.ok(
    routes[0].pontos.every((p) => p.y >= notes[0].y + notes[0].altura - 1e-3),
    'conector acima não ultrapassa o cartão',
  );
  assert.ok(
    routes[1].pontos.every((p) => p.y <= notes[1].y + 1e-3),
    'conector abaixo não ultrapassa o cartão',
  );
});
