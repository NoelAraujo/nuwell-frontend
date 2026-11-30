import { buildComputedLimitLatex } from './origem/src/lib/math/modules/limit-engine.ts';
import { buildDeterminantSteps } from './origem/src/lib/math/modules/determinant/determinant-engine.ts';
import { multiplyMatrices } from './origem/src/lib/math/modules/matrix-product/matrix-product-engine.ts';
import { gaussianElimination } from './origem/src/lib/math/modules/gaussian/gaussian-core.ts';
import {
  calculateSteps,
  compileExpression,
  computeDomain,
  computeRoots,
} from './origem/src/lib/math/modules/newton-raphson/newton-raphson-engine.ts';
import { buildSimplexSteps } from './origem/src/lib/math/modules/simplex/simplex-engine.ts';

const TITLES = {
  limit: 'Resultado do limite',
  determinant: 'Determinante',
  matrix_product: 'Produto matricial',
  gaussian: 'Eliminação gaussiana',
  root_finding: 'Newton–Raphson',
  summation: 'Somatório e produtório',
  simplex: 'Simplex',
};

function actionId(detection) {
  if (typeof detection?.type === 'string') return detection.type;
  return String(detection?.type?.id ?? detection?.typeId ?? detection?.id ?? '');
}

function jsonSafe(value, seen = new WeakSet()) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'undefined' || typeof value === 'function' || typeof value === 'symbol') return undefined;
  if (typeof value === 'bigint') return String(value);
  if (typeof value !== 'object') return undefined;
  if (seen.has(value)) return undefined;
  seen.add(value);
  if (Array.isArray(value)) {
    return value.map((item) => jsonSafe(item, seen) ?? null);
  }
  const result = {};
  for (const [key, item] of Object.entries(value)) {
    const safe = jsonSafe(item, seen);
    if (safe !== undefined) result[key] = safe;
  }
  return result;
}

function toStep(step, latex) {
  const result = {};
  if (typeof latex === 'string' && latex.trim()) result.latex = latex;
  if (typeof step?.message === 'string' && step.message.trim()) result.texto = step.message;
  else if (typeof step?.description === 'string' && step.description.trim()) result.texto = step.description;
  else if (typeof step?.title === 'string' && step.title.trim()) result.texto = step.title;
  if (!result.latex && !result.texto) result.texto = 'Etapa do cálculo.';
  return result;
}

function formatMatrixLatex(rows, delimiters = 'bmatrix') {
  return `\\begin{${delimiters}}${rows.map((row) => row.map((cell) => String(cell ?? '')).join(' & ')).join(' \\\\ ')}\\end{${delimiters}}`;
}

function determinantStepLatex(step, expansion) {
  const index = Number(step?.currentTermIndex);
  const term = Number.isInteger(index) ? expansion.terms[index] : null;
  if (step?.kind === 'intro') {
    const terms = expansion.terms.map((entry) => {
      const sign = entry.sign < 0 ? '-' : '+';
      return `${sign} ${entry.pivot} C_{1,${entry.col + 1}}`;
    });
    return `\\det(A) = ${terms.join(' ').replace(/^\+\s*/, '')}`;
  }
  if (!term) return '';
  const column = term.col + 1;
  if (step.kind === 'minor') {
    return `M_{1,${column}} = ${formatMatrixLatex(term.minor, 'vmatrix')} = ${term.simplifiedMinorDet ?? term.minorDet}`;
  }
  if (step.kind === 'cofactor') {
    return `C_{1,${column}} = ${term.exponent}\\,M_{1,${column}} = ${term.simplifiedCofactor ?? term.cofactor}`;
  }
  if (step.kind === 'contribution') {
    return `${term.pivot}\\,C_{1,${column}} = ${term.simplifiedContribution ?? term.contribution}`;
  }
  if (step.kind === 'result') {
    const value = expansion.numericValue ?? expansion.simplifiedFinalExpr ?? expansion.finalExpr;
    return `\\det(A) = ${expansion.finalExpr} = ${value}`;
  }
  return '';
}

function determinantAction(params) {
  const matrixRows = params?.matrixRows;
  if (!Array.isArray(matrixRows) || !matrixRows.length) throw new TypeError('Detecção de determinante sem matrixRows.');
  const numeric = Array.isArray(params.numericMatrix) ? params.numericMatrix : null;
  const calculation = buildDeterminantSteps(matrixRows, numeric);
  return {
    titulo: TITLES.determinant,
    passos: calculation.steps.map((step) => toStep(step, determinantStepLatex(step, calculation.expansion))),
    resultado: jsonSafe({ expansion: calculation.expansion }),
  };
}

