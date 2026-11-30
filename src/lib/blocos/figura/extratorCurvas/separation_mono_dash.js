/**
 * separation_mono_dash.js
 *
 * Separação de curvas preto-e-branco (distinguidas só por padrão de tracejado)
 * via FRAGMENTOS-run + encadeamento. Porta fiel dos protótipos Python validados
 * (scratchpad proto_dash): approach C (guloso + assinatura de tracejado) e
 * approach G (beam search / Viterbi), no mesmo grafo de fragmentos.
 *
 * Testbed 18 casos dash-only (recall@8px / recall@cruzamento):
 *   C  (guloso+dash) = 64.8% / 70.2%   ← default
 *   G  (beam+dash)   = 65.3% / 69.2%   ← opts.beam (perfil complementar: melhor
 *                                        em quinas/dashes grossos/baixa-res)
 *
 * A ideia central que mata os "spikes verticais" do método CC anterior: em vez
 * de 1 y médio por coluna (que faz a curva pular entre ramos num cruzamento),
 * usa 1 ponto por RUN vertical e liga runs por vizinho-mais-próximo com
 * tolerância PEQUENA — os fragmentos QUEBRAM no cruzamento (os dois ramos
 * fundem num run só ali), e o encadeamento os reconecta por posição+inclinação
 * (+ assinatura de tracejado), sem nunca mediar dois ramos distintos.
 *
 * Dependências: carregar DEPOIS de data-extraction.js + separation_mono.js
 * (precisa de Pipeline.inkMask). K vem de opts.K (a UI já coleta "Nº de curvas")
 * ou, se ausente, é estimado por p75 de runs-por-coluna.
 *
 * Uso:
 *   const r = Pipeline.separateMonoByDash(imageData, bg, area, { K: 6 });
 *   r.traces = [{ id, color, points:[{x,y}], xRange, style, duty }]
 */
import Pipeline from './data-extraction.js';
if (!Pipeline.inkMask) throw new Error('separation_mono_dash.js: Pipeline.inkMask não exposto');

