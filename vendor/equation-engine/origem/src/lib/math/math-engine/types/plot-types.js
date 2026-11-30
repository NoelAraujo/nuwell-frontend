/**
 * Plot types — each type wraps one of the candidate types produced by ExpressionParser.classifyAll().
 * They read from ctx.mathAnalysis (pre-computed by the registry) to avoid redundant calls.
 *
 * Naming note: the `id` strings here intentionally mirror the legacy candidate `type` strings
 * where unambiguous (e.g. 'polar', 'surface_3d'). Where there is a conflict or historical
 * inconsistency we use a normalized id (e.g. 'ode_1st' vs 'ode_1st_order').
 */

import { EquationTypeBase } from '../equation-type-registry.js';
import { analyzeMathInput } from '../analysis.js';
import { detectHeatEquationFromLatex } from '../../parse/patterns';

// ── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Returns the cached mathAnalysis from ctx, or runs analyzeMathInput as a fallback.
 * The registry always populates ctx.mathAnalysis, so the fallback path is only
 * exercised when a type is called in isolation (e.g., test harness or direct use).
 */
function getMathAnalysis(latex, ctx) {
  return ctx?.mathAnalysis ?? analyzeMathInput(String(latex || ''));
}

/**
 * Finds the first candidate of the given legacy type string in the analysis.
 * @param {string} latex
 * @param {object} ctx
 * @param {string} candidateType - legacy type string (e.g. 'line_2d')
 * @returns {object|null}
 */
function findCandidate(latex, ctx, candidateType) {
  const analysis = getMathAnalysis(latex, ctx);
  if (!Array.isArray(analysis?.candidates)) return null;
  return analysis.candidates.find((c) => c.type === candidateType) ?? null;
}

// ── Explicit 2D ──────────────────────────────────────────────────────────────

export class Explicit2DType extends EquationTypeBase {
  get id() { return 'explicit_2d'; }
  get priority() { return 20; }

  detect(latex, ctx) {
    const candidate = findCandidate(latex, ctx, 'line_2d');
    if (!candidate) return { confidence: 0 };
    return { confidence: 0.7, params: { candidate } };
  }

  buttonLabel() { return '📈 Gráfico 2D'; }

  excludes() { return []; }
}

// ── Polar ─────────────────────────────────────────────────────────────────────

export class PolarType extends EquationTypeBase {
  get id() { return 'polar'; }
  get priority() { return 30; }

  detect(latex, ctx) {
    const candidate = findCandidate(latex, ctx, 'polar');
    if (!candidate) return { confidence: 0 };
    return { confidence: 0.9, params: { candidate } };
  }

  buttonLabel() { return '📈 Curva Polar'; }

  excludes() { return []; }
}

// ── Surface 3D ───────────────────────────────────────────────────────────────

export class Surface3DType extends EquationTypeBase {
  get id() { return 'surface_3d'; }
  get priority() { return 40; }

  detect(latex, ctx) {
    const candidate = findCandidate(latex, ctx, 'surface_3d');
    if (!candidate) return { confidence: 0 };
    return { confidence: 0.8, params: { candidate } };
  }

  buttonLabel() { return '📈 Superfície 3D'; }

  excludes() { return []; }
}

// ── Contour Map ───────────────────────────────────────────────────────────────

export class ContourMapType extends EquationTypeBase {
  get id() { return 'contour_map'; }
  get priority() { return 39; }

  detect(latex, ctx) {
    const candidate = findCandidate(latex, ctx, 'surface_3d');
    if (!candidate) return { confidence: 0 };
    return { confidence: 0.7, params: { candidate } };
  }

  buttonLabel() { return 'Mapa de Contorno'; }

  excludes() { return []; }
}

// ── Surface 3D ± ─────────────────────────────────────────────────────────────

export class Surface3DPMType extends EquationTypeBase {
  get id() { return 'surface_3d_pm'; }
  get priority() { return 42; }

  detect(latex, ctx) {
    const candidate = findCandidate(latex, ctx, 'surface_3d_pm');
    if (!candidate) return { confidence: 0 };
    return { confidence: 0.9, params: { candidate } };
  }

