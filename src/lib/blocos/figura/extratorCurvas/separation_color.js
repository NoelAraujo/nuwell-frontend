/**
 * separation_color.js — Separação de curvas por COR (K-means sobre RGB).
 *
 * Rota de separação usada quando a imagem tem cores distintas por curva.
 * Extraído de data-extraction.js para permitir uma rota MONO (separation_mono.js)
 * independente para gráficos preto-e-branco (tracejados / marcadores).
 *
 * Anexa ao mesmo objeto Pipeline:
 *   Pipeline.clusterCurves  — segmenta pixels de tinta em K clusters por cor
 *   Pipeline.traceCurves    — traça cada cluster por mediana de coluna
 *
 * Deve ser carregado APÓS data-extraction.js (browser: <script> depois; node: required
 * ao final de data-extraction.js).
 */
import Pipeline from './data-extraction.js';

const _pruneOutliers = (clusters, w, h, plotW, opts = {}) => {
  const spanFrac = opts.pruneSpanFrac ?? 0.05;
  const absMin = opts.pruneAbsMin ?? 40;
  for (const c of clusters) {
    if (!c.pixels || c.pixels.length === 0) continue;
    const set = new Set(c.pixels);
    const seen = new Set();
    let comps = [];
    for (const start of c.pixels) {
      if (seen.has(start)) continue;
      const stack = [start],
        comp = [];
      seen.add(start);
      while (stack.length) {
        const q = stack.pop();
        comp.push(q);
        const x = q % w,
          y = (q - x) / w;
        const D = 3;
        for (let dy = -D; dy <= D; dy++)
          for (let dx = -D; dx <= D; dx++) {
            if (!dx && !dy) continue;
            const nx = x + dx,
              ny = y + dy;
            if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
            const nq = ny * w + nx;
            if (set.has(nq) && !seen.has(nq)) {
              seen.add(nq);
              stack.push(nq);
            }
          }
      }
      let x0 = w,
        x1 = -1,
        y0 = h,
        y1 = -1;
      for (const q of comp) {
        const x = q % w,
          y = (q - x) / w;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
      comps.push({ pixels: comp, count: comp.length, xspan: x1 - x0, yspan: y1 - y0 });
    }
    const totalXMin = c.pixels.reduce((m, p) => Math.min(m, p % w), w);
    const totalXMax = c.pixels.reduce((m, p) => Math.max(m, p % w), 0);
    const totalXSpan = totalXMax - totalXMin;
    const largestComp = comps.reduce((m, k) => (k.count > m.count ? k : m), { count: 0, xspan: 0 });

    let cGap = 12;
    if (totalXSpan >= 0.25 * plotW && largestComp.xspan < 0.15 * plotW) {
      const D = 12;
      cGap = 18;
      seen.clear();
      comps = [];
      for (const start of c.pixels) {
        if (seen.has(start)) continue;
        const stack = [start],
          comp = [];
        seen.add(start);
        while (stack.length) {
          const q = stack.pop();
          comp.push(q);
          const x = q % w,
            y = (q - x) / w;
          for (let dy = -D; dy <= D; dy++)
            for (let dx = -D; dx <= D; dx++) {
              if (!dx && !dy) continue;
              const nx = x + dx,
                ny = y + dy;
              if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
              const nq = ny * w + nx;
              if (set.has(nq) && !seen.has(nq)) {
                seen.add(nq);
                stack.push(nq);
              }
            }
        }
        let x0 = w,
          x1 = -1,
          y0 = h,
          y1 = -1;
        for (const q of comp) {
          const x = q % w,
            y = (q - x) / w;
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (y < y0) y0 = y;
          if (y > y1) y1 = y;
        }
        comps.push({ pixels: comp, count: comp.length, xspan: x1 - x0, yspan: y1 - y0 });
      }
    }
    c.gap = cGap;

    const largest = comps.reduce((m, k) => Math.max(m, k.count), 0);
    const mx = Math.max(c.color.r, c.color.g, c.color.b);
    const mn = Math.min(c.color.r, c.color.g, c.color.b);
    const sat = mx === 0 ? 0 : (mx - mn) / mx;
    const clusterAbsMin = sat >= 0.15 ? 8 : absMin;
    const clusterSpanFrac = sat >= 0.15 ? 0.02 : spanFrac;

    const kept = comps.filter((k) => {
      if (k.count === largest) return true;
      const maxSpan = Math.max(k.xspan, k.yspan);
      return k.count >= clusterAbsMin && maxSpan >= Math.round(clusterSpanFrac * plotW);
    });
    c.droppedPx = c.pixels.length - kept.reduce((s, k) => s + k.count, 0);
    c.dropped = comps.length - kept.length;
    c.pixels = kept.flatMap((k) => k.pixels);
  }
};

// Segmentação por cores (K-means)
Pipeline.clusterCurves = function (imageData, bg, area, opts = {}) {
  const { width: w, height: h, data } = imageData;
  const K = Math.max(1, opts.numCurves || 3);
  const plot = area.plot;

  // Roteamento MONO: figura preto-e-branco de marcadores soltos (scatter) NÃO
  // é caso de cor — o K-means dividiria os pixels pretos arbitrariamente em
  // faixas espaciais (daí os "tracinhos" verticais). Sinaliza method:'markers'
  // para o app cair na rota de marcadores (dispatcher traceCurvesByMarkers ->
  // rota mono). Fica aqui (JS versionado), não no inline do index3.html.
  if (!opts.forceColor && Pipeline.monoScatterApplicable && Pipeline.monoScatterApplicable(imageData, area, opts)) {
    return { method: 'markers', clusters: [], inkMask: null, plot };
  }

  const legendBox = Pipeline.detectLegend(imageData, area, { bg, ...opts });
  const insideLegend = (x, y) => {
    if (!legendBox) return false;
    return x >= legendBox.left && x <= legendBox.right && y >= legendBox.top && y <= legendBox.bottom;
  };

  const margin = 3;
  const xL = Math.max(0, Math.floor(plot.left) + margin);
  const xR = Math.min(w, Math.ceil(plot.right) - margin);
  const yT = Math.max(0, Math.floor(plot.top) + margin);
  const yB = Math.min(h, Math.ceil(plot.bottom) - margin);
  const plotW = xR - xL;
  const th = 100;
  const th2 = th * th;
  const bgr = bg.r,
    bgg = bg.g,
    bgb = bg.b;

  const idxs = [];
  const inkMask = new Uint8Array(w * h);

  for (let y = yT; y < yB; y++) {
    for (let x = xL; x < xR; x++) {
      if (insideLegend(x, y)) continue;
      const idx = y * w + x;
      const i = idx * 4;
      const dr = data[i] - bgr;
      const dg = data[i + 1] - bgg;
      const db = data[i + 2] - bgb;
      if (dr * dr + dg * dg + db * db > th2) {
        idxs.push(idx);
        inkMask[idx] = 1;
      }
    }
  }

  if (idxs.length < K * 8) {
    return { method: 'none', clusters: [], inkMask, plot };
  }

  const getHue = (r, g, b) => {
    const max = Math.max(r, g, b),
      min = Math.min(r, g, b);
    if (max === min) return -1;
    let h;
    const d = max - min;
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    return h * 60;
  };

  // ── Histograma e Pool de sementes ──
  const hist = new Map();
  const pool = [];
  for (const idx of idxs) {
    const i = idx * 4;
    const r = data[i],
      g = data[i + 1],
      b = data[i + 2];
    const mx = Math.max(r, g, b),
      mn = Math.min(r, g, b);
    const sat = mx === 0 ? 0 : (mx - mn) / mx;
    const hue = getHue(r, g, b);
    pool.push({ r, g, b, sat, hue });

    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    hist.set(key, (hist.get(key) || 0) + 1);
  }

  const chromatic = pool.filter((p) => p.sat >= 0.15);
  const isColored = chromatic.length > pool.length * 0.05;

  let distinctHues = 0;
  if (isColored) {
    const hueBins = new Int32Array(12);
    for (const p of chromatic) {
      if (p.hue >= 0) {
        const bin = Math.floor(p.hue / 30) % 12;
        hueBins[bin]++;
      }
    }
    const minHueCount = chromatic.length * 0.02;
    for (let i = 0; i < 12; i++) {
      if (hueBins[i] >= minHueCount) distinctHues++;
    }
  }
  const isMultiHue = distinctHues >= 3;

  const cand = [];
  for (const [key, count] of hist.entries()) {
    const r = (key >> 8) << 4,
      g = ((key >> 4) & 0xf) << 4,
      b = (key & 0xf) << 4;
    const mx = Math.max(r, g, b),
      mn = Math.min(r, g, b);
    const sat = mx === 0 ? 0 : (mx - mn) / mx;
    const hue = getHue(r, g, b);
    cand.push({ r, g, b, sat, hue, count });
  }
  cand.sort((a, b) => b.count - a.count);

  const seeds = [];
  const sepMin2 = 80 * 80;
  const minCount = Math.max(10, Math.min(60, Math.round(idxs.length * 0.005)));

  // 1ª passada: sementes coloridas (sat >= 0.15)
  for (const c of cand) {
    if (c.count < minCount || c.sat < 0.15) continue;
    const dup = seeds.some((s) => {
      const dr = c.r - s.r,
        dg = c.g - s.g,
        db = c.b - s.b;
      const dist2 = dr * dr + dg * dg + db * db;

      if (isMultiHue && c.hue >= 0 && s.hue >= 0) {
        let hDiff = Math.abs(c.hue - s.hue);
        if (hDiff > 180) hDiff = 360 - hDiff;
        if (hDiff < 20) return true;
      }

      return dist2 < sepMin2;
    });
    if (!dup) seeds.push({ r: c.r, g: c.g, b: c.b, hue: c.hue });
    if (seeds.length >= K) break;
  }

  // 2ª passada: se faltar sementes, aceita tons de cinza / baixa saturação (separação >= 40)
  if (seeds.length < K) {
    const minGraySep2 = 40 * 40;
    for (const c of cand) {
      if (c.count < minCount) continue;
      if (isColored && c.sat < 0.15) continue;
      const dup = seeds.some((s) => {
        const dr = c.r - s.r,
          dg = c.g - s.g,
          db = c.b - s.b;
        const dist2 = dr * dr + dg * dg + db * db;

        if (isMultiHue && c.hue >= 0 && s.hue >= 0) {
          let hDiff = Math.abs(c.hue - s.hue);
          if (hDiff > 180) hDiff = 360 - hDiff;
          if (hDiff < 20) return true;
        }

        return dist2 < minGraySep2;
      });
      if (!dup) seeds.push({ r: c.r, g: c.g, b: c.b, hue: c.hue });
    }
  }
  // 3ª passada: se ainda faltar sementes, relaxa as restrições progressivamente
  if (seeds.length < K) {
    const thresholds = [
      { d: 50, h: 15 },
      { d: 30, h: 10 },
      { d: 15, h: 5 },
      { d: 5, h: 2 },
    ];
    for (const th of thresholds) {
      if (seeds.length >= K) break;
      const d2Limit = th.d * th.d;
      for (const c of cand) {
        if (c.count < 5) continue;
        if (isColored && c.sat < 0.15) continue;
        const dup = seeds.some((s) => {
          const dr = c.r - s.r,
            dg = c.g - s.g,
            db = c.b - s.b;
          const dist2 = dr * dr + dg * dg + db * db;
          if (c.hue >= 0 && s.hue >= 0) {
            let hDiff = Math.abs(c.hue - s.hue);
            if (hDiff > 180) hDiff = 360 - hDiff;
            if (hDiff < th.h) return true;
          }
          return dist2 < d2Limit;
        });
        if (!dup) seeds.push({ r: c.r, g: c.g, b: c.b, hue: c.hue });
        if (seeds.length >= K) break;
      }
    }
  }

  if (seeds.length === 0) {
    return { method: 'none', clusters: [], inkMask, plot };
  }

  // Atribuição inicial
  const assignMax = 70;
  const numS = seeds.length;
  let labels = new Int32Array(idxs.length);
  const assign = () => {
    let changed = false;
    for (let j = 0; j < idxs.length; j++) {
      const idx = idxs[j];
      const i = idx * 4;
      const r = data[i],
        g = data[i + 1],
        b = data[i + 2];
      const dr = r - bgr,
        dg = g - bgg,
        db = b - bgb;
      const bgD = Math.sqrt(dr * dr + dg * dg + db * db);
      const pixelHue = getHue(r, g, b);
      let best = -1,
        bestD = Infinity;
      for (let s = 0; s < numS; s++) {
        const er = r - seeds[s].r,
          eg = g - seeds[s].g,
          eb = b - seeds[s].b;
        let d = Math.sqrt(er * er + eg * eg + eb * eb);

        if (isColored && seeds[s].hue >= 0 && pixelHue >= 0) {
          let diff = Math.abs(seeds[s].hue - pixelHue);
          if (diff > 180) diff = 360 - diff;
          d *= 1 + 0.12 * diff;
        }

        if (d < bestD) {
          bestD = d;
          best = s;
        }
      }
      const newL = best >= 0 && bestD <= assignMax && bestD < bgD ? best : -1;
      if (labels[j] !== newL) {
        labels[j] = newL;
        changed = true;
      }
    }
    return changed;
  };

  assign();

  // Refinamento dos centroides por K-means (6 iterações)
  for (let it = 0; it < 6; it++) {
    const sums = seeds.map(() => ({ r: 0, g: 0, b: 0, count: 0 }));
    for (let j = 0; j < idxs.length; j++) {
      const l = labels[j];
      if (l >= 0) {
        const i = idxs[j] * 4;
        sums[l].r += data[i];
        sums[l].g += data[i + 1];
        sums[l].b += data[i + 2];
        sums[l].count++;
      }
    }
    let anyUpdate = false;
    for (let s = 0; s < numS; s++) {
      if (sums[s].count > 30) {
        const nr = Math.round(sums[s].r / sums[s].count);
        const ng = Math.round(sums[s].g / sums[s].count);
        const nb = Math.round(sums[s].b / sums[s].count);
        if (seeds[s].r !== nr || seeds[s].g !== ng || seeds[s].b !== nb) {
          seeds[s].r = nr;
          seeds[s].g = ng;
          seeds[s].b = nb;
          seeds[s].hue = getHue(nr, ng, nb);
          anyUpdate = true;
        }
      }
    }
    if (!anyUpdate) break;
    assign();
  }

  // Materializa os clusters
  let clusters = [];
  for (let s = 0; s < numS; s++) {
    const clusterPixels = [];
    for (let j = 0; j < idxs.length; j++) {
      if (labels[j] === s) clusterPixels.push(idxs[j]);
    }
    if (clusterPixels.length >= 30) {
      let rs = 0,
        gs = 0,
        bs = 0;
      let x0 = w,
        y0 = h,
        x1 = -1,
        y1 = -1;
      for (const q of clusterPixels) {
        const x = q % w,
          y = (q - x) / w;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
        const i = q * 4;
        rs += data[i];
        gs += data[i + 1];
        bs += data[i + 2];
      }
      const num = clusterPixels.length;
      const r = Math.round(rs / num),
        g = Math.round(gs / num),
        b = Math.round(bs / num);
      const hex = '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('');
      clusters.push({
        id: s,
        color: { r, g, b, hex },
        pixels: clusterPixels,
        bbox: { x0, y0, x1, y1 },
        count: num,
      });
    }
  }

  _pruneOutliers(clusters, w, h, plotW, opts);

  clusters = clusters.filter((c) => c.pixels.length >= 30);
  clusters.sort((a, b) => b.count - a.count);
  clusters.forEach((c, idx) => {
    c.id = idx;
  });

  return { method: 'color', clusters, inkMask, plot };
};

// Traçado por mediana de coluna
Pipeline.traceCurves = function (clusterResult, imageData, opts = {}) {
  const w = imageData.width;
  const minCol = opts.minColPixels ?? 1;
  const smoothW = opts.smooth ?? 0;
  const { clusters, plot } = clusterResult;

  const median = (a) => {
    a.sort((p, q) => p - q);
    const m = a.length >> 1;
    return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
  };

  const traces = (clusters || []).map((c) => {
    const mx = Math.max(c.color.r, c.color.g, c.color.b);
    const mn = Math.min(c.color.r, c.color.g, c.color.b);
    const sat = mx === 0 ? 0 : (mx - mn) / mx;
    const cGap = opts.gap ?? Math.max(c.gap ?? 12, sat >= 0.15 ? 45 : 12);
    const byCol = new Map();
    for (const idx of c.pixels) {
      const x = idx % w,
        y = (idx - x) / w;
      let ys = byCol.get(x);
      if (!ys) {
        ys = [];
        byCol.set(x, ys);
      }
      ys.push(y);
    }
    const cols = [...byCol.keys()].sort((a, b) => a - b);

    let points = [];
    let lastY = null;
    let lastX = null;

    for (const x of cols) {
      const ys = byCol.get(x);
      if (ys.length < minCol) continue;

      ys.sort((a, b) => a - b);

      // Partition ys into contiguous groups with a gap threshold of 15 pixels
      const groups = [];
      let currentGroup = [ys[0]];
      for (let i = 1; i < ys.length; i++) {
        if (ys[i] - ys[i - 1] > 15) {
          groups.push(currentGroup);
          currentGroup = [ys[i]];
        } else {
          currentGroup.push(ys[i]);
        }
      }
      groups.push(currentGroup);

      // Select the group closest to lastY (if lastY is recent)
      let selectedGroup = groups[0];
      if (groups.length > 1) {
        if (lastY !== null && lastX !== null && x - lastX < 30) {
          let minDiff = Infinity;
          for (const g of groups) {
            const m = median(g.slice());
            const diff = Math.abs(m - lastY);
            if (diff < minDiff) {
              minDiff = diff;
              selectedGroup = g;
            }
          }
        } else {
          // Default to the largest group
          let maxLen = 0;
          for (const g of groups) {
            if (g.length > maxLen) {
              maxLen = g.length;
              selectedGroup = g;
            }
          }
        }
      }

      const yVal = median(selectedGroup);
      points.push({ x: x, y: yVal, solidity: 1.0 });
      lastY = yVal;
      lastX = x;
    }

    if (smoothW > 1 && points.length > smoothW) {
      const half = smoothW >> 1;
      points = points.map((p, i) => {
        const win = [];
        for (let j = Math.max(0, i - half); j <= Math.min(points.length - 1, i + half); j++) win.push(points[j].y);
        return { x: p.x, y: median(win), solidity: 1.0 };
      });
    }

    for (let i = 0; i < points.length - 1; i++) {
      if (points[i + 1].x - points[i].x > cGap) points[i].gapAfter = true;
    }

    return {
      id: c.id,
      color: c.color,
      points,
      xRange: points.length ? [points[0].x, points[points.length - 1].x] : [0, 0],
      style: 'sólida',
      duty: 1.0,
    };
  });

  return { traces, plot };
};
