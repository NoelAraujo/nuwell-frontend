// MEMÓRIA: não remover este import. Use npm test -- scripts/equacaoMotor.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import test from 'node:test';
import { build } from 'esbuild';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const vendor = path.join(root, 'vendor/equation-engine');
const temp = await mkdtemp(path.join(os.tmpdir(), 'nuwell-equacao-engine-'));
const runtime = path.join(vendor, 'origem/src/lib/math/math-engine/runtime');
const mathInstance = path.join(vendor, 'origem/src/lib/math/mathInstance');
const aliasPlugin = {
  name: 'equation-engine-local-math-runtime',
  setup(context) {
    context.onResolve({ filter: /(?:runtime|mathInstance)(?:\.ts|\.js)?$/ }, (args) => {
      const resolved = path.resolve(args.resolveDir, args.path).replace(/\.(?:ts|js)$/, '');
      if (resolved === runtime) return { path: path.join(vendor, 'engineRuntime.js') };
      if (resolved === mathInstance) return { path: path.join(vendor, 'engineMath.js') };
      return null;
    });
  },
};

try {
  await build({
    entryPoints: [path.join(vendor, 'entry.js')],
    outfile: path.join(temp, 'engine.bundle.js'),
    bundle: true,
    format: 'esm',
    platform: 'node',
    target: ['node22'],
    nodePaths: [path.join(root, 'node_modules')],
    plugins: [aliasPlugin],
    loader: { '.css': 'empty' },
  });
  await build({
    entryPoints: [path.join(root, 'src/lib/block-studio/equacao/graficos/index.ts')],
    outfile: path.join(temp, 'adapter.mjs'),
    bundle: true,
    format: 'esm',
    platform: 'node',
    target: ['node22'],
    nodePaths: [path.join(root, 'node_modules')],
  });
  await build({
    entryPoints: [path.join(vendor, 'actions.js')],
    outfile: path.join(temp, 'actions.mjs'),
    bundle: true,
    format: 'esm',
    platform: 'node',
    target: ['node22'],
    nodePaths: [path.join(root, 'node_modules')],
    plugins: [aliasPlugin],
  });
} catch (error) {
  await rm(temp, { recursive: true, force: true });
  throw error;
}

const engine = await import(pathToFileURL(path.join(temp, 'engine.bundle.js')));
const adapter = await import(pathToFileURL(path.join(temp, 'adapter.mjs')));
const { executarAcao } = await import(pathToFileURL(path.join(temp, 'actions.mjs')));
const fixture = {
  explicit_2d: 'y=x^2',
  polar: 'r=1+\\cos(\\theta)',
  surface_3d: 'z=x^2+y^2',
  surface_3d_pm: 'z=\\pm\\sqrt{x^2+y^2}',
  parametric_2d: 'x=\\cos(t), y=\\sin(t)',
  parametric_3d: 'x=\\cos(t), y=\\sin(t), z=t',
  parametric_surface_3d: 'r(u,v)=(u,v,u^2+v^2)',
  linear_constraint: 'x+y\\leq 4',
  vector_field_2d: 'F(x,y)=(-y,x)',
  vector_field_3d: 'F(x,y,z)=(y,-x,z)',
  ode_1st: "y'=y",
  ode_2nd: "y''+y=0",
  pde_heat: 'u_t=u_{xx}',
  definite_integral: '\\int_0^1 x^2\\,dx',
  indefinite_integral: '\\int x^2\\,dx',
  limit: '\\lim_{x\\to0} \\frac{\\sin x}{x}',
  determinant: '\\begin{vmatrix}1&2\\\\3&4\\end{vmatrix}',
  matrix_product: '\\begin{bmatrix}1&2\\end{bmatrix}\\cdot\\begin{bmatrix}3\\\\4\\end{bmatrix}',
  matrix_heatmap: '\\begin{bmatrix}1&2\\\\3&4\\end{bmatrix}',
  simplex: '\\max Z = 3x + 2y\\\\x + y \\leq 4\\\\x \\leq 2\\\\y \\leq 3\\\\x,y \\geq 0',
  summation: '\\sum_{k=1}^{4} k^2',
  root_finding: 'x^2-2=0',
  gaussian: '\\begin{cases}x+y=2\\\\x-y=0\\end{cases}',
};

test.after(async () => rm(temp, { recursive: true, force: true }));

