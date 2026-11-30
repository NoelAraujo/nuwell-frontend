import type { SimplexProblemIR } from '../../modules/simplex/simplex-ir'
import { latexRelationSymbol, linearConstraintLatex } from '../../shared/linear-notation'
import { variableSymbol } from '../../parse/latex-format'

type SimplexInputLike = {
  vars?: string[]
  decisionVars?: string[]
  matrix?: number[][]
  constraintsCount?: number
  /**
   * Present when the input comes straight from `parseSimplexLatex`, whose
   * compiled tableau is spread together with the raw parser IR (see
   * `simplex-engine.ts`). Used as a fallback source for `decisionVars` when
   * the caller passes that IR without the flattened top-level field.
   */
  ir?: SimplexProblemIR
}

export interface FeasibleRegionConstraint {
  coefficients: [number, number]
  bound: number
  label: string
  /** Quadratic coefficients for curved constraints (circle/ellipse/parabola). Zero for ordinary linear ones. */
  qxx?: number
  qyy?: number
  qxy?: number
}

interface NormalizedConstraint {
  a: number
  b: number
  c: number
  qxx: number
  qyy: number
  qxy: number
  label: string
}

export interface FeasibleRegionPoint {
  x: number
  y: number
  value: number
}

export interface FeasibleRegionModel {
  decisionVars: [string, string]
  objective: [number, number]
  constraints: FeasibleRegionConstraint[]
  allConstraintLabels: string[]
  bounds: { lo: number; hi: number }
  /** Feasible polygon corners (unordered), used for the gradient anchor. */
  vertices: Array<{ x: number; y: number }>
  optimum: FeasibleRegionPoint | null
  /**
   * Set when the maximum isn't a single vertex but a whole edge — every point
   * on it is an optimal solution, not just its two endpoints. Happens when ∇Z
   * is perpendicular to that edge, i.e. the edge is itself one of the level
   * curves. `null` in the ordinary single-vertex case.
   */
  optimalEdge: { from: { x: number; y: number }; to: { x: number; y: number } } | null
  /**
   * Where the objective gradient arrow starts: the midpoint of the binding
   * edge at the optimum — the constraint line the region is pressed against
   * in the growth direction. `null` when there is no optimum vertex.
   */
  gradientAnchor: { x: number; y: number } | null
  xs: number[]
  ys: number[]
  zMask: number[][]
  zObjective: Array<Array<number | null>>
  traces: Array<Record<string, unknown>>
  summary: string
}

const EPSILON = 1e-9
/** Vertices are rounded to 1e-6, so "on the line" needs a looser tolerance. */
const ANCHOR_EPSILON = 1e-5
/**
 * How close two vertices' objective values must be, relative to the value's
 * own size, to count as tied. Scaled by magnitude so it isn't fooled by float
 * noise on a large-Z problem, but stays tight enough that two vertices which
 * are merely close in value — not a genuine alternate-optima edge — are never
 * flagged as one.
 */
const OPTIMUM_TIE_EPSILON = 1e-6

function roundPoint(value: number) {
  return Math.round(value * 1_000_000) / 1_000_000
}

function formatNumber(value: number) {
  if (!Number.isFinite(value)) return '0'
  const rounded = roundPoint(value)
  return Number.isInteger(rounded) ? String(rounded) : String(rounded)
}

function extractDecisionVars(simplexInput: SimplexInputLike): [string, string] | null {
  if (Array.isArray(simplexInput.decisionVars) && simplexInput.decisionVars.length === 2) {
    return [String(simplexInput.decisionVars[0]), String(simplexInput.decisionVars[1])]
  }
  if (Array.isArray(simplexInput.ir?.decisionVars) && simplexInput.ir.decisionVars.length === 2) {
    return [String(simplexInput.ir.decisionVars[0]), String(simplexInput.ir.decisionVars[1])]
  }

  const vars = Array.isArray(simplexInput.vars) ? simplexInput.vars : []
  const decisionVars = vars.filter((variable) => !/^(?:s\d+|x_?s\d+|z)$/i.test(String(variable)))
  if (decisionVars.length !== 2) return null
  return [String(decisionVars[0]), String(decisionVars[1])]
}