function matrixProductAction(params) {
  const left = params?.leftMatrix ?? params?.matrixA ?? params?.left;
  const right = params?.rightMatrix ?? params?.matrixB ?? params?.right;
  if (!Array.isArray(left) || !Array.isArray(right)) throw new TypeError('Detecção de produto matricial sem leftMatrix/rightMatrix.');
  const calculation = multiplyMatrices(left, right);
  const passos = calculation.steps.map((step) => {
    const cell = `[${step.rowIndex + 1},${step.columnIndex + 1}]`;
    const terms = step.terms.map((term) => `${term.leftValue}\\cdot${term.rightValue}`);
    const latex = step.kind === 'final'
      ? `c_{${step.rowIndex + 1},${step.columnIndex + 1}} = ${terms.join(' + ')} = ${step.finalValue}`
      : `c_{${step.rowIndex + 1},${step.columnIndex + 1}}^{(${step.kIndex + 1})} = ${terms.join(' + ')} = ${step.partial}`;
    return { latex, texto: `${step.kind === 'final' ? 'Resultado da célula' : 'Produto parcial da célula'} ${cell}.` };
  });
  return {
    titulo: TITLES.matrix_product,
    passos,
    resultado: jsonSafe({ leftMatrix: calculation.leftMatrix, rightMatrix: calculation.rightMatrix, result: calculation.result }),
  };
}

function gaussianAction(params) {
  const analysis = params?.gaussianAnalysis ?? params;
  const matrix = analysis?.matrix ?? params?.matrix;
  if (!Array.isArray(matrix) || !matrix.length) throw new TypeError('Detecção gaussiana sem matriz aumentada.');
  const calculation = gaussianElimination(matrix);
  return {
    titulo: TITLES.gaussian,
    passos: calculation.steps.map((step) => toStep(
      { title: step.description, description: step.description },
      step.algebraicLatexDescription || step.latexDescription,
    )),
    resultado: jsonSafe({
      solution: calculation.solution,
      solutionSteps: calculation.solutionSteps,
      hasUniqueSolution: calculation.hasUniqueSolution,
      matrix: calculation.steps.at(-1)?.matrix,
    }),
  };
}

