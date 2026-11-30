/**
 * ode-pattern-matcher.js
 *
 * Módulo puro responsável pelo reconhecimento de equações diferenciais ordinárias (EDOs)
 * de 1ª e 2ª ordem (notação de Leibniz dy/dx e Lagrange y', y''), extração de
 * condições iniciais / PVIs (y(0)=0, y'(0)=4) e isolamento da derivada de maior ordem.
 *
 * Princípio Clean Code: Funções puras, coesas e desacopladas (SRP).
 */

import { requireMath } from './runtime.js';
import { splitTopLevel } from './parsing.js';
import { inferFreeVariables, injectImplicitVars, isArbitraryConstant } from './variable-analyzer.js';
import { featuresFromLatex } from '../parse/features.ts';
import { detectInitialConditionFromLatex } from '../parse/patterns.ts';

/**
 * Forma ESTRUTURADA da derivada no texto mathjs: `diff(y,t,2)`.
 *
 * O pipeline legado escreve `dy/dt` / `d^2y/dt^2`; o parser estruturado imprime a
 * derivada como chamada `diff` (o mathjs não tem operador de derivada). O
 * classificador ainda converte as linhas pelo legado, mas o contrato destes
 * extratores passa a cobrir as DUAS formas — é o que a virada do F4.5 exige.
 */
const DIFF_DERIVATIVE_PATTERN = 'diff\\(([a-zA-Z_][a-zA-Z0-9_]*),([a-zA-Z_][a-zA-Z0-9_]*),(\\d+)\\)';

/**
 * A AST diz que existe derivada ORDINÁRIA dessa ordem?
 *
 * `true`/`false` quando a AST foi lida; `null` quando não há informação (o parser
 * não entendeu, ou a equação não tem derivada nenhuma). A diferença importa:
 * `false` RECUSA o candidato; `null` deixa o fluxo seguir como sempre.
 *
 * Existe porque a forma `diff(…)` NÃO distingue derivada parcial de ordinária (o
 * printer escreve as duas igual): sem esta guarda, a EDP do calor
 * (`∂u/∂t = α ∂²u/∂x²`) também seria oferecida como EDO de 2ª ordem.
 */
export function ordinaryDerivativeStatus(source, order) {
  if (!source) return null;
  try {
    const features = typeof source === 'string' ? featuresFromLatex(source) : source;
    if (!features) return null;
    const derivatives = features.derivatives || [];
    if (derivatives.length === 0) return null;
    return derivatives.some((derivative) => derivative.order === order && !derivative.partial);
  } catch {
    return null;
  }
}

/**
 * Features da AST para a EDO que está sendo reconhecida (F3.2d).
 *
 * O texto que chega aqui (`combined`) é o resultado do pipeline LEGADO
 * (`dy/dt`, `d^2y/dt^2`, `y''`), e o reconhecimento era 100% regex sobre ele. A
 * AST do LaTeX ORIGINAL diz a mesma coisa por ESTRUTURA — ordem, incógnita
 * (`argument`) e variável independente — então ela passa a decidir quando o
 * parser entende a equação; a regex continua como fallback.
 */
/** Features (ou o próprio LaTeX) → dica de derivada de ordem `order`. */
export function odeDerivativeHint(source, order) {
  try {
    const features = typeof source === 'string' ? featuresFromLatex(source) : source;
    const found = (features?.derivatives || []).find(
      (derivative) => derivative.order === order && !derivative.partial && derivative.argument,
    );
    if (!found) return null;
    return { order: found.order, argument: found.argument, variable: found.variable };
  } catch {
    return null;
  }
}

export { hasCompleteOdeInitialCondition } from './candidate-summary.js';

/**
 * Infere a variável independente de uma EDO considerando assinatura textual y(x)/y(t),
 * produtos implícitos (ex.: xy -> x*y), e padrões canônicos da matemática (x para y, t para x).
 */
export function inferOdeIndependentVariable(rhsExpr, depVar, lines, defaultFallback = null) {
  if (lines) {
    const textAll = Array.isArray(lines) ? lines.join(' ') : String(lines);
    const sigMatch = textAll.match(new RegExp(`\\b${depVar}\\s*\\(\\s*([a-zA-Z_][a-zA-Z0-9_]*)\\s*\\)`));
    if (sigMatch && sigMatch[1] && !/^\d/.test(sigMatch[1])) {
      return sigMatch[1];
    }
  }

  const candidateVars = ['x', 't', depVar].filter(Boolean);
  const cleanExpr = String(rhsExpr || '').replace(new RegExp(depVar + "'", 'g'), '');
  const normalized = injectImplicitVars(cleanExpr, candidateVars);
  const freeVars = inferFreeVariables(normalized).filter((v) => v !== depVar && v !== '__dy__');

  if (freeVars.includes('x')) return 'x';
  if (freeVars.includes('t')) return 't';

  const otherFree = freeVars.find((v) => !isArbitraryConstant(v));
  if (otherFree) return otherFree;

  if (defaultFallback) return defaultFallback;
  return depVar === 'x' ? 't' : 'x';
}

