// MEMÓRIA: não remover este import. Use npm test -- scripts/equacaoMotorParidade.test.mjs;
// systemd-run limita toda a árvore a 4 GiB, sem swap. Ver docs/TESTES-E-MEMORIA.md.
import '../exigir-limite-memoria.mjs';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import test from 'node:test';
import { build } from 'esbuild';

// Mesmo mecanismo de compilação/carga de scripts/equacaoMotor.test.mjs: o motor
// é empacotado com esbuild e os aliases trocam runtime/mathInstance pelos
// adaptadores locais do vendor. Nada é escrito fora de os.tmpdir().
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const vendor = path.join(root, 'vendor/equation-engine');
const fixturePath = path.join(root, 'test-fixtures/motor-equacoes/casos.json');
const temp = await mkdtemp(path.join(os.tmpdir(), 'nuwell-equacao-paridade-'));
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
  for (const [entry, outfile] of [
    ['entry.js', 'engine.bundle.js'],
    ['actions.js', 'actions.mjs'],
  ]) {
    await build({
      entryPoints: [path.join(vendor, entry)],
      outfile: path.join(temp, outfile),
      bundle: true,
      format: 'esm',
      platform: 'node',
      target: ['node22'],
      nodePaths: [path.join(root, 'node_modules')],
      plugins: [aliasPlugin],
      loader: { '.css': 'empty' },
    });
  }
} catch (error) {
  await rm(temp, { recursive: true, force: true });
  throw error;
}

const engine = await import(pathToFileURL(path.join(temp, 'engine.bundle.js')));
const { executarAcao } = await import(pathToFileURL(path.join(temp, 'actions.mjs')));
const fixture = JSON.parse(await readFile(fixturePath, 'utf8'));

test.after(async () => rm(temp, { recursive: true, force: true }));

function assertPerto(actual, expected, tolerance, message) {
  assert.equal(typeof actual, 'number', `${message}: valor não numérico`);
  assert.ok(Number.isFinite(actual), `${message}: valor não finito`);
  assert.ok(Math.abs(actual - expected) <= tolerance, `${message}: ${actual} != ${expected} (tol ${tolerance})`);
}

async function executarCaso(entrada) {
  if (entrada.tipo === 'avaliar') return engine.avaliarExpressao(entrada.expressao, entrada.escopo ?? {});
  let detection;
  if (entrada.latex) {
    detection = engine.classifyLatex(entrada.latex).find((item) => item.type.id === entrada.tipo);
    assert.ok(detection, `detecção ausente para ${entrada.tipo}`);
  } else {
    detection = { type: entrada.tipo, params: entrada.params };
  }
  const acao = await executarAcao(detection, entrada.settings ?? {});
  return acao.resultado;
}

test('a fixture cobre as 24 famílias registradas e os três eixos da paridade', () => {
  const ids = new Set(fixture.classificacao.flatMap((caso) => caso.esperado.deteccoes.map((deteccao) => deteccao.id)));
  const esperadas = [
    'limit',
    'determinant',
    'matrix_heatmap',
    'matrix_product',
    'definite_integral',
    'simplex',
    'indefinite_integral',
    'gaussian',
    'pde_heat',
    'ode_2nd',
    'ode_1st',
    'root_finding',
    'summation',
    'vector_field_3d',
    'vector_field_2d',
    'parametric_surface_3d',
    'parametric_3d',
    'parametric_2d',
    'linear_constraint',
    'surface_3d_pm',
    'surface_3d',
    'contour_map',
    'polar',
    'explicit_2d',
  ];
  assert.equal(esperadas.length, 24);
  for (const id of esperadas) assert.ok(ids.has(id), `família sem caso observado: ${id}`);
  assert.ok(fixture.classificacao.length >= 60, 'fixture deve ter ao menos 60 entradas de classificação');
  assert.ok(fixture.numericos.length >= 20, 'fixture deve ter ao menos 20 casos numéricos');
});

test('classificação: detecções, ordem e candidatos de plot batem com o observado', () => {
  for (const caso of fixture.classificacao) {
    const detections = engine.classifyLatex(caso.latex);
    const observado = detections.map((deteccao) => ({
      id: deteccao.type.id,
      familia: deteccao.type.family,
      confianca: deteccao.confidence,
    }));
    assert.deepEqual(observado, caso.esperado.deteccoes, `${caso.id}: detecções divergiram`);

    const plot = engine.classifyEquationPlot(caso.latex);
    assert.equal(plot.plotable, caso.esperado.plot.plotavel, `${caso.id}: plotable divergiu`);
    assert.deepEqual(
      (plot.candidates ?? []).map((candidato) => candidato.type),
      caso.esperado.plot.candidatos,
      `${caso.id}: candidatos de plot divergiram`,
    );
    const reason = plot.rejection?.reason ?? null;
    if (Object.hasOwn(caso.esperado.plot, 'rejeicao')) {
      assert.equal(reason, caso.esperado.plot.rejeicao, `${caso.id}: motivo de rejeição divergiu`);
    }
    if (caso.esperado.plot.rejeicaoContem) {
      assert.ok(reason?.includes(caso.esperado.plot.rejeicaoContem), `${caso.id}: prefixo da rejeição divergiu`);
      assert.equal(reason.length, caso.esperado.plot.rejeicaoTamanho, `${caso.id}: tamanho da rejeição divergiu`);
    }
    if (caso.esperado.plot.erro) {
      assert.equal(
        `${plot.error?.name ?? 'Error'}: ${plot.error?.message}`,
        caso.esperado.plot.erro,
        `${caso.id}: erro de plot divergiu`,
      );
    } else {
      assert.equal(plot.error ?? null, null, `${caso.id}: erro de plot inesperado`);
    }
  }
});

