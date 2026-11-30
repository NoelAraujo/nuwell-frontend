import { requireMath, requireNerdamer } from '../math-engine/runtime.js';
import { traceFallback } from '../../monitoring/monitor';
import { validarNomeVariavel, validarTextoNerdamer } from '../seguranca/limites.js';

function getNerdamer() {
  try {
    return requireNerdamer();
  } catch {
    return null;
  }
}

function normalizeExpressionForNerdamer(expressionMath) {
  return String(expressionMath || '')
    .trim()
    .replace(/\bln\s*\(/g, 'log(');
}

/**
 * Correção Nuwell (motor-seg): a expressão era interpolada direto em
 * `diff(${expression}, ${variable})`. Antes de interpolar, exige a whitelist
 * de caracteres/identificadores e um nome de variável válido. Inválido →
 * `false` (o adaptador devolve null e o chamador segue pelo caminho numérico).
 */
function entradaNerdamerValida(expression, variableName, extras = []) {
  try {
    validarTextoNerdamer(expression);
    validarNomeVariavel(variableName);
    for (const extra of extras) {
      if (extra === undefined || extra === null || String(extra).trim() === '') continue;
      validarTextoNerdamer(extra);
    }
    return true;
  } catch (error) {
    traceFallback('nerdamer.validacao', error, { expression, variableName });
    return false;
  }
}

function isUnresolved(text) {
  return /\b(?:integrate|diff|defint)\s*\(/.test(String(text || '').trim());
}

function safeToString(value) {
  try {
    return String(value?.toString?.() ?? value ?? '').trim();
  } catch {
    return '';
  }
}

function safeEvaluateResultText(result) {
  try {
    return String(result?.evaluate?.().text?.() ?? '').trim();
  } catch {
    return '';
  }
}

function normalizeResolvedText(rawText, evaluatedText) {
  const raw = String(rawText || '').trim();
  if (raw && !isUnresolved(raw)) return raw;

  const evaluated = String(evaluatedText || '').trim();
  if (evaluated && !isUnresolved(evaluated)) return evaluated;

  return '';
}

function toLatex(nerdamer, expression) {
  try {
    if (typeof nerdamer?.convertToLaTeX === 'function') {
      return String(nerdamer.convertToLaTeX(String(expression || '').trim()) || '')
        .trim()
        .replace(/^\-\s+/, '-');
    }
  } catch {
  }
  return String(expression || '').trim();
}

function toNumericValue(text) {
  const math = requireMath();
  try {
    const value = Number(math.evaluate(String(text || '').trim()));
    return Number.isFinite(value) ? value : null;
  } catch {
    return null;
  }
}

function createSymbolicResult(nerdamer, kind, text, rawText, evaluatedText) {
  const numeric = toNumericValue(evaluatedText || text);
  return {
    source: 'nerdamer',
    kind,
    text,
    rawText: String(rawText || '').trim(),
    evaluatedText: String(evaluatedText || '').trim(),
    latex: toLatex(nerdamer, text),
    numeric
  };
}

export function solveDerivativeWithNerdamer({ expressionMath, variable = 'x' } = {}) {
  const nerdamer = getNerdamer();
  const expression = normalizeExpressionForNerdamer(expressionMath);
  const variableName = String(variable || 'x').trim();
  if (!nerdamer || !expression || !variableName) return null;
  if (!entradaNerdamerValida(expression, variableName)) return null;

  let result;
  try {
    result = nerdamer(`diff(${expression}, ${variableName})`);
  } catch {
    return null;
  }

  const rawText = safeToString(result);
  const evaluatedText = safeEvaluateResultText(result);
  const text = normalizeResolvedText(rawText, evaluatedText);
  if (!text) return null;

  return createSymbolicResult(nerdamer, 'derivative', text, rawText, evaluatedText);
}

export function solveIndefiniteIntegralWithNerdamer({ expressionMath, variable = 'x' } = {}) {
  const nerdamer = getNerdamer();
  const expression = normalizeExpressionForNerdamer(expressionMath);
  const variableName = String(variable || 'x').trim();
  if (!nerdamer || !expression || !variableName) return null;
  if (!entradaNerdamerValida(expression, variableName)) return null;

  let result;
  try {
    result = nerdamer(`integrate(${expression}, ${variableName})`);
  } catch {
    return null;
  }

  const rawText = safeToString(result);
  const evaluatedText = safeEvaluateResultText(result);
  const text = normalizeResolvedText(rawText, evaluatedText);
  if (!text) return null;

  return createSymbolicResult(nerdamer, 'indefinite-integral', text, rawText, evaluatedText);
}

export function solveDefiniteIntegralWithNerdamer({ expressionMath, variable = 'x', lowerExpr, upperExpr } = {}) {
  const nerdamer = getNerdamer();
  const expression = normalizeExpressionForNerdamer(expressionMath);
  const variableName = String(variable || 'x').trim();
  const lower = String(lowerExpr || '').trim();
  const upper = String(upperExpr || '').trim();
  if (!nerdamer || !expression || !variableName || !lower || !upper) return null;
  if (!entradaNerdamerValida(expression, variableName, [lower, upper])) return null;

  let result;
  try {
    result = nerdamer(`defint(${expression}, ${lower}, ${upper}, ${variableName})`);
  } catch {
    return null;
  }

  const rawText = safeToString(result);
  const evaluatedText = safeEvaluateResultText(result);
  const text = normalizeResolvedText(rawText, evaluatedText);
  if (!text) return null;

  const symbolic = createSymbolicResult(nerdamer, 'definite-integral', text, rawText, evaluatedText);
  return Number.isFinite(symbolic.numeric) ? symbolic : null;
}

export function resolveIntegralCandidateWithNerdamer(candidate) {
  if (!candidate || (candidate.type !== 'indefinite_integral' && candidate.type !== 'definite_integral')) {
    return null;
  }

  if (Object.prototype.hasOwnProperty.call(candidate, '__nerdamerIntegral')) {
    return candidate.__nerdamerIntegral;
  }

  const symbolic = candidate.type === 'definite_integral'
    ? solveDefiniteIntegralWithNerdamer({
      expressionMath: candidate.expr,
      variable: candidate.indepVar,
      lowerExpr: candidate.lowerExpr,
      upperExpr: candidate.upperExpr
    })
    : solveIndefiniteIntegralWithNerdamer({
      expressionMath: candidate.expr,
      variable: candidate.indepVar
    });

  Object.defineProperty(candidate, '__nerdamerIntegral', {
    value: symbolic || null,
    configurable: true,
    enumerable: false,
    writable: true
  });

  return candidate.__nerdamerIntegral;
}