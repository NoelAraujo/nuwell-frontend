// MEMÓRIA: não remover este import. Use npm test -- scripts/layout-livre.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';

import { PRESETS, gradeDoLayout, comporAutomatico } from '../../src/lib/deck/presets.ts';
import { validarGrade, gradeDeTexto, ordemDeLeitura } from '../../src/lib/deck/grade.ts';
import {
  alinharSelecaoParcial,
  aplicarResizePosicao,
  compilarPosicoesParaGrade,
  detectarPrefixoBloco,
  dividirPosicao,
  dividirTextoInteligente,
  hitTestLaco,
} from '../../src/lib/deck/layoutLivre.ts';
import { ranquearLayoutsPorEntropia } from '../../src/lib/deck/entropia/ranquearLayouts.ts';

test('hitTestLaco seleciona itens que intersectam o laço (inclusive arrasto invertido)', () => {
  const itens = [
    { id: 'a', pos: [5, 5, 20, 20] },
    { id: 'b', pos: [35, 10, 25, 25] },
    { id: 'c', pos: [75, 70, 20, 20] },
  ];

  assert.deepEqual(hitTestLaco({ x: 0, y: 0, w: 40, h: 30 }, itens), ['a', 'b']);
  // Arrasto invertido (da direita/baixo para esquerda/cima)
  assert.deepEqual(hitTestLaco({ x: 80, y: 80, w: -50, h: -60 }, itens), ['b', 'c']);
  // Sem interseção
  assert.deepEqual(hitTestLaco({ x: 62, y: 0, w: 10, h: 10 }, itens), []);
});

test('aplicarResizePosicao funciona nas 8 direções e respeita limites e bordas', () => {
  const orig = [20, 20, 40, 30];

  assert.deepEqual(aplicarResizePosicao(orig, 'n', 0, -10), [20, 10, 40, 40]);
  assert.deepEqual(aplicarResizePosicao(orig, 's', 0, 15), [20, 20, 40, 45]);
  assert.deepEqual(aplicarResizePosicao(orig, 'e', 10, 0), [20, 20, 50, 30]);
  assert.deepEqual(aplicarResizePosicao(orig, 'w', -10, 0), [10, 20, 50, 30]);
  assert.deepEqual(aplicarResizePosicao(orig, 'nw', -5, -5), [15, 15, 45, 35]);
  assert.deepEqual(aplicarResizePosicao(orig, 'ne', 10, -5), [20, 15, 50, 35]);
  assert.deepEqual(aplicarResizePosicao(orig, 'sw', -5, 10), [15, 20, 45, 40]);
  assert.deepEqual(aplicarResizePosicao(orig, 'se', 10, 10), [20, 20, 50, 40]);

  // Clamp de minW / minH / maxH e bordas 0..100
  const minW = aplicarResizePosicao(orig, 'e', -90, 0, { minW: 15 });
  assert.equal(minW[2], 15);
  assert.equal(minW[0], 20);

  const minH = aplicarResizePosicao(orig, 'n', 0, 90, { minH: 10 });
  assert.equal(minH[3], 10);
  assert.equal(minH[1], 40);

  const maxH = aplicarResizePosicao(orig, 's', 0, 90, { maxH: 50 });
  assert.equal(maxH[3], 50);

  const bordaEsq = aplicarResizePosicao(orig, 'w', -100, 0);
  assert.equal(bordaEsq[0], 0);
  assert.equal(bordaEsq[2], 60);

  const bordaDir = aplicarResizePosicao(orig, 'e', 100, 0);
  assert.equal(bordaDir[0] + bordaDir[2], 100);
});

test('dividirPosicao e dividirTextoInteligente respeitam mínimos, clamp e quebras de linha', () => {
  // Recusa quando pequeno demais
  assert.equal(dividirPosicao([10, 10, 23, 50], 'vertical'), null);
  assert.equal(dividirPosicao([10, 10, 50, 15], 'horizontal'), null);

  // Divisão vertical com clamp em 0.22..0.78
  const vertMin = dividirPosicao([10, 10, 80, 40], 'vertical', 0.05);
  assert.ok(vertMin);
  assert.ok(vertMin.primeira[0] + vertMin.primeira[2] < vertMin.segunda[0]);
  assert.equal(Math.round(vertMin.segunda[0] + vertMin.segunda[2]), 90);
  assert.ok(vertMin.primeira[2] / (vertMin.primeira[2] + vertMin.segunda[2]) >= 0.21);

  const vertMax = dividirPosicao([10, 10, 80, 40], 'vertical', 0.95);
  assert.ok(vertMax);
  assert.ok(vertMax.primeira[2] / (vertMax.primeira[2] + vertMax.segunda[2]) <= 0.79);

  // Divisão horizontal
  const horiz = dividirPosicao([5, 10, 90, 60], 'horizontal', 0.5);
  assert.ok(horiz);
  assert.equal(horiz.primeira[0], 5);
  assert.equal(horiz.segunda[0], 5);
  assert.ok(horiz.primeira[1] + horiz.primeira[3] < horiz.segunda[1]);
  assert.equal(Math.round(horiz.segunda[1] + horiz.segunda[3]), 70);

  // dividirTextoInteligente
  assert.deepEqual(dividirTextoInteligente('Linha única sem quebra'), {
    primeiro: 'Linha única sem quebra',
    segundo: '',
  });
  assert.deepEqual(dividirTextoInteligente('L1\nL2\nL3'), {
    primeiro: 'L1\nL2',
    segundo: 'L3',
  });
  assert.deepEqual(dividirTextoInteligente('A\nB\nC\nD'), {
    primeiro: 'A\nB',
    segundo: 'C\nD',
  });
});