// ---------- utilitários ----------
function median(arr) {
  const n = arr.length;
  if (n === 0) return 0;
  const s = arr.slice().sort((a, b) => a - b);
  const m = n >> 1;
  return n & 1 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function arcLen(pts) {
  if (pts.length < 2) return 0;
  let s = 0;
  for (let i = 1; i < pts.length; i++) {
    const dx = pts[i][0] - pts[i - 1][0];
    const dy = pts[i][1] - pts[i - 1][1];
    s += Math.hypot(dx, dy);
  }
  return s;
}

// ---------- limpeza: remove grade axis-aligned + caixa de legenda ----------
// Espelha harness.ink_mask (Python): linhas/colunas que preenchem >50% do
// plot são grade → apaga banda de 3px; legenda apagada com folga de 2px.
function cleanMask(mask, w, h, plot) {
  if (!plot) return mask;
  const m = mask.slice();
  const L = Math.max(0, Math.round(plot.left));
  const R = Math.min(w - 1, Math.round(plot.right));
  const T = Math.max(0, Math.round(plot.top));
  const B = Math.min(h - 1, Math.round(plot.bottom));
  if (R <= L || B <= T) return m;
  const Wp = R - L + 1,
    Hp = B - T + 1;
  for (let y = T; y <= B; y++) {
    let c = 0;
    for (let x = L; x <= R; x++) if (m[y * w + x]) c++;
    if (c / Wp > 0.5)
      for (let yy = Math.max(0, y - 1); yy <= Math.min(h - 1, y + 1); yy++)
        for (let x = L; x <= R; x++) m[yy * w + x] = 0;
  }
  for (let x = L; x <= R; x++) {
    let c = 0;
    for (let y = T; y <= B; y++) if (m[y * w + x]) c++;
    if (c / Hp > 0.5)
      for (let xx = Math.max(0, x - 1); xx <= Math.min(w - 1, x + 1); xx++)
        for (let y = T; y <= B; y++) m[y * w + xx] = 0;
  }
  const lb = plot.legendBox || plot.legend_box;
  if (lb) {
    const LL = Math.max(0, Math.round(lb.left) - 2);
    const LR = Math.min(w - 1, Math.round(lb.right) + 2);
    const LT = Math.max(0, Math.round(lb.top) - 2);
    const LB = Math.min(h - 1, Math.round(lb.bottom) + 2);
    for (let y = LT; y <= LB; y++) for (let x = LL; x <= LR; x++) m[y * w + x] = 0;
  }
  return m;
}

// ---------- estágio 1a: runs verticais por coluna ----------
// cols[x - x0] = [{ yc, th }, ...]  (centro e espessura de cada run de tinta)
function columnRuns(mask, w, h, x0, x1, y0, y1) {
  // varre SÓ dentro do plot em y também — senão título/rótulos viram
  // fragmentos de alta cobertura e roubam slots do top-K.
  const yA = Math.max(0, y0 | 0),
    yB = Math.min(h - 1, y1 | 0);
  const cols = [];
  for (let x = x0; x <= x1; x++) {
    const runs = [];
    let y = yA;
    while (y <= yB) {
      if (mask[y * w + x]) {
        const ys = y;
        while (y <= yB && mask[y * w + x]) y++;
        runs.push({ yc: (ys + y - 1) / 2, th: y - ys });
      } else y++;
    }
    cols.push(runs);
  }
  return cols;
}

// ---------- estágio 1b: fragmentos (liga runs por NN mútuo, tol pequena) ----
// Quebra naturalmente nos cruzamentos e nas quebras de tracejado.
function buildFragments(cols, x0, linkTol) {
  const frags = [];
  let prevRuns = null,
    prevActive = null;
  for (let xi = 0; xi < cols.length; xi++) {
    const x = x0 + xi;
    const runs = cols[xi];
    const curActive = new Array(runs.length).fill(null);
    if (prevRuns && prevRuns.length) {
      const pairs = [];
      for (let i = 0; i < prevRuns.length; i++) {
        for (let j = 0; j < runs.length; j++) {
          const d = Math.abs(prevRuns[i].yc - runs[j].yc);
          if (d <= linkTol) pairs.push([d, i, j]);
        }
      }
      pairs.sort((a, b) => a[0] - b[0]);
      const usedPrev = new Set(),
        usedCur = new Set();
      for (const [, i, j] of pairs) {
        if (usedPrev.has(i) || usedCur.has(j)) continue;
        const fr = prevActive[i];
        if (!fr) continue;
        fr.pts.push([x, runs[j].yc]);
        fr.th.push(runs[j].th);
        curActive[j] = fr;
        usedPrev.add(i);
        usedCur.add(j);
      }
    }
    for (let j = 0; j < runs.length; j++) {
      if (curActive[j] === null) {
        const fr = { pts: [[x, runs[j].yc]], th: [runs[j].th] };
        frags.push(fr);
        curActive[j] = fr;
      }
    }
    prevRuns = runs;
    prevActive = curActive;
  }
  const out = [];
  for (const fr of frags) {
    if (fr.pts.length < 1) continue;
    let ts = 0;
    for (const t of fr.th) ts += t;
    out.push({ pts: fr.pts, th: ts / fr.th.length, length: arcLen(fr.pts) });
  }
  return out;
}

// inclinação (dy/dx) numa ponta do fragmento via regressão linear dos n px.
function endSlope(pts, side, n) {
  n = n || 6;
  if (pts.length < 2) return 0;
  const seg = side === 'right' ? pts.slice(Math.max(0, pts.length - n)) : pts.slice(0, n);
  if (seg[seg.length - 1][0] - seg[0][0] === 0) return 0;
  let mx = 0,
    my = 0;
  for (const p of seg) {
    mx += p[0];
    my += p[1];
  }
  mx /= seg.length;
  my /= seg.length;
  let num = 0,
    den = 0;
  for (const p of seg) {
    num += (p[0] - mx) * (p[1] - my);
    den += (p[0] - mx) * (p[0] - mx);
  }
  return den === 0 ? 0 : num / den;
}

function fragEnds(fr) {
  const pts = fr.pts;
  fr.xl = pts[0][0];
  fr.yl = pts[0][1];
  fr.xr = pts[pts.length - 1][0];
  fr.yr = pts[pts.length - 1][1];
  fr.sl = endSlope(pts, 'left');
  fr.sr = endSlope(pts, 'right');
  return fr;
}

// ---------- assinatura de tracejado (gateada por consistência da cadeia) ----
// Quão "estranho" é este fragmento+gap dado o padrão já visto na cadeia.
// Se os comprimentos vistos têm CV alto (ruído/dashes grossos), enfraquece.
function dashCost(lens, gaps, fragLen, dx) {
  if (lens.length < 3) return 0;
  const medLen = median(lens);
  const mad = median(lens.map((l) => Math.abs(l - medLen)));
  const cv = mad / (medLen + 1e-6);
  const conf = Math.max(0, 1 - cv);
  if (conf < 0.15) return 0;
  const ld = medLen > 1e-6 ? Math.abs(fragLen - medLen) / (medLen + 3) : 0;
  const gd = gaps.length ? Math.abs(dx - median(gaps)) / (median(gaps) + 4) : 0;
  return conf * Math.min(ld + gd, 3);
}

// ---------- estágio 2: colapsa fragmentos de uma cadeia em 1 curva ----------
// Concatena pontos, ordena por x, colapsa x duplicados pela MEDIANA de y.
function mergeChain(fragList) {
  const all = [];
  for (const f of fragList) for (const p of f.pts) all.push(p);
  all.sort((a, b) => a[0] - b[0]);
  const out = [];
  let i = 0;
  while (i < all.length) {
    const xv = all[i][0];
    const ys = [];
    while (i < all.length && all[i][0] === xv) {
      ys.push(all[i][1]);
      i++;
    }
    out.push([xv, median(ys)]);
  }
  return out;
}

// ---------- estágio 2 (C): encadeamento guloso L→R ----------
function chainStrokes(frags, K, opts) {
  const gapMax = opts.gapMax != null ? opts.gapMax : 40;
  const posTol = opts.posTol != null ? opts.posTol : 6.0;
  const slopeW = opts.slopeW != null ? opts.slopeW : 8.0;
  const dashW = opts.dashW != null ? opts.dashW : 6.0;
  const cornerTube = opts.cornerTube != null ? opts.cornerTube : 0.0;
  const useDash = opts.useDash !== false;

  const fl = frags.map(fragEnds).filter((f) => f.pts.length >= 1);
  fl.sort((a, b) => a.xl - b.xl);
  const chains = [];
  for (const fr of fl) {
    let best = null,
      bestc = Infinity;
    for (const ch of chains) {
      const dx = fr.xl - ch.xr;
      if (dx < -6 || dx > gapMax) continue;
      const predY = ch.yr + ch.sr * Math.max(dx, 0);
      const posCost = Math.abs(fr.yl - predY);
      if (posCost > posTol + 0.8 * Math.max(dx, 0) + 4) continue;
      let slopeCost = Math.abs(fr.sl - ch.sr);
      if (posCost <= cornerTube && dx <= 4) slopeCost = 0;
      let cost = posCost + slopeW * slopeCost + 0.15 * dx;
      if (useDash) cost += dashW * dashCost(ch.lens, ch.gaps, fr.length, dx);
      if (cost < bestc) {
        bestc = cost;
        best = ch;
      }
    }
    if (best) {
      const gap = fr.xl - best.xr;
      best.frs.push(fr);
      best.gaps.push(Math.max(gap, 0));
      best.lens.push(fr.length);
      best.xr = fr.xr;
      best.yr = fr.yr;
      best.sr = fr.sr;
    } else {
      chains.push({ frs: [fr], xr: fr.xr, yr: fr.yr, sr: fr.sr, lens: [fr.length], gaps: [] });
    }
  }
  for (const ch of chains) ch.cover = ch.frs.reduce((a, f) => a + arcLen(f.pts), 0);
  chains.sort((a, b) => b.cover - a.cover);
  return chains.slice(0, K).map((ch) => mergeChain(ch.frs));
}

// ---------- estágio 2 (G): beam search / Viterbi ----------
// Em vez de comprometer cada fragmento com a melhor cadeia NO MOMENTO,
// mantém um beam de partições completas e decide no final. `extBonus`
// recompensa extensões (senão "cadeia nova" com custo 0 sempre empata).
function viterbiChain(frags, K, opts) {
  const gapMax = opts.gapMax != null ? opts.gapMax : 40;
  const posTol = opts.posTol != null ? opts.posTol : 6.0;
  const slopeW = opts.slopeW != null ? opts.slopeW : 8.0;
  const dashW = opts.dashW != null ? opts.dashW : 3.0; // retunado p/ G
  const extBonus = opts.extBonus != null ? opts.extBonus : 25.0; // retunado p/ G
  const beam = opts.beam === true ? 40 : opts.beam != null ? opts.beam : 40;
  const useDash = opts.useDash !== false;

  const fl = frags.map(fragEnds).filter((f) => f.pts.length >= 1);
  fl.sort((a, b) => a.xl - b.xl);

  let hyps = [{ cost: 0, chains: [], assign: [] }];
  for (let t = 0; t < fl.length; t++) {
    const fr = fl[t];
    const cands = [];
    for (const h of hyps) {
      // A: estender cada cadeia compatível
      for (let ci = 0; ci < h.chains.length; ci++) {
        const ch = h.chains[ci];
        const dx = fr.xl - ch.xr;
        if (dx < -6 || dx > gapMax) continue;
        const predY = ch.yr + ch.sr * Math.max(dx, 0);
        const posCost = Math.abs(fr.yl - predY);
        if (posCost > posTol + 0.8 * Math.max(dx, 0) + 4) continue;
        const slopeCost = Math.abs(fr.sl - ch.sr);
        let step = posCost + slopeW * slopeCost + 0.15 * dx;
        if (useDash) step += dashW * dashCost(ch.lens, ch.gaps, fr.length, dx);
        step -= extBonus;
        const newChains = h.chains.slice();
        newChains[ci] = {
          xr: fr.xr,
          yr: fr.yr,
          sr: fr.sr,
          lens: ch.lens.concat(fr.length),
          gaps: ch.gaps.concat(Math.max(dx, 0)),
          cover: ch.cover + fr.length,
        };
        cands.push({ cost: h.cost + step, chains: newChains, assign: h.assign.concat(ci) });
      }
      // B: começar cadeia nova (custo 0)
      const newChains = h.chains.slice();
      const nid = newChains.length;
      newChains.push({ xr: fr.xr, yr: fr.yr, sr: fr.sr, lens: [fr.length], gaps: [], cover: fr.length });
      cands.push({ cost: h.cost, chains: newChains, assign: h.assign.concat(nid) });
    }
    cands.sort((a, b) => a.cost - b.cost);
    hyps = cands.slice(0, beam);
  }

  let best = hyps[0];
  for (const h of hyps) if (h.cost < best.cost) best = h;
  const order = best.chains
    .map((_, i) => i)
    .sort((a, b) => best.chains[b].cover - best.chains[a].cover)
    .slice(0, K);
  const keep = new Set(order);
  const buckets = new Map();
  for (const i of order) buckets.set(i, []);
  for (let t = 0; t < best.assign.length; t++) {
    const cid = best.assign[t];
    if (keep.has(cid)) buckets.get(cid).push({ pts: fl[t].pts });
  }
  const out = [];
  for (const i of order) {
    const lst = buckets.get(i);
    if (lst.length) out.push(mergeChain(lst));
  }
  return out;
}

// ---------- estimativa de K: p75 de runs-por-coluna (não-vazias) ----------
function estimateK(cols) {
  const counts = [];
  for (const runs of cols) if (runs.length > 0) counts.push(runs.length);
  if (!counts.length) return 1;
  counts.sort((a, b) => a - b);
  const p75 = counts[Math.min(counts.length - 1, Math.floor(counts.length * 0.75))];
  return Math.max(1, p75);
}

// ---------- Spline monotônica (PCHIP) — suavização opcional ----------
function smoothCurve(anchors) {
  const n = anchors.length;
  if (n < 4) return anchors.slice();
  const h = new Float64Array(n - 1);
  const d = new Float64Array(n - 1);
  for (let i = 0; i < n - 1; i++) {
    h[i] = anchors[i + 1].x - anchors[i].x;
    d[i] = (anchors[i + 1].y - anchors[i].y) / (h[i] + 1e-9);
  }
  const m = new Float64Array(n);
  m[0] = d[0];
  m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) {
    if (d[i - 1] * d[i] <= 0) m[i] = 0;
    else m[i] = (d[i - 1] + d[i]) / 2;
  }
  for (let i = 0; i < n - 1; i++) {
    if (h[i] !== 0 && d[i] !== 0) {
      const alpha = m[i] / d[i],
        beta = m[i + 1] / d[i];
      const tau = alpha * alpha + beta * beta;
      if (tau > 9) {
        const s = 3 / Math.sqrt(tau);
        m[i] = s * alpha * d[i];
        m[i + 1] = s * beta * d[i];
      }
    }
  }
  const out = [];
  for (let k = 0; k < n - 1; k++) {
    const a = anchors[k],
      b = anchors[k + 1];
    const x0 = Math.round(a.x),
      x1 = Math.round(b.x);
    for (let x = x0; x <= x1; x++) {
      const t = (x - a.x) / (h[k] || 1e-9);
      const t2 = t * t,
        t3 = t2 * t;
      const y =
        (2 * t3 - 3 * t2 + 1) * a.y +
        (t3 - 2 * t2 + t) * h[k] * m[k] +
        (-2 * t3 + 3 * t2) * b.y +
        (t3 - t2) * h[k] * m[k + 1];
      out.push({ x: x, y: y });
    }
  }
  return out;
}

