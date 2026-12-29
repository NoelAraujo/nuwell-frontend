// MEMÓRIA: não remover este import. Use npm test -- scripts/annotations-routing.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analisarEstruturaEquacao } from '../../src/lib/math/annotations/structure.ts';
import { criarContextoRotas, rotasAnotacoes } from '../../src/lib/math/annotations/layout.ts';

const notePosition = (id, target, x, y, width = 0.14, height = 0.08) => ({
  comentario: { id, alvo: target, titulo: id },
  x,
  y,
  largura: width,
  altura: height,
  pendente: false,
});
const inBounds = (points, epsilon = 1e-8) =>
  points.every(
    (point) =>
      Number.isFinite(point.x) &&
      Number.isFinite(point.y) &&
      point.x >= -epsilon &&
      point.x <= 1 + epsilon &&
      point.y >= -epsilon &&
      point.y <= 1 + epsilon,
  );
const intersectsOpen = (a, b, box) => {
  if (a.x === b.x)
    return (
      a.x > box.x + 1e-7 &&
      a.x < box.x + box.largura - 1e-7 &&
      Math.max(Math.min(a.y, b.y), box.y) < Math.min(Math.max(a.y, b.y), box.y + box.altura) - 1e-7
    );
  if (a.y === b.y)
    return (
      a.y > box.y + 1e-7 &&
      a.y < box.y + box.altura - 1e-7 &&
      Math.max(Math.min(a.x, b.x), box.x) < Math.min(Math.max(a.x, b.x), box.x + box.largura) - 1e-7
    );
  assert.fail('Rota deve conter somente segmentos ortogonais.');
};

test('rotas de margem permanecem finitas, dentro da caixa e simples quando nota está acima', () => {
  const comment = { id: 'c', alvo: 'x', titulo: 'Nota' };
  const positions = [notePosition('c', 'x', 0.68, 0.08)];
  const boxes = { x: { x: 0.43, y: 0.38, largura: 0.04, altura: 0.04 } };
  const routes = rotasAnotacoes('margem', positions, boxes, 1000, 800, { x: 0.25, y: 0.3, largura: 0.5, altura: 0.4 });
  assert.equal(routes.length, 1);
  assert.equal(routes[0].comentario.id, comment.id);
  const points = routes[0].pontos;
  assert.ok(points.length <= 4, `simplifica cotovelos redundantes: ${points.length}`);
  assert.ok(inBounds(points));
  assert.ok(
    points.every((point) => point.y <= boxes.x.y + boxes.x.altura / 2 + 1e-8),
    'a rota acima não desce abaixo do alvo',
  );
  for (let i = 1; i < points.length; i++) assert.ok(points[i - 1].x === points[i].x || points[i - 1].y === points[i].y);
  for (let i = 2; i < points.length; i++) {
    const [a, b, c] = points.slice(i - 2, i + 1);
    assert.equal(
      (a.x === b.x && b.x === c.x) || (a.y === b.y && b.y === c.y),
      false,
      'não deixa segmento colinear redundante',
    );
  }
});

test('builder deriva células e folhas apenas de nós medidos, sem caixa da equação/grupo como tinta', () => {
  const source = String.raw`\frac{a}{b}+\begin{matrix}c&d\\e&f\end{matrix}`;
  const structure = analisarEstruturaEquacao(source);
  const matrix = structure.matrizes[0];
  const fraction = structure.nos.find((node) => node.tipo === 'fracao');
  const leaf = structure.nos.find((node) => node.tipo === 'simbolo' && node.latex === 'c');
  const alvos = [
    { id: 'frac', seletor: { tipo: 'trecho', inicio: fraction.inicio, fim: fraction.fim, latex: fraction.latex } },
    { id: 'cell-c', seletor: { tipo: 'trecho', inicio: leaf.inicio, fim: leaf.fim, latex: leaf.latex } },
  ];
  const measured = Object.fromEntries(
    structure.nos
      .filter((node) => node.tipo === 'celula')
      .map((node) => [
        node.id,
        {
          x: node.coluna === 0 ? 0.2 : 0.45,
          y: node.linha === 0 ? 0.3 : 0.5,
          largura: 0.25,
          altura: 0.2,
        },
      ]),
  );
  measured[matrix.id] = { x: 0.2, y: 0.3, largura: 0.5, altura: 0.4 };
  measured[fraction.id] = { x: 0.1, y: 0.1, largura: 0.2, altura: 0.2 };
  measured[leaf.id] = { x: 0.29, y: 0.56, largura: 0.06, altura: 0.04 };
  const context = criarContextoRotas(alvos, structure, measured);
  assert.deepEqual(Object.keys(context.geometriasMatrizes[matrix.id].celulas).sort(), ['0:0', '0:1', '1:0', '1:1']);
  const leafBoxes = structure.nos
    .filter((node) => node.tipo === 'simbolo')
    .map((node) => measured[node.id])
    .filter(Boolean);
  assert.ok(
    context.obstaculos.every((item) => leafBoxes.some((box) => JSON.stringify(box) === JSON.stringify(item.caixa))),
  );
  assert.equal(
    context.obstaculos.some(
      (item) =>
        JSON.stringify(item.caixa) === JSON.stringify(measured[matrix.id]) ||
        JSON.stringify(item.caixa) === JSON.stringify(measured[fraction.id]),
    ),
    false,
  );
});

