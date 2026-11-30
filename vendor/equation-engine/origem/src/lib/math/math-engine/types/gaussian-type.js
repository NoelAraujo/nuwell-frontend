/**
 * GaussianEliminationType — detects linear systems that can be solved step-by-step
 * via Gaussian elimination. Uses analyzeGaussianInput from gaussian-detector.js.
 *
 * Excludes visualization types because a linear system should never also show a
 * generic 2D/3D plot button — each line of the system is parsed by analyzeMathInput
 * as a line_2d candidate, which would otherwise appear.
 */

import { EquationTypeBase } from '../equation-type-registry.js';
import { analyzeGaussianInput } from '../../math-modules/gaussian/gaussian-detector.js';
import { traceFallback } from '../../../monitoring/monitor';

export class GaussianEliminationType extends EquationTypeBase {
  get id() { return 'gaussian'; }
  get family() { return 'algebra'; }
  get priority() { return 85; }

  detect(latex, _ctx) {
    let g;
    try {
      g = analyzeGaussianInput(latex);
    } catch (error) {
      traceFallback('GaussianEliminationType.detect', error);
      return { confidence: 0 };
    }
    if (!g?.eligible) return { confidence: 0 };
    return {
      confidence: 0.95,
      params: { gaussianAnalysis: g },
    };
  }

  buttonLabel() { return '🧮 Eliminação gaussiana'; }

  excludes() {
    return [
      'explicit_2d', 'polar',
      'surface_3d', 'surface_3d_pm',
      'parametric_2d', 'parametric_3d',
      'vector_field_2d', 'vector_field_3d',
    ];
  }
}