  buttonLabel() { return '📈 Superfície 3D (±)'; }

  // Excludes surface_3d as a safety measure; in practice classifyAll never
  // produces both for the same input.
  excludes() { return ['surface_3d']; }
}

// ── Parametric 2D ─────────────────────────────────────────────────────────────
//
// BLOCKER B3 fix: Parametric2DType MUST exclude 'vector_field_2d'.
// For f(t)=(cos t, sin t), classifyAll produces BOTH parametric_2d AND vector_field_2d
// because the vector field detector always adds 'x','y' to vars, giving vars.length=2
// (confidence 0.85). Since isParamVar('t') → confidence=0.9 > 0.85, Parametric2D wins.

export class Parametric2DType extends EquationTypeBase {
  get id() { return 'parametric_2d'; }
  get priority() { return 50; }

  detect(latex, ctx) {
    const candidate = findCandidate(latex, ctx, 'parametric_2d');
    if (!candidate) return { confidence: 0 };
    const isParamVar = ['t', 's', 'u', 'theta'].includes(candidate.indepVar);
    return { confidence: isParamVar ? 0.9 : 0.65, params: { candidate } };
  }

  buttonLabel() { return '📈 Curva Paramétrica 2D'; }

  excludes() { return ['vector_field_2d']; }
}

// ── Parametric 3D ─────────────────────────────────────────────────────────────
// Same B3-class issue: for g(t)=(cos t, sin t, t), classifyAll produces BOTH
// parametric_3d AND vector_field_3d. Exclusion resolves this.

export class Parametric3DType extends EquationTypeBase {
  get id() { return 'parametric_3d'; }
  get priority() { return 52; }

  detect(latex, ctx) {
    const candidate = findCandidate(latex, ctx, 'parametric_3d');
    if (!candidate) return { confidence: 0 };
    const isParamVar = ['t', 's', 'u'].includes(candidate.indepVar);
    return { confidence: isParamVar ? 0.9 : 0.65, params: { candidate } };
  }

  buttonLabel() { return '📈 Curva Paramétrica 3D'; }

  excludes() { return ['vector_field_3d']; }
}

// ── Vector Field 2D ───────────────────────────────────────────────────────────

export class VectorField2DType extends EquationTypeBase {
  get id() { return 'vector_field_2d'; }
  get priority() { return 55; }

  detect(latex, ctx) {
    const candidate = findCandidate(latex, ctx, 'vector_field_2d');
    if (!candidate) return { confidence: 0 };
    const vars = candidate.vars ?? [];
    // For genuine vector fields F(x,y), vars=['x','y'] → high confidence.
    // For parametric tuples f(t), vars=['t','x'] but Parametric2D will win and exclude this.
    return { confidence: vars.length >= 2 ? 0.85 : 0.45, params: { candidate } };
  }

  buttonLabel() { return '📈 Campo Vetorial 2D'; }

  excludes() { return []; }
}

// ── Vector Field 3D ───────────────────────────────────────────────────────────

export class VectorField3DType extends EquationTypeBase {
  get id() { return 'vector_field_3d'; }
  get priority() { return 57; }

  detect(latex, ctx) {
    const candidate = findCandidate(latex, ctx, 'vector_field_3d');
    if (!candidate) return { confidence: 0 };
    const vars = candidate.vars ?? [];
    return { confidence: vars.length >= 3 ? 0.85 : 0.45, params: { candidate } };
  }

  buttonLabel() { return '📈 Campo Vetorial 3D'; }

  excludes() { return []; }
}

// ── ODE 1st Order ─────────────────────────────────────────────────────────────

export class ODE1stOrderType extends EquationTypeBase {
  get id() { return 'ode_1st'; }
  get priority() { return 75; }

  detect(latex, ctx) {
    const candidate = findCandidate(latex, ctx, 'ode_1st_order');
    if (!candidate) return { confidence: 0 };
    return {
      confidence: 1.0,
      params: { candidate, hasIC: !!candidate.ic },
    };
  }

  buttonLabel(params) {
    return params?.hasIC
      ? '🌀 EDO 1ª Ordem — Campo de Direções'
      : '🌀 EDO 1ª Ordem — Campo de Direções';
  }