function extractConstraints(simplexInput: SimplexInputLike, decisionVars: [string, string]) {
  const matrix = Array.isArray(simplexInput.matrix) ? simplexInput.matrix : []
  const constraintsCount = Number.isInteger(simplexInput.constraintsCount)
    ? Number(simplexInput.constraintsCount)
    : Math.max(0, matrix.length - 1)
  const lastColumnIndex = (matrix[0]?.length || 1) - 1
  const vars = Array.isArray(simplexInput.vars) ? simplexInput.vars : []
  const xIndex = vars.indexOf(decisionVars[0])
  const yIndex = vars.indexOf(decisionVars[1])
  if (xIndex < 0 || yIndex < 0 || lastColumnIndex < 0) return [] as FeasibleRegionConstraint[]

  return matrix
    .slice(0, constraintsCount)
    .map((row) => {
      const coefficients: [number, number] = [Number(row[xIndex] || 0), Number(row[yIndex] || 0)]
      const bound = Number(row[lastColumnIndex] || 0)
      return {
        coefficients,
        bound,
        qxx: 0,
        qyy: 0,
        qxy: 0,
        // Notação compartilhada com o título do "Semiplano / Restrição 2D"
        // (`shared/linear-notation`): sinal, omissão do coeficiente 1 e símbolo
        // da variável são decisão de UM lugar só.
        label: linearConstraintLatex({
          coefficients,
          variables: decisionVars,
          bound,
          op: '<=',
          formatCoefficient: formatNumber,
        }),
      }
    })
    .filter((constraint) => Number.isFinite(constraint.bound))
}

function extractObjective(
  simplexInput: SimplexInputLike,
  decisionVars: [string, string]
): [number, number] | null {
  const matrix = Array.isArray(simplexInput.matrix) ? simplexInput.matrix : []
  if (!matrix.length) return null
  const objectiveRow = matrix[matrix.length - 1]
  const vars = Array.isArray(simplexInput.vars) ? simplexInput.vars : []
  const xIndex = vars.indexOf(decisionVars[0])
  const yIndex = vars.indexOf(decisionVars[1])
  if (xIndex < 0 || yIndex < 0) return null
  return [-Number(objectiveRow[xIndex] || 0), -Number(objectiveRow[yIndex] || 0)]
}

/** `+coeff*symbol`, or null when the coefficient is ~0 — building block for `quadraticConstraintLatex`. */
function formatSignedTerm(coeff: number, symbol: string): string | null {
  if (Math.abs(coeff) < EPSILON) return null
  const sign = coeff < 0 ? '-' : '+'
  const absCoeff = Math.abs(coeff)
  const coeffStr = Math.abs(absCoeff - 1) < EPSILON ? '' : formatNumber(absCoeff)
  return `${sign} ${coeffStr}${symbol}`
}

/** LaTeX for a curved constraint (circle/ellipse/parabola), the quadratic counterpart of `linearConstraintLatex`. */
function quadraticConstraintLatex(params: {
  a: number
  b: number
  qxx: number
  qyy: number
  qxy: number
  bound: number
  variables: [string, string]
  /** Relação original (`<=`, `>=`) — é o que o slide mostra, não a normalizada. */
  op: string
}): string {
  const vx = variableSymbol(params.variables[0])
  const vy = variableSymbol(params.variables[1])
  const parts = [
    formatSignedTerm(params.qxx, `${vx}^2`),
    formatSignedTerm(params.qyy, `${vy}^2`),
    formatSignedTerm(params.qxy, `${vx}${vy}`),
    formatSignedTerm(params.a, vx),
    formatSignedTerm(params.b, vy),
  ].filter((part): part is string => part !== null)

  let lhs = parts.join(' ').trim()
  if (lhs.startsWith('+')) lhs = lhs.slice(1).trim()
  return `${lhs || '0'} ${latexRelationSymbol(params.op)} ${formatNumber(params.bound)}`
}

/**
 * Builds constraints straight from the parser IR instead of the compiled
 * tableau — used when `compileIRToTableau` refused the problem because it
 * has a quadratic/cross term (circle, ellipse, parabola, annulus). Every
 * operator is normalized to `<=` by flipping signs, so the rest of the
 * engine only ever evaluates one inequality direction. Equality constraints
 * define a curve, not an area, so they're skipped here.
 */