test('provenance local contém hashes iguais aos fontes importados', async () => {
  const provenance = JSON.parse(await readFile(path.join(vendor, 'provenance.json'), 'utf8'));
  assert.equal(provenance.source, 'nuwell-frontend');
  assert.ok(provenance.files.length > 0);
  for (const file of provenance.files) {
    const contents = await readFile(path.join(vendor, 'origem', file.path));
    assert.equal(createHash('sha256').update(contents).digest('hex'), file.sha256, `hash diverge: ${file.path}`);
  }
});

test('classificador e adapter preservam as famílias registradas do motor', async () => {
  const expected = Object.keys(fixture);
  for (const [id, latex] of Object.entries(fixture)) {
    const detections = engine.classifyLatex(latex);
    assert.ok(
      detections.some((detection) => detection.type.id === id),
      `${id}: detecção ausente em ${latex}`,
    );
    assert.ok(
      detections.every((detection) => Number.isFinite(detection.confidence)),
      `${id}: confidence inválida`,
    );
  }
  const surfaceIds = engine.classifyLatex(fixture.surface_3d).map((detection) => detection.type.id);
  assert.ok(surfaceIds.includes('contour_map'), 'surface_3d também deve oferecer contour_map');
  assert.ok(engine.defaultRegistry, 'defaultRegistry exportado');
  assert.ok(expected.length >= 20, 'fixture cobre pelo menos vinte famílias');

  for (const id of [
    'explicit_2d',
    'polar',
    'surface_3d',
    'parametric_2d',
    'parametric_3d',
    'parametric_surface_3d',
    'linear_constraint',
    'vector_field_2d',
    'vector_field_3d',
    'ode_1st',
    'ode_2nd',
    'pde_heat',
    'definite_integral',
    'indefinite_integral',
  ]) {
    const latex = fixture[id];
    const direct = engine.classifyEquationPlot(latex);
    assert.equal(direct.error, null, `${id}: classifyEquationPlot reportou erro`);
    assert.ok(direct.candidates.length > 0, `${id}: candidato de plot ausente`);
    const adapted = await adapter.analisarExpressao(latex);
    assert.deepEqual(adapted.errors, [], `${id}: adapter reportou erro`);
    assert.ok(adapted.candidates.length > 0, `${id}: adapter não apresentou candidato`);
    for (const candidate of adapted.candidates)
      assert.ok(candidate.plotCandidate.type, `${id}: plotCandidate.type ausente`);
  }
});

test('adapter preserva resultado explícito para entradas inválidas e não plotáveis', async () => {
  const empty = await adapter.analisarExpressao('   ');
  assert.deepEqual(empty.candidates, []);
  assert.deepEqual(empty.errors, []);
  assert.ok(empty.rejection?.reason);
  const malformed = await adapter.analisarExpressao('y = (');
  assert.deepEqual(malformed.candidates, []);
  assert.ok(malformed.errors.length + Number(Boolean(malformed.rejection)) > 0);
  const matrix = await adapter.analisarExpressao(fixture.matrix_heatmap);
  assert.equal(matrix.errors.length, 0);
  assert.ok(matrix.candidates.some((candidate) => candidate.type === 'matrix_heatmap'));
});

test('ações algébricas retornam passos legíveis e resultados numéricos consistentes', async () => {
  const detect = (id) => engine.classifyLatex(fixture[id]).find((entry) => entry.type.id === id);
  const determinant = await executarAcao(detect('determinant'));
  assert.equal(Number(determinant.resultado.expansion.numericValue), -2);
  assert.ok(determinant.passos.some((step) => step.latex?.includes('\\det(A)')));

  const gaussian = await executarAcao(detect('gaussian'));
  assert.equal(gaussian.resultado.hasUniqueSolution, true);
  assert.deepEqual(gaussian.resultado.solution, [1, 1]);

  const roots = await executarAcao(detect('root_finding'), { x0: 1, maxIterations: 20 });
  const rootValues =
    roots.resultado.mode === 'multi' ? roots.resultado.roots.map((root) => root.value) : [roots.resultado.root];
  const finalIterates = (roots.resultado.mode === 'multi' ? roots.resultado.roots : [roots.resultado]).map(
    (root) => root.steps.at(-1)?.nextX,
  );
  assert.ok(rootValues.some((root) => Math.abs(root - Math.sqrt(2)) < 2e-6));
  assert.ok(finalIterates.some((root) => Math.abs(root - Math.sqrt(2)) < 1e-7));
  assert.ok(roots.passos.length > 0);

  const summation = await executarAcao(detect('summation'));
  assert.equal(Number(summation.resultado.total), 30);
  assert.ok(summation.passos.length > 0);

  const product = await executarAcao({
    type: 'matrix_product',
    params: { leftMatrix: [[1, 2]], rightMatrix: [[3], [4]] },
  });
  assert.deepEqual(product.resultado.result, [[11]]);
  assert.ok(product.passos.length > 0);

  const simplex = await executarAcao({
    type: 'simplex',
    params: {
      matrix: [
        [1, 1, 4],
        [1, 0, 2],
        [0, 1, 3],
        [-3, -2, 0],
      ],
      vars: ['x', 'y', 'b'],
      basicVars: ['s1', 's2', 's3'],
    },
  });
  assert.equal(simplex.resultado.status, 'optimal');
  assert.ok(simplex.passos.length > 1);

  const limit = await executarAcao(detect('limit'));
  assert.match(limit.passos[0].latex, /1/);
  assert.doesNotThrow(() => JSON.stringify(limit));
});