test('compilarPosicoesParaGrade gera sempre Grade válida, ignora pinned e preserva proporção', () => {
  // Apenas pinned ou vazio
  const vazia = compilarPosicoesParaGrade([{ id: 'fixo', type: 'texto', pos: [0, 0, 100, 20], pinned: true }]);
  assert.deepEqual(validarGrade(vazia), []);

  // Título + 2 blocos lado a lado assimétricos + 1 bloco pinned ignorado
  const grade = compilarPosicoesParaGrade([
    { id: 't1', type: 'titulo', pos: [4, 4, 92, 12] },
    { id: 'esq', type: 'texto', pos: [4, 22, 30, 60] },
    { id: 'dir', type: 'figura', pos: [38, 24, 58, 58] },
    { id: 'logo', type: 'figura', pos: [88, 2, 10, 8], pinned: true },
  ]);
  assert.deepEqual(validarGrade(grade), []);
  assert.equal(grade.colunas.length, 2);
  assert.deepEqual(grade.areas[0], ['t1', 't1']);
  assert.deepEqual(grade.areas[1], ['esq', 'dir']);
  assert.ok(!grade.areas.flat().includes('logo'));

  // Proporção esquerda limitada a 0.36..0.64
  const fracaoEsq = grade.colunas[0] / (grade.colunas[0] + grade.colunas[1]);
  assert.ok(fracaoEsq >= 0.359 && fracaoEsq <= 0.641, `fracaoEsq fora do esperado: ${fracaoEsq}`);

  // Bloco largo no topo (não-título) vira faixa superior + 3 blocos agrupados
  const gradeLargo = compilarPosicoesParaGrade([
    { id: 'banner', type: 'caixa', pos: [5, 5, 88, 12] },
    { id: 'b1', type: 'texto', pos: [5, 25, 28, 30] },
    { id: 'b2', type: 'lista', pos: [36, 26, 28, 30] },
    { id: 'b3', type: 'citacao', pos: [68, 27, 26, 30] },
  ]);
  assert.deepEqual(validarGrade(gradeLargo), []);
  assert.deepEqual(gradeLargo.areas[0], ['banner', 'banner', 'banner']);
  assert.ok(gradeLargo.areas.flat().includes('b1'));
  assert.ok(gradeLargo.areas.flat().includes('b2'));
  assert.ok(gradeLargo.areas.flat().includes('b3'));
});

test('alinharSelecaoParcial alinha apenas selecionados não-pinned', () => {
  const itens = [
    { id: 'a', pos: [10, 20, 25, 30] },
    { id: 'b', pos: [50, 28, 20, 22] },
    { id: 'c', pos: [80, 15, 15, 20], pinned: true },
    { id: 'd', pos: [10, 70, 80, 20] },
  ];

  const alinhados = alinharSelecaoParcial(itens, new Set(['a', 'b', 'c']));
  assert.equal(alinhados.size, 2);
  assert.ok(alinhados.has('a'));
  assert.ok(alinhados.has('b'));
  assert.ok(!alinhados.has('c'));
  assert.ok(!alinhados.has('d'));

  const posA = alinhados.get('a');
  const posB = alinhados.get('b');
  assert.equal(posA[1], posB[1]); // mesmo topo Y
  assert.equal(posA[3], posB[3]); // mesma altura
  assert.ok(posA[0] + posA[2] <= posB[0]); // sem sobreposição

  // Seleção unitária retorna mapa vazio
  assert.equal(alinharSelecaoParcial(itens, new Set(['a'])).size, 0);
});

test('detectarPrefixoBloco reconhece todos os 6 prefixos e ignora texto comum', () => {
  assert.deepEqual(detectarPrefixoBloco('# Meu título'), { type: 'titulo', textoLimpo: 'Meu título' });
  assert.deepEqual(detectarPrefixoBloco('- Primeiro item'), { type: 'lista', textoLimpo: 'Primeiro item' });
  assert.deepEqual(detectarPrefixoBloco('> Frase marcante'), { type: 'citacao', textoLimpo: 'Frase marcante' });
  assert.deepEqual(detectarPrefixoBloco('$$ E = mc^2'), { type: 'equacao', textoLimpo: 'E = mc^2' });
  assert.deepEqual(detectarPrefixoBloco('```ts\nconst x = 1;'), { type: 'codigo', textoLimpo: 'ts\nconst x = 1;' });
  assert.deepEqual(detectarPrefixoBloco('! Atenção aqui'), { type: 'caixa', textoLimpo: 'Atenção aqui' });
  assert.equal(detectarPrefixoBloco('Texto comum sem prefixo'), null);
});

