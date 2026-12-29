// MEMÓRIA: não remover este import. Execute via npm test -- scripts/motor-equacoes-seguranca.test.mjs.
// systemd-run limita Node + Vite + Chrome; veja docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import test from 'node:test';
import { build } from 'esbuild';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const vendor = path.join(root, 'vendor/equation-engine');
const temp = await mkdtemp(path.join(os.tmpdir(), 'nuwell-motor-seg-'));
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
    stdin: {
      contents: [
        "export { math, avaliarExpressao } from './engineMath.js';",
        "export { parseMathFunction, bindMathFunction } from './origem/src/lib/math/ode-field/ode-math.js';",
        "export { solveDerivativeWithNerdamer, solveIndefiniteIntegralWithNerdamer } from './origem/src/lib/math/math-modules/nerdamer-calculus-adapter.js';",
        "export { solveLimitWithNerdamer } from './origem/src/lib/math/modules/nerdamer-limit-adapter.ts';",
        "export { AdvancedPlotEngine } from './origem/src/lib/math/math-engine/plot-engine.js';",
        "export { limitarAmostras, passoGrade } from './origem/src/lib/math/seguranca/limites.js';",
      ].join('\n'),
      resolveDir: vendor,
      sourcefile: 'sinks-seguranca.js',
    },
    outfile: path.join(temp, 'sinks.mjs'),
    bundle: true,
    format: 'esm',
    platform: 'node',
    target: ['node22'],
    nodePaths: [path.join(root, 'node_modules')],
    plugins: [aliasPlugin],
    loader: { '.css': 'empty' },
  });
} catch (error) {
  await rm(temp, { recursive: true, force: true });
  throw error;
}

const engine = await import(pathToFileURL(path.join(temp, 'engine.bundle.js')));
const sinks = await import(pathToFileURL(path.join(temp, 'sinks.mjs')));

test.after(async () => rm(temp, { recursive: true, force: true }));

globalThis.__pwned = 0;

const PAYLOADS = [
  'x; process.exit()',
  "constructor.constructor('return 1')()",
  'this.constructor',
  '(()=>1)()',
  '"string"',
  "'string'",
  'import("node:fs")',
  '`${globalThis.__pwned = 1}`',
  'x); globalThis.__pwned = 1; (x',
  'x; globalThis.__pwned = 1',
  'x=1;globalThis.__pwned=1',
  'x, globalThis.__pwned=1',
];

const HOSTIS_LATEX = [
  ...PAYLOADS,
  '\\textbf{' + '\\textbf{'.repeat(400) + 'x' + '}'.repeat(400) + '}',
  'y=' + '('.repeat(40000) + 'x' + ')'.repeat(40000),
  'y=' + 'x+'.repeat(40000) + 'x',
  'y=' + Array.from({ length: 5000 }, (_, i) => `x${i}`).join('^'),
];

function assertNaoExecutou(mensagem) {
  assert.equal(globalThis.__pwned, 0, `sentinel executado: ${mensagem}`);
}

function codigoDoErro(error) {
  return error?.codigo ?? error?.detalhe?.codigo ?? null;
}

test('fronteira de classificação não executa entrada hostil', () => {
  for (const latex of HOSTIS_LATEX) {
    const inicio = Date.now();
    let deteccoes;
    let plot;
    try {
      deteccoes = engine.classifyLatex(latex);
      plot = engine.classifyEquationPlot(latex);
    } catch (error) {
      assert.fail(`classificação lançou para ${JSON.stringify(latex.slice(0, 40))}: ${error?.message}`);
    }
    assert.ok(Array.isArray(deteccoes), 'classifyLatex deve devolver array');
    assert.equal(typeof plot, 'object', 'classifyEquationPlot deve devolver objeto');
    assertNaoExecutou(`classificação de ${JSON.stringify(latex.slice(0, 40))}`);

    if (latex.length > 30000 || (latex.match(/\(/g) || []).length > 1000 || (latex.match(/\^/g) || []).length > 1000) {
      assert.equal(plot.plotable, false, `entrada hostil plotável: ${JSON.stringify(latex.slice(0, 40))}`);
      assert.ok(
        ['entrada-muito-longa', 'profundidade-excedida', 'limite-excedido', 'expressao-invalida'].includes(
          plot.rejection?.codigo,
        ),
        `rejeição sem código tipado: ${JSON.stringify(plot.rejection)}`,
      );
    }
    assert.ok(
      Date.now() - inicio < 3000,
      `classificação lenta demais (${Date.now() - inicio} ms) para ${latex.slice(0, 30)}`,
    );
  }
});

test('parseMathFunction usa whitelist e não executa JavaScript', () => {
  for (const payload of PAYLOADS) {
    assert.throws(
      () => sinks.parseMathFunction(payload),
      (error) => {
        assert.equal(error.name, 'ErroSegurancaMotor', `payload ${JSON.stringify(payload)} não virou erro tipado`);
        assert.ok(codigoDoErro(error), 'erro tipado sem código');
        return true;
      },
      `payload aceito: ${JSON.stringify(payload)}`,
    );
    assertNaoExecutou(`parseMathFunction(${JSON.stringify(payload)})`);
  }

  for (const payload of ['('.repeat(500) + 'x' + ')'.repeat(500), 'x^'.repeat(2000) + 'x', 'x+'.repeat(20000) + 'x']) {
    assert.throws(
      () => sinks.parseMathFunction(payload),
      (error) => error.name === 'ErroSegurancaMotor' && Boolean(codigoDoErro(error)),
      'expressão enorme/deep deveria ser rejeitada',
    );
    assertNaoExecutou('expressão enorme no parseMathFunction');
  }

  const compilado = sinks.parseMathFunction('2x + sin(pi/2)');
  assert.equal(compilado([3, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]), 7);
  assert.equal(sinks.parseMathFunction('x**2')([4, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]), 16);
  assert.equal(sinks.parseMathFunction('min(x, y)')([3, 5, 0, 0, 0, 0, 0, 0, 0, 0, 0]), 3);
  assert.equal(sinks.bindMathFunction('a*x*(1-x/b)', { a: 1, b: 4 })(2, 0), 1);
  assert.equal(sinks.bindMathFunction('x); globalThis.__pwned = 1; (x', {})(1, 0), 0);
  assertNaoExecutou('bindMathFunction hostil');
});

test('instância mathjs não expõe estado/parser perigoso e valida AST', () => {
  assert.equal(engine.math, undefined, 'entry.js não deve exportar a instância mathjs');
  assert.equal(engine.defaultRegistry._math, undefined, 'defaultRegistry não deve expor a instância mathjs');
  for (const prop of ['import', 'createUnit', 'simplify', 'resolve', 'help', 'typed']) {
    assert.equal(sinks.math[prop], undefined, `math.${prop} não deveria existir`);
  }
  for (const expressao of [
    'createUnit("foo", "2 m")',
    'import({x: 1})',
    'simplify("1+1")',
    'parse("x")',
    'derivative("x^2", "x")',
    'compile("x")',
    '1; globalThis.__pwned = 1',
    'constructor.constructor("return 1")()',
  ]) {
    assert.throws(
      () => sinks.math.evaluate(expressao),
      () => true,
      `avaliação hostil passou: ${expressao}`,
    );
    assertNaoExecutou(`math.evaluate(${expressao})`);
  }
  assert.equal(sinks.avaliarExpressao('sin(pi/2)'), 1);
  assert.equal(sinks.avaliarExpressao('x^2 + 1', { x: 3 }), 10);
  assert.throws(
    () => sinks.avaliarExpressao('y=' + '('.repeat(50000) + 'x' + ')'.repeat(50000)),
    (error) => error.name === 'ErroSegurancaMotor' && Boolean(codigoDoErro(error)),
  );
  assert.throws(
    () => sinks.avaliarExpressao(Array.from({ length: 2000 }, (_, i) => `x${i}`).join('^')),
    (error) => error.name === 'ErroSegurancaMotor' && Boolean(codigoDoErro(error)),
  );
});

test('nerdamer só interpola expressão/variável/alvo da whitelist', () => {
  const derivada = sinks.solveDerivativeWithNerdamer({
    expressionMath: 'x); globalThis.__pwned = 1; (x',
    variable: 'x',
  });
  assert.equal(derivada, null);
  assertNaoExecutou('derivada hostil');

  const integral = sinks.solveIndefiniteIntegralWithNerdamer({
    expressionMath: 'x;globalThis.__pwned=1',
    variable: 'x',
  });
  assert.equal(integral, null);
  assertNaoExecutou('integral hostil');

  const limite = sinks.solveLimitWithNerdamer({ expressionMath: 'x;globalThis.__pwned=1', variable: 'x', target: '0' });
  assert.equal(limite, null);
  assertNaoExecutou('limite hostil');

  const variavelInjetada = sinks.solveDerivativeWithNerdamer({ expressionMath: 'x^2', variable: 'x, y' });
  assert.equal(variavelInjetada, null);
  assertNaoExecutou('variável injetada');

  assert.ok(
    sinks.solveDerivativeWithNerdamer({ expressionMath: 'x^2', variable: 'x' }),
    'derivada legítima deve continuar funcionando',
  );
  assert.ok(
    sinks.solveIndefiniteIntegralWithNerdamer({ expressionMath: 'x', variable: 'x' }),
    'integral legítima deve continuar funcionando',
  );
});

test('amostragem de grade tem teto e domínio gigante não trava', () => {
  assert.equal(sinks.limitarAmostras(1e9), 20000);
  assert.equal(sinks.limitarAmostras(401), 401);
  const passo = sinks.passoGrade(0, 1e12, 1, 200);
  assert.ok(1e12 / passo <= 200.0001, 'passo deveria produzir no máximo 200 pontos');

  const enginePlot = new sinks.AdvancedPlotEngine({});
  const amostras = enginePlot.buildLinearSamples(null, 0, 1, 1e9);
  assert.equal(amostras.values.length, 20000);
  assert.ok(
    amostras.values.every((valor) => Number.isFinite(valor)),
    'amostras devem ser finitas',
  );
});

test('equações legítimas continuam classificando/avaliando igual', () => {
  const plot = engine.classifyEquationPlot('y=x^2');
  assert.equal(plot.plotable, true);
  assert.deepEqual(
    plot.candidates.map((candidato) => candidato.type),
    ['line_2d'],
  );
  const deteccoes = engine.classifyLatex('\\lim_{x\\to0} \\frac{\\sin x}{x}');
  assert.ok(deteccoes.some((deteccao) => deteccao.type.id === 'limit'));
  assertNaoExecutou('fluxo legítimo');
});