/**
 * Isola a derivada de maior ordem: `dy/dt = f` → `(f) - (resto do lado)`.
 *
 * Quando um dos lados é só a derivada (ou só o `0`), a subtração soma um
 * `-(0)`/`(0)-` inútil ao rótulo e à expressão do overlay — `dy/dt = -2y` saía
 * como `(-2*y)-(0)`. Os casos triviais são resolvidos aqui.
 */
export function isolateDerivativeExpression(otherSide, sideWithoutHighest) {
  const other = String(otherSide || '').trim();
  const rest = String(sideWithoutHighest || '').trim();
  if (rest === '0') return `(${other})`;
  if (other === '0') return `-(${rest})`;
  return `(${other})-(${rest})`;
}

/**
 * Determina se uma linha representa condição inicial / PVI para alguma EDO ativa
 * (ex.: y(0) = 0, y'(0) = 4, x(0) = 1) e não uma definição de função / curva independente.
 *
 * A AST decide quando ela entende a NOTAÇÃO (`y(0)`, `y'(0)` e a forma
 * estruturada `y*(0)`, que é o mesmo nó); a regex fica como fallback. Ver
 * `parse/patterns.ts`.
 */
export function isOdeInitialCondition(line, odeCandidates) {
  if (!line || !Array.isArray(odeCandidates) || odeCandidates.length === 0) return false;
  const trimmed = line.trim();
  const math = requireMath();
  for (const ode of odeCandidates) {
    const dep = ode.depVar;
    if (!dep) continue;
    if (initialConditionTimes(trimmed, dep, math) !== null) return true;
    const escapedDep = dep.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const icRegex = new RegExp(`^${escapedDep}('{1,2})?\\s*\\(\\s*[-+]?\\d*\\.?\\d+(?:[eE][-+]?\\d+)?\\s*\\)\\s*=`);
    if (icRegex.test(trimmed)) return true;
  }
  return false;
}

/** Avalia uma expressão mathjs em número finito (ou `null`). */
function finiteNumber(math, expression) {
  if (expression === null || expression === undefined || expression === '') return null;
  try {
    const value = Number(math.evaluate(String(expression)));
    return Number.isFinite(value) ? value : null;
  } catch {
    return null;
  }
}

/**
 * Instante `t0` da condição inicial lida da AST (o argumento de `y(t0)`).
 * `null` quando a linha não é uma condição inicial NUMÉRICA — é o mesmo filtro
 * do extrator legado, que só aceitava o que o mathjs conseguia avaliar.
 */
function initialConditionTimes(line, depVar, math) {
  const shape = detectInitialConditionFromLatex(line, depVar);
  if (!shape) return null;

  const y0Time = finiteNumber(math, shape.y0ArgumentExpr);
  const dy0Time = finiteNumber(math, shape.dy0ArgumentExpr);
  if (y0Time === null && dy0Time === null) return null;

  return { y0Time, dy0Time, shape };
}

export function parseIC(lines, depVar) {
  const math = requireMath();
  let y0Time = null;
  let dy0Time = null;
  let y0 = null;
  let dy0 = null;

  const text = Array.isArray(lines) ? lines.join(', ') : String(lines || '');

  // AST primeiro (F4.5): a notação `y(t0) = y0` é a MESMA na árvore nas duas
  // formas de texto (`y(0) = 1` do legado e `y*(0) = 1` da conversão
  // estruturada), e também não depende de as condições virem em linhas
  // separadas — o texto legado vinha partido por `, \quad`/`\\`.
  const structured = initialConditionTimes(text, depVar, math);
  if (structured) {
    y0Time = structured.y0Time;
    dy0Time = structured.dy0Time;
    y0 = finiteNumber(math, structured.shape.y0Expr);
    dy0 = finiteNumber(math, structured.shape.dy0Expr);
    const hasY0 = y0Time !== null && y0 !== null;
    const hasDy0 = dy0Time !== null && dy0 !== null;
    if (hasY0 || hasDy0) {
      const t0 = hasY0 ? y0Time : dy0Time;
      return {
        t0: t0 ?? 0,
        y0,
        dy0,
        y0Time,
        dy0Time,
        hasY0,
        hasDy0,
        hasConsistentT0: !hasY0 || !hasDy0 || Math.abs(y0Time - dy0Time) < 1e-9
      };
    }
  }

  const reY = new RegExp(depVar + '\\s*\\(\\s*([^)]+)\\s*\\)\\s*=\\s*([^,\\n]+)', 'g');
  let match;
  while ((match = reY.exec(text)) !== null) {
    try {
      const tVal = math.evaluate(match[1].trim());
      const yVal = math.evaluate(match[2].trim());
      if (Number.isFinite(tVal) && Number.isFinite(yVal)) {
        y0Time = tVal;
        y0 = yVal;
      }
    } catch {}
  }

  const reDY = new RegExp(depVar + "'\\s*\\(\\s*([^)]+)\\s*\\)\\s*=\\s*([^,\\n]+)", 'g');
  while ((match = reDY.exec(text)) !== null) {
    try {
      const tVal = math.evaluate(match[1].trim());
      const dyVal = math.evaluate(match[2].trim());
      if (Number.isFinite(tVal) && Number.isFinite(dyVal)) {
        dy0Time = tVal;
        dy0 = dyVal;
      }
    } catch {}
  }

  const hasY0 = y0Time !== null && y0 !== null;
  const hasDy0 = dy0Time !== null && dy0 !== null;
  if (!hasY0 && !hasDy0) return null;

  const t0 = hasY0 ? y0Time : dy0Time;
  const hasConsistentT0 = !hasY0 || !hasDy0 || Math.abs(y0Time - dy0Time) < 1e-9;

  return {
    t0: t0 ?? 0,
    y0,
    dy0,
    y0Time,
    dy0Time,
    hasY0,
    hasDy0,
    hasConsistentT0
  };
}