function extractConstraintsFromIR(
  ir: SimplexProblemIR,
  decisionVars: [string, string]
): FeasibleRegionConstraint[] {
  const [xVar, yVar] = decisionVars
  const xxKey = `${xVar}^2`
  const yyKey = `${yVar}^2`
  const xyKey = [xVar, yVar].sort((left, right) => left.localeCompare(right)).join('*')

  const constraints: FeasibleRegionConstraint[] = []
  for (const constraint of ir.constraints) {
    if (constraint.operator === '=') continue
    const flip = constraint.operator === '>=' ? -1 : 1
    const terms = constraint.leftTerms

    const originalA = terms[xVar] || 0
    const originalB = terms[yVar] || 0
    const originalQxx = terms[xxKey] || 0
    const originalQyy = terms[yyKey] || 0
    const originalQxy = terms[xyKey] || 0
    const originalBound = constraint.rightBound

    const a = flip * originalA
    const b = flip * originalB
    const qxx = flip * originalQxx
    const qyy = flip * originalQyy
    const qxy = flip * originalQxy
    const bound = flip * originalBound

    if (!Number.isFinite(bound)) continue

    constraints.push({
      coefficients: [a, b],
      bound,
      qxx,
      qyy,
      qxy,
      // O rótulo é o do slide — relação ORIGINAL (`x_1 + x_2 \ge 4`), não a
      // normalizada para `<=` que o motor usa por dentro.
      label: quadraticConstraintLatex({
        a: originalA,
        b: originalB,
        qxx: originalQxx,
        qyy: originalQyy,
        qxy: originalQxy,
        bound: originalBound,
        variables: decisionVars,
        op: constraint.operator,
      }),
    })
  }
  return constraints
}

/**
 * Objective straight from the IR (no compiled tableau available for a
 * non-linear problem). Mirrors `extractObjective`'s sign convention: the
 * rest of the engine always MAXIMIZES the returned vector, so a `min`
 * problem's coefficients are negated here instead of downstream.
 */
function extractObjectiveFromIR(
  ir: SimplexProblemIR | undefined,
  decisionVars: [string, string]
): [number, number] | null {
  if (!ir) return null
  const [xVar, yVar] = decisionVars
  const cx = ir.objectiveTerms[xVar] || 0
  const cy = ir.objectiveTerms[yVar] || 0
  return ir.objectiveType === 'max' ? [cx, cy] : [-cx, -cy]
}

/** `x_1 \ge 0` — a não-negatividade usa a MESMA notação das restrições. */
function nonNegativeLabel(decisionVars: [string, string], index: 0 | 1): string {
  const coefficients: [number, number] = index === 0 ? [1, 0] : [0, 1]
  return linearConstraintLatex({
    coefficients,
    variables: decisionVars,
    bound: 0,
    op: '>=',
    formatCoefficient: formatNumber,
  })
}

function toNormalizedConstraints(
  constraints: FeasibleRegionConstraint[],
  decisionVars: [string, string]
): NormalizedConstraint[] {
  return [
    ...constraints.map((constraint) => ({
      a: constraint.coefficients[0],
      b: constraint.coefficients[1],
      c: constraint.bound,
      qxx: constraint.qxx || 0,
      qyy: constraint.qyy || 0,
      qxy: constraint.qxy || 0,
      label: constraint.label,
    })),
    { a: -1, b: 0, c: 0, qxx: 0, qyy: 0, qxy: 0, label: nonNegativeLabel(decisionVars, 0) },
    { a: 0, b: -1, c: 0, qxx: 0, qyy: 0, qxy: 0, label: nonNegativeLabel(decisionVars, 1) },
  ]
}

function isFeasiblePoint(constraints: NormalizedConstraint[], x: number, y: number) {
  return constraints.every((constraint) => {
    const value =
      constraint.a * x +
      constraint.b * y +
      constraint.qxx * x * x +
      constraint.qyy * y * y +
      constraint.qxy * x * y
    return value <= constraint.c + EPSILON
  })
}

function isLinearConstraint(constraint: NormalizedConstraint) {
  return (
    Math.abs(constraint.qxx) < EPSILON &&
    Math.abs(constraint.qyy) < EPSILON &&
    Math.abs(constraint.qxy) < EPSILON
  )
}

function intersectLines(left: NormalizedConstraint, right: NormalizedConstraint) {
  const det = left.a * right.b - right.a * left.b
  if (Math.abs(det) < EPSILON) return null

  return {
    x: (left.c * right.b - right.c * left.b) / det,
    y: (left.a * right.c - right.a * left.c) / det,
  }
}

