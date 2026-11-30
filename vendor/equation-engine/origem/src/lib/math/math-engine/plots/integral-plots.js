import { requireMath } from '../runtime.js';
import { resolveIntegralCandidateWithNerdamer } from '../../math-modules/nerdamer-calculus-adapter.js';

function formatApproximateValue(value) {
  if (!Number.isFinite(value)) return null;
  return Number(value.toFixed(6)).toString();
}

function hasExplicitFiniteDomain(domain) {
  return Boolean(
    domain
    && Number.isFinite(domain.lower)
    && Number.isFinite(domain.upper)
    && domain.upper > domain.lower
  );
}

function formatDomainCaption(domain, xMin, xMax) {
  if (hasExplicitFiniteDomain(domain)) {
    const open = domain.lowerInclusive ? '[' : '(';
    const close = domain.upperInclusive ? ']' : ')';
    return `dominio ${open}${domain.lowerExpr}, ${domain.upperExpr}${close}`;
  }
  return `range automatico [${xMin.toFixed(2)}, ${xMax.toFixed(2)}]`;
}

function resolveSampleBounds(domain, xMin, xMax, sampleCount) {
  if (!hasExplicitFiniteDomain(domain)) {
    return { sampleMin: xMin, sampleMax: xMax, displayMin: xMin, displayMax: xMax };
  }

  const span = xMax - xMin;
  const epsilon = Math.min(span / 4, Math.max(span / (sampleCount + 1), 1e-6));
  const sampleMin = domain.lowerInclusive ? xMin : xMin + epsilon;
  const sampleMax = domain.upperInclusive ? xMax : xMax - epsilon;

  return {
    sampleMin: sampleMax > sampleMin ? sampleMin : xMin,
    sampleMax: sampleMax > sampleMin ? sampleMax : xMax,
    displayMin: xMin,
    displayMax: xMax
  };
}

