// MEMÓRIA: não remover este import. Use npm test -- scripts/sistema-linear-modelo.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { validateLatex } from 'mathlive/ssr';
import {
  formatarDecimal,
  formatarFracao,
  formatarNumero,
  numeroLatex,
  latexParaDecimal,
} from '../../src/lib/block-studio/equacao/sistemaLinear/formatacao.ts';
import { derivarPassoGauss } from '../../src/lib/block-studio/equacao/sistemaLinear/gauss.ts';
import {
  determinanteLaplace,
  montarCramer,
  trocarColuna,
} from '../../src/lib/block-studio/equacao/sistemaLinear/cramer.ts';
import {
  arredondarAcima,
  classificar,
  cross,
  dot,
  montarGrafico,
  passoDaGrade,
  poligonoDoPlano,
  postoDe,
  retaDeInterseccao,
  equacaoTexto,
  verificacaoTexto,
} from '../../src/lib/block-studio/equacao/sistemaLinear/grafico.ts';
import { svgGrafico2D, svgGrafico3D, VISAO_INICIAL } from '../../src/lib/block-studio/equacao/sistemaLinear/graficoSvg.ts';

// O motor REAL (o mesmo do nuwell-frontend, vendorizado): compilado aqui para o teste usá-lo.
const pasta = await mkdtemp(path.join(os.tmpdir(), 'sistema-linear-'));
await build({
  entryPoints: [path.resolve('vendor/equation-engine/origem/src/lib/math/modules/gaussian/gaussian-core.ts')],
  bundle: true,
  format: 'esm',
  platform: 'node',
  outfile: path.join(pasta, 'gauss.mjs'),
  logLevel: 'silent',
});
const { gaussianElimination } = await import(pathToFileURL(path.join(pasta, 'gauss.mjs')).href);

const PRESETS = {
  troca: [
    [2, 1, -1, 8],
    [-3, -1, 2, -11],
    [-2, 1, 2, -3],
  ],
  simples: [
    [1, 1, 3],
    [1, -1, 1],
  ],
  frac: [
    [3, 2, 1],
    [2, 3, 1],
  ],
  largo: [
    [2, 1, -1, 3, 5],
    [4, -6, 0, 1, -2],
    [-2, 7, 2, -1, 9],
    [1, 3, -2, 4, 7],
  ],
  sem: [
    [1, 1, 2],
    [2, 2, 5],
  ],
  inf: [
    [1, 1, 2],
    [2, 2, 4],
  ],
  tres: [
    [1, 1, 4],
    [1, -1, 0],
    [2, 1, 6],
  ],
  planos2: [
    [1, 1, 1, 6],
    [1, -1, 1, 2],
  ],
};
const perto = (a, b, t = 1e-9) => assert.ok(Math.abs(a - b) < t, `${a} ≉ ${b}`);