/**
 * Polygon corners from pairwise line intersections. Only pairs of purely
 * linear constraints qualify — a curved constraint (circle, ellipse,
 * parabola) has no analytic "corner" with another one, so it's skipped here;
 * the curved boundary itself is drawn separately as a contour trace, and the
 * optimum for a curved region is found by grid search instead of this
 * corner-point search (see `findOptimalFromGrid`).
 */
function computeVertices(constraints: NormalizedConstraint[]) {
  const seen = new Set<string>()
  const vertices: Array<{ x: number; y: number }> = []

  for (let index = 0; index < constraints.length; index += 1) {
    if (!isLinearConstraint(constraints[index])) continue
    for (let innerIndex = index + 1; innerIndex < constraints.length; innerIndex += 1) {
      if (!isLinearConstraint(constraints[innerIndex])) continue
      const point = intersectLines(constraints[index], constraints[innerIndex])
      if (!point) continue
      if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) continue
      if (!isFeasiblePoint(constraints, point.x, point.y)) continue

      const x = roundPoint(point.x)
      const y = roundPoint(point.y)
      const key = `${x}:${y}`
      if (seen.has(key)) continue
      seen.add(key)
      vertices.push({ x, y })
    }
  }

  return vertices
}

function computeBounds(
  constraints: FeasibleRegionConstraint[],
  vertices: Array<{ x: number; y: number }>
) {
  const intercepts: number[] = []
  for (const constraint of constraints) {
    const [a, b] = constraint.coefficients
    if (a > EPSILON) intercepts.push(constraint.bound / a)
    if (b > EPSILON) intercepts.push(constraint.bound / b)
  }

  const maxVertex = vertices.reduce((max, vertex) => Math.max(max, vertex.x, vertex.y), 0)
  const maxIntercept = intercepts.reduce((max, value) => Math.max(max, value), 0)
  const hi = Math.max(6, Math.ceil(Math.max(maxVertex, maxIntercept, 1) + 1.5))
  return { lo: 0, hi }
}

/**
 * Bounding box for a curved feasible region, where linear intercepts/vertex
 * extremes don't apply. Samples a coarse grid over a generous window and
 * takes the bounding box of feasible points, padded — good enough for a
 * visualization (as opposed to an exact analytic bound per conic type).
 */
function computeCurvedBounds(constraints: NormalizedConstraint[]) {
  const RADIUS = 30
  const STEPS = 90
  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity
  let any = false

  for (let i = 0; i <= STEPS; i += 1) {
    const x = (-1 + ((RADIUS + 1) * i) / STEPS)
    for (let j = 0; j <= STEPS; j += 1) {
      const y = -1 + ((RADIUS + 1) * j) / STEPS
      if (!isFeasiblePoint(constraints, x, y)) continue
      any = true
      minX = Math.min(minX, x)
      maxX = Math.max(maxX, x)
      minY = Math.min(minY, y)
      maxY = Math.max(maxY, y)
    }
  }

  if (!any) return { lo: 0, hi: 10 }
  const span = Math.max(maxX, maxY, 1)
  const hi = Math.max(6, Math.ceil(span * 1.2))
  return { lo: 0, hi }
}

function findOptimalFromGrid(
  xs: number[],
  ys: number[],
  zMask: number[][],
  zObjective: Array<Array<number | null>>
): FeasibleRegionPoint | null {
  let best: FeasibleRegionPoint | null = null
  for (let yi = 0; yi < ys.length; yi += 1) {
    for (let xi = 0; xi < xs.length; xi += 1) {
      if (!zMask[yi][xi]) continue
      const value = zObjective[yi][xi]
      if (value === null) continue
      if (!best || value > best.value) {
        best = { x: xs[xi], y: ys[yi], value: roundPoint(value) }
      }
    }
  }
  return best
}

function buildAxisPoints(lo: number, hi: number, count: number) {
  return Array.from({ length: count }, (_, index) => lo + ((hi - lo) * index) / (count - 1))
}

function objectiveValue(objective: [number, number], x: number, y: number) {
  return objective[0] * x + objective[1] * y
}

/**
 * Anchor for the objective gradient arrow.
 *
 * The gradient ∇Z = (c1, c2) is normal to the level curves, so the arrow reads
 * best when it leaves the constraint line that actually blocks the growth: of
 * the constraints active at the optimum, the one whose normal points most
 * along ∇Z. The anchor is the midpoint of that edge — the segment of the
 * constraint line between the two feasible vertices sitting on it.
 */
