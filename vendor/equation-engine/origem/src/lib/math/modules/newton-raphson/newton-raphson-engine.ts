import { requireMath } from '../../math-engine/runtime'

import { traceFallback } from '../../../monitoring/monitor'

export function normalizeMathJsExpr(expr: string) {
  let s = String(expr || '').replace(/\bln\s*\(/g, 'log(')
  // Remove prefixos de função como f(x) = ou y =
  s = s.replace(/^[a-zA-Z]\w*\s*\([^)]*\)\s*=/, '').replace(/^[a-zA-Z]\s*=/, '')
  // Se ainda contiver '=' (ex: EXPR = 0 ou EXPR = C)
  if (s.includes('=')) {
    const parts = s.split('=')
    const lhs = parts[0].trim()
    const rhs = parts.slice(1).join('=').trim()
    if (rhs === '0' || rhs === '') {
      s = lhs
    } else {
      s = `(${lhs}) - (${rhs})`
    }
  }
  return s.trim()
}

export function safeEval(compiled: { evaluate: (scope: { x: number }) => unknown }, xVal: number) {
  try {
    let result: any = compiled.evaluate({ x: xVal })
    if (result && result.im !== undefined && Math.abs(result.im) > 1e-10) return Number.NaN
    if (result && result.re !== undefined) result = result.re
    if (typeof result !== 'number') result = Number(result)
    return result
  } catch {
    // NaN é o contrato de `safeEval`: o chamador itera sobre pontos e trata
    // não-finito como "fora do domínio". Reportar aqui seria um evento por
    // iteração de Newton-Raphson.
    return Number.NaN
  }
}

export function compileExpression(mathJsExpr: string) {
  try {
    const math = requireMath()
    const normalized = normalizeMathJsExpr(String(mathJsExpr || ''))
    const node = math.parse(normalized)
    const derivativeNode = math.derivative(node, 'x')
    return {
      compiledF: node.compile(),
      compiledDF: derivativeNode.compile(),
      dfString: derivativeNode.toString(),
    }
  } catch (error) {
    traceFallback('compileExpression', error, { mathJsExpr })
    return null
  }
}

type NRStatusLocal = 'ok' | 'converged' | 'diverged' | 'out_of_domain' | 'zero_deriv'

/**
 * Nome PÚBLICO do status do passo: é ele que o overlay usa para tipar
 * `NRStep.status`. (Antes vivia no wrapper `newton-raphson-engine-react.ts`, que
 * só re-exportava daqui — o wrapper saiu na consolidação dos gêmeos.)
 */
export type NRStatus = NRStatusLocal

export type NRStep = {
  n: number
  x: number
  fx: number
  dfx: number
  nextX: number
  status: NRStatusLocal
  /**
   * Fator de amortecimento aplicado ao passo (1 = passo de Newton puro).
   * Só é < 1 quando `damped` está ligado e o passo cheio piorava |f|.
   */
  lambda?: number
}

export interface CalculateStepsOptions {
  /**
   * Newton AMORTECIDO (backtracking line search): aceita x_{n+1} só se
   * |f(x_{n+1})| < |f(x_n)|; senão divide o passo pela metade e tenta de novo.
   *
   * É o remédio clássico para o caso em que f'(x_n) ≈ 0 e o passo cheio
   * arremessa a iteração para longe (ex: tan(x) − x a partir de x₀ = −3.2724,
   * onde f' = tan²(x₀) = 0.0173 e o passo puro salta 181 unidades).
   *
   * Desligado por padrão: o método puro é o que a aula ensina, e a divergência
   * é conteúdo, não defeito.
   */
  damped?: boolean
}

/** Nº máximo de reduções do passo antes de desistir (λ mínimo = 2^-MAX). */
const MAX_BACKTRACKS = 30
/** |f(x)| abaixo disto já conta como convergido. */
const CONVERGE_TOL = 1e-8

