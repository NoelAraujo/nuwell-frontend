/**
 * RootFindingType — detects equations of the form f(x) = 0 (or f(x) = constant).
 * When detected, triggers the Newton-Raphson interactive overlay.
 *
 * Detection criteria:
 *  - Contains the variable x (and no free y/z variables)
 *  - Explicit "= 0" at the end, OR "= <simple number>" (rearranged to LHS - RHS)
 *  - Not a limit, integral, summation, ODE, PDE, or multi-line expression
 *  - LHS is parseable and differentiable by math.js
 *
 * V2 Pattern: receives math.js instance via DetectionContext.math (injected by
 * EquationTypeRegistry constructor), avoiding any globalThis dependency.
 */

import { EquationTypeBase } from '../equation-type-registry.js';
import { toMathJsExpressionMigrating } from '../../equationPipeline';
import { normalizeMathJsExpr } from '../../modules/newton-raphson/newton-raphson-engine.ts';
import { traceFallback } from '../../../monitoring/monitor';
// math.js is received via DetectionContext.math (injected by EquationTypeRegistry)

// ── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Strip LaTeX commands (e.g. \sin, \pi, \sqrt) so we can check for bare
 * variable names without false positives from command names like \psi (→ y) or \xi (→ i).
 */
function stripLatexCommands(src) {
  return String(src || '').replace(/\\[a-zA-Z]+\*?/g, ' ');
}

/**
 * Returns true if the expression contains free y or z variables (other than x).
 * After stripping LaTeX commands, lone "y" or "z" tokens indicate a multi-variable
 * equation that should not be treated as a single-variable root-finding problem.
 *
 * Note: \b[yz]\b misses coefficient-adjacent variables like "3y" because digits
 * are \w — no word boundary exists between "3" and "y". We use letter-only
 * lookbehind/lookahead instead.
 */
function hasFreeMultiVar(latex) {
  const stripped = stripLatexCommands(String(latex || ''));
  return /(?<![a-zA-Z])[yz](?![a-zA-Z])/.test(stripped);
}

/**
 * Returns true if the expression spans multiple lines (aligned, cases, system).
 */
function isMultiLineExpression(latex) {
  return /\\\\|\\begin/.test(String(latex || ''));
}

/**
 * Try to split a LaTeX string into LHS and RHS at a plain "=" sign.
 * Skips LaTeX comparison operators (\leq, \geq, \neq, etc.).
 *
 * Returns the last plain "=" split only when the equation is in the form:
 *   EXPR = 0         → { latexLhs: EXPR, form: 'eq_zero' }
 *   EXPR = <number>  → { latexLhs: EXPR, rhs: <number>, form: 'eq_const' }
 * Returns null for any other form.
 */
function extractExpression(src) {
  // Strip out \leq, \geq, \neq, \approx, \equiv so that "=" after them
  // isn't treated as an equality sign.
  const cleaned = src.replace(/\\(?:leq|geq|neq|approx|equiv|le|ge|ne|sim)\s*/g, '__CMP__');

  // Find all plain "=" that are not part of a LaTeX command.
  // We take the LAST "=" to handle cases like "a = b = 0".
  const parts = cleaned.split('=');
  if (parts.length < 2) return null;

  // Reconstruct LHS from everything before the last "="
  const rhsRaw = parts[parts.length - 1].trim();
  const lhsRaw = parts.slice(0, -1).join('=').replace(/__CMP__/g, '\\leq').trim();

  if (!lhsRaw) return null;

  // Explicit "= 0"
  if (/^0\s*$/.test(rhsRaw)) {
    return { latexLhs: lhsRaw, form: 'eq_zero' };
  }

  // "= <simple decimal number>" — e.g. "= 1", "= -2.5", "= 3,14"
  const numMatch = /^(-?\d+(?:[.,]\d+)?)\s*$/.exec(rhsRaw);
  if (numMatch) {
    const rhs = parseFloat(numMatch[1].replace(',', '.'));
    if (Number.isFinite(rhs)) {
      return { latexLhs: lhsRaw, rhs, form: 'eq_const' };
    }
  }

  return null;
}