test('ações recusam entradas inválidas sem fabricar resultados', async () => {
  await assert.rejects(
    executarAcao({ type: 'matrix_product', params: { leftMatrix: [[1, 2]], rightMatrix: [[1, 2]] } }),
  );
  await assert.rejects(executarAcao({ type: 'gaussian', params: { gaussianAnalysis: { matrix: [] } } }));
  await assert.rejects(executarAcao({ type: 'root_finding', params: { mathJsExpr: 'sin(' } }));
  await assert.rejects(executarAcao({ type: 'simplex', params: {} }));
  await assert.rejects(executarAcao({ type: 'not_a_real_type', params: {} }));
});

test('fronteira Plotly converte títulos legados sem alterar o layout original', async () => {
  const { requirePlotly } = await import('../../vendor/equation-engine/engineRuntime.js');
  const previous = globalThis.Plotly;
  let received;
  globalThis.Plotly = {
    newPlot(_container, _data, layout) {
      received = layout;
    },
  };
  try {
    const original = {
      title: 'Campo 3D',
      legend: { orientation: 'h', x: 0.5, y: -0.18, font: { size: 13 } },
      scene: { xaxis: { title: 'x' }, yaxis: { title: 't' }, zaxis: { title: 'u' } },
    };
    requirePlotly().newPlot({}, [], original);
    assert.deepEqual(received.title, { text: 'Campo 3D' });
    assert.deepEqual(received.scene.xaxis.title, { text: 'x' });
    assert.deepEqual(received.scene.zaxis.title, { text: 'u' });
    assert.equal(original.scene.xaxis.title, 'x');
    assert.deepEqual(
      {
        x: received.legend.x,
        y: received.legend.y,
        orientation: received.legend.orientation,
        xanchor: received.legend.xanchor,
        yanchor: received.legend.yanchor,
      },
      { x: 1, y: 1, orientation: 'v', xanchor: 'right', yanchor: 'top' },
    );
    assert.equal(received.legend.font.size, 13, 'legend typography is preserved');
    assert.equal(original.legend.y, -0.18, 'the copied upstream layout remains unchanged');
  } finally {
    globalThis.Plotly = previous;
  }
});

test('integral dupla iterada produz volume sobre região triangular', async () => {
  const latex = String.raw`\int_{0}^{1}\int_{0}^{1-x} (2+x+y)\,dy\,dx`;
  const candidate = engine.detectarIntegralVolume(latex);
  assert.ok(candidate, 'integral deve ser reconhecida');
  const traces = engine.construirIntegralVolume(candidate, 20);
  assert.ok(traces.length >= 3);
  assert.equal(traces[0].z[0][0], 2);
  assert.equal(traces[0].x[20][20], 1);
  assert.equal(traces[0].y[20][20], 0);
  const result = await adapter.analisarExpressao(latex);
  assert.equal(result.candidates[0]?.id, 'integral_volume');
  assert.equal(engine.detectarIntegralVolume(String.raw`\int_0^1 x\,dx`), null);
});