export function calculateSteps(
  compiledF: { evaluate: (scope: { x: number }) => unknown },
  compiledDF: { evaluate: (scope: { x: number }) => unknown },
  x0: number,
  maxIter = 15,
  options: CalculateStepsOptions = {}
): NRStep[] {
  const { damped = false } = options
  const data: NRStep[] = []
  let currentX = x0

  for (let index = 0; index < maxIter; index += 1) {
    const fx = safeEval(compiledF, currentX)
    const dfx = safeEval(compiledDF, currentX)

    if (Number.isNaN(fx) || Number.isNaN(dfx) || !Number.isFinite(fx) || !Number.isFinite(dfx)) {
      data.push({ n: index, x: currentX, fx, dfx, nextX: Number.NaN, status: 'out_of_domain' })
      break
    }

    if (Math.abs(dfx) < 1e-12) {
      data.push({ n: index, x: currentX, fx, dfx, nextX: currentX, status: 'zero_deriv' })
      break
    }

    const fullStep = -fx / dfx
    let lambda = 1
    let nextX = currentX + fullStep

    const absFx = Math.abs(fx)
    // Já convergido: nenhum candidato consegue bater |f| ≈ 0, então o
    // backtracking esgotaria as 30 reduções à toa e rotularia como
    // "amortecido" um passo que é apenas o final.
    if (damped && absFx >= CONVERGE_TOL) {
      let improved = false
      for (let k = 0; k < MAX_BACKTRACKS; k += 1) {
        const candidate = currentX + lambda * fullStep
        const fCandidate = safeEval(compiledF, candidate)
        if (Number.isFinite(fCandidate) && Math.abs(fCandidate) < absFx) {
          nextX = candidate
          improved = true
          break
        }
        lambda /= 2
      }
      // Nenhuma redução melhorou |f| (ex: mínimo local). Volta ao passo cheio
      // de Newton — um passo ~0 congelaria a iteração para sempre.
      if (!improved) {
        lambda = 1
        nextX = currentX + fullStep
      }
    }

    if (Math.abs(nextX - currentX) > 1e7 || Number.isNaN(nextX)) {
      data.push({ n: index, x: currentX, fx, dfx, nextX, status: 'diverged', lambda })
      break
    }

    data.push({ n: index, x: currentX, fx, dfx, nextX, status: 'ok', lambda })
    currentX = nextX

    if (absFx < CONVERGE_TOL) {
      data[data.length - 1] = { ...data[data.length - 1], status: 'converged' }
      break
    }
  }

  return data
}

export function computeDomain(steps: Array<{ x: number; nextX: number; fx: number }>, x0: number) {
  const xs = [x0, ...steps.map((step) => step.x), ...steps.map((step) => step.nextX)]
  const ys = [0, ...steps.map((step) => step.fx)]

  const validXs = xs.filter((value) => Number.isFinite(value))
  const validYs = ys.filter((value) => Number.isFinite(value))

  const safeX0 = Number.isFinite(x0) ? x0 : 0
  let minX = Math.max(validXs.length ? Math.min(...validXs) : safeX0, safeX0 - 20)
  let maxX = Math.min(validXs.length ? Math.max(...validXs) : safeX0, safeX0 + 20)
  let minY = validYs.length ? Math.max(Math.min(...validYs), -50) : -5
  let maxY = validYs.length ? Math.min(Math.max(...validYs), 50) : 5

  if (minX >= maxX) {
    minX = x0 - 5
    maxX = x0 + 5
  }
  if (minY >= maxY) {
    minY = -5
    maxY = 5
  }

  const padX = (maxX - minX) * 0.15
  const padY = (maxY - minY) * 0.2

  return {
    domX: [minX - padX, maxX + padX] as [number, number],
    domY: [minY - padY, maxY + padY] as [number, number],
  }
}

