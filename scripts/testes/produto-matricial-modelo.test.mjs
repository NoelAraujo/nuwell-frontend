// MEMÓRIA: não remover este import. Use npm test -- scripts/produto-matricial-modelo.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateLatex } from 'mathlive/ssr';
import { multiplyMatrices } from '../../vendor/equation-engine/origem/src/lib/math/modules/matrix-product/matrix-product-engine.ts';
import {
  produtoDoMotor,
  passosDoModo,
  indiceAoTrocarModo,
  celulasConcluidas,
  focoDoPasso,
  destaqueEmA,
  destaqueEmB,
  estadoEmC,
  valorDaCelulaAtiva,
  formatarValor,
  legendaDoPasso,
  misturarHex,
  latexDoPasso,
} from '../../src/lib/block-studio/equacao/produtoMatricial/modelo.ts';

const cores = { linha: '#16a34a', coluna: '#dc2626', resultado: '#2563eb', apagado: '#9ca3af', caixa: '#dbe7fb' };
const produto = (a, b) => produtoDoMotor(multiplyMatrices(a, b));
const p22 = produto(
  [
    [1, 2],
    [3, 4],
  ],
  [
    [5, 6],
    [7, 8],
  ],
);

test('traduz o resultado do motor sem inventar nem perder passos', () => {
  assert.deepEqual(p22.resultado, [
    [19, 22],
    [43, 50],
  ]);
  assert.equal(p22.passos.length, 12); // 4 células × (2 termos + 1 final)
  assert.equal(p22.passos.filter((p) => p.tipo === 'final').length, 4);
});

test('modo célula caminha só pelos finais (como no Nuwell); modo termo, por todos', () => {
  assert.equal(passosDoModo(p22.passos, 'celula').length, 4);
  assert.equal(passosDoModo(p22.passos, 'termo').length, 12);
  assert.ok(passosDoModo(p22.passos, 'celula').every((p) => p.tipo === 'final'));
});

test('trocar de modo fica na mesma célula, em qualquer direção', () => {
  const termo = passosDoModo(p22.passos, 'termo');
  const celula = passosDoModo(p22.passos, 'celula');
  const emTermo = termo.findIndex((p) => p.linha === 1 && p.coluna === 0 && p.tipo === 'termo'); // 1º termo da célula [2,1]
  const aoCelula = indiceAoTrocarModo(termo, emTermo, celula, 'celula');
  assert.deepEqual([celula[aoCelula].linha, celula[aoCelula].coluna], [1, 0]);
  const deVolta = indiceAoTrocarModo(celula, aoCelula, termo, 'termo');
  assert.equal(termo[deVolta].tipo, 'final'); // de célula para termo cai no final dela
  assert.deepEqual([termo[deVolta].linha, termo[deVolta].coluna], [1, 0]);
  assert.equal(indiceAoTrocarModo(termo, 99, celula, 'celula'), 0); // índice fora: começo, sem lançar
});

test('células concluídas contam só os passos finais até o atual', () => {
  const termo = passosDoModo(p22.passos, 'termo');
  assert.equal(celulasConcluidas(termo, 0).size, 0);
  assert.deepEqual([...celulasConcluidas(termo, 2)], ['0-0']);
  assert.equal(celulasConcluidas(termo, termo.length - 1).size, 4);
});

test('foco: um termo só enquanto a soma anda; todos quando a célula conclui', () => {
  const [t1, t2, fim] = p22.passos;
  assert.deepEqual(focoDoPasso(t1), { linha: 0, coluna: 0, k: 0 });
  assert.deepEqual(focoDoPasso(t2), { linha: 0, coluna: 0, k: 1 });
  assert.deepEqual(focoDoPasso(fim), { linha: 0, coluna: 0, k: null });
});

test('só o par em análise é forte; o resto da linha/coluna vira contexto', () => {
  const foco = { linha: 0, coluna: 1, k: 1 };
  assert.equal(destaqueEmA(0, 1, foco), 'forte');
  assert.equal(destaqueEmA(0, 0, foco), 'contexto');
  assert.equal(destaqueEmA(1, 1, foco), null);
  assert.equal(destaqueEmB(1, 1, foco), 'forte');
  assert.equal(destaqueEmB(0, 1, foco), 'contexto');
  assert.equal(destaqueEmB(1, 0, foco), null);
  const todos = { linha: 0, coluna: 1, k: null };
  assert.equal(destaqueEmA(0, 0, todos), 'forte');
  assert.equal(destaqueEmB(0, 1, todos), 'forte');
});

test('estado em C: parcial durante a soma, ativa ao concluir, pendente antes', () => {
  const termo = passosDoModo(p22.passos, 'termo');
  const feitas = celulasConcluidas(termo, 3); // 1º termo da célula [0,1]
  assert.equal(estadoEmC(0, 1, termo[3], feitas), 'parcial');
  assert.equal(estadoEmC(0, 0, termo[3], feitas), 'concluida');
  assert.equal(estadoEmC(1, 1, termo[3], feitas), 'pendente');
  assert.equal(estadoEmC(0, 0, termo[2], celulasConcluidas(termo, 2)), 'ativa');
  assert.equal(valorDaCelulaAtiva(termo[0]), 5); // parcial: 1·5
  assert.equal(valorDaCelulaAtiva(termo[2]), 19);
});

