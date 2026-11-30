/**
 * EquationTypeRegistry — core infrastructure for the type-based equation classification system.
 *
 * Architecture overview:
 *   1. Each equation type (Explicit2D, ODE1st, Gaussian, etc.) is a class that extends
 *      EquationTypeBase and implements detect(), buttonLabel(), excludes(), priority, etc.
 *   2. An EquationTypeRegistry holds all registered types and runs them against a LaTeX string.
 *   3. classify(latex) returns DetectionResult[] after resolving mutual exclusions.
 *   4. The backend runs classify() during markdown parsing and stores results as JSON.
 *   5. The frontend reads the pre-computed detections; client-side classify() is a fallback.
 */

import { traceFallback } from '../../monitoring/monitor';
import { validarEntradaLatex } from '../seguranca/limites.js';

/**
 * Base class for all equation types.
 * Subclasses must implement: get id(), buttonLabel(), and detect().
 */
export class EquationTypeBase {
  /** @returns {string} Unique identifier, e.g. 'explicit_2d' */
  get id() { throw new Error(`${this.constructor.name}: id not implemented`); }

  /**
   * Family determines what kind of action the type triggers.
   * @returns {'visualization'|'algebra'|'matrix'}
   */
  get family() { return 'visualization'; }

  /**
   * Sort priority for the context menu (higher = shown first).
   * @returns {number} 0–100
   */
  get priority() { return 50; }

  /**
   * Minimum confidence score (0–1) required for this type to appear in detect results.
   * @returns {number}
   */
  get minConfidence() { return 0.6; }

  /**
   * Detect whether the LaTeX expression matches this type.
   *
   * @param {string} latex - Raw LaTeX string
   * @param {DetectionContext} ctx - Context with shared pre-computed data
   * @returns {{ confidence: number, params?: Record<string, any> }}
   *   confidence: 0.0 = not detected, 1.0 = certain.
   *   params: arbitrary data forwarded to buttonLabel() and to the render action.
   */
  detect(_latex, _ctx) { return { confidence: 0, params: {} }; }

  /**
   * Label for the button shown in the context menu.
   * @param {Record<string, any>} _params - params from detect()
   * @returns {string}
   */
  buttonLabel(_params) { throw new Error(`${this.constructor.name}: buttonLabel not implemented`); }

  /**
   * IDs of types this type should suppress when its confidence is strictly greater.
   * @returns {string[]}
   */
  excludes() { return []; }
}

/**
 * @typedef {Object} DetectionContext
 * @property {string} latex - Raw LaTeX string (same as passed to classify)
 * @property {object} mathAnalysis - Result of analyzeMathInput(latex), cached by the registry
 */

/**
 * @typedef {Object} DetectionResult
 * @property {EquationTypeBase} type
 * @property {number} confidence
 * @property {Record<string, any>} params
 */

/**
 * Serializable form of DetectionResult (what gets stored in JSON).
 * @typedef {Object} SerializedDetection
 * @property {string} typeId
 * @property {number} confidence
 * @property {Record<string, any>} params
 */

const ANALYSIS_CACHE_MAX = 20;

// A instância mathjs do registry fica fora do objeto público: `defaultRegistry`
// é exportado por `entry.js` e não deve entregar `math.evaluate`/`parse` a
// quem só quer classificar. O WeakMap não é enumerável nem acessível por
// propriedade.
const MATH_DO_REGISTRY = new WeakMap();

export class EquationTypeRegistry {
  /**
   * @param {function} analyzeFn - analyzeMathInput(latex) → { plotable, candidates, ... }
   * @param {object} [mathInstance] - mathjs instance for detectors
   */
  constructor(analyzeFn, mathInstance) {
    if (typeof analyzeFn !== 'function') throw new Error('EquationTypeRegistry requires analyzeFn');
    this._analyzeFn = analyzeFn;
    MATH_DO_REGISTRY.set(this, mathInstance);
    this._types = [];
    this._typeById = new Map();
    // Simple LRU-like cache: Map preserves insertion order
    this._cache = new Map();
  }

