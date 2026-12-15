type Domain = {
  continuous: (a: number, b: number) => boolean;
  sample: (left: number, right: number) => { xs: number[]; ys: (number | null)[]; poles: number[] };
};

const finite = (v: number) => Number.isFinite(v);

/** Domain checks and a gap-aware trace sampler for a scalar function. */
export function createDomain(f: (x: number) => number, df: (x: number) => number): Domain {
  const value = (x: number) => {
    try {
      const y = f(x);
      return finite(y) ? y : NaN;
    } catch {
      return NaN;
    }
  };

  // A fixed, small probe budget keeps this suitable for Newton's per-step guard.
  function continuous(a: number, b: number): boolean {
    if (!finite(a) || !finite(b)) return false;
    if (a === b) return finite(value(a));
    const lo = Math.min(a, b),
      hi = Math.max(a, b),
      width = hi - lo;
    const xs = [lo, lo + width * 0.25, lo + width * 0.5, lo + width * 0.75, hi];
    const ys = xs.map(value);
    if (ys.some((y) => !finite(y))) return false;

    // A pole often has finite samples on both sides. Reject a sign-changing
    // interval when its interior blows up well beyond both endpoint values.
    const endpointScale = Math.max(1, Math.abs(ys[0]), Math.abs(ys[4]));
    const peak = Math.max(Math.abs(ys[1]), Math.abs(ys[2]), Math.abs(ys[3]));
    if (peak > endpointScale * 24) {
      // Refine the peak before classifying it, so a bounded maximum is not a pole.
      let a = lo,
        b = hi;
      for (let i = 0; i < 14; i++) {
        const u = a + (b - a) / 3,
          v = b - (b - a) / 3;
        const fu = Math.abs(value(u)),
          fv = Math.abs(value(v));
        if (!finite(fu) || !finite(fv)) return false;
        if (fu < fv) a = u;
        else b = v;
      }
      const refined = Math.abs(value((a + b) / 2));
      if (!finite(refined) || refined > peak * 64) return false;
    }

    // Compare local derivatives with the secant. This catches smooth-looking
    // finite samples close to asymptotes while allowing steep, monotone roots.
    const secant = (ys[4] - ys[0]) / width;
    if (!finite(secant)) return false;
    const ds = [lo + width * 0.25, lo + width * 0.5, lo + width * 0.75].map((x) => {
      try {
        return df(x);
      } catch {
        return NaN;
      }
    });
    const finiteDs = ds.filter(finite);
    if (finiteDs.length >= 2 && Math.sign(ys[0]) !== Math.sign(ys[4])) {
      const dScale = Math.max(1, Math.abs(secant), ...finiteDs.map(Math.abs));
      const meaningful = finiteDs.filter((d) => Math.abs(d) > dScale * 1e-10);
      if (
        Math.abs(secant) > dScale * 1e-10 &&
        meaningful.length >= 2 &&
        meaningful.every((d) => Math.sign(d) !== Math.sign(secant))
      )
        return false;
    }
    return true;
  }

  function sample(left: number, right: number) {
    const count = 400;
    const xs: number[] = [];
    const ys: (number | null)[] = [];
    const poles: number[] = [];
    if (!finite(left) || !finite(right) || left === right) return { xs, ys, poles };
    const dx = (right - left) / count;
    for (let i = 0; i <= count; i++) {
      const x = left + dx * i;
      const y = value(x);
      const plotted: number | null = finite(y) ? y : null;
      if (i > 0) {
        const prevX = xs[xs.length - 1],
          prevY = ys[ys.length - 1];
        if (prevY !== null && plotted !== null && !continuous(prevX, x)) {
          const pole = (prevX + x) / 2;
          const existing = poles.findIndex((p) => Math.abs(p - pole) <= Math.abs(dx) * 2);
          if (existing < 0) poles.push(pole);
          else poles[existing] = (poles[existing] + pole) / 2;
          // Nulls on both sides make Plotly break the line even if the pole
          // itself does not coincide with a regular grid point.
          xs.push(pole);
          ys.push(null);
        }
      }
      xs.push(x);
      ys.push(plotted);
    }
    for (let i = 1; i < ys.length - 1; i++) {
      if (ys[i] === null && ys[i - 1] !== null && ys[i + 1] !== null && Math.sign(ys[i - 1]!) !== Math.sign(ys[i + 1]!))
        poles.push(xs[i]);
    }
    for (let i = 1; i < ys.length - 1; i++) {
      if (ys[i] !== null || ys[i - 1] === null || ys[i + 1] === null) continue;
      const h = Math.abs(dx) / 128;
      const limit = Math.min(Math.abs(value(xs[i] - h)), Math.abs(value(xs[i] + h)));
      if (
        limit > 16 * Math.max(Math.abs(ys[i - 1]!), Math.abs(ys[i + 1]!)) &&
        !poles.some((p) => Math.abs(p - xs[i]) <= Math.abs(dx))
      )
        poles.push(xs[i]);
    }
    poles.sort((a, b) => a - b);
    return { xs, ys, poles };
  }

  return { continuous, sample };
}