function computeGradientAnchor(
  constraints: NormalizedConstraint[],
  vertices: Array<{ x: number; y: number }>,
  optimum: FeasibleRegionPoint | null,
  objective: [number, number]
) {
  if (!optimum) return null

  const gradientNorm = Math.hypot(objective[0], objective[1])
  if (gradientNorm < EPSILON) return null

  const active = constraints.filter(
    (constraint) =>
      Math.abs(constraint.a * optimum.x + constraint.b * optimum.y - constraint.c) < ANCHOR_EPSILON
  )
  if (!active.length) return { x: optimum.x, y: optimum.y }

  let binding = active[0]
  let bestAlignment = -Infinity
  for (const constraint of active) {
    const normalNorm = Math.hypot(constraint.a, constraint.b)
    if (normalNorm < EPSILON) continue
    const alignment =
      (constraint.a * objective[0] + constraint.b * objective[1]) / (normalNorm * gradientNorm)
    if (alignment > bestAlignment) {
      bestAlignment = alignment
      binding = constraint
    }
  }

  // Vertices lying on the binding line, ordered along the edge direction.
  const edgeDirection = { x: -binding.b, y: binding.a }
  const onEdge = vertices
    .filter(
      (vertex) => Math.abs(binding.a * vertex.x + binding.b * vertex.y - binding.c) < ANCHOR_EPSILON
    )
    .map((vertex) => ({
      vertex,
      projection: vertex.x * edgeDirection.x + vertex.y * edgeDirection.y,
    }))
    .sort((left, right) => left.projection - right.projection)

  if (onEdge.length < 2) return { x: optimum.x, y: optimum.y }

  const first = onEdge[0].vertex
  const last = onEdge[onEdge.length - 1].vertex
  return { x: roundPoint((first.x + last.x) / 2), y: roundPoint((first.y + last.y) / 2) }
}

/**
 * The vertex or vertices where the objective attains its maximum.
 *
 * A linear objective over a convex polygon is maximised either at a single
 * vertex — the common case — or, when ∇Z happens to be perpendicular to one
 * of the polygon's edges (that edge is itself a level curve of Z), along the
 * WHOLE edge: every point on it is an optimal solution, not just its ends.
 * That second case is reported as `optimalEdge`.
 *
 * Detecting it needs no vector algebra, only the vertex values already being
 * computed: since Z is linear, if two vertices tie at the true maximum,
 * convexity guarantees every point between them ties too — so any two tied
 * vertices already bound an optimal segment. Two vertices tying by
 * coincidence, without lying on a shared level curve, cannot happen for a
 * bounded convex region.
 */
function findOptimalFace(
  vertices: Array<{ x: number; y: number }>,
  objective: [number, number]
): {
  optimum: FeasibleRegionPoint | null
  optimalEdge: { from: { x: number; y: number }; to: { x: number; y: number } } | null
} {
  if (!vertices.length) return { optimum: null, optimalEdge: null }

  let maxValue = -Infinity
  for (const vertex of vertices) {
    maxValue = Math.max(maxValue, objectiveValue(objective, vertex.x, vertex.y))
  }

  const tolerance = OPTIMUM_TIE_EPSILON * Math.max(1, Math.abs(maxValue))
  const tied = vertices.filter(
    (vertex) => Math.abs(objectiveValue(objective, vertex.x, vertex.y) - maxValue) < tolerance
  )

  const optimum: FeasibleRegionPoint = { x: tied[0].x, y: tied[0].y, value: roundPoint(maxValue) }
  if (tied.length < 2) return { optimum, optimalEdge: null }

  // The two tied vertices farthest apart bound the optimal segment. Taking
  // the farthest pair, rather than just the first two found, self-corrects
  // for a redundant constraint that happens to add a vertex strictly between
  // the true endpoints.
  let from = tied[0]
  let to = tied[1]
  let bestDistanceSq = -1
  for (let i = 0; i < tied.length; i += 1) {
    for (let j = i + 1; j < tied.length; j += 1) {
      const dx = tied[i].x - tied[j].x
      const dy = tied[i].y - tied[j].y
      const distanceSq = dx * dx + dy * dy
      if (distanceSq > bestDistanceSq) {
        bestDistanceSq = distanceSq
        from = tied[i]
        to = tied[j]
      }
    }
  }

  // Guard against two "tied" points that round to the same coordinates —
  // a zero-length edge is not an edge.
  if (bestDistanceSq < EPSILON) return { optimum, optimalEdge: null }

  return { optimum, optimalEdge: { from: { x: from.x, y: from.y }, to: { x: to.x, y: to.y } } }
}

