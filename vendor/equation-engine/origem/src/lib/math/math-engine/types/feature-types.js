/**
 * Feature types: types that trigger non-visualization actions (limit computation,
 * matrix heatmap rendering). These types run on the frontend only; on the backend,
 * LimitType returns sub-threshold confidence because nerdamer is not available.
 */

import { EquationTypeBase } from '../equation-type-registry.js';
import { requireNerdamer } from '../runtime.js';
import { analyzeLimitInput } from '../../modules/limit-engine.ts';
import { canGenerateMatrixHeatmap } from '../../math-modules/matrix-heatmap.js';
import { extractDeterminantMatrix, extractExplicitMatrixProduct } from '../../modules/matrix-parser.ts';
import { traceFallback } from '../../../monitoring/monitor';

// ── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Mirrors `isLimitAnalysisReady` in slides-math-enhancements.js.
 * Returns true when the limit was actually computed (not just syntactically detected).
 */
function isLimitReady(limitAnalysis) {
  return !!(
    limitAnalysis?.request?.target !== null
    && limitAnalysis?.request?.target !== undefined
    && limitAnalysis?.request?.expressionLatex
    && limitAnalysis?.result?.combined
  );
}

// ── LimitType ────────────────────────────────────────────────────────────────

/**
 * Detects `\lim` expressions and evaluates them client-side via analyzeLimitInput.
 *
 * Backend guard: on Node.js where nerdamer is not loaded, returns confidence 0.1
 * (below the default minConfidence of 0.6) so the type is excluded from the
 * backend's serialized detections. Limit detection is therefore always client-side.
 *
 * NOTE: params.limitAnalysis contains an `evaluator` closure — NOT JSON-serializable.
 * This is intentional; the backend never produces this detection.
 */
export class LimitType extends EquationTypeBase {
  get id() { return 'limit'; }
  get family() { return 'algebra'; }
  get priority() { return 95; }

  detect(latex, _ctx) {
    // Backend guard: nerdamer not available → return sub-threshold confidence.
    try { requireNerdamer(); } catch { return { confidence: 0.1 }; }

    if (!/\\lim/.test(latex)) return { confidence: 0 };

    try {
      const limitAnalysis = analyzeLimitInput({ limitLatex: latex });
      if (isLimitReady(limitAnalysis)) {
        return { confidence: 1.0, params: { limitAnalysis } };
      }
      // Syntactically detected but couldn't compute → below threshold (no button shown)
      return { confidence: 0.3 };
    } catch (error) {
      traceFallback('LimitType.detect', error);
      return { confidence: 0.3 };
    }
  }

  buttonLabel() {
    return 'Resultado do limite';
  }

  excludes() { return []; }
}

// ── MatrixHeatmapType ────────────────────────────────────────────────────────

/**
 * Detects numeric matrices that can be rendered as a heatmap.
 * Excludes all visualization types because a numeric matrix is never a plot target.
 *
 * NOTE: canGenerateMatrixHeatmap does not use DOM and works in both browser and
 * Node.js, so this type is safe for backend serialization.
 */
export class MatrixHeatmapType extends EquationTypeBase {
  get id() { return 'matrix_heatmap'; }
  get family() { return 'matrix'; }
  get priority() { return 90; }

  detect(latex, _ctx) {
    try {
      if (extractDeterminantMatrix(latex)) return { confidence: 0 };
      if (extractExplicitMatrixProduct(latex)) return { confidence: 0 };
      if (!canGenerateMatrixHeatmap(latex)) return { confidence: 0 };
    } catch (error) {
      traceFallback('MatrixHeatmapType.detect', error);
      return { confidence: 0 };
    }
    return { confidence: 1.0, params: { latex } };
  }

  buttonLabel() { return '🟩 Heatmap'; }

  excludes() {
    return [
      'explicit_2d', 'polar', 'surface_3d', 'surface_3d_pm',
      'ode_1st', 'ode_2nd', 'pde_heat',
      'definite_integral', 'indefinite_integral',
      'parametric_2d', 'parametric_3d',
      'vector_field_2d', 'vector_field_3d',
      // Note: does NOT exclude 'gaussian' — augmented matrices should show both
      // heatmap and gaussian elimination buttons.
    ];
  }
}