/**
 * ============================================================================
 * Multi-root scanning — ported from mockup/src/js/domain-scanner.js
 *
 * Varre o domínio [xMin, xMax] em uma malha fina e detecta todas as raízes
 * (trocas de sinal da função). Para cada raiz encontrada, refina por
 * bisseção e devolve {value, x0} onde x0 é o chute inicial mais distante
 * dentro do domínio (pra trajetória didática ter movimento visível).
 *
 * Mantido separado de calculateSteps/compileExpression pra não regredir
 * callers que dependem do contrato single-root atual (openNewtonRaphson em
 * slidesMathOverlayActions.js, aula-14-newton-raphson-slide-4).
 * ============================================================================
 */

const SCAN_RESOLUTION = 400
const FINE_ITERATIONS = 12
const FALLBACK_TRIES = 30

export interface ScannedRoot {
  value: number
  /** chute inicial sugerido (mais distante da raiz dentro do domínio) */
  x0: number
}

export interface ScanDomain {
  xMin: number
  xMax: number
}

/**
 * Varre o domínio procurando raízes por troca de sinal.
 * Refina cada detecção via bisseção.
 *
 * @param compiledF função compilada de compileExpression
 * @param compiledDF opcional: se fornecido, valida com chutes aleatórios
 *                  quando o scan não detecta nada
 * @param domain janela de busca
 */
export function scanRoots(
  compiledF: { evaluate: (scope: { x: number }) => unknown },
  compiledDF: { evaluate: (scope: { x: number }) => unknown } | null,
  domain: ScanDomain
): ScannedRoot[] {
  const { xMin, xMax } = domain
  const step = (xMax - xMin) / SCAN_RESOLUTION

  const samples: Array<{ x: number; y: number }> = []
  for (let i = 0; i <= SCAN_RESOLUTION; i += 1) {
    const x = xMin + i * step
    const y = safeEval(compiledF, x)
    samples.push({ x, y })
  }

  // 1. Detecta trocas de sinal com tolerância (evita ruído numérico)
  const coarse: number[] = []
  for (let i = 1; i < samples.length; i += 1) {
    const prev = samples[i - 1]
    const curr = samples[i]
    if (!Number.isFinite(prev.y) || !Number.isFinite(curr.y)) continue
    if (Math.abs(prev.y) < 1e-3 || Math.abs(curr.y) < 1e-3) continue
    if (prev.y * curr.y < 0) {
      // Refina via bisseção
      let lo = prev.x
      let hi = curr.x
      let fLo = prev.y
      for (let k = 0; k < FINE_ITERATIONS; k += 1) {
        const mid = (lo + hi) / 2
        const fMid = safeEval(compiledF, mid)
        if (!Number.isFinite(fMid)) break
        if (fLo * fMid < 0) {
          hi = mid
        } else {
          lo = mid
          fLo = fMid
        }
      }
      coarse.push((lo + hi) / 2)
    }
  }

  // 2. Detecta cruzamentos pela tangente do eixo (f(x) ≈ 0)
  for (let i = 1; i < samples.length - 1; i += 1) {
    const curr = samples[i]
    if (!Number.isFinite(curr.y)) continue
    if (Math.abs(curr.y) < 1e-6 && Number.isFinite(safeEval(compiledF, curr.x - step))) {
      const tooClose = coarse.some((v) => Math.abs(v - curr.x) < step * 0.5)
      if (!tooClose) coarse.push(curr.x)
    }
  }

  // 3. Fallback: chutes aleatórios quando o scan falha
  if (coarse.length === 0 && compiledDF) {
    for (let i = 0; i < FALLBACK_TRIES; i += 1) {
      const x = xMin + Math.random() * (xMax - xMin)
      const y = safeEval(compiledF, x)
      if (Number.isFinite(y) && Math.abs(y) < 0.5) {
        coarse.push(x)
        break
      }
    }
  }

  // Deduplica com tolerância
  const unique: number[] = []
  for (const v of coarse) {
    if (!unique.some((u) => Math.abs(u - v) < step * 0.5)) unique.push(v)
  }

  return unique.map((value) => ({ value, x0: pickInitialGuess(compiledF, value, domain) }))
}

