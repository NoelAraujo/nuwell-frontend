export type Step = {
  n: number;
  x: number;
  y: number;
  d: number;
  nx: number;
  method: string;
  detail?: string;
};

type Pair = { x: number; y: number };
const MAX_STEPS = 80;
const MAX_ABS_X = 1e12;
const abs = Math.abs;

function evaluate(f: (x: number) => number, x: number): number {
  try {
    const y = f(x);
    return Number.isFinite(y) ? y : NaN;
  } catch {
    return NaN;
  }
}

function signChange(a: number, b: number): boolean {
  return a !== 0 && b !== 0 && Math.sign(a) !== Math.sign(b);
}

function close(a: number, b: number, eps: number): boolean {
  return abs(a - b) <= eps * Math.max(1, abs(a), abs(b));
}

function validPair(f: (x: number) => number, x: number): Pair | undefined {
  if (!Number.isFinite(x) || abs(x) > MAX_ABS_X) return;
  const y = evaluate(f, x);
  return Number.isFinite(y) ? { x, y } : undefined;
}

/** Interpolação de Brent (secante ou inversa quadrática) com bisseção segura. */
function bracketCandidate(a: Pair, b: Pair, c?: Pair) {
  let x = NaN;
  if (c && a.y !== b.y && a.y !== c.y && b.y !== c.y) {
    x =
      (a.x * b.y * c.y) / ((a.y - b.y) * (a.y - c.y)) +
      (b.x * a.y * c.y) / ((b.y - a.y) * (b.y - c.y)) +
      (c.x * a.y * b.y) / ((c.y - a.y) * (c.y - b.y));
  } else if (a.y !== b.y) {
    x = b.x - (b.y * (b.x - a.x)) / (b.y - a.y);
  }
  const lo = Math.min(a.x, b.x);
  const hi = Math.max(a.x, b.x);
  // Interpolação perto das bordas tende a estagnar; force bisseção nesse caso.
  let method = 'Brent';
  if (!Number.isFinite(x) || x <= lo + 0.1 * (hi - lo) || x >= hi - 0.1 * (hi - lo)) {
    method = 'Bisseção';
    x = lo + (hi - lo) / 2;
  }
  return { x, method };
}

/**
 * Resolve f(x)=0. O modo clássico usa exclusivamente o passo de Newton.
 * O adaptativo usa Newton amortecido e recupera de falhas por interpolação
 * tipo Brent/bisseção quando há um intervalo válido que contém uma raiz.
 */