function finiteOr(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function validDomain(settings, detectionDomain) {
  const source = settings.domain && typeof settings.domain === 'object' ? settings.domain : {};
  const xMin = finiteOr(source.xMin ?? settings.xMin, finiteOr(detectionDomain?.xMin, Number.NaN));
  const xMax = finiteOr(source.xMax ?? settings.xMax, finiteOr(detectionDomain?.xMax, Number.NaN));
  if (!Number.isFinite(xMin) || !Number.isFinite(xMax)) return undefined;
  if (xMin >= xMax) throw new RangeError('O limite mínimo de x deve ser menor que o máximo.');
  const yMin = finiteOr(source.yMin ?? settings.yMin, finiteOr(detectionDomain?.yMin, Number.NaN));
  const yMax = finiteOr(source.yMax ?? settings.yMax, finiteOr(detectionDomain?.yMax, Number.NaN));
  return { xMin, xMax, ...(Number.isFinite(yMin) ? { yMin } : {}), ...(Number.isFinite(yMax) ? { yMax } : {}) };
}

function rootAction(params, settings) {
  const equation = String(params?.mathJsExpr ?? params?.equation ?? '').trim();
  if (!equation) throw new TypeError('Detecção de raízes sem mathJsExpr.');
  const x0 = finiteOr(settings.x0 ?? settings.initialGuess, finiteOr(params.x0 ?? params.initialGuess, 1));
  const maxIterations = Math.max(1, Math.min(100, Math.trunc(finiteOr(settings.maxIterations ?? settings.iterations, 15))));
  const damped = Boolean(settings.damped ?? settings.amortecer ?? false);
  const domain = validDomain(settings, params.domain);
  const options = { damped };
  const base = computeRoots(equation, x0, domain, options);
  if (!base) throw new Error('Não foi possível compilar a expressão para busca de raízes.');

  const compiled = compileExpression(equation);
  if (!compiled?.compiledF || !compiled.compiledDF) throw new Error('Não foi possível compilar f(x) e sua derivada.');

  const makeRoot = (guess) => {
    const steps = calculateSteps(compiled.compiledF, compiled.compiledDF, guess, maxIterations, options);
    const last = steps.at(-1);
    return {
      x0: guess,
      steps,
      converged: last?.status === 'converged',
      ...(last?.status === 'converged' && Number.isFinite(last.nextX) ? { value: last.nextX } : {}),
    };
  };

  let result;
  if (domain) {
    const roots = base.mode === 'multi' ? base.roots.map((root) => ({ ...makeRoot(root.x0), value: root.value })) : [];
    const allSteps = roots.flatMap((root) => root.steps);
    result = { mode: 'multi', equation, initialGuess: x0, roots, domain: computeDomain(allSteps, x0) };
  } else {
    const root = makeRoot(x0);
    result = {
      mode: 'single', equation, initialGuess: x0, ...root,
      root: root.converged && Number.isFinite(root.value) ? root.value : x0,
      domain: computeDomain(root.steps, x0),
    };
    delete result.value;
  }

  const roots = result.mode === 'multi' ? result.roots : [result];
  const passos = roots.flatMap((root, rootIndex) => root.steps.map((step) => ({
    latex: `x_{${step.n + 1}} = ${step.x} - \\frac{${step.fx}}{${step.dfx}} = ${step.nextX}`,
    texto: `${result.mode === 'multi' ? `Raiz ${rootIndex + 1} · ` : ''}f(x)=${step.fx}; f'(x)=${step.dfx}; estado: ${step.status}.`,
  })));
  return { titulo: TITLES.root_finding, passos, resultado: jsonSafe(result) };
}

function summationAction(params) {
  const analysis = params?.sumAnalysis;
  if (!analysis || typeof analysis !== 'object') throw new TypeError('Detecção de somatório sem sumAnalysis.');
  const details = Array.isArray(analysis.termDetails) ? analysis.termDetails : [];
  const passos = details.map((term) => ({
    latex: `${term.expr} = ${term.value}`,
    texto: `Termo para ${analysis.indexVar ?? 'índice'} = ${term.index}.`,
  }));
  if (analysis.overlayLatex) passos.push({ latex: analysis.overlayLatex, texto: analysis.isSymbolic ? 'Expansão e resultado simbólico.' : 'Expansão dos termos.' });
  else if (!passos.length && analysis.originalSum) passos.push({ latex: analysis.originalSum, texto: analysis.reason || 'Não foi possível expandir os termos.' });
  return {
    titulo: TITLES.summation,
    passos,
    resultado: jsonSafe({ operator: analysis.operator, total: analysis.total, isSymbolic: analysis.isSymbolic, totalTerms: analysis.totalTerms, expandable: analysis.expandable, reason: analysis.reason }),
  };
}

function simplexAction(params) {
  if (!Array.isArray(params?.matrix) || !Array.isArray(params?.vars) || !Array.isArray(params?.basicVars)) {
    throw new TypeError('Detecção simplex sem tableau, vars ou basicVars.');
  }
  const problem = { matrix: params.matrix, vars: params.vars, basicVars: params.basicVars };
  const calculation = buildSimplexSteps(problem);
  const passos = calculation.steps.map((step) => ({
    latex: formatMatrixLatex(step.matrix),
    texto: step.message,
  }));
  const final = calculation.steps.at(-1);
  return {
    titulo: TITLES.simplex,
    passos,
    resultado: jsonSafe({
      vars: params.vars,
      basicVars: final?.basicVars ?? params.basicVars,
      matrix: final?.matrix ?? params.matrix,
      status: final?.kind,
      steps: calculation.steps.length,
    }),
  };
}

function limitAction(params) {
  const analysis = params?.limitAnalysis;
  if (!analysis || typeof analysis !== 'object') throw new TypeError('Detecção de limite sem limitAnalysis.');
  const latex = buildComputedLimitLatex(analysis);
  const combined = analysis.result?.combined;
  const passos = [{ latex, ...(combined?.text ? { texto: String(combined.text) } : {}) }];
  return {
    titulo: TITLES.limit,
    passos,
    resultado: jsonSafe({ request: analysis.request, inferred: analysis.inferred, result: analysis.result }),
  };
}

/** Executa uma das ações algébricas reconhecidas pelo registry original. */
export async function executarAcao(detection, settings = {}) {
  const id = actionId(detection);
  const params = detection?.params ?? {};
  let action;
  switch (id) {
    case 'limit': action = limitAction(params); break;
    case 'determinant': action = determinantAction(params); break;
    case 'matrix_product': action = matrixProductAction(params); break;
    case 'gaussian': action = gaussianAction(params); break;
    case 'root_finding': action = rootAction(params, settings); break;
    case 'summation': action = summationAction(params); break;
    case 'simplex': action = simplexAction(params); break;
    default: throw new TypeError(`Ação matemática não suportada: ${id || 'ausente'}.`);
  }
  return jsonSafe(action);
}