// ── RootFindingType ───────────────────────────────────────────────────────────

export class RootFindingType extends EquationTypeBase {
  get id() { return 'root_finding'; }
  get family() { return 'algebra'; }
  get priority() { return 72; }

  detect(latex, ctx) {
    // V2 pattern: receive math.js via context (injected by EquationTypeRegistry)
    const math = ctx?.math;
    const src = String(latex ?? '').trim();

    // ── Quick guards ──────────────────────────────────────────────────────────
    if (!src) return { confidence: 0 };
    if (isMultiLineExpression(src)) return { confidence: 0 };
    if (hasFreeMultiVar(src)) return { confidence: 0 };

    // Reject types handled by specialized detectors
    if (/\\lim\b/.test(src)) return { confidence: 0 };
    if (/\\int\b/.test(src)) return { confidence: 0 };
    if (/\\sum\b/.test(src)) return { confidence: 0 };
    if (/\\prod\b/.test(src)) return { confidence: 0 };

    // ODE/PDE indicators: fractional derivative notation or y'/y''
    if (/\\frac\s*\{\s*d/.test(src)) return { confidence: 0 };
    if (/y'\s*=|y''\s*=/.test(src)) return { confidence: 0 };
    if (/\\partial\b/.test(src)) return { confidence: 0 };

    // Must contain a bare "x" variable (not inside a LaTeX command like \xi or \exp).
    // Note: \bx\b misses coefficient-adjacent variables like "2x" or "3x" because
    // digits are \w characters — no word boundary exists between "2" and "x".
    // LaTeX commands (\xi, \exp, etc.) are already removed by stripLatexCommands,
    // so letter-only lookbehind/lookahead is sufficient and more permissive.
    const stripped = stripLatexCommands(src);
    if (!/(?<![a-zA-Z])x(?![a-zA-Z])/.test(stripped)) return { confidence: 0 };

    // ── Expression extraction ─────────────────────────────────────────────────
    const extracted = extractExpression(src);
    if (!extracted) return { confidence: 0 };

    const { latexLhs, form, rhs } = extracted;

    // ── Convert LHS to math.js string ─────────────────────────────────────────
    let mathJsExpr;
    try {
      // Costura estruturada (W3.4a): o parser estruturado cobre os LHS que o
      // `root-finding-type` envia. A paridade foi medida em
      // `__quality__/limit-root-fallback-parity.test.ts` (18 fragmentos: 14
      // iguais, 4 divergem mas são EQUIVALENTES no mathjs — `e^x` vira `exp(x)`,
      // `\ln` vira `log`). O callback `legacy:` virou código morto e foi
      // removido: o caminho estruturado sempre cobre este consumidor, e a
      // tolerância da costura é devolver a linha crua em fallback.
      const lhsMathJs = normalizeMathJsExpr(
        toMathJsExpressionMigrating(latexLhs, {
          prefer: 'structured',
        }).expression,
      );
      if (!lhsMathJs || lhsMathJs.trim() === '') return { confidence: 0 };
      // Rearrange: f(x) = c → f(x) - c
      mathJsExpr = form === 'eq_const' && typeof rhs === 'number' && rhs !== 0
        ? `(${lhsMathJs})-(${rhs})`
        : lhsMathJs;
    } catch (_) {
      return { confidence: 0 };
    }

    // ── Validate with math.js (parse + symbolic derivative) ───────────────────
    if (!math?.parse) {
      // math.js not available via context — skip (registry should always provide it)
      return { confidence: 0 };
    }

    try {
      const node = math.parse(mathJsExpr);
      // `x` tem de ser símbolo LIVRE na expressão. Sem esta guarda,
      // `x_\theta = 2` (que vira o símbolo único `x_theta`) passaria: a derivada
      // de uma constante em `x` é 0 e o mathjs não reclama — falso positivo.
      const symbols = new Set();
      node.traverse((child) => {
        if (child.isSymbolNode) symbols.add(child.name);
      });
      if (!symbols.has('x')) return { confidence: 0 };

      math.derivative(node, 'x'); // validates differentiability
    } catch (_) {
      return { confidence: 0 };
    }

    const confidence = form === 'eq_zero' ? 0.9 : 0.75;
    const { x0, domain } = _guessInitialPointAndDomain(mathJsExpr, math);
    return {
      confidence,
      params: {
        mathJsExpr,
        x0,
        ...(domain ? { domain } : {}),
      },
    };
  }

  buttonLabel() { return '🔍 Newton-Raphson'; }

  excludes() {
    // Suppress the generic 2D graph button when root-finding is detected.
    // The NR overlay already embeds its own chart, so a separate "2D Graph"
    // button is redundant and confusing.
    return ['explicit_2d'];
  }
}

// ── Heuristic initial guess ───────────────────────────────────────────────────

/**
 * Attempt to pick a reasonable x₀ for Newton-Raphson on simple cases.
 * Receives math.js instance as second arg (V2 pattern).
 */
function _guessInitialPoint(mathJsExpr, mathInstance) {
  if (!mathInstance?.parse) return 1;
  try {
    const compiled = mathInstance.parse(mathJsExpr).compile();
    // Try points [0.5, 1, 2, -1] — use the first finite, non-NaN evaluation
    for (const x0 of [1, 0.5, 2, -1]) {
      let v;
      try {
        const res = compiled.evaluate({ x: x0 });
        v = typeof res?.re === 'number' ? res.re : Number(res);
      } catch {
        // Ponto fora do domínio: a varredura existe justamente para achar um
        // que sirva, então pular é o caminho normal — não um defeito.
        continue;
      }
      if (Number.isFinite(v)) return x0;
    }
  } catch (error) {
    traceFallback('_guessInitialPoint', error, { mathJsExpr });
  }
  return 1;
}

/**
 * Heuristic initial guess + domínio sugerido.
 *
 * Devolve um objeto { x0, domain }. O domain é um range razoável centrado
 * próximo de onde f(x) varia (escaneado por amostras) — serve como entrada
 * pro NewtonRaphsonOverlay abrir a Tela 1 (Mapa de Raízes) com o scanner
 * completo de scanRoots detectando TODAS as raízes automaticamente.
 *
 * Recebe math.js instance como segundo arg (V2 pattern).
 */
export function _guessInitialPointAndDomain(mathJsExpr, mathInstance) {
  const x0 = _guessInitialPoint(mathJsExpr, mathInstance)
  if (!mathInstance?.parse) return { x0, domain: null }

  try {
    const compiled = mathInstance.parse(mathJsExpr).compile()
    // Janela default conservadora
    const DEFAULT_XMIN = -5
    const DEFAULT_XMAX = 5
    // Amostra 80 pontos; acha o range onde f(x) muda de sinal
    const SAMPLES = 80
    const points = []
    for (let i = 0; i <= SAMPLES; i += 1) {
      const x = DEFAULT_XMIN + (i / SAMPLES) * (DEFAULT_XMAX - DEFAULT_XMIN)
      let y
      try {
        const res = compiled.evaluate({ x })
        y = typeof res?.re === 'number' ? res.re : Number(res)
      } catch {
        continue
      }
      if (Number.isFinite(y)) points.push({ x, y })
    }
    if (points.length === 0) return { x0, domain: null }

    let xMin = Math.min(...points.map((p) => p.x))
    let xMax = Math.max(...points.map((p) => p.x))
    // Padding pra incluir contexto antes/depois da curva
    const pad = (xMax - xMin) * 0.1 || 0.5
    xMin -= pad
    xMax += pad
    return {
      x0,
      domain: { xMin, xMax },
    }
  } catch (error) {
    traceFallback('_guessInitialPointAndDomain', error, { mathJsExpr })
    return { x0, domain: null }
  }
}
