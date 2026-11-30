/**
 * default-registry.js — creates and exports the singleton EquationTypeRegistry instance.
 *
 * Registration order within the same priority bucket follows the principle:
 * "higher-certainty types first", so exclusion resolution favors the most
 * specific type when confidences are equal.
 *
 * Usage:
 *   import { defaultRegistry, classifyLatex } from './types/default-registry.js';
 *   const detections = classifyLatex('\\lim_{x \\to 0} \\sin(x)/x');
 */

import { EquationTypeRegistry } from '../equation-type-registry.js';
import { analyzeMathInput } from '../analysis.js';
import { math } from '../../mathInstance.ts';

import { LimitType, MatrixHeatmapType } from './feature-types.js';
import { DeterminantType } from './determinant-type.js';
import { GaussianEliminationType } from './gaussian-type.js';
import { MatrixProductType } from './matrix-product-type.js';
import { RootFindingType } from './root-finding-type.js';
import { SimplexType } from './simplex-type.js';
import { SummationType } from './summation-type.js';
import {
  Explicit2DType,
  PolarType,
  Surface3DType,
  Surface3DPMType,
  ContourMapType,
  Parametric2DType,
  Parametric3DType,
  ParametricSurface3DType,
  LinearConstraintType,
  VectorField2DType,
  VectorField3DType,
  ODE1stOrderType,
  ODE2ndOrderType,
  HeatPDEType,
  DefiniteIntegralType,
  IndefiniteIntegralType,
} from './plot-types.js';

export const defaultRegistry = new EquationTypeRegistry(analyzeMathInput, math);

defaultRegistry
  // ── Feature / algebra types (high certainty, exclusive)
  .register(new LimitType())               // 95
  .register(new DeterminantType())         // 91
  .register(new MatrixHeatmapType())       // 90
  .register(new MatrixProductType())       // 89
  .register(new DefiniteIntegralType())    // 88
  .register(new SimplexType())             // 87
  .register(new IndefiniteIntegralType())  // 86
  .register(new GaussianEliminationType()) // 85
  .register(new HeatPDEType())             // 80
  // EDO não registra dois caminhos: quem é dono da EDO é o overlay de CAMPO
  // (`ode_1st`/`ode_2nd`), que já mostra a Resposta no Tempo integrando a partir
  // do t0 real. O antigo `ODESolutionPlotType` (priority 78) oferecia um segundo
  // botão no menu e integrava com IC fabricado (y(0)=1) numa janela simétrica —
  // ver `solvers/ode-numerical-solver.js`.
  .register(new ODE2ndOrderType())         // 77
  .register(new ODE1stOrderType())         // 75
  .register(new RootFindingType())         // 72
  .register(new SummationType())           // 70
  // ── Visualization types (medium certainty, may coexist)
  .register(new VectorField3DType())       // 57
  .register(new VectorField2DType())       // 55
  .register(new ParametricSurface3DType()) // 53
  .register(new Parametric3DType())        // 52
  .register(new Parametric2DType())        // 50
  .register(new LinearConstraintType())    // 45
  .register(new Surface3DPMType())         // 42
  .register(new Surface3DType())           // 40
  .register(new ContourMapType())          // 39
  .register(new PolarType())               // 30
  // ── Generic fallback
  .register(new Explicit2DType());         // 20

/**
 * Convenience wrapper — classify a LaTeX string with the default registry.
 * @param {string} latex
 * @returns {import('../equation-type-registry.js').DetectionResult[]}
 */
export function classifyLatex(latex) {
  return defaultRegistry.classify(latex);
}

/**
 * Convenience wrapper — serialize classifications to a JSON-safe array.
 * Used by the backend to store in data-math-plot-metadata.
 * @param {string} latex
 * @returns {import('../equation-type-registry.js').SerializedDetection[]}
 */
export function serializeLatexClassification(latex) {
  return defaultRegistry.serializeClassification(latex);
}

/**
 * Deserialize a stored SerializedDetection[] array back into DetectionResult[].
 * Used by the frontend to read pre-computed backend metadata.
 * @param {import('../equation-type-registry.js').SerializedDetection[]} serialized
 * @returns {import('../equation-type-registry.js').DetectionResult[]}
 */
export function deserializeDetections(serialized) {
  return defaultRegistry.deserializeClassification(serialized);
}