export function solve(
  f: (x: number) => number,
  df: (x: number) => number,
  x: number,
  eps: number,
  adaptive: boolean,
  bracket?: [number, number],
  continuous?: (a: number, b: number) => boolean,
): { path: Step[]; root?: number; reason?: string } {
  const path: Step[] = [];
  eps = Number.isFinite(eps) && eps > 0 ? Math.max(eps, Number.EPSILON * 8) : 1e-10;
  if (!Number.isFinite(x) || abs(x) > MAX_ABS_X) return { path, reason: 'Chute inicial fora da faixa numérica.' };

  let current = validPair(f, x);
  if (!current) return { path, reason: 'A função não é finita no chute inicial.' };
  const isolatedZero = (v: number) => {
    const h = 1e-7 * Math.max(1, abs(v));
    return [evaluate(f, v - h), evaluate(f, v + h)].some((y) => Number.isFinite(y) && y !== 0);
  };
  if (current.y === 0)
    return isolatedZero(current.x)
      ? { path, root: current.x }
      : { path, reason: 'Zero não isolado ou limite da precisão numérica.' };

  let left: Pair | undefined;
  let right: Pair | undefined;
  if (adaptive && bracket && Number.isFinite(bracket[0]) && Number.isFinite(bracket[1]) && bracket[0] !== bracket[1]) {
    const p = validPair(f, bracket[0]);
    const q = validPair(f, bracket[1]);
    if (p && q && signChange(p.y, q.y) && (!continuous || safeContinuous(continuous, p.x, q.x))) {
      left = p.x < q.x ? p : q;
      right = p.x < q.x ? q : p;
      // Preserva o chute do usuário; só usa o intervalo se ele estiver dentro dele.
      if (current.x > left.x && current.x < right.x) {
        if (signChange(left.y, current.y)) right = current;
        else if (signChange(current.y, right.y)) left = current;
      }
    }
  }

  let discarded: Pair | undefined;
  let priorX: number | undefined;
  let priorError: number | undefined;
  let previousCorrection: number | undefined;
  const recent: number[] = [current.x];
  let lastReason = 'O método não convergiu no limite de iterações.';

  for (let n = 0; n < MAX_STEPS; n++) {
    const { x: cx, y } = current;
    let d: number;
    try {
      d = df(cx);
    } catch {
      d = NaN;
    }
    const derivativeScale = abs(y) / Math.max(1, abs(cx));
    const derivativeTiny = !Number.isFinite(d) || abs(d) <= Number.EPSILON * 32 * derivativeScale;
    let nx = NaN;
    let method = 'Newton';
    let detail: string | undefined;

    // Modified Newton from the observed error contraction, only when it is stable.
    let multiplicity = 1;
    if (
      adaptive &&
      priorX !== undefined &&
      priorError !== undefined &&
      priorError > 0 &&
      abs(y) < priorError &&
      !derivativeTiny &&
      previousCorrection !== undefined &&
      previousCorrection !== 0
    ) {
      const ratio = abs(y / d) / abs(previousCorrection);
      // Estimate m from the contraction of consecutive Newton corrections.
      if (Number.isFinite(ratio) && ratio > 0.08 && ratio < 0.82) {
        const estimate = 1 / (1 - ratio);
        const integer = Math.round(estimate);
        if (integer >= 2 && abs(estimate - integer) < 0.08) multiplicity = integer;
      }
    }

    if (!derivativeTiny) {
      const correction = (multiplicity * y) / d;
      if (Number.isFinite(correction)) {
        if (!adaptive) {
          nx = cx - y / d;
        } else {
          // Backtracking accepts residual improvement. If local residual is noisy,
          // bracket recovery below supplies a globally safe move.
          let lambda = 1;
          for (let k = 0; k < 12; k++, lambda *= 0.5) {
            const candidate = cx - correction * lambda;
            if (!Number.isFinite(candidate) || abs(candidate) > MAX_ABS_X) continue;
            if (left && right && cx >= left.x && cx <= right.x && (candidate < left.x || candidate > right.x)) continue;
            if (continuous && !safeContinuous(continuous, cx, candidate)) continue;
            const candidateY = evaluate(f, candidate);
            if (Number.isFinite(candidateY) && (abs(candidateY) < abs(y) || candidateY === 0)) {
              nx = candidate;
              method = multiplicity > 1.05 ? 'Newton modificado' : lambda < 1 ? 'Newton amortecido' : 'Newton';
              if (multiplicity > 1.05)
                detail = `Multiplicidade estimada em ${multiplicity}. Fator aplicado ao passo de Newton: ${multiplicity * lambda}.`;
              else if (lambda < 1) detail = `Passo reduzido para ${lambda.toPrecision(3)} para diminuir |f(x)|.`;
              break;
            }
          }
        }
      }
    }

    if (adaptive && (!Number.isFinite(nx) || nx === cx) && left && right) {
      const candidate = bracketCandidate(left, right, discarded);
      if (candidate && (!continuous || safeContinuous(continuous, left.x, right.x))) {
        nx = candidate.x;
        method = candidate.method;
        detail =
          method === 'Bisseção'
            ? 'Usamos o ponto médio do intervalo seguro.'
            : 'Interpolação dentro do intervalo que contém a raiz.';
      }
    }

    if (!Number.isFinite(nx) || abs(nx) > MAX_ABS_X) {
      if (adaptive && !derivativeTiny && !Number.isFinite(nx)) {
        lastReason = 'Nenhum passo seguro reduziu o resíduo.';
        break;
      }
      lastReason = derivativeTiny
        ? 'Derivada nula ou numericamente pequena.'
        : 'O próximo passo saiu da faixa numérica.';
      break;
    }
    if (nx === cx) {
      lastReason = 'Estagnação: o próximo passo não altera x.';
      break;
    }
    if (continuous && !safeContinuous(continuous, cx, nx)) {
      lastReason = 'Intervalo descontínuo detectado entre as iterações.';
      break;
    }

    const next = validPair(f, nx);
    if (!next) {
      lastReason = 'A função não é finita no próximo passo.';
      break;
    }
    path.push({ n, x: cx, y, d, nx, method, detail });
    if (next.y === 0)
      return isolatedZero(nx)
        ? { path, root: nx }
        : { path, reason: 'Zero não isolado ou limite da precisão numérica.' };

    if (adaptive) {
      if (left && right && nx > left.x && nx < right.x) {
        if (signChange(left.y, next.y)) {
          discarded = right;
          right = next;
        } else {
          discarded = left;
          left = next;
        }
      } else if (!left && signChange(y, next.y)) {
        left = nx < cx ? next : current;
        right = nx < cx ? current : next;
      }
    }
    if (abs(next.y) <= eps && close(nx, cx, eps)) return { path, root: nx };
    if (
      abs(next.y) <= eps &&
      Number.isFinite(d) &&
      d !== 0 &&
      abs(next.y / d) <= Number.EPSILON * 8 * Math.max(1, abs(nx))
    )
      return { path, root: nx };
    if (recent.some((v) => close(v, nx, Number.EPSILON * 8))) {
      lastReason = 'Ciclo detectado: as iterações voltaram a um valor anterior.';
      break;
    }
    recent.push(nx);
    if (recent.length > 8) recent.shift();
    if (close(nx, cx, eps * 0.01) && abs(next.y) >= abs(y) * (1 - eps)) {
      lastReason = 'Estagnação sem redução suficiente do resíduo.';
      break;
    }
    priorX = cx;
    priorError = abs(y);
    previousCorrection = method === 'Newton' ? nx - cx : undefined;
    current = next;
  }
  return { path, reason: lastReason };
}

function safeContinuous(test: (a: number, b: number) => boolean, a: number, b: number): boolean {
  try {
    return test(a, b);
  } catch {
    return false;
  }
}