test('ranquearLayoutsPorEntropia retorna top4 ordenado por score sem mutar o slide', () => {
  const slide = {
    id: 1,
    layout: 'bento',
    square: false,
    category: 'AULA',
    number: '01',
    footer: '',
    blocks: [
      { id: 't1', type: 'titulo', data: { titulo: 'Introdução à Entropia', subtitulo: 'Conceitos base' } },
      {
        id: 'txt1',
        type: 'texto',
        data: { texto: 'Um slide claro mantém foco visual e leitura rápida em projeção.' },
      },
      {
        id: 'lst1',
        type: 'lista',
        data: { titulo: 'Pontos', itens: ['Menos ruído', 'Hierarquia clara', 'Respiro na grade'] },
      },
    ],
    grid: gradeDeTexto([1, 1], [0.3, 0.7], ['t1 t1', 'txt1 lst1']),
  };

  const snapshot = JSON.stringify(slide);
  const { top4, extras } = ranquearLayoutsPorEntropia(slide, { idioma: 'pt-BR', escalaConteudo: 1 });

  assert.equal(top4.length, 4);
  assert.ok(extras.length > 0);
  assert.equal(JSON.stringify(slide), snapshot, 'slide original não pode ser mutado');

  // Ordenação crescente por score em toda a lista combinada
  const todos = [...top4, ...extras];
  for (let i = 1; i < todos.length; i++) {
    assert.ok(todos[i - 1].score <= todos[i].score, `score fora de ordem no índice ${i}`);
  }

  for (const item of top4) {
    assert.equal(item.recomendado, item.nivel === 'simples' || item.nivel === 'ok');
    assert.ok(item.nome.length > 0);
  }
  for (const item of extras) {
    assert.equal(item.recomendado, false);
  }
});

test('Bhaskara em duas colagens mantém a leitura ao trocar de layout', () => {
  const blocks = [
    { id: 'titulo', type: 'titulo', data: { titulo: 'Equação do segundo grau', subtitulo: '' } },
    ...['forma', 'discriminante', 'bhaskara'].flatMap((id) => [
      { id, type: 'texto', data: { texto: id + ':' } },
      { id: id + '-eq', type: 'equacao', data: { latex: 'x=1', legenda: '' } },
    ]),
  ];
  const ordem = blocks.map((b) => b.id);
  const linhas = [['titulo','titulo'], ['forma','forma-eq'], ['discriminante','discriminante-eq'], ['bhaskara','bhaskara-eq']];
  assert.deepEqual(comporAutomatico(blocks).areas, linhas);
  for (const vagas of [false, true]) {
    assert.deepEqual(gradeDoLayout('columns', blocks, ordem, vagas).areas, linhas);
    for (const key of Object.keys(PRESETS)) {
      const grid = gradeDoLayout(key, blocks, ordem, vagas);
      assert.deepEqual(validarGrade(grid), [], key);
      assert.deepEqual(ordemDeLeitura(grid), ordem, key);
    }
  }
  const slide = { id: 1, layout: 'coluna', blocks, grid: gradeDoLayout('coluna', blocks, ordem),
    square: false, category: '', number: '01', footer: '' };
  const { top4 } = ranquearLayoutsPorEntropia(slide);
  for (const key of ['columns', 'stack', 'coluna']) assert.ok(top4.some((item) => item.key === key), key);
});

test('três blocos desenhados lado a lado viram três colunas e puxam as sugestões', () => {
  const lista = (id, pos) => ({ id, type: 'lista', pos, data: { titulo: 'Uma lista', itens: ['Primeiro item', 'Segundo item'] } });
  const blocks = [lista('a', [8, 36, 24, 22]), lista('b', [41, 11, 18, 32]), lista('c', [76, 27, 18, 31])];
  const grade = compilarPosicoesParaGrade(blocks);
  assert.deepEqual(validarGrade(grade), []);
  assert.deepEqual(grade.areas, [['a', 'b', 'c']]);
  const slide = { id: 1, layout: 'coluna', blocks, grid: gradeDoLayout('coluna', blocks, ['a', 'b', 'c']),
    square: false, category: '', number: '01', footer: '' };
  const { top4 } = ranquearLayoutsPorEntropia(slide);
  assert.deepEqual(gradeDoLayout(top4[0].key, blocks, ['a', 'b', 'c']).areas, [['a', 'b', 'c']]);
});