// ---------- máscara de tinta híbrida (Otsu + resgate de cinzas claros) ------
// núcleo Otsu (tinta escura, sem halo de anti-aliasing) + RESGATE de cinzas
// claros que o Otsu descarta (curva 75% gray) — mas só pixels claros LONGE
// (>2px) de tinta escura: halo gruda no escuro e é descartado; curva clara
// isolada sobrevive. Evita engordar cruzamentos. Depois remove grade CLARA.
function buildInkMask(imageData, bg, plot) {
  const w = imageData.width,
    h = imageData.height,
    data = imageData.data;
  const bgLum = bg ? (bg.r * 299 + bg.g * 587 + bg.b * 114) / 1000 : 255;
  const otsu = Pipeline.inkMask(imageData);
  const thr = Math.max(0, bgLum - 12);
  const mask = otsu.mask.slice();
  const lumArr = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    lumArr[i] = (data[i * 4] * 299 + data[i * 4 + 1] * 587 + data[i * 4 + 2] * 114) / 1000;
  }
  let near = otsu.mask.slice();
  for (let pass = 0; pass < 2; pass++) {
    const nx = near.slice();
    for (let y = 1; y < h - 1; y++)
      for (let x = 1; x < w - 1; x++) {
        if (near[y * w + x]) continue;
        const r0 = (y - 1) * w + x,
          r1 = y * w + x,
          r2 = (y + 1) * w + x;
        if (
          near[r0 - 1] ||
          near[r0] ||
          near[r0 + 1] ||
          near[r1 - 1] ||
          near[r1 + 1] ||
          near[r2 - 1] ||
          near[r2] ||
          near[r2 + 1]
        )
          nx[y * w + x] = 1;
      }
    near = nx;
  }
  for (let i = 0; i < w * h; i++) {
    if (!mask[i] && !near[i] && lumArr[i] <= thr) mask[i] = 1;
  }
  if (plot) {
    const lightLo = bgLum - 80;
    const L = Math.max(0, Math.round(plot.left)),
      R = Math.min(w - 1, Math.round(plot.right));
    const T = Math.max(0, Math.round(plot.top)),
      B = Math.min(h - 1, Math.round(plot.bottom));
    const isLight = (i) => mask[i] && lumArr[i] > lightLo;
    for (let y = T; y <= B; y++) {
      let c = 0;
      for (let x = L; x <= R; x++) if (isLight(y * w + x)) c++;
      if (c / (R - L + 1) > 0.2)
        for (let x = L; x <= R; x++) {
          const i = y * w + x;
          if (isLight(i)) mask[i] = 0;
        }
    }
    for (let x = L; x <= R; x++) {
      let c = 0;
      for (let y = T; y <= B; y++) if (isLight(y * w + x)) c++;
      if (c / (B - T + 1) > 0.2)
        for (let y = T; y <= B; y++) {
          const i = y * w + x;
          if (isLight(i)) mask[i] = 0;
        }
    }
  }
  return { mask, w, h, lumArr };
}