  /**
   * Register an equation type. Types registered first have higher precedence in tie-breaking
   * when confidence values are equal.
   * @param {EquationTypeBase} type
   * @returns {this}
   */
  register(type) {
    if (!(type instanceof EquationTypeBase)) {
      throw new TypeError('register: argument must be an EquationTypeBase instance');
    }
    if (this._typeById.has(type.id)) {
      throw new Error(`register: duplicate id '${type.id}'`);
    }
    this._types.push(type);
    this._typeById.set(type.id, type);
    return this;
  }

  /**
   * Look up a registered type by its id string.
   * @param {string} id
   * @returns {EquationTypeBase|null}
   */
  getTypeById(id) {
    return this._typeById.get(id) ?? null;
  }

  /**
   * Classify a LaTeX string against all registered types.
   * Returns active DetectionResult[] sorted by priority (descending) after exclusion resolution.
   *
   * @param {string} latex
   * @returns {DetectionResult[]}
   */
  classify(latex) {
    const input = String(latex ?? '').trim();
    if (!input) return [];
    try {
      validarEntradaLatex(input);
    } catch {
      // A API de detecções devolve lista; entrada fora dos limites não é
      // classificada. Quem precisa do motivo usa `classifyEquationPlot`
      // (analysis.js), que devolve a rejeição tipada.
      return [];
    }

    const mathAnalysis = this._getCachedAnalysis(input);
    const ctx = { latex: input, mathAnalysis, math: MATH_DO_REGISTRY.get(this) };

    const detections = [];
    for (const type of this._types) {
      try {
        const result = type.detect(input, ctx);
        const confidence = result?.confidence ?? 0;
        if (confidence >= type.minConfidence) {
          detections.push({ type, confidence, params: result.params ?? {} });
        }
      } catch (error) {
        // Um detector lançar é rotina: cada tipo registrado é testado contra
        // toda equação, e a maioria não reconhece a entrada. A guarda existe
        // para o loop não quebrar — reportar como erro geraria um evento por
        // (equação × tipo).
        traceFallback(`detect:${type?.id ?? 'unknown'}`, error);
      }
    }

    return this._resolveExclusions(detections);
  }

  /**
   * Serialize classify() results to a JSON-safe array.
   * Used by the backend to store in data-math-plot-metadata.
   * @param {string} latex
   * @returns {SerializedDetection[]}
   */
  serializeClassification(latex) {
    return this.classify(latex).map(({ type, confidence, params }) => ({
      typeId: type.id,
      family: type.family ?? 'unknown',
      label: type.buttonLabel(params),
      confidence,
      params,
    }));
  }

  /**
   * Reconstruct DetectionResult[] from a serialized form.
   * Used by the frontend to deserialize backend-computed metadata.
   * @param {SerializedDetection[]} serialized
   * @returns {DetectionResult[]}
   */
  deserializeClassification(serialized) {
    if (!Array.isArray(serialized)) return [];
    const results = [];
    for (const { typeId, confidence, params } of serialized) {
      const type = this.getTypeById(typeId);
      if (type) results.push({ type, confidence, params: params ?? {} });
    }
    // Re-apply sort (the serialized array should already be sorted, but be safe)
    return results.sort((a, b) => b.type.priority - a.type.priority);
  }

  // ─── Private ────────────────────────────────────────────────────────────────

  _resolveExclusions(detections) {
    const excluded = new Set();

    for (const a of detections) {
      if (excluded.has(a.type.id)) continue;
      const excludedIds = a.type.excludes();
      for (const b of detections) {
        if (a === b || excluded.has(b.type.id)) continue;
        if (excludedIds.includes(b.type.id) && a.confidence > b.confidence) {
          excluded.add(b.type.id);
        }
      }
    }

    return detections
      .filter((d) => !excluded.has(d.type.id))
      .sort((a, b) => b.type.priority - a.type.priority);
  }

  _getCachedAnalysis(latex) {
    if (this._cache.has(latex)) return this._cache.get(latex);
    let result;
    try {
      result = this._analyzeFn(latex);
    } catch (_) {
      result = { plotable: false, candidates: [], primaryCandidate: null, rejection: null };
    }
    if (this._cache.size >= ANALYSIS_CACHE_MAX) {
      // Evict oldest
      const firstKey = this._cache.keys().next().value;
      this._cache.delete(firstKey);
    }
    this._cache.set(latex, result);
    return result;
  }
}