test('célula interna sai pelo gutter entre colunas sem atravessar células vizinhas', () => {
  const source = String.raw`\begin{matrix}a&b\\c&d\end{matrix}`;
  const structure = analisarEstruturaEquacao(source);
  const matrix = structure.matrizes[0];
  const targetNode = structure.nos.find((node) => node.tipo === 'simbolo' && node.latex === 'c');
  const alvos = [
    { id: 'target-cell', seletor: { tipo: 'trecho', inicio: targetNode.inicio, fim: targetNode.fim, latex: 'c' } },
  ];
  const cellBoxes = {
    '0:0': { x: 0.2, y: 0.3, largura: 0.25, altura: 0.2 },
    '0:1': { x: 0.5, y: 0.3, largura: 0.25, altura: 0.2 },
    '1:0': { x: 0.2, y: 0.5, largura: 0.25, altura: 0.2 },
    '1:1': { x: 0.5, y: 0.5, largura: 0.25, altura: 0.2 },
  };
  const measured = Object.fromEntries(
    structure.nos.flatMap((node) => {
      if (node.tipo === 'celula') return [[node.id, cellBoxes[`${node.linha}:${node.coluna}`]]];
      if (node.id === targetNode.id) return [[node.id, { x: 0.29, y: 0.56, largura: 0.06, altura: 0.04 }]];
      return [];
    }),
  );
  measured[matrix.id] = { x: 0.2, y: 0.3, largura: 0.55, altura: 0.4 };
  const context = criarContextoRotas(alvos, structure, measured);
  const formula = { x: 0.18, y: 0.28, largura: 0.58, altura: 0.44 };
  const positions = [notePosition('c1', 'target-cell', 0.78, 0.05)];
  const targetBox = { 'target-cell': { x: 0.29, y: 0.56, largura: 0.06, altura: 0.04 } };
  for (const style of ['margem', 'chamadas', 'chaves']) {
    const routes = rotasAnotacoes(style, positions, targetBox, 1000, 600, formula, context);
    assert.equal(routes.length, 1);
    const points = routes[0].pontos;
    assert.ok(inBounds(points), `${style}: ${JSON.stringify(points)}`);
    assert.ok(
      points.some((point) => Math.abs(point.x - 0.475) < 1e-8),
      `${style} atravessa o gutter entre colunas: ${JSON.stringify(points)}`,
    );
    const neighbor = cellBoxes['1:1'];
    for (let i = 1; i < points.length; i++)
      assert.equal(intersectsOpen(points[i - 1], points[i], neighbor), false, `${style} cruza célula adjacente`);
  }
});

test('rota de margem linear usa o caminho curto sem trilho se não há obstáculo ou escape', () => {
  const positions = [notePosition('linear', 'x', 0.63, 0.08)];
  const boxes = { x: { x: 0.4, y: 0.38, largura: 0.04, altura: 0.04 } };
  const result = rotasAnotacoes('margem', positions, boxes, 1000, 800, { x: 0.25, y: 0.3, largura: 0.5, altura: 0.4 });
  assert.ok(result[0].pontos.length <= 4);
  assert.ok(inBounds(result[0].pontos));
});

test('chamadas evitam outro termo e dispensam o trilho quando o alvo já está na borda externa', () => {
  const formula = { x: 0.3, y: 0.3, largura: 0.4, altura: 0.4 };
  const note = notePosition('nota', 'alvo', 0.05, 0.43);
  const [direta] = rotasAnotacoes(
    'chamadas',
    [note],
    {
      alvo: { x: 0.3, y: 0.4, largura: 0.06, altura: 0.15 },
    },
    1000,
    600,
    formula,
  );
  assert.ok(direta.pontos.length <= 3, `ligação externa ganhou degraus: ${JSON.stringify(direta.pontos)}`);

  const outroTermo = { x: 0.4, y: 0.4, largura: 0.1, altura: 0.2 };
  const [desviada] = rotasAnotacoes(
    'chamadas',
    [note],
    {
      alvo: { x: 0.6, y: 0.4, largura: 0.06, altura: 0.15 },
    },
    1000,
    600,
    formula,
    { obstaculos: [{ id: 'outro-termo', caixa: outroTermo }] },
  );
  assert.ok(inBounds(desviada.pontos));
  for (let i = 1; i < desviada.pontos.length; i++) {
    assert.equal(
      intersectsOpen(desviada.pontos[i - 1], desviada.pontos[i], outroTermo),
      false,
      `ligação atravessou outro termo: ${JSON.stringify(desviada.pontos)}`,
    );
  }
});