// ---------- função principal ----------
Pipeline.separateMonoByDash = function (imageData, bg, area, opts) {
  opts = opts || {};
  const plot = area && area.plot ? area.plot : area;
  if (!plot) throw new Error('separateMonoByDash: area.plot ausente');
  const linkTol = opts.linkTol != null ? opts.linkTol : 3.5;
  const pad = opts.pad != null ? opts.pad : 2;

  const ink = buildInkMask(imageData, bg, plot);
  const clean = cleanMask(ink.mask, ink.w, ink.h, plot);

  const x0 = Math.round(plot.left) + pad;
  const x1 = Math.round(plot.right) - pad;
  const empty = { traces: [], markers: [], plot, method: 'mono-dash', theme: null, inkMask: ink.mask };
  if (x1 <= x0) return empty;

  const y0 = Math.round(plot.top) + pad;
  const y1 = Math.round(plot.bottom) - pad;
  const cols = columnRuns(clean, ink.w, ink.h, x0, x1, y0, y1);
  const frags = buildFragments(cols, x0, linkTol);
  if (!frags.length) return empty;
  if (opts.returnFrags) return { frags, cols, x0, x1, ink, plot };

  let K = opts.K != null ? opts.K : estimateK(cols);
  K = Math.max(1, K | 0);

  const curves = opts.beam ? viterbiChain(frags, K, opts) : chainStrokes(frags, K, opts);

  const useSmooth = opts.smooth === true;
  const traces = [];
  let id = 0;
  for (const curve of curves) {
    let pts = curve.map((p) => ({ x: p[0], y: p[1] }));
    if (useSmooth && pts.length >= 4) pts = smoothCurve(pts);
    if (pts.length < 2) continue;
    traces.push({
      id: id++,
      color: { r: 0, g: 0, b: 0, hex: '#000000' },
      points: pts.map((p) => ({ x: p.x, y: Math.round(p.y * 100) / 100 })),
      xRange: [pts[0].x, pts[pts.length - 1].x],
      style: 'solid',
      duty: 1.0,
    });
  }
  return { traces, markers: [], plot, method: 'mono-dash', theme: null, inkMask: ink.mask };
};

// exposto p/ testes isolados (bundle standalone)
Pipeline._dashInternals = {
  columnRuns,
  buildFragments,
  chainStrokes,
  viterbiChain,
  cleanMask,
  estimateK,
  buildInkMask,
};