test('integral de volume aplica camadas, corte, prismas e estimativa', () => {
  const candidate = engine.detectarIntegralVolume(String.raw`\int_0^1\int_0^1 (x+y)\,dy\,dx`);
  assert.ok(candidate);
  const estimate = engine.estimarIntegralVolume(candidate);
  assert.ok(estimate.stable);
  assert.ok(Math.abs(estimate.signed - 1) < 1e-6);
  const traces = engine.construirIntegralVolume(candidate, {
    volumeSurface: false,
    volumeFloor: false,
    volumeWalls: false,
    volumeGhost: false,
    volumeProjection: false,
    volumeRiemann: true,
    volumePartition: 4,
  });
  assert.equal(traces.length, 1);
  assert.equal(traces[0].type, 'mesh3d');
  assert.equal(traces[0].x.length, 4 * 4 * 8);
  const cut = engine.construirIntegralVolume(candidate, {
    volumeGhost: false,
    volumeProjection: false,
    volumeVisible: 50,
  });
  assert.ok(cut[0].z.flat().some((value) => value === null));
});

test('integral polar interpreta o jacobiano e desenha disco', () => {
  const candidate = engine.detectarIntegralVolume(String.raw`\int_0^{2\pi}\int_0^1 (4-r^2)r\,dr\,d\theta`);
  assert.ok(candidate);
  assert.equal(candidate.polar, true);
  const estimate = engine.estimarIntegralVolume(candidate);
  assert.ok(estimate.stable);
  assert.ok(Math.abs(estimate.signed - 3.5 * Math.PI) < 0.002);
  const traces = engine.construirIntegralVolume(candidate, { volumeGhost: false });
  assert.ok(traces[0].z.flat().some((value) => value !== null && Math.abs(value - 3) < 1e-8));
});

test('integral dupla aceita igualdade, outros parâmetros e seno antes do diferencial', () => {
  const candidate = engine.detectarIntegralVolume(
    String.raw`A=\int_0^{2\pi}\!\!\int_0^{\pi} 3^2\sin\varphi\,d\varphi\,d\theta`,
  );
  assert.ok(candidate);
  assert.deepEqual(candidate.axes, ['theta', 'phi']);
  assert.ok(Math.abs(engine.estimarIntegralVolume(candidate).signed - 36 * Math.PI) < 0.01);
  assert.ok(engine.construirIntegralVolume(candidate).length);
  assert.ok(engine.detectarIntegralVolume(String.raw`\int_0^1\int_0^1 \sin y\,dy\,dx = 0{,}46`));
  assert.equal(engine.detectarIntegralVolume(String.raw`\int_0^1\int_0^1 k x\,dy\,dx`), null);
});

test('coordenadas angulares desenham esfera, semiesfera, cilindro e toro', () => {
  const casos = [
    [String.raw`A=\int_0^{2\pi}\int_0^{\pi} 3^2\sin\varphi\,d\varphi\,d\theta`, 'esfera', 3],
    [String.raw`\int_0^{2\pi}\int_0^{\pi/2}2\cos\varphi\cdot4\sin\varphi\,d\varphi\,d\theta`, 'esfera', 2],
    [String.raw`A=\int_0^{5}\int_0^{2\pi} 2\,d\theta\,dz`, 'cilindro', 2],
    [String.raw`A=\int_0^{2\pi}\int_0^{2\pi}1\cdot(3+\cos\varphi)\,d\varphi\,d\theta`, 'toro', 3],
  ];
  for (const [latex, tipo, raio] of casos) {
    const candidate = engine.detectarIntegralVolume(latex);
    assert.equal(candidate?.superficie?.tipo, tipo, latex);
    assert.ok(Math.abs(candidate.superficie.raio - raio) < 1e-8, latex);
    const [surface] = engine.construirIntegralVolume(candidate, { volumeGhost: false });
    // Todo ponto desenhado está à distância certa do centro, do eixo ou do círculo do tubo.
    surface.x.forEach((linha, i) =>
      linha.forEach((x, j) => {
        const y = surface.y[i][j],
          z = surface.z[i][j];
        const d =
          tipo === 'esfera'
            ? Math.hypot(x, y, z)
            : tipo === 'cilindro'
              ? Math.hypot(x, y)
              : Math.hypot(Math.hypot(x, y) - 3, z);
        assert.ok(Math.abs(d - (tipo === 'toro' ? 1 : raio)) < 1e-8, latex);
      }),
    );
  }
  const semi = engine.detectarIntegralVolume(casos[1][0]);
  const [meia] = engine.construirIntegralVolume(semi, {});
  assert.ok(meia.z.flat().every((z) => z >= -1e-9));
  assert.ok(Math.abs(Math.max(...meia.surfacecolor.flat()) - 2) < 1e-6, 'f = z = 2cos φ');
});