function hasTableau(simplexInput: SimplexInputLike) {
  return Array.isArray(simplexInput.matrix) && simplexInput.matrix.length > 0
}

/**
 * O tableau compilado achata toda linha em `<= …` — ele não guarda o operador.
 * Uma restrição `>=` (ou uma igualdade fora da forma padrão com folgas) fica
 * com o sentido invertido quando lida do tableau; só o IR cru do parser
 * carrega a relação original. Quando o IR está presente e o tableau não dá
 * conta, ele é a fonte fiel da região.
 */
function irCarriesRegionOperators(ir: SimplexProblemIR | undefined): boolean {
  if (!ir?.constraints?.length) return false
  if (ir.hasNonlinearConstraints) return true

  const slackForm =
    ir.constraints.every((constraint) => constraint.operator === '=') &&
    (ir.slackVars?.length || 0) === ir.constraints.length
  if (slackForm) return false

  return ir.constraints.some((constraint) => constraint.operator !== '<=')
}

/** Sem tableau só resta o IR; com tableau, só quando o IR tem operador que ele não representa. */
function preferIrConstraints(simplexInput: SimplexInputLike): boolean {
  if (!hasTableau(simplexInput)) return true
  return irCarriesRegionOperators(simplexInput.ir)
}

export function canRenderSimplexFeasibleRegion(simplexInput: SimplexInputLike | null | undefined) {
  if (!simplexInput) return false
  const decisionVars = extractDecisionVars(simplexInput)
  if (!decisionVars) return false
  if (preferIrConstraints(simplexInput)) {
    // Igualdades definem curva, não área — `extractConstraintsFromIR` as ignora.
    return (simplexInput.ir?.constraints || []).some((constraint) => constraint.operator !== '=')
  }
  return extractConstraints(simplexInput, decisionVars).length > 0
}