export function stripTrailingOdeConditionClauses(rhs, depVar) {
  const parts = splitTopLevel(String(rhs || ''), ',').map((part) => part.trim()).filter(Boolean);
  if (parts.length <= 1 || !depVar) return String(rhs || '').trim();

  const escapedDepVar = depVar.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // O `*` opcional cobre a forma ESTRUTURADA (`y*(0) = 1`), em que `y(0)` é o
  // produto que o mathjs entende — o MESMO nó da notação `y(0)`.
  const conditionPattern = new RegExp(`^${escapedDepVar}(?:')?\\s*\\*?\\s*\\(\\s*[^)]+\\s*\\)\\s*=\\s*.+$`);
  const trailingParts = parts.slice(1);
  if (trailingParts.length === 0 || trailingParts.some((part) => !conditionPattern.test(part))) {
    return String(rhs || '').trim();
  }

  return parts[0];
}

export function extractImplicitOde2(combined, lines, hintSource = null) {
  if (!combined.includes('=')) return null;
  const eqIndex = combined.indexOf('=');
  if (eqIndex === -1) return null;
  const lhs = combined.slice(0, eqIndex).trim();
  const rhs = combined.slice(eqIndex + 1).trim();

  const fracRe = /d\^?2\*?\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*\/\s*d([a-zA-Z_][a-zA-Z0-9_]*)\^?2/i;
  const primeRe = /([a-zA-Z_][a-zA-Z0-9_]*)''/;
  const diffRe = new RegExp(DIFF_DERIVATIVE_PATTERN.replace('(\\d+)', '2'));

  const sideHasFracL = fracRe.test(lhs);
  const sideHasFracR = fracRe.test(rhs);
  const sideHasPrimeL = primeRe.test(lhs);
  const sideHasPrimeR = primeRe.test(rhs);
  const sideHasDiffL = diffRe.test(lhs);
  const sideHasDiffR = diffRe.test(rhs);

  if (
    !(sideHasFracL || sideHasFracR || sideHasPrimeL || sideHasPrimeR || sideHasDiffL || sideHasDiffR)
  ) {
    return null;
  }

  const derivativeSide = (sideHasFracL || sideHasPrimeL || sideHasDiffL) ? lhs : rhs;
  const otherSide = derivativeSide === lhs ? rhs : lhs;

  let depVar = null;
  let indepVar = null;
  let sideWithoutHighest = derivativeSide;

  const fracMatch = derivativeSide.match(fracRe);
  const diffMatch = fracMatch ? null : derivativeSide.match(diffRe);
  if (fracMatch) {
    depVar = fracMatch[1];
    indepVar = fracMatch[2];
    sideWithoutHighest = derivativeSide.replace(fracMatch[0], '0');
  } else if (diffMatch) {
    depVar = diffMatch[1];
    indepVar = diffMatch[2];
    sideWithoutHighest = derivativeSide.replace(diffMatch[0], '0');
  } else {
    const primeMatch = derivativeSide.match(primeRe);
    if (!primeMatch) return null;
    depVar = primeMatch[1];
    sideWithoutHighest = derivativeSide.replace(new RegExp(depVar + "''", 'g'), '0');
  }

  // A AST manda: se ela diz que NÃO há derivada ordinária de 2ª ordem (é o caso
  // da EDP, com parciais), este não é candidato de EDO de 2ª ordem.
  if (ordinaryDerivativeStatus(hintSource, 2) === false) return null;

  const hint = odeDerivativeHint(hintSource, 2);
  if (hint) {
    depVar = hint.argument;
    if (hint.variable) indepVar = hint.variable;
  }

  const cleanedOtherSide = stripTrailingOdeConditionClauses(otherSide, depVar);
  const rhsIsolated = isolateDerivativeExpression(cleanedOtherSide, sideWithoutHighest);
  const rhsNoPrime = rhsIsolated.replace(new RegExp(depVar + "'", 'g'), '');
  if (!indepVar) {
    indepVar = inferOdeIndependentVariable(rhsNoPrime, depVar, lines, 't');
  }

  const safeRhs = rhsIsolated
    .replace(new RegExp(depVar + "'", 'g'), '__dy__')
    .replace(new RegExp('d' + depVar + '\\s*\\/\\s*d' + indepVar, 'g'), '__dy__')
    // A PRIMEIRA derivada na forma estruturada também vira `__dy__`.
    .replace(new RegExp(DIFF_DERIVATIVE_PATTERN.replace('(\\d+)', '1'), 'g'), '__dy__');

  const ic = parseIC(lines, depVar);
  return {
    type: 'ode_2nd_order',
    expr: injectImplicitVars(safeRhs, [indepVar, depVar, '__dy__']),
    depVar,
    indepVar,
    vars: [indepVar, depVar],
    ic,
    _desc: 'EDO de 2a Ordem'
  };
}