/**
 * Para cada raiz, escolhe um chute inicial a uma fração significativa do
 * domínio, garantindo que Newton-Raphson tenha trânsito visível.
 * Pega o candidato com |f| maior (= mais longe da raiz) que ainda seja finito.
 */
export function pickInitialGuess(
  compiledF: { evaluate: (scope: { x: number }) => unknown },
  rootValue: number,
  domain: ScanDomain
): number {
  const span = domain.xMax - domain.xMin
  const offset = Math.max(span * 0.12, 0.5)
  const candidates = [rootValue + offset, rootValue - offset]
  let best = candidates[0]
  let bestDist = -1
  for (const x of candidates) {
    if (x < domain.xMin || x > domain.xMax) continue
    const y = safeEval(compiledF, x)
    if (!Number.isFinite(y)) continue
    const dist = Math.abs(y)
    if (dist > bestDist) {
      bestDist = dist
      best = x
    }
  }
  return best
}

/**
 * Helper alto-nível: recebe { equation, initialGuess, domain? } e devolve
 * - single root (legacy): { steps, root, converged } calculado de initialGuess
 * - multi-root (domain presente): { roots[] } com steps pra cada raiz detectada
 *
 * Usado pelo novo NewtonRaphsonContainer pra decidir qual modo renderizar.
 *
 * O status é re-tipado localmente (`NRStatusLocal`) e reexportado como
 * `NRStatus`; NÃO há dependência do overlay aqui (era o que o wrapper React
 * antigo existia para evitar).
 */

export type RootComputation =
  | {
      mode: 'single'
      equation: string
      initialGuess: number
      steps: Array<{
        n: number
        x: number
        fx: number
        dfx: number
        nextX: number
        status: NRStatusLocal
      }>
      root: number
      converged: boolean
      domain: ReturnType<typeof computeDomain>
    }
  | {
      mode: 'multi'
      equation: string
      initialGuess: number
      roots: Array<{
        value: number
        x0: number
        steps: Array<{
          n: number
          x: number
          fx: number
          dfx: number
          nextX: number
          status: NRStatusLocal
        }>
        converged: boolean
      }>
      domain: ReturnType<typeof computeDomain>
    }

export function computeRoots(
  equation: string,
  initialGuess: number,
  domain?: ScanDomain,
  options: CalculateStepsOptions = {}
): RootComputation | null {
  const compiled = compileExpression(equation)
  if (!compiled?.compiledF) return null

  if (domain && Number.isFinite(domain.xMin) && Number.isFinite(domain.xMax)) {
    const detected = scanRoots(compiled.compiledF, compiled.compiledDF, domain)
    const roots = detected.map((r) => {
      const steps = calculateSteps(compiled.compiledF, compiled.compiledDF, r.x0, 15, options)
      const last = steps[steps.length - 1]
      const converged = last?.status === 'converged'
      return {
        value: r.value,
        x0: r.x0,
        steps,
        converged,
      }
    })
    // domínio global: cobre todas as raízes + passos
    const allSteps = roots.flatMap((r) => r.steps)
    return {
      mode: 'multi',
      equation,
      initialGuess,
      roots,
      domain: computeDomain(allSteps, initialGuess),
    }
  }

  // Modo single-root (legado): preserva comportamento atual
  const steps = calculateSteps(compiled.compiledF, compiled.compiledDF, initialGuess, 15, options)
  const last = steps[steps.length - 1]
  const converged = last?.status === 'converged'
  const root = converged && last ? last.nextX : initialGuess
  return {
    mode: 'single',
    equation,
    initialGuess,
    steps,
    root,
    converged,
    domain: computeDomain(steps, initialGuess),
  }
}