test('legenda só enquanto a soma anda', () => {
  assert.equal(legendaDoPasso(p22.passos[1], 2), 'Termo 2 de 2 · soma parcial 19');
  assert.equal(legendaDoPasso(p22.passos[2], 2), '');
});

test('formatarValor: inteiros, decimais curtos e ruído de ponto flutuante', () => {
  assert.equal(formatarValor(3), '3');
  assert.equal(formatarValor(-2), '-2');
  assert.equal(formatarValor(0.1 + 0.2), '0.3');
  assert.equal(formatarValor(1e-12), '0');
  assert.equal(formatarValor(1 / 3), '0.3333');
});

test('misturarHex mistura e devolve a entrada quando não é #rrggbb', () => {
  assert.equal(misturarHex('#000000', '#ffffff', 0.5), '#808080');
  assert.equal(misturarHex('#ff0000', '#ffffff', 1), '#ff0000');
  assert.equal(misturarHex('rgb(0,0,0)', '#ffffff', 0.5), 'rgb(0,0,0)');
});

test('LaTeX da célula concluída: todos os termos coloridos, sem caixa nem apagado', () => {
  const latex = latexDoPasso(p22.passos[2], cores);
  assert.deepEqual(validateLatex(latex), []);
  assert.ok(!latex.includes('\\colorbox'));
  assert.ok(!latex.includes(cores.apagado));
  assert.ok(latex.includes(`\\textcolor{${cores.linha}}{1}\\cdot\\textcolor{${cores.coluna}}{5}`));
  assert.ok(latex.includes(`\\textcolor{${cores.resultado}}{19}`));
  assert.ok(latex.includes('C_{11}') && latex.includes('a_{12}\\cdot b_{21}'));
});

test('LaTeX durante a soma: termo atual em caixa, anteriores apagados', () => {
  const p3 = produto([[1, 2, 3]], [[4], [5], [6]]);
  const segundo = p3.passos[1]; // termo k=1
  const latex = latexDoPasso(segundo, cores);
  assert.deepEqual(validateLatex(latex), []);
  assert.equal(latex.match(/\\colorbox/g).length, 3); // uma caixa por linha de termos (símbolos, números, produtos)
  assert.ok(latex.includes(`\\textcolor{${cores.apagado}}{a_{11}\\cdot b_{11}}`)); // k=0 já somado
  assert.ok(!latex.includes('a_{13}')); // k=2 ainda não entrou
  assert.ok(latex.includes(`\\textcolor{${cores.resultado}}{14}`)); // 1·4 + 2·5 = 14 (soma parcial)
});

test('produto de vetores e matrizes retangulares: dimensões e ordem dos passos', () => {
  const p = produto([[1, 2, 3]], [[4], [5], [6]]);
  assert.deepEqual(p.resultado, [[32]]);
  assert.equal(p.passos.length, 4);
  const q = produto(
    [
      [1, 2, 0, -1],
      [3, 1, 4, 2],
    ],
    [
      [2, 0, 1, 3, -1],
      [1, 5, 2, 0, 4],
      [0, -2, 3, 1, 1],
      [4, 1, 0, 2, 2],
    ],
  );
  assert.equal(q.resultado.length, 2);
  assert.equal(q.resultado[0].length, 5);
  assert.equal(passosDoModo(q.passos, 'celula').length, 10);
  assert.equal(passosDoModo(q.passos, 'termo').length, 50);
});

test('hexOuPadrao aceita só #rrggbb', async () => {
  const { hexOuPadrao } = await import('../../src/lib/block-studio/equacao/produtoMatricial/modelo.ts');
  assert.equal(hexOuPadrao(' #648c78 ', '#000000'), '#648c78');
  assert.equal(hexOuPadrao('color-mix(in srgb, red, blue)', '#000000'), '#000000');
  assert.equal(hexOuPadrao('', '#123456'), '#123456');
});

test('matrizesDoProduto lê os nomes aceitos pelo motor e recusa o que não é numérico', async () => {
  const { matrizesDoProduto } = await import('../../src/lib/block-studio/equacao/produtoMatricial/modelo.ts');
  assert.deepEqual(matrizesDoProduto({ leftMatrix: [[1, 2]], rightMatrix: [[3], [4]] }), {
    esquerda: [[1, 2]],
    direita: [[3], [4]],
  });
  assert.deepEqual(matrizesDoProduto({ matrixA: [[1]], matrixB: [[2]] }), { esquerda: [[1]], direita: [[2]] });
  assert.equal(matrizesDoProduto({ leftMatrix: [[1, 'x']], rightMatrix: [[1]] }), null); // simbólica
  assert.equal(matrizesDoProduto({ leftMatrix: [[1]] }), null);
  assert.equal(matrizesDoProduto({ leftMatrix: [], rightMatrix: [[1]] }), null);
});