// determinante por OUTRO caminho: fórmula de Leibniz (soma sobre permutações)
function leibniz(m) {
  const n = m.length;
  let total = 0;
  const permutas = (a) =>
    a.length <= 1 ? [a] : a.flatMap((x, i) => permutas([...a.slice(0, i), ...a.slice(i + 1)]).map((p) => [x, ...p]));
  for (const p of permutas([...Array(n).keys()])) {
    let inv = 0;
    for (let i = 0; i < n; i += 1) for (let j = i + 1; j < n; j += 1) if (p[i] > p[j]) inv += 1;
    total += (inv % 2 ? -1 : 1) * p.reduce((prod, col, linha) => prod * m[linha][col], 1);
  }
  return total;
}
let semente = 13579;
const aleatorio = () => (semente = (semente * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
const inteiro = () => Math.round(aleatorio() * 12 - 6);

test('formatação: fração, decimal e LaTeX, como no modal do nuwell-frontend', () => {
  assert.equal(formatarFracao(0.5), '1/2');
  assert.equal(formatarFracao(-1.5), '-3/2');
  assert.equal(formatarFracao(3), '3');
  assert.equal(formatarFracao(1e-12), '0');
  assert.equal(formatarDecimal(0.2), '0.200');
  assert.equal(formatarDecimal(2), '2');
  assert.equal(formatarDecimal(1 / 3), '0.333');
  assert.equal(formatarNumero(NaN, 'fracao'), '?');
  assert.equal(formatarNumero(0.25, 'decimal'), '0.250');
  assert.equal(numeroLatex(0.5), '\\frac{1}{2}');
  assert.equal(numeroLatex(-0.5), '-\\frac{1}{2}');
  assert.equal(numeroLatex(4), '4');
  assert.equal(latexParaDecimal('x = \\frac{1}{2} + \\dfrac{3}{4}'), 'x = 0.500 + 0.750');
  assert.equal(latexParaDecimal('\\frac{x}{2}'), '\\frac{x}{2}', 'frações com letra não viram decimal');
});

test('Gauss: o motor real + derivação dos passos (pivô, alvo, zeradas, fator, resolvidas)', () => {
  const g = gaussianElimination(PRESETS.troca);
  g.solution.forEach((x, i) => perto(x, [2, 3, -1][i], 1e-9));
  assert.deepEqual(
    g.steps.map((p) => p.kind),
    [
      'init',
      'swap',
      'eliminate',
      'eliminate',
      'swap',
      'eliminate',
      'backsub_intro',
      'backsub_solve',
      'backsub_solve',
      'backsub_solve',
    ],
  );
  const passos = g.steps.map((_, i) => derivarPassoGauss(g.steps, i));
  assert.deepEqual(
    passos.map((p) => p.fase),
    [
      'inicio',
      'troca',
      'eliminacao',
      'eliminacao',
      'troca',
      'eliminacao',
      'regressiva',
      'regressiva',
      'regressiva',
      'regressiva',
    ],
  );
  assert.deepEqual(
    passos.map((p) => p.rotuloFase),
    [
      'Matriz inicial',
      'Troca de linhas',
      'Eliminação',
      'Eliminação',
      'Troca de linhas',
      'Eliminação',
      ...Array(4).fill('Substituição regressiva'),
    ],
  );
  const troca = passos[1];
  assert.deepEqual(troca.trocaLinhas, [0, 1]);
  assert.equal(troca.selo, 'L1 ↔ L2');
  const elim = passos[2];
  assert.equal(elim.pivoLinha, 0);
  assert.equal(elim.pivoColuna, 0);
  assert.equal(elim.alvoLinha, 1);
  assert.deepEqual([elim.fator.numerador, elim.fator.denominador], [2, -3]);
  perto(elim.fator.valor, -2 / 3);
  assert.equal(elim.selo, 'Pivô 1/3 · L2/3');
  assert.equal(passos[0].fator, null);
  assert.equal(passos[1].fator, null, 'só a eliminação tem fator');
  assert.ok(
    passos[3].zeradas.has('1:0') && passos[3].zeradas.has('2:0'),
    'as células zeradas ficam marcadas nos passos seguintes',
  );
  assert.equal(passos[2].zeradas.has('2:0'), false, 'e ainda não estavam zeradas antes');
  // substituição regressiva: o selo conta a variável do PRÓPRIO passo (no app original ficava 1 adiante)
  assert.deepEqual(
    passos.slice(6).map((p) => p.selo),
    ['Início', 'Variável 1/3', 'Variável 2/3', 'Variável 3/3'],
  );
  assert.deepEqual(
    passos.slice(6).map((p) => p.resolvidas.length),
    [0, 1, 2, 3],
  );
  const ultimo = passos[9];
  ultimo.resolvidas.forEach((r, i) => perto(r.valor, [2, 3, -1][i], 1e-9));
  assert.deepEqual(
    ultimo.resolvidas.map((r) => r.rotulo),
    ['x1', 'x2', 'x3'],
  );
  assert.deepEqual(
    ultimo.resolvidas.map((r) => r.linha),
    [0, 1, 2],
    'cada variável aponta para a LINHA em que foi resolvida',
  );
  for (const nome of ['sem', 'inf']) {
    const r = gaussianElimination(PRESETS[nome]);
    const p = derivarPassoGauss(r.steps, r.steps.length - 1);
    assert.equal(p.fase, 'aviso');
    assert.equal(p.selo, 'Atenção');
    assert.equal(p.rotuloFase, nome === 'sem' ? 'Sem solução' : 'Infinitas soluções');
  }
});

test('Cramer: determinantes = Leibniz e solução = Gauss (1×1 a 5×5), singulares e não quadrados', () => {
  let ok = 0;
  let singulares = 0;
  for (let t = 0; t < 500; t += 1) {
    const n = 1 + (t % 5);
    const aug = Array.from({ length: n }, () => Array.from({ length: n + 1 }, inteiro));
    const a = aug.map((l) => l.slice(0, n));
    const b = aug.map((l) => l[n]);
    const r = montarCramer(aug);
    if (leibniz(a) === 0) {
      singulares += 1;
      assert.equal(r.solucao, null);
      assert.deepEqual(
        r.passos.map((p) => p.tipo),
        ['plano', 'singular'],
      );
      continue;
    }
    const dets = r.passos[1].dets;
    dets.forEach((d, i) => assert.ok(d === leibniz(i === 0 ? a : trocarColuna(a, b, i)), `det ${i}`));
    gaussianElimination(aug).solution.forEach((x, i) => perto(x, r.solucao[i], 1e-6 * Math.max(1, Math.abs(x))));
    assert.deepEqual(
      r.passos.map((p) => p.tipo),
      ['plano', 'determinantes', ...Array(n).fill('divisao')],
      'n + 2 passos',
    );
    ok += 1;
  }
  assert.ok(ok > 400 && singulares > 0, `${ok} sistemas, ${singulares} singulares`);
  const c3 = montarCramer(PRESETS.troca);
  assert.deepEqual(c3.passos[1].dets, [-1, -2, -3, 1]);
  assert.deepEqual(
    c3.passos.slice(2).map((p) => [p.x, p.dets[p.variavel], p.dets[0]]),
    [
      [2, -2, -1],
      [3, -3, -1],
      [-1, 1, -1],
    ],
  );
  assert.match(
    montarCramer([
      [1, 2, 3, 4],
      [5, 6, 7, 8],
    ]).aviso,
    /sistema quadrado/,
  );
  assert.equal(
    determinanteLaplace([
      [2, 1],
      [5, 3],
    ]),
    1,
  );
});

test('Gráfico: polígono do plano no cubo e reta entre dois planos', () => {
  const quad = poligonoDoPlano([1, 0, 0], 0, 2);
  assert.equal(quad.length, 4);
  quad.forEach((p) => perto(p[0], 0));
  const hex = poligonoDoPlano([1, 1, 1], 0, 1);
  assert.equal(hex.length, 6);
  hex.forEach((p) => perto(p[0] + p[1] + p[2], 0));
  const tri = poligonoDoPlano([1, 1, 1], 2, 1);
  assert.equal(tri.length, 3);
  assert.equal(poligonoDoPlano([1, 1, 1], 3, 1).length, 0, 'só toca o vértice');
  assert.equal(poligonoDoPlano([1, 0, 0], 5, 1).length, 0, 'fora do cubo');
  const s = hex.map((_, i) =>
    dot(
      cross(
        hex[(i + 1) % 6].map((v, k) => v - hex[i][k]),
        hex[(i + 2) % 6].map((v, k) => v - hex[(i + 1) % 6][k]),
      ),
      [1, 1, 1],
    ),
  );
  assert.ok(s.every((v) => v > 0) || s.every((v) => v < 0), 'vértices em ordem (convexo)');
  const r1 = retaDeInterseccao([0, 0, 1], 0, [1, 0, 0], 0, 2);
  assert.deepEqual(
    r1.map((p) => p.map((v) => Math.round(v * 1e9) / 1e9)).sort((a, b) => a[1] - b[1]),
    [
      [0, -2, 0],
      [0, 2, 0],
    ],
  );
  assert.equal(retaDeInterseccao([1, 0, 0], 1, [2, 0, 0], 5, 5), null, 'paralelos');
  assert.equal(retaDeInterseccao([1, 0, 0], 9, [0, 1, 0], 0, 5), null, 'fora do cubo');
  let retas = 0;
  for (let t = 0; t < 300; t += 1) {
    const n1 = [inteiro(), inteiro(), inteiro()];
    const n2 = [inteiro(), inteiro(), inteiro()];
    const d1 = inteiro();
    const d2 = inteiro();
    const r = retaDeInterseccao(n1, d1, n2, d2, 6);
    if (!r) continue;
    retas += 1;
    r.forEach((p) => {
      perto(dot(n1, p), d1, 1e-7);
      perto(dot(n2, p), d2, 1e-7);
      p.forEach((v) => assert.ok(Math.abs(v) <= 6 + 1e-7));
    });
  }
  assert.ok(retas > 200);
});

test('Gráfico: classificação (única / nenhuma / infinita) = a do Gauss', () => {
  for (let t = 0; t < 400; t += 1) {
    const nv = 2 + (t % 2);
    const m = 1 + (t % 4);
    const aug = Array.from({ length: m }, () => Array.from({ length: nv + 1 }, inteiro));
    const g = gaussianElimination(aug);
    const esperado = g.steps.at(-1).kind === 'inconsistent' ? 'nenhuma' : g.hasUniqueSolution ? 'unica' : 'infinita';
    const info = classificar(aug, g.solution);
    assert.equal(info.classe, esperado, JSON.stringify(aug));
    if (info.classe === 'unica') info.ponto.forEach((v, i) => perto(v, g.solution[i], 1e-6));
  }
  assert.equal(
    postoDe([
      [1, 2],
      [2, 4],
    ]),
    1,
  );
  perto(arredondarAcima(5.2), 6);
  perto(passoDaGrade(3), 2);
});

test('Gráfico: passos, textos, avisos e concordância', () => {
  const sol = (a) => gaussianElimination(a).solution;
  const g2 = montarGrafico(PRESETS.simples, sol(PRESETS.simples));
  assert.deepEqual(
    g2.passos.map((p) => p.tipo),
    ['eixos', 'equacao', 'equacao', 'intersecao'],
  );
  assert.deepEqual(g2.info.ponto, [2, 1]);
  assert.ok(g2.passos.at(-1).texto.includes('todas as retas se cruzam'));
  const g3 = montarGrafico(PRESETS.troca, sol(PRESETS.troca));
  assert.deepEqual(
    g3.passos.map((p) => p.tipo),
    ['eixos', 'equacao', 'equacao', 'reta12', 'equacao', 'intersecao'],
    'a reta dos 2 primeiros planos aparece logo depois do 2º',
  );
  assert.deepEqual(
    g3.passos.map((p) => p.k),
    [0, 1, 2, 2, 3, 3],
  );
  assert.ok(g3.passos.at(-1).texto.includes('todos os planos se cruzam'));
  assert.match(montarGrafico(largo(), null).aviso, /2 ou 3 incógnitas/);
  assert.ok(montarGrafico(PRESETS.sem, null).passos.at(-1).texto.includes('são paralelas'), 'retas: feminino');
  assert.ok(
    montarGrafico(
      [
        [1, 1, 1, 1],
        [2, 2, 2, 5],
      ],
      null,
    )
      .passos.at(-1)
      .texto.includes('são paralelos'),
    'planos: masculino',
  );
  assert.ok(montarGrafico(PRESETS.inf, null).passos.at(-1).texto.includes('coincidem'));
  assert.ok(montarGrafico(PRESETS.planos2, null).passos.at(-1).texto.includes('cortam numa reta'));
  assert.equal(equacaoTexto([2, 1, -1, 8]), '2x + y - z = 8');
  assert.equal(equacaoTexto([-1, 0, 3]), '-x = 3');
  assert.equal(equacaoTexto([0, 0, 2]), '0 = 2');
  assert.equal(verificacaoTexto([1, -1, 1], [2, 1], formatarFracao), '1·2 + (-1)·1 = 1');
  function largo() {
    return PRESETS.largo;
  }
});

test('SVG do gráfico: o que cada passo desenha, e o ponto cai SOBRE as retas', () => {
  const op = { formato: 'fracao', rotulos: true, visao: { ...VISAO_INICIAL } };
  const conta = (svg, classe) => (svg.match(new RegExp(`class="${classe}[ "]`, 'g')) ?? []).length;
  const g2 = montarGrafico(PRESETS.simples, gaussianElimination(PRESETS.simples).solution);
  assert.deepEqual(
    g2.passos.map((p) => conta(svgGrafico2D(g2, p, 480, op), 'slg-reta')),
    [0, 1, 2, 2],
  );
  const fim = svgGrafico2D(g2, g2.passos.at(-1), 480, op);
  assert.equal(conta(fim, 'slg-ponto'), 1);
  assert.ok(fim.includes('(2, 1)'));
  // distância do ponto às duas retas, em px
  const ponto = fim.match(/class="slg-ponto" cx="([\d.]+)" cy="([\d.]+)"/);
  const [cx, cy] = [+ponto[1], +ponto[2]];
  for (const l of fim.matchAll(
    /class="slg-reta[^"]*" data-eq="\d" style="[^"]*" stroke-width="[\d.]+" x1="([-\d.]+)" y1="([-\d.]+)" x2="([-\d.]+)" y2="([-\d.]+)"/g,
  )) {
    const [x1, y1, x2, y2] = l.slice(1).map(Number);
    assert.ok(
      Math.abs((y2 - y1) * cx - (x2 - x1) * cy + x2 * y1 - y2 * x1) / Math.hypot(x2 - x1, y2 - y1) < 0.6,
      'o ponto fica sobre a reta',
    );
  }
  const g3 = montarGrafico(PRESETS.troca, gaussianElimination(PRESETS.troca).solution);
  assert.deepEqual(
    g3.passos.map((p, i) => conta(svgGrafico3D(g3, p, i, 480, op), 'slg-plano')),
    [0, 1, 2, 2, 3, 3],
  );
  assert.deepEqual(
    g3.passos.map((p, i) => conta(svgGrafico3D(g3, p, i, 480, op), 'slg-reta-int')),
    [0, 0, 0, 1, 1, 1],
    'a reta aparece no passo 4 e fica',
  );
  const f3 = svgGrafico3D(g3, g3.passos.at(-1), 5, 480, op);
  assert.equal(conta(f3, 'slg-caminho'), 1);
  assert.ok(
    f3.includes('x = 2') && f3.includes('y = 3') && f3.includes('z = -1') && f3.includes('Solução: (2, 3, -1)'),
  );
  assert.equal(
    conta(svgGrafico3D(g3, g3.passos.at(-1), 5, 480, { ...op, rotulos: false }), 'slg-tick'),
    0,
    'sem rótulos: sem números nos eixos',
  );
  const girado = svgGrafico3D(g3, g3.passos[2], 2, 480, { ...op, visao: { az: 80, el: 40 } });
  assert.notEqual(girado, svgGrafico3D(g3, g3.passos[2], 2, 480, op), 'girar muda o desenho');
});

test('LaTeX de TODOS os passos é aceito pelo MathLive (o que o LatexMath renderiza)', () => {
  const aleatorios = [];
  for (let t = 0; t < 60; t += 1) {
    const n = 2 + (t % 3);
    aleatorios.push(Array.from({ length: n }, () => Array.from({ length: n + 1 }, inteiro)));
  }
  let latexes = 0;
  for (const aug of [...Object.values(PRESETS), ...aleatorios]) {
    const g = gaussianElimination(aug);
    const todos = [
      ...g.steps.map((s) => s.latexDescription),
      ...montarCramer(aug).passos.map((p) => p.latex),
      ...montarGrafico(aug, g.solution).passos.map((p) => p.latex),
    ].filter(Boolean);
    for (const l of todos) {
      assert.deepEqual(validateLatex(latexParaDecimal(l)), [], `LaTeX inválido: ${l}`);
      assert.deepEqual(validateLatex(l), [], l);
      latexes += 1;
    }
  }
  assert.ok(latexes > 500, `${latexes} fórmulas validadas`);
});