export function attachIntegralPlots(AdvancedPlotEngine) {
  Object.assign(AdvancedPlotEngine.prototype, {
    smartRange(expr, variable) {
      const TWO_PI = 2 * Math.PI;
      const PROBE = 2000;
      const BROAD = 8 * TWO_PI;
      const math = requireMath();

      const samples = [];
      for (let index = 0; index <= PROBE; index += 1) {
        const x = -BROAD / 2 + index * BROAD / PROBE;
        try {
          const y = math.evaluate(expr, { [variable]: x });
          if (Number.isFinite(y) && Math.abs(y) < 1e8) samples.push({ x, y });
        } catch {}
      }
      if (samples.length < 10) return [-10, 10];

      const ys = samples.map((sample) => sample.y);
      const maxAbs = Math.max(...ys.map((value) => Math.abs(value)));
      if (maxAbs < 1e-12) return [-10, 10];

      const crossings = [];
      for (let index = 1; index < samples.length; index += 1) {
        if (samples[index - 1].y * samples[index].y < 0) {
          const xc = samples[index - 1].x + (samples[index].x - samples[index - 1].x) * Math.abs(samples[index - 1].y) / (Math.abs(samples[index - 1].y) + Math.abs(samples[index].y));
          crossings.push(xc);
        }
      }
      if (crossings.length >= 4) {
        const gaps = [];
        for (let index = 1; index < crossings.length; index += 1) gaps.push(crossings[index] - crossings[index - 1]);
        const avgGap = gaps.reduce((sum, value) => sum + value, 0) / gaps.length;
        const estPeriod = avgGap * 2;
        if (estPeriod > 0.05) {
          let start = crossings[0] - 0.3 * estPeriod;
          let end = start + 2.5 * estPeriod;
          if (Math.abs(start) > estPeriod) {
            start = -estPeriod * 0.3;
            end = start + 2.5 * estPeriod;
          }
          return [start, end];
        }
      }

      const threshold = maxAbs * 0.02;
      const active = samples.filter((sample) => Math.abs(sample.y) > threshold);
      if (active.length > 0) {
        const xlo = Math.min(...active.map((sample) => sample.x));
        const xhi = Math.max(...active.map((sample) => sample.x));
        const span = xhi - xlo;
        if (span < BROAD * 0.7) {
          const pad = Math.max(span * 0.4, 1);
          return [xlo - pad, xhi + pad];
        }
      }

      const blockVariance = [];
      for (let block = 0; block < 20; block += 1) {
        const segment = samples.slice(Math.floor(block * samples.length / 20), Math.floor((block + 1) * samples.length / 20));
        if (segment.length === 0) continue;
        const mean = segment.reduce((sum, sample) => sum + sample.y, 0) / segment.length;
        const variance = segment.reduce((sum, sample) => sum + (sample.y - mean) ** 2, 0) / segment.length;
        blockVariance.push({ variance, xMid: segment[Math.floor(segment.length / 2)].x });
      }
      blockVariance.sort((a, b) => b.variance - a.variance);
      if (blockVariance.length > 0) {
        const xCenter = blockVariance[0].xMid;
        const halfSpan = BROAD / (20 * 1.5);
        return [Math.max(-BROAD / 2, xCenter - halfSpan * 3), Math.min(BROAD / 2, xCenter + halfSpan * 3)];
      }
      return [-10, 10];
    },

    simpsonIntegral(expr, variable, a, b, n) {
      const math = requireMath();
      let slices = n;
      if (slices % 2 !== 0) slices += 1;
      const h = (b - a) / slices;
      let sum = 0;
      for (let index = 0; index <= slices; index += 1) {
        const xv = a + index * h;
        let y = 0;
        try {
          y = math.evaluate(expr, { [variable]: xv });
          if (!Number.isFinite(y)) y = 0;
        } catch {}
        const coeff = (index === 0 || index === slices) ? 1 : (index % 2 === 0 ? 2 : 4);
        sum += coeff * y;
      }
      return (h / 3) * sum;
    },

    indefiniteIntegral(candidate) {
      const math = requireMath();
      const theme = this.getPlotTheme();
      const expr = candidate.expr;
      const variable = candidate.indepVar;
      const symbolic = resolveIntegralCandidateWithNerdamer(candidate);
      const explicitDomain = hasExplicitFiniteDomain(candidate.domain) ? candidate.domain : null;
      let xMin;
      let xMax;
      if (explicitDomain) {
        xMin = explicitDomain.lower;
        xMax = explicitDomain.upper;
      } else {
        [xMin, xMax] = this.smartRange(expr, variable);
      }
      if (!explicitDomain && xMax - xMin < 2) {
        const mid = (xMin + xMax) / 2;
        xMin = mid - 1;
        xMax = mid + 1;
      }

      const sampleCount = 1200;
      const bounds = resolveSampleBounds(explicitDomain, xMin, xMax, sampleCount);
      const step = (bounds.sampleMax - bounds.sampleMin) / sampleCount;
      const xRaw = [];
      const yRaw = [];
      for (let index = 0; index <= sampleCount; index += 1) {
        const x = bounds.sampleMin + index * step;
        xRaw.push(x);
        try {
          const y = math.evaluate(expr, { [variable]: x });
          yRaw.push(Number.isFinite(y) ? y : null);
        } catch {
          yRaw.push(null);
        }
      }

      const finite = yRaw.filter((value) => value !== null).map((value) => Math.abs(value)).sort((a, b) => a - b);
      const medianAbs = finite.length ? finite[Math.floor(finite.length * 0.75)] : 10;
      const yClamp = Math.max(medianAbs * 6, 2);

      const xArr = [];
      const fArr = [];
      for (let index = 0; index <= sampleCount; index += 1) {
        let y = yRaw[index];
        if (y !== null && Math.abs(y) > yClamp * 1.5) y = null;
        if (index > 0 && y !== null && fArr[fArr.length - 1] !== null) {
          const prev = fArr[fArr.length - 1];
          if (Math.abs(y - prev) > yClamp * 1.2) {
            xArr.push(xRaw[index]);
            fArr.push(null);
          }
        }
        xArr.push(xRaw[index]);
        fArr.push(y);
      }

      const fPos = fArr.map((value) => value === null ? null : (value >= 0 ? value : 0));
      const fNeg = fArr.map((value) => value === null ? null : (value < 0 ? value : 0));
      const hasNeg = fArr.some((value) => value !== null && value < 0);
      const visible = fArr.filter((value) => value !== null);
      const yDataMin = visible.length ? Math.min(...visible) : -1;
      const yDataMax = visible.length ? Math.max(...visible) : 1;
      const pad = Math.max((yDataMax - yDataMin) * 0.12, 0.1);
      const domainCaption = formatDomainCaption(explicitDomain, xMin, xMax);
      const titleText = symbolic
        ? `∫ ${expr} d${variable} = ${symbolic.text} + C - ${domainCaption}`
        : `∫ ${expr} d${variable} - ${domainCaption}`;

      return this.plot([
        { x: xArr, y: fPos, type: 'scatter', mode: 'none', fill: 'tozeroy', fillcolor: theme.positiveFill, name: 'f(x) ≥ 0', line: { color: 'transparent' } },
        { x: xArr, y: fNeg, type: 'scatter', mode: 'none', fill: 'tozeroy', fillcolor: theme.negativeFill, name: 'f(x) < 0', showlegend: hasNeg, line: { color: 'transparent' } },
        { x: xArr, y: fArr, type: 'scatter', mode: 'lines', name: `f(${variable}) = ${expr}`, line: { color: theme.primary, width: 3 } }
      ], this.applyWindowToLayout({
        xaxis: { title: variable, range: [bounds.displayMin, bounds.displayMax] },
        yaxis: { title: `f(${variable})`, range: [yDataMin - pad, yDataMax + pad] },
        margin: { t: 32 }
      }));
    },

    definiteIntegral(candidate) {
      const math = requireMath();
      const theme = this.getPlotTheme();
      const expr = candidate.expr;
      const indepVar = candidate.indepVar;
      const symbolic = resolveIntegralCandidateWithNerdamer(candidate);
      let lower;
      let upper;
      try { lower = math.evaluate(candidate.lowerExpr); } catch { throw new Error(`Limite inferior invalido: "${candidate.lowerExpr}"`); }
      try { upper = math.evaluate(candidate.upperExpr); } catch { throw new Error(`Limite superior invalido: "${candidate.upperExpr}"`); }
      if (!Number.isFinite(lower) || !Number.isFinite(upper)) throw new Error('Limites de integracao devem ser finitos.');
      if (lower > upper) throw new Error('O limite inferior nao pode ser maior que o superior.');

      const margin = Math.max((upper - lower) * 0.4, 0.5);
      const xMin = lower - margin;
      const xMax = upper + margin;
      const fullCount = 600;
      const fullStep = (xMax - xMin) / fullCount;
      const xFull = [];
      const yFull = [];
      for (let index = 0; index <= fullCount; index += 1) {
        const xv = xMin + index * fullStep;
        try {
          const y = math.evaluate(expr, { [indepVar]: xv });
          xFull.push(xv);
          yFull.push(Number.isFinite(y) ? y : null);
        } catch {
          xFull.push(xv);
          yFull.push(null);
        }
      }

      const fillCount = 500;
      const fillStep = (upper - lower) / fillCount;
      const xFill = [];
      const yFillPos = [];
      const yFillNeg = [];
      for (let index = 0; index <= fillCount; index += 1) {
        const xv = lower + index * fillStep;
        let y = null;
        try {
          const value = math.evaluate(expr, { [indepVar]: xv });
          if (Number.isFinite(value)) y = value;
        } catch {}
        xFill.push(xv);
        yFillPos.push(y === null ? null : (y >= 0 ? y : 0));
        yFillNeg.push(y === null ? null : (y < 0 ? y : 0));
      }

      const hasSingularSamples = yFull.some((value) => value === null)
        || yFillPos.some((value) => value === null)
        || yFillNeg.some((value) => value === null);
      if (hasSingularSamples && !Number.isFinite(symbolic?.numeric)) {
        throw new Error('Integral definida impropria ou nao resolvida com seguranca neste intervalo.');
      }

      const signedValue = this.simpsonIntegral(expr, indepVar, lower, upper, 1000);
      const hasNegative = yFillNeg.some((value) => value !== null && value < 0);
      const lowerLabel = Number.isInteger(lower) ? lower : lower.toFixed(4).replace(/\.?0+$/, '');
      const upperLabel = Number.isInteger(upper) ? upper : upper.toFixed(4).replace(/\.?0+$/, '');
      const exactLabel = symbolic?.text || null;
      const approxLabel = formatApproximateValue(symbolic?.numeric ?? signedValue);
      let fLower = 0;
      let fUpper = 0;
      try { fLower = math.evaluate(expr, { [indepVar]: lower }); if (!Number.isFinite(fLower)) fLower = 0; } catch {}
      try { fUpper = math.evaluate(expr, { [indepVar]: upper }); if (!Number.isFinite(fUpper)) fUpper = 0; } catch {}
      const yAxisRange = this.fitYRange(yFull) || [-1, 1];
      const titleText = exactLabel
        ? `∫<sub>${lowerLabel}</sub><sup>${upperLabel}</sup> f(${indepVar}) d${indepVar} = ${exactLabel}${approxLabel && approxLabel !== exactLabel ? ` ≈ <b>${approxLabel}</b>` : ''}`
        : `∫<sub>${lowerLabel}</sub><sup>${upperLabel}</sup> f(${indepVar}) d${indepVar} = <b>${signedValue.toFixed(6)}</b>`;

      return this.plot([
        { x: xFill, y: yFillPos, type: 'scatter', mode: 'none', fill: 'tozeroy', fillcolor: theme.positiveFill, name: 'Area ≥ 0', showlegend: true, line: { color: 'transparent' } },
        { x: xFill, y: yFillNeg, type: 'scatter', mode: 'none', fill: 'tozeroy', fillcolor: theme.negativeFill, name: 'Area < 0', showlegend: hasNegative, line: { color: 'transparent' } },
        { x: xFull, y: yFull, type: 'scatter', mode: 'lines', name: `f(${indepVar}) = ${expr}`, line: { color: theme.primary, width: 3 } },
        { x: [lower], y: [0], type: 'scatter', mode: 'markers', name: `a = ${candidate.lowerExpr}`, marker: { color: theme.danger, size: 9, symbol: 'line-ns', line: { width: 2, color: theme.danger } }, showlegend: false },
        { x: [upper], y: [0], type: 'scatter', mode: 'markers', name: `b = ${candidate.upperExpr}`, marker: { color: theme.danger, size: 9, symbol: 'line-ns', line: { width: 2, color: theme.danger } }, showlegend: false }
      ], this.applyWindowToLayout({
        xaxis: { title: indepVar },
        yaxis: { title: `f(${indepVar})`, range: yAxisRange },
        shapes: [
          { type: 'line', x0: lower, x1: lower, y0: Math.min(0, fLower), y1: fLower, line: { color: theme.danger, width: 2, dash: 'dot' } },
          { type: 'line', x0: upper, x1: upper, y0: Math.min(0, fUpper), y1: fUpper, line: { color: theme.danger, width: 2, dash: 'dot' } }
        ],
        margin: { t: 32 }
      }));
    }
  });
}