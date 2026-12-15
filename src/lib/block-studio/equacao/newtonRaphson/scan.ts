export type ScanRoot = { value: number; bracket?: [number, number] };

/** Procura raízes reais numa janela ampla, concentrando amostras perto da origem. */
export function scan(
  f: (x: number) => number,
  df: (x: number) => number,
  continuous: (a: number, b: number) => boolean,
): ScanRoot[] {
  const LIMIT = 1e6;
  const MAX_EVALS = 14_000;
  const MAX_ROOTS = 64;
  const values = new Map<number, number>();
  let evaluations = 0;
  const at = (x: number) => {
    if (values.has(x)) return values.get(x)!;
    if (evaluations >= MAX_EVALS) return NaN;
    evaluations++;
    let y = NaN;
    try {
      y = f(x);
    } catch {
      /* ponto fora do domínio */
    }
    if (!Number.isFinite(y)) y = NaN;
    values.set(x, y);
    return y;
  };
  const roots: ScanRoot[] = [];
  const close = (a: number, b: number) => Math.abs(a - b) <= 2e-9 * Math.max(1, Math.abs(a), Math.abs(b));

  const accept = (x: number, bracket?: [number, number]) => {
    if (!Number.isFinite(x) || Math.abs(x) > LIMIT) return;
    const y = at(x);
    if (!Number.isFinite(y)) return;
    // A tiny residual alone is not evidence of a root: near poles it can be misleading.
    const h = Math.max(1e-7 * Math.max(1, Math.abs(x)), 1e-9);
    const yl = at(x - h),
      yr = at(x + h);
    if (y === 0 && yl === 0 && yr === 0) return; // underflow plateau, not a located zero
    const scale = Math.max(1, Math.min(Math.abs(yl), Math.abs(yr)));
    if (y !== 0 && (!Number.isFinite(scale) || Math.abs(y) > 2e-10 * scale)) return;
    if (!bracket && y !== 0 && Math.abs(y) > Math.max(Math.abs(yl), Math.abs(yr)) * 1e-5) return;
    if (roots.some((r) => close(r.value, x))) return;
    if (y === 0 && Number.isFinite(yl) && Number.isFinite(yr) && yl * yr < 0 && continuous(x - h, x + h))
      bracket = [x - h, x + h];
    roots.push(bracket ? { value: x, bracket } : { value: x });
  };

  const bisect = (left: number, right: number, fl: number, fr: number) => {
    if (!(fl === 0 || fr === 0 || Math.sign(fl) !== Math.sign(fr))) return;
    if (!continuous(left, right)) return;
    const original: [number, number] = [left, right];
    if (fl === 0 && fr === 0) return;
    if (fl === 0) {
      accept(left, original);
      return;
    }
    if (fr === 0) {
      accept(right, original);
      return;
    }
    for (let k = 0; k < 52 && evaluations < MAX_EVALS; k++) {
      const mid = left + (right - left) / 2;
      if (mid === left || mid === right) break;
      const fm = at(mid);
      if (!Number.isFinite(fm)) return;
      if (fm === 0) {
        left = right = mid;
        break;
      }
      if (Math.sign(fm) === Math.sign(fl)) {
        left = mid;
        fl = fm;
      } else {
        right = mid;
      }
      if (right - left <= 4e-13 * Math.max(1, Math.abs(mid))) break;
    }
    const x = left + (right - left) / 2;
    if (continuous(original[0], original[1])) accept(x, original);
  };

  // Dense central scan resolves rapidly oscillating functions such as sin(1000x).
  const xs: number[] = [];
  const centralN = 4096;
  for (let i = 0; i <= centralN; i++) xs.push(-2 + (4 * i) / centralN);
  // Logarithmic wings reach small and large scales without spending a uniform grid over them.
  for (const sign of [-1, 1]) {
    for (let x = 2.05; x <= LIMIT; x *= 1.055) xs.push(sign * x);
    xs.push(sign * LIMIT);
  }
  for (let k = 1; k <= 12; k++) xs.push(10 ** -k, -(10 ** -k));
  xs.sort((a, b) => a - b);

  const intervals = Array.from({ length: xs.length - 1 }, (_, i) => i + 1).sort(
    (a, b) =>
      Math.abs((xs[a - 1] + xs[a]) / 2) - Math.abs((xs[b - 1] + xs[b]) / 2) || xs[b - 1] + xs[b] - (xs[a - 1] + xs[a]),
  );
  for (const i of intervals) {
    if (evaluations >= MAX_EVALS || roots.length >= MAX_ROOTS) break;
    const prevX = xs[i - 1],
      prevY = at(prevX);
    const x = xs[i],
      y = at(x);
    if (!Number.isFinite(prevY) && y === 0) accept(x);
    if (!Number.isFinite(y) && prevY === 0) accept(prevX);
    if (Number.isFinite(prevY) && Number.isFinite(y)) {
      if (y === 0 || prevY === 0 || Math.sign(y) !== Math.sign(prevY)) bisect(prevX, x, prevY, y);
      // Even-multiplicity roots do not change sign. Look for a stationary point in a
      // local valley, then refine it with a bounded Newton iteration.
      if (i + 1 < xs.length && Math.abs(y) <= Math.abs(prevY)) {
        const nextY = at(xs[i + 1]);
        if (Number.isFinite(nextY) && Math.abs(y) <= Math.abs(nextY)) {
          let z = x;
          for (let j = 0; j < 18; j++) {
            let d = NaN;
            try {
              d = df(z);
            } catch {
              /* invalid derivative */
            }
            if (!Number.isFinite(d) || d === 0) break;
            const dz = Math.max(1e-6 * Math.max(1, Math.abs(z)), 1e-8);
            let dd = NaN;
            try {
              dd = (df(z + dz) - df(z - dz)) / (2 * dz);
            } catch {
              /* ignore */
            }
            if (!Number.isFinite(dd) || dd === 0) break;
            const nz = z - d / dd;
            if (
              !Number.isFinite(nz) ||
              Math.abs(nz - z) > Math.max(1, Math.abs(z)) ||
              !continuous(Math.min(z, nz), Math.max(z, nz))
            )
              break;
            if (Math.abs(nz - z) <= 1e-12 * Math.max(1, Math.abs(z))) {
              z = nz;
              break;
            }
            z = nz;
          }
          // Refine the stationary point even when Newton on df contracts slowly.
          let lo = prevX,
            hi = xs[i + 1];
          const slope = df(lo);
          if (Number.isFinite(slope) && slope * df(hi) < 0) {
            for (let j = 0; j < 48; j++) {
              const mid = (lo + hi) / 2,
                v = df(mid);
              if (!Number.isFinite(v)) break;
              z = mid;
              if (v === 0) break;
              if (Math.sign(v) === Math.sign(slope)) lo = mid;
              else hi = mid;
            }
          }
          accept(z);
        }
      }
    }
  }
  return roots.sort((a, b) => Math.abs(a.value) - Math.abs(b.value) || b.value - a.value).slice(0, MAX_ROOTS);
}