export function buildSimplexFeasibleRegionModel(
  simplexInput: SimplexInputLike,
  gridSize = 160
): FeasibleRegionModel | null {
  const decisionVars = extractDecisionVars(simplexInput)
  if (!decisionVars) return null

  const useIr = preferIrConstraints(simplexInput)
  if (useIr && !simplexInput.ir) return null

  const constraints = useIr
    ? extractConstraintsFromIR(simplexInput.ir!, decisionVars)
    : extractConstraints(simplexInput, decisionVars)
  const objective = useIr
    ? extractObjectiveFromIR(simplexInput.ir, decisionVars)
    : extractObjective(simplexInput, decisionVars)
  if (!constraints.length || !objective) return null

  const normalizedConstraints = toNormalizedConstraints(constraints, decisionVars)
  const isCurved = normalizedConstraints.some((constraint) => !isLinearConstraint(constraint))
  const vertices = computeVertices(normalizedConstraints)

  let optimum: FeasibleRegionPoint | null
  let optimalEdge: { from: { x: number; y: number }; to: { x: number; y: number } } | null
  let gradientAnchor: { x: number; y: number } | null

  const bounds = isCurved ? computeCurvedBounds(normalizedConstraints) : computeBounds(constraints, vertices)
  const xs = buildAxisPoints(bounds.lo, bounds.hi, gridSize)
  const ys = buildAxisPoints(bounds.lo, bounds.hi, gridSize)
  const zMask: number[][] = []
  const zObjective: Array<Array<number | null>> = []

  for (const y of ys) {
    const maskRow: number[] = []
    const objectiveRow: Array<number | null> = []
    for (const x of xs) {
      const feasible = isFeasiblePoint(normalizedConstraints, x, y)
      maskRow.push(feasible ? 1 : 0)
      objectiveRow.push(feasible ? objectiveValue(objective, x, y) : null)
    }
    zMask.push(maskRow)
    zObjective.push(objectiveRow)
  }

  if (isCurved) {
    // The corner-point theorem behind `findOptimalFace` needs a convex
    // polygon; a curved boundary can put the optimum anywhere along the
    // curve (e.g. a tangency point), so it's found by grid search instead.
    optimum = findOptimalFromGrid(xs, ys, zMask, zObjective)
    optimalEdge = null
    gradientAnchor = optimum ? { x: optimum.x, y: optimum.y } : null
  } else {
    const face = findOptimalFace(vertices, objective)
    optimum = face.optimum
    optimalEdge = face.optimalEdge
    gradientAnchor = computeGradientAnchor(normalizedConstraints, vertices, optimum, objective)
  }

  const traces: Array<Record<string, unknown>> = [
    {
      x: xs,
      y: ys,
      z: zObjective,
      type: 'heatmap',
      zsmooth: false,
      meta: { role: 'objective-heatmap' },
      showscale: true,
      colorbar: { title: 'Z', thickness: 14 },
      hovertemplate: `${decisionVars[0]}=%{x:.3f}<br>${decisionVars[1]}=%{y:.3f}<br>Z=%{z:.3f}<extra></extra>`,
    },
  ]

  constraints.forEach((constraint, index) => {
    const [a, b] = constraint.coefficients
    const qxx = constraint.qxx || 0
    const qyy = constraint.qyy || 0
    const qxy = constraint.qxy || 0
    // The contour at level 0 draws whatever curve f(x,y)=bound is — a
    // straight line when qxx=qyy=qxy=0, but a circle/ellipse/parabola
    // boundary just as naturally when they aren't.
    const z = ys.map((y) =>
      xs.map((x) => qxx * x * x + qyy * y * y + qxy * x * y + a * x + b * y - constraint.bound)
    )
    traces.push({
      x: xs,
      y: ys,
      z,
      type: 'contour',
      showscale: false,
      hoverinfo: 'skip',
      autocontour: false,
      contours: { start: 0, end: 0, size: 1, coloring: 'none', showlabels: false },
      line: { width: 3 },
      meta: { role: 'constraint-line', constraintIndex: index },
      showlegend: false,
    })
  })

  if (optimalEdge) {
    // The connecting segment, drawn under the endpoint markers below — it is
    // what tells the two dots apart from "two unrelated optimal points".
    traces.push({
      x: [optimalEdge.from.x, optimalEdge.to.x],
      y: [optimalEdge.from.y, optimalEdge.to.y],
      type: 'scatter',
      mode: 'lines',
      meta: { role: 'optimal-edge' },
      hoverinfo: 'skip',
      showlegend: false,
    })
  }

  if (optimum) {
    // One optimal vertex: a single marker. A whole optimal edge: a marker on
    // EACH endpoint, so the figure reads as "anywhere between these two",
    // not as one privileged point plus an unexplained line.
    const markerPoints = optimalEdge ? [optimalEdge.from, optimalEdge.to] : [optimum]
    traces.push({
      x: markerPoints.map((point) => point.x),
      y: markerPoints.map((point) => point.y),
      type: 'scatter',
      mode: 'markers',
      marker: { size: 11, symbol: 'circle' },
      meta: { role: 'optimum-marker' },
      hovertemplate: optimalEdge
        ? `Otimo (multiplas solucoes)<br>${decisionVars[0]}=%{x:.3f}<br>${decisionVars[1]}=%{y:.3f}<br>Z=${optimum.value.toFixed(3)}<extra></extra>`
        : `Otimo<br>${decisionVars[0]}=%{x:.3f}<br>${decisionVars[1]}=%{y:.3f}<br>Z=${optimum.value.toFixed(3)}<extra></extra>`,
      showlegend: false,
    })
  }

  const summary = optimalEdge
    ? `Multiplas solucoes otimas ao longo do segmento entre (${decisionVars[0]}=${formatNumber(optimalEdge.from.x)}, ${decisionVars[1]}=${formatNumber(optimalEdge.from.y)}) e (${decisionVars[0]}=${formatNumber(optimalEdge.to.x)}, ${decisionVars[1]}=${formatNumber(optimalEdge.to.y)}), com Z=${formatNumber(optimum!.value)}.`
    : optimum
      ? `Maximo em (${decisionVars[0]}=${formatNumber(optimum.x)}, ${decisionVars[1]}=${formatNumber(optimum.y)}) com Z=${formatNumber(optimum.value)}.`
      : 'Nao foi possivel localizar vertice otimo na regiao factivel.'

  return {
    decisionVars,
    objective,
    constraints,
    allConstraintLabels: normalizedConstraints.map((constraint) => constraint.label),
    bounds,
    vertices,
    optimum,
    optimalEdge,
    gradientAnchor,
    xs,
    ys,
    zMask,
    zObjective,
    traces,
    summary,
  }
}