  excludes() { return ['explicit_2d', 'surface_3d']; }
}

// ── ODE 2nd Order ─────────────────────────────────────────────────────────────

export class ODE2ndOrderType extends EquationTypeBase {
  get id() { return 'ode_2nd'; }
  get priority() { return 77; }

  detect(latex, ctx) {
    const candidate = findCandidate(latex, ctx, 'ode_2nd_order');
    if (!candidate) return { confidence: 0 };
    return {
      confidence: 1.0,
      params: { candidate, hasIC: !!candidate.ic },
    };
  }

  buttonLabel(params) {
    return params?.hasIC
      ? '🌀 EDO 2ª Ordem — Retrato de Fase'
      : '🌀 EDO 2ª Ordem — Retrato de Fase';
  }

  excludes() { return ['ode_1st', 'explicit_2d', 'surface_3d']; }
}

// ── Heat PDE ──────────────────────────────────────────────────────────────────

export class HeatPDEType extends EquationTypeBase {
  get id() { return 'pde_heat'; }
  get priority() { return 80; }

  detect(latex, ctx) {
    const candidate = findCandidate(latex, ctx, 'pde_heat');
    if (candidate) return { confidence: 1.0, params: { candidate } };

    // Fallback estrutural: a forma com `\partial` (e a multiplicação implícita
    // `\alpha u_{xx}`) não é produzida pelo caminho legado. Ver parse/patterns.ts.
    const structuredCandidate = detectHeatEquationFromLatex(latex);
    if (structuredCandidate) return { confidence: 1.0, params: { candidate: structuredCandidate } };

    return { confidence: 0 };
  }

  buttonLabel() { return '📈 EDP — Difusão'; }

  excludes() { return ['ode_1st', 'ode_2nd', 'explicit_2d', 'surface_3d']; }
}

// ── Definite Integral ─────────────────────────────────────────────────────────

export class DefiniteIntegralType extends EquationTypeBase {
  get id() { return 'definite_integral'; }
  get priority() { return 88; }

  detect(latex, ctx) {
    const candidate = findCandidate(latex, ctx, 'definite_integral');
    if (!candidate) return { confidence: 0 };
    return { confidence: 1.0, params: { candidate } };
  }

  buttonLabel() { return '📈 Integral Definida'; }

  excludes() { return ['indefinite_integral', 'explicit_2d']; }
}

// ── Indefinite Integral ───────────────────────────────────────────────────────

export class IndefiniteIntegralType extends EquationTypeBase {
  get id() { return 'indefinite_integral'; }
  get priority() { return 86; }

  detect(latex, ctx) {
    const candidate = findCandidate(latex, ctx, 'indefinite_integral');
    if (!candidate) return { confidence: 0 };
    return { confidence: 1.0, params: { candidate } };
  }

  buttonLabel() { return '📈 Integral Indefinida'; }

  excludes() { return ['explicit_2d']; }
}

// ── Parametric Surface 3D (UV Grid / Spherical) ──────────────────────────────

export class ParametricSurface3DType extends EquationTypeBase {
  get id() { return 'parametric_surface_3d'; }
  get priority() { return 53; }

  detect(latex, ctx) {
    const candidate = findCandidate(latex, ctx, 'parametric_surface_3d');
    if (!candidate) return { confidence: 0 };
    return { confidence: 0.95, params: { candidate } };
  }

  buttonLabel() { return '🌐 Superfície Paramétrica 3D'; }

  excludes() { return ['vector_field_3d', 'explicit_2d']; }
}

// ── Linear Constraint 2D (Linear Programming / Feasible Halfspace) ───────────

export class LinearConstraintType extends EquationTypeBase {
  get id() { return 'linear_constraint'; }
  get priority() { return 45; }

  detect(latex, ctx) {
    const candidate = findCandidate(latex, ctx, 'linear_constraint');
    if (!candidate) return { confidence: 0 };
    return { confidence: 0.9, params: { candidate } };
  }

  buttonLabel() { return '📊 Semiplano / Restrição 2D'; }

  excludes() { return ['explicit_2d']; }
}

