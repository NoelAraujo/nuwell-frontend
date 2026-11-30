import { EquationTypeBase } from '../equation-type-registry.js';
import { parseSimplexLatex } from '../../modules/simplex/simplex-engine.ts';

export class SimplexType extends EquationTypeBase {
  get id() { return 'simplex'; }
  get family() { return 'algebra'; }
  get priority() { return 87; }

  detect(latex, _ctx) {
    const parsed = parseSimplexLatex(latex);
    if (!parsed?.matrix || !Array.isArray(parsed.vars) || !Array.isArray(parsed.basicVars)) {
      return { confidence: 0 };
    }

    return {
      confidence: 0.97,
      params: {
        vars: parsed.vars,
        decisionVars: parsed.decisionVars,
        basicVars: parsed.basicVars,
        matrix: parsed.matrix,
        constraintsCount: parsed.constraintsCount,
        decisionVarCount: parsed.decisionVars.length,
        ir: parsed.ir,
      },
    };
  }

  buttonLabel() {
    return 'Simplex';
  }

  excludes() {
    return [
      'matrix_heatmap',
      'explicit_2d', 'polar', 'surface_3d', 'surface_3d_pm',
      'parametric_2d', 'parametric_3d',
      'vector_field_2d', 'vector_field_3d',
      'ode_1st', 'ode_2nd', 'pde_heat',
      'definite_integral', 'indefinite_integral',
    ];
  }
}