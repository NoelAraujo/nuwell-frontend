export { classifyEquationPlot, classifyLatex, isSupportedRenderType, renderCandidate } from './plotRenderer.js';
export { defaultRegistry } from './origem/src/lib/math/math-engine/types/default-registry.js';
export { gaussianElimination, parseLatexSystem, parseMatrixInput } from './origem/src/lib/math/modules/gaussian/gaussian-core.ts';
export { buildDeterminantSteps, expandDeterminant } from './origem/src/lib/math/modules/determinant/determinant-engine.ts';
export { multiplyMatrices } from './origem/src/lib/math/modules/matrix-product/matrix-product-engine.ts';
export { compileExpression, calculateSteps, computeRoots } from './origem/src/lib/math/modules/newton-raphson/newton-raphson-engine.ts';
export { buildSimplexSteps, parseSimplexLatex } from './origem/src/lib/math/modules/simplex/simplex-engine.ts';
export { buildSimplexFeasibleRegionModel } from './origem/src/lib/math/math-modules/simplex/feasible-region-engine.ts';
export { renderMatrixHeatmapInContainer } from './origem/src/lib/math/math-modules/matrix-heatmap.js';
export { OdeFieldEngine } from './origem/src/lib/math/ode-field/ode-field-engine.js';
export { odeFieldFromCandidate } from './origem/src/lib/math/ode-field/ode-from-candidate.js';
export { VectorFieldEngine } from './origem/src/lib/math/vector-field/vector-field-engine.js';
export { vectorFieldFromCandidate } from './origem/src/lib/math/vector-field/vector-field-from-candidate.js';
export { avaliarExpressao } from './engineMath.js';
export { LIMITES_MOTOR, ErroSegurancaMotor, CODIGOS_SEGURANCA } from './origem/src/lib/math/seguranca/limites.js';
export { getPlotSchemaForType, HEATMAP_SCHEMA, FEASIBLE_SCHEMA, getOdeFieldSchema, getVectorFieldSchema } from './origem/src/components/overlays/shared/figureConfig/figureConfigSchemas.ts';
export { applyOdeFieldConfig } from './origem/src/lib/math/overlays/ode-field/odeFieldConfigApply.ts';
export { DEFAULT_ODE_CONFIG } from './origem/src/lib/math/overlays/ode-field/OdeFieldView.props.ts';
export { DEFAULT_VECTOR_FIELD_CONFIG } from './origem/src/lib/math/overlays/vector-field/VectorFieldView.props.ts';
export { buildFeasibleRegionTraces, buildFeasibleRegionLayout, getFeasibleRegionPaletteScale } from './origem/src/lib/math/shared/feasible-region-plotly.js';

export { renderEngineCandidate, settingsSchema } from './bridge.js';
export { executarAcao } from './actions.js';
import './origem/src/lib/math/ode-field/canvas-tokens.css';
export { candidateNeedsEqualScale } from './origem/src/lib/math/overlays/plot/candidateAspect.ts';

export { detectarIntegralVolume, construirIntegralVolume, estimarIntegralVolume } from './integralVolume.js';