test('numéricos: resultados retornados batem com o observado dentro da tolerância', async () => {
  for (const caso of fixture.numericos) {
    if (caso.esperadoErro) {
      await assert.rejects(
        () => executarCaso(caso.entrada),
        (error) => {
          assert.equal(`${error.name}: ${error.message}`, caso.esperadoErro, `${caso.id}: erro divergiu`);
          return true;
        },
        `${caso.id}: exceção esperada não ocorreu`,
      );
      continue;
    }
    const resultado = await executarCaso(caso.entrada);
    const esperado = caso.esperado;
    const tol = caso.tolerancia;
    switch (caso.entrada.tipo) {
      case 'limit': {
        const combinado = resultado.result.combined;
        assert.equal(combinado.kind, esperado.kind, `${caso.id}: kind divergiu`);
        assert.equal(combinado.latex, esperado.latex, `${caso.id}: latex divergiu`);
        assert.equal(combinado.text, esperado.text, `${caso.id}: texto divergiu`);
        if (esperado.numeric !== undefined)
          assertPerto(combinado.numeric, esperado.numeric, tol, `${caso.id}: numeric`);
        if (esperado.sign !== undefined) assert.equal(combinado.sign, esperado.sign, `${caso.id}: sinal divergiu`);
        break;
      }
      case 'determinant':
        assert.equal(resultado.expansion.size, esperado.size, `${caso.id}: tamanho divergiu`);
        assertPerto(Number(resultado.expansion.numericValue), esperado.numericValue, tol, `${caso.id}: determinante`);
        break;
      case 'matrix_product':
        assert.deepEqual(resultado.result, esperado.result, `${caso.id}: produto divergiu`);
        break;
      case 'gaussian':
        assert.equal(resultado.hasUniqueSolution, esperado.hasUniqueSolution, `${caso.id}: unicidade divergiu`);
        if (esperado.solution === null) {
          assert.equal(resultado.solution, null, `${caso.id}: solução deveria ser nula`);
        } else {
          assert.equal(resultado.solution.length, esperado.solution.length, `${caso.id}: dimensão da solução`);
          resultado.solution.forEach((valor, indice) =>
            assertPerto(valor, esperado.solution[indice], tol, `${caso.id}: solução[${indice}]`),
          );
        }
        break;
      case 'root_finding': {
        const valores = resultado.mode === 'multi' ? resultado.roots.map((raiz) => raiz.value) : [resultado.root];
        assert.equal(resultado.mode, esperado.mode, `${caso.id}: modo divergiu`);
        assert.equal(valores.length, esperado.raizes.length, `${caso.id}: quantidade de raízes`);
        const ordenadas = valores.slice().sort((a, b) => a - b);
        ordenadas.forEach((valor, indice) =>
          assertPerto(valor, esperado.raizes[indice], tol, `${caso.id}: raiz[${indice}]`),
        );
        assert.equal(
          resultado.mode === 'multi' ? resultado.roots.every((raiz) => raiz.converged) : resultado.converged,
          esperado.convergiu,
          `${caso.id}: convergência divergiu`,
        );
        break;
      }
      case 'summation':
        assert.equal(resultado.operator, esperado.operator, `${caso.id}: operador divergiu`);
        assertPerto(Number(resultado.total), Number(esperado.total), tol, `${caso.id}: total`);
        assert.equal(resultado.totalTerms, esperado.totalTerms, `${caso.id}: número de termos`);
        assert.equal(resultado.isSymbolic, esperado.isSymbolic, `${caso.id}: simbolismo divergiu`);
        break;
      case 'simplex':
        assert.equal(resultado.status, esperado.status, `${caso.id}: status divergiu`);
        assert.equal(resultado.steps, esperado.steps, `${caso.id}: passos divergiram`);
        assert.deepEqual(resultado.basicVars, esperado.basicVars, `${caso.id}: básicas divergiram`);
        break;
      case 'avaliar':
        assertPerto(resultado, esperado.valor, tol, `${caso.id}: valor`);
        break;
      default:
        assert.fail(`${caso.id}: tipo numérico desconhecido ${caso.entrada.tipo}`);
    }
  }
});