export function extractImplicitOde1(combined, lines, hintSource = null) {
  if (!combined.includes('=')) return null;
  const eqIndex = combined.indexOf('=');
  if (eqIndex === -1) return null;
  const lhs = combined.slice(0, eqIndex).trim();
  const rhs = combined.slice(eqIndex + 1).trim();

  const fracRe = /d([a-zA-Z_][a-zA-Z0-9_]*)\s*\/\s*d([a-zA-Z_][a-zA-Z0-9_]*)/;
  const primeRe = /([a-zA-Z_][a-zA-Z0-9_]*)'(?!')/;
  const diffRe = new RegExp(DIFF_DERIVATIVE_PATTERN.replace('(\\d+)', '1'));

  const sideHasFracL = fracRe.test(lhs);
  const sideHasFracR = fracRe.test(rhs);
  const sideHasPrimeL = primeRe.test(lhs);
  const sideHasPrimeR = primeRe.test(rhs);
  const sideHasDiffL = diffRe.test(lhs);
  const sideHasDiffR = diffRe.test(rhs);

  if (
    !(sideHasFracL || sideHasFracR || sideHasPrimeL || sideHasPrimeR || sideHasDiffL || sideHasDiffR)
  ) {
    return null;
  }

  const derivativeSide = (sideHasFracL || sideHasPrimeL || sideHasDiffL) ? lhs : rhs;
  const otherSide = derivativeSide === lhs ? rhs : lhs;

  let depVar = null;
  let indepVar = null;
  let sideWithoutHighest = derivativeSide;

  const fracMatch = derivativeSide.match(fracRe);
  const diffMatch = fracMatch ? null : derivativeSide.match(diffRe);
  if (fracMatch) {
    depVar = fracMatch[1];
    indepVar = fracMatch[2];
    sideWithoutHighest = derivativeSide.replace(fracMatch[0], '0');
  } else if (diffMatch) {
    depVar = diffMatch[1];
    indepVar = diffMatch[2];
    sideWithoutHighest = derivativeSide.replace(diffMatch[0], '0');
  } else {
    const primeMatch = derivativeSide.match(primeRe);
    if (!primeMatch) return null;
    depVar = primeMatch[1];
    sideWithoutHighest = derivativeSide.replace(new RegExp(depVar + "'(?!')", 'g'), '0');
  }

  if (ordinaryDerivativeStatus(hintSource, 1) === false) return null;

  const hint = odeDerivativeHint(hintSource, 1);
  if (hint) {
    depVar = hint.argument;
    if (hint.variable) indepVar = hint.variable;
  }

  const cleanedOtherSide = stripTrailingOdeConditionClauses(otherSide, depVar);
  const rhsIsolated = isolateDerivativeExpression(cleanedOtherSide, sideWithoutHighest);
  if (!indepVar) {
    indepVar = inferOdeIndependentVariable(rhsIsolated, depVar, lines);
  }

  const ic = parseIC(lines, depVar);
  return {
    type: 'ode_1st_order',
    expr: injectImplicitVars(rhsIsolated, [indepVar, depVar]),
    depVar,
    indepVar,
    vars: [indepVar, depVar],
    ic,
    _desc: 'EDO de 1a Ordem'
  };
}
