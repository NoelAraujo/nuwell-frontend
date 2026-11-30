/* eslint-disable */
/**
 * separation_lf_inference.js
 *
 * Inferência local no browser do modelo Mask2Former fine-tuned via
 * onnxruntime-web. Recebe ImageData da plot area, retorna curvas separadas
 * com (id, points, score). Inclui refino matemático via spline + atribuição
 * de fragments para bater ~97% recall (igual ao Python).
 *
 * Dependências:
 *   - onnxruntime-web (carregar via CDN)
 *   - Pipeline.inkMask (de data-extraction.js + separation_mono.js)
 *
 * Uso:
 *   const lf = new LFPipeline('./model_release/model.onnx');
 *   await lf.init();
 *   const traces = await lf.infer(imageData, { K: 6, useRefine: true });
 */
import Pipeline from './data-extraction.js';
import './separation_mono.js';

function median(arr) {
  if (!arr.length) return 0;
  const s = arr.slice().sort((a, b) => a - b);
  const n = s.length,
    m = n >> 1;
  return n & 1 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function buildCurve(pts) {
  if (!pts.length) return [];
  const sorted = pts.slice().sort((a, b) => a[0] - b[0]);
  const xs = [],
    ys = [];
  let lx = null,
    lya = [];

  // Histórico recente de Ys escolhidos (para tracking de branch).
  // Quando 2+ senóides sobrepostas têm pixels na mesma coluna X, o modelo
  // simples "mais perto de lastY" pula pra branch errada (zig-zague).
  // Com histórico, prevemos a continuação da tendência e escolhemos a branch
  // mais coerente com o movimento, não a mais próxima absoluta.
  const HISTORY = 5;
  const yHist = [];
  const getGroupMedian = (arr) => {
    if (arr.length <= 1) return arr[0] || 0;
    arr.sort((a, b) => a - b);
    const groups = [];
    let cur = [arr[0]];
    for (let i = 1; i < arr.length; i++) {
      if (arr[i] - arr[i - 1] > 15) {
        groups.push(cur);
        cur = [arr[i]];
      } else {
        cur.push(arr[i]);
      }
    }
    groups.push(cur);

    let selected = groups[0];
    if (groups.length > 1) {
      if (yHist.length >= 2) {
        // Prevê o próximo Y baseado na tendência dos últimos pontos
        const lastYs = yHist.slice(-HISTORY);
        const dy = (lastYs[lastYs.length - 1] - lastYs[0]) / (lastYs.length - 1);
        const predicted = lastYs[lastYs.length - 1] + dy;
        let minDiff = Infinity;
        for (const g of groups) {
          const m = median(g.slice());
          const diff = Math.abs(m - predicted);
          if (diff < minDiff) {
            minDiff = diff;
            selected = g;
          }
        }
      } else if (yHist.length === 1) {
        const lastY = yHist[0];
        let minDiff = Infinity;
        for (const g of groups) {
          const m = median(g.slice());
          const diff = Math.abs(m - lastY);
          if (diff < minDiff) {
            minDiff = diff;
            selected = g;
          }
        }
      } else {
        let maxLen = 0;
        for (const g of groups) {
          if (g.length > maxLen) {
            maxLen = g.length;
            selected = g;
          }
        }
      }
    }
    return median(selected);
  };

  for (const p of sorted) {
    if (p[0] !== lx) {
      if (lx !== null) {
        const yVal = getGroupMedian(lya);
        xs.push(lx);
        ys.push(yVal);
        yHist.push(yVal);
      }
      lx = p[0];
      lya = [p[1]];
    } else {
      lya.push(p[1]);
    }
  }
  const yVal = getGroupMedian(lya);
  xs.push(lx);
  ys.push(yVal);
  return xs.map((x, i) => [x, ys[i]]);
}

// Perfil por coluna (x inteiro -> y mediano) para comparar duas queries.
function profileOf(points) {
  const m = new Map();
  const bucket = new Map();
  for (const [x, y] of points) {
    const xi = Math.round(x);
    let a = bucket.get(xi);
    if (!a) {
      a = [];
      bucket.set(xi, a);
    }
    a.push(y);
  }
  for (const [xi, a] of bucket) m.set(xi, median(a));
  return m;
}

// Distância mediana entre dois perfis nas colunas em comum (px). 1e9 se
// sobreposição em x for pequena demais para comparar.
function profileDist(pa, pb) {
  const ds = [];
  for (const [xi, ya] of pa) {
    const yb = pb.get(xi);
    if (yb !== undefined) ds.push(Math.abs(ya - yb));
  }
  if (ds.length < 5) return 1e9;
  return median(ds);
}

// Modelo de curva: interpola y por x sobre um perfil [[x,y],...] ordenado;
// extrapola achatado (nearest-endpoint) fora do range.
function curveModel(profile) {
  const xs = profile.map((p) => p[0]);
  const ys = profile.map((p) => p[1]);
  return (x) => {
    if (!xs.length) return NaN;
    if (x <= xs[0]) return ys[0];
    if (x >= xs[xs.length - 1]) return ys[ys.length - 1];
    let lo = 0,
      hi = xs.length - 1;
    while (lo < hi - 1) {
      const m = (lo + hi) >> 1;
      if (xs[m] <= x) lo = m;
      else hi = m;
    }
    const d = xs[hi] - xs[lo];
    const t = d > 0 ? (x - xs[lo]) / d : 0;
    return ys[lo] + t * (ys[hi] - ys[lo]);
  };
}

// Pixels de tinta (Otsu) dentro do plot, removendo grade (linhas/colunas
// >50% preenchidas) e a caixa de legenda. Fonte de fragmentos p/ o refino.
function inkPointsFromMask(imageData, plot, legendBox) {
  if (!Pipeline || !Pipeline.inkMask) return [];
  const ink = Pipeline.inkMask(imageData);
  const { mask, w, h } = ink;
  const L = Math.max(0, Math.round(plot ? plot.left : 0));
  const R = Math.min(w - 1, Math.round(plot ? plot.right : w - 1));
  const T = Math.max(0, Math.round(plot ? plot.top : 0));
  const B = Math.min(h - 1, Math.round(plot ? plot.bottom : h - 1));
  if (R <= L || B <= T) return [];
  const badRow = new Uint8Array(h),
    badCol = new Uint8Array(w);
  for (let y = T; y <= B; y++) {
    let c = 0;
    for (let x = L; x <= R; x++) if (mask[y * w + x]) c++;
    if (c / (R - L + 1) > 0.5) badRow[y] = 1;
  }
  for (let x = L; x <= R; x++) {
    let c = 0;
    for (let y = T; y <= B; y++) if (mask[y * w + x]) c++;
    if (c / (B - T + 1) > 0.5) badCol[x] = 1;
  }
  const lb = legendBox;
  const d = imageData.data;
  const pts = [];
  for (let y = T; y <= B; y++) {
    if (badRow[y]) continue;
    for (let x = L; x <= R; x++) {
      if (badCol[x] || !mask[y * w + x]) continue;
      if (lb && x >= lb.left - 3 && x <= lb.right + 3 && y >= lb.top - 3 && y <= lb.bottom + 3) continue;
      // Inclui a COR do pixel (RGB), usada pelo refine() como gate anti-vazamento
      // entre curvas de cores distintas (ver comentário em refine()).
      const di = (y * imageData.width + x) * 4;
      pts.push([x, y, d[di], d[di + 1], d[di + 2]]);
    }
  }
  return pts;
}

function colorDist(c1, c2) {
  const dr1 = 255 - c1[0],
    dg1 = 255 - c1[1],
    db1 = 255 - c1[2];
  const dr2 = 255 - c2[0],
    dg2 = 255 - c2[1],
    db2 = 255 - c2[2];
  const sum1 = dr1 + dg1 + db1;
  const sum2 = dr2 + dg2 + db2;
  if (sum1 < 10 || sum2 < 10) {
    const dr = c1[0] - c2[0],
      dg = c1[1] - c2[1],
      db = c1[2] - c2[2];
    return Math.sqrt(dr * dr + dg * dg + db * db);
  }
  const r1 = dr1 / sum1,
    g1 = dg1 / sum1,
    b1 = db1 / sum1;
  const r2 = dr2 / sum2,
    g2 = dg2 / sum2,
    b2 = db2 / sum2;
  const dr = r1 - r2,
    dg = g1 - g2,
    db = b1 - b2;
  return Math.sqrt(dr * dr + dg * dg + db * db) * 255;
}

// Cor de referência de uma curva: mediana da cor dos pixels de TINTA (não-fundo)
// amostrados nas posições dos pontos brutos da máscara do modelo (anchors).
// Ignora pixels próximos do branco (fundo), já que a máscara costuma ser mais
// larga que o traço fino e a maior parte dela é fundo.
function referenceColor(imageData, anchorPts) {
  const d = imageData.data,
    W = imageData.width,
    H = imageData.height;
  const step = Math.max(1, Math.floor(anchorPts.length / 400));
  const rs = [],
    gs = [],
    bs = [];
  for (let i = 0; i < anchorPts.length; i += step) {
    const x = Math.round(anchorPts[i][0]),
      y = Math.round(anchorPts[i][1]);
    if (x < 0 || x >= W || y < 0 || y >= H) continue;
    const di = (y * W + x) * 4;
    const r = d[di],
      g = d[di + 1],
      b = d[di + 2];
    if (r > 245 && g > 245 && b > 245) continue; // fundo (branco), não é tinta
    rs.push(r);
    gs.push(g);
    bs.push(b);
  }
  if (!rs.length) return [128, 128, 128];
  const med = (arr) => {
    const s = arr.slice().sort((a, b) => a - b);
    return s[s.length >> 1];
  };
  return [med(rs), med(gs), med(bs)];
}

function fracInsideBox(points, box) {
  if (!box || !points.length) return 0;
  const L = box.left - 3,
    R = box.right + 3,
    T = box.top - 3,
    B = box.bottom + 3;
  let inside = 0;
  for (const [x, y] of points) if (x >= L && x <= R && y >= T && y <= B) inside++;
  return inside / points.length;
}

// Seleção de queries: exclui amostras da legenda (queries majoritariamente
// dentro da caixa de legenda) e deduplica detecções repetidas da MESMA curva
// (o modelo costuma emitir 2-3 queries quase idênticas), antes de cortar em K.
// Sem isso, legenda (score ~0.99) e duplicatas roubam slots de curvas reais.
function selectQueries(curves, K, legendBox, nmsTol, plot, mergeOpts) {
  mergeOpts = mergeOpts || {};
  const tol = mergeOpts.selMergeTol != null ? mergeOpts.selMergeTol : nmsTol || 8;
  let sorted = curves.slice().sort((a, b) => b.score - a.score);
  if (legendBox) {
    sorted = sorted.filter((c) => fracInsideBox(c.points, legendBox) <= 0.6);
  }
  // Descarta queries com span horizontal muito curto (< 20% da largura do plot).
  // Essas são quase sempre detecções espúrias de texto ou amostras de legenda
  // que o modelo confunde com curvas e que roubam slots no top-K.
  if (plot) {
    const plotW = (plot.right || 0) - (plot.left || 0);
    if (plotW > 0) {
      sorted = sorted.filter((c) => {
        const xs = c.points.map((p) => p[0]);
        const span = Math.max(...xs) - Math.min(...xs);
        return span >= plotW * 0.2;
      });
    }
  }

  // Quantas queries válidas (pós-filtro de span) existem. O wave-merge só faz
  // sentido quando há SOBRE-segmentação (mais candidatas que curvas): aí uma
  // senoide partida em metade-cima+metade-baixo tem folga pra ser reunida. Se
  // há ≤ K candidatas, fundir remove uma curva REAL (ex.: duas retas distintas,
  // uma no topo e outra embaixo) — foi o que derrubava synth_1/mpl_03/mpl_10.
  const validCount = sorted.length;
  if (plot) {
    const plotTop = plot.top;
    const plotBottom = plot.bottom;
    let topOnlyIdx = -1;
    let bottomOnlyIdx = -1;
    for (let i = 0; i < Math.min(sorted.length, 10); i++) {
      const c = sorted[i];
      const ys = c.points.map((p) => p[1]);
      const minY = Math.min(...ys);
      const maxY = Math.max(...ys);
      const reachesTop = minY < plotTop + 50;
      const reachesBottom = maxY > plotBottom - 50;
      const hFraction = (maxY - minY) / (plotBottom - plotTop);
      if (reachesTop && !reachesBottom && hFraction >= 0.3) {
        if (topOnlyIdx === -1 || c.score > sorted[topOnlyIdx].score) topOnlyIdx = i;
      }
      if (reachesBottom && !reachesTop && hFraction >= 0.3) {
        if (bottomOnlyIdx === -1 || c.score > sorted[bottomOnlyIdx].score) bottomOnlyIdx = i;
      }
    }
    const trueK = mergeOpts.K || K;
    const waveMergeAllowed = !mergeOpts.noWaveMerge && (mergeOpts.waveMergeAlways || validCount > trueK);
    if (waveMergeAllowed && topOnlyIdx !== -1 && bottomOnlyIdx !== -1 && topOnlyIdx !== bottomOnlyIdx) {
      const tCurve = sorted[topOnlyIdx];
      const bCurve = sorted[bottomOnlyIdx];
      const tYs = tCurve.points.map((p) => p[1]);
      const bYs = bCurve.points.map((p) => p[1]);
      const tMaxY = Math.max(...tYs);
      const bMinY = Math.min(...bYs);

      const tXs = tCurve.points.map((p) => p[0]);
      const bXs = bCurve.points.map((p) => p[0]);
      const tMinX = Math.min(...tXs);
      const tMaxX = Math.max(...tXs);
      const bMinX = Math.min(...bXs);
      const bMaxX = Math.max(...bXs);

      if (bMinY - tMaxY <= 50 && Math.abs(tMinX - bMinX) <= 100 && Math.abs(tMaxX - bMaxX) <= 100) {
        console.log(
          `[LFPipeline] Merging split top-half (score ${tCurve.score.toFixed(4)}) and bottom-half (score ${bCurve.score.toFixed(4)}) of wave`,
        );
        const allPts = tCurve.points.concat(bCurve.points);
        const allYs = allPts.map((p) => p[1]);
        const minY = Math.min(...allYs);
        const maxY = Math.max(...allYs);
        const midline = (minY + maxY) / 2;
        const bucket = new Map();
        for (const p of allPts) {
          const x = Math.round(p[0]);
          let a = bucket.get(x);
          if (!a) {
            a = [];
            bucket.set(x, a);
          }
          a.push(p[1]);
        }
        const mergedPts = [];
        for (const [x, arr] of bucket) {
          if (arr.length === 1) {
            mergedPts.push([x, arr[0]]);
          } else {
            arr.sort((a, b) => a - b);
            const m = arr.length >> 1;
            const med = arr.length & 1 ? arr[m] : (arr[m - 1] + arr[m]) / 2;
            mergedPts.push([x, med]);
          }
        }
        mergedPts.sort((a, b) => a[0] - b[0]);
        sorted[bottomOnlyIdx].points = mergedPts;
        sorted[bottomOnlyIdx].score = Math.max(tCurve.score, bCurve.score);
        sorted.splice(topOnlyIdx, 1);
      }
    }
  }

  // Dedup de duplicatas SÓ quando há sobre-segmentação (mais candidatas que K),
  // mesmo gate do wave-merge. Sem isso, duas curvas DISTINTAS que se cruzam/correm
  // próximas (perfil a <tol px de mediana nas colunas em comum) eram fundidas —
  // ex.: synth_3_exp_log tracejado, exp+logaritmo, derrubava 4→3. O modelo já
  // entrega instâncias separadas; se há ≤K candidatas, todas são curvas reais.
  const trueKdedup = mergeOpts.K || K;
  const dedupAllowed = validCount > trueKdedup;
  const kept = [];
  const profs = [];
  for (const c of sorted) {
    const prof = profileOf(c.points);
    let dupIdx = -1;
    if (tol > 0 && dedupAllowed) {
      for (let i = 0; i < kept.length; i++) {
        if (profileDist(prof, profs[i]) < tol) {
          dupIdx = i;
          break;
        }
      }
    }
    if (dupIdx >= 0) {
      kept[dupIdx].points = kept[dupIdx].points.concat(c.points);
      profs[dupIdx] = profileOf(kept[dupIdx].points);
    } else {
      if (kept.length >= K) continue;
      kept.push(c);
      profs.push(prof);
    }
  }
  return kept;
}

// Catmull-Rom spline (passa pelos pontos)
function catmullRom(pts) {
  if (pts.length < 2) return pts;
  if (pts.length === 2) return pts;
  const out = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];
    const steps = 8;
    for (let s = 0; s < steps; s++) {
      const t = s / steps,
        t2 = t * t,
        t3 = t2 * t;
      const x =
        0.5 *
        (2 * p1[0] +
          (-p0[0] + p2[0]) * t +
          (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
          (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
      const y =
        0.5 *
        (2 * p1[1] +
          (-p0[1] + p2[1]) * t +
          (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
          (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
      out.push([x, y]);
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

function adaptiveSmooth(pts) {
  return pts;
  if (pts.length < 3) return pts;

  // 1. Filtro mediana para remover ruído isolado de pixel
  const filtered = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const yMedian = median([pts[i - 1][1], pts[i][1], pts[i + 1][1]]);
    filtered.push([pts[i][0], yMedian]);
  }
  filtered.push(pts[pts.length - 1]);

  // 2. Detecção de cantos/quinas
  const corners = [0];
  for (let i = 1; i < filtered.length - 1; i++) {
    const dx1 = filtered[i][0] - filtered[i - 1][0];
    const dy1 = filtered[i][1] - filtered[i - 1][1];
    const dx2 = filtered[i + 1][0] - filtered[i][0];
    const dy2 = filtered[i + 1][1] - filtered[i][1];
    const len1 = Math.sqrt(dx1 * dx1 + dy1 * dy1);
    const len2 = Math.sqrt(dx2 * dx2 + dy2 * dy2);

    if (len1 > 0.1 && len2 > 0.1) {
      const cos_theta = (dx1 * dx2 + dy1 * dy2) / (len1 * len2);
      // Cantos pronunciados (mudança > 45 graus) e com desvio mínimo relevante
      if (
        cos_theta < 0.7 &&
        (Math.abs(dy1) > 2.0 || Math.abs(dy2) > 2.0 || Math.abs(dx1) > 2.0 || Math.abs(dx2) > 2.0)
      ) {
        corners.push(i);
      }
    }
  }
  corners.push(filtered.length - 1);

  // 3. Segmentação e interpolação adaptativa por trecho
  const out = [];
  for (let k = 0; k < corners.length - 1; k++) {
    const start = corners[k];
    const end = corners[k + 1];
    const seg = filtered.slice(start, end + 1);

    if (seg.length <= 2) {
      if (out.length > 0) out.pop();
      out.push(...seg);
      continue;
    }

    // Medida de desvio máximo em relação ao segmento de reta ligando as extremidades
    const A = seg[0];
    const B = seg[seg.length - 1];
    const lineLen = Math.sqrt((B[0] - A[0]) ** 2 + (B[1] - A[1]) ** 2);
    let maxDev = 0;

    if (lineLen > 0.1) {
      for (let i = 1; i < seg.length - 1; i++) {
        const P = seg[i];
        const dev = Math.abs((B[1] - A[1]) * P[0] - (B[0] - A[0]) * P[1] + B[0] * A[1] - B[1] * A[0]) / lineLen;
        if (dev > maxDev) maxDev = dev;
      }
    }

    let interp;
    if (maxDev < 1.5) {
      // Trecho reto (degraus horizontais/verticais): projeta linearmente mantendo todos os pontos do X!
      interp = seg.map((p) => {
        const t = (p[0] - A[0]) / (B[0] - A[0] || 1);
        return [p[0], A[1] + t * (B[1] - A[1])];
      });
    } else {
      // Trecho curvo: aplica suavização 1D de média móvel sobre os valores Y (mantendo X estrito e impedindo loops)
      interp = [];
      interp.push(seg[0]);
      for (let i = 1; i < seg.length - 1; i++) {
        const ySmooth = (seg[i - 1][1] + seg[i][1] + seg[i + 1][1]) / 3;
        interp.push([seg[i][0], ySmooth]);
      }
      interp.push(seg[seg.length - 1]);
    }

    if (out.length > 0) out.pop();
    out.push(...interp);
  }

  return out;
}

// Upsample máscara pequena (hSmall x wSmall) pra 512x512
function upsampleMask(maskSmall, wSmall, hSmall, wBig, hBig) {
  const out = new Uint8Array(wBig * hBig);
  const sx = wSmall / wBig,
    sy = hSmall / hBig;
  for (let y = 0; y < hBig; y++) {
    const sy0 = Math.floor(y * sy);
    const sy1 = Math.min(hSmall - 1, sy0 + 1);
    for (let x = 0; x < wBig; x++) {
      const sx0 = Math.floor(x * sx);
      const sx1 = Math.min(wSmall - 1, sx0 + 1);
      const v =
        (maskSmall[sy0 * wSmall + sx0] +
          maskSmall[sy0 * wSmall + sx1] +
          maskSmall[sy1 * wSmall + sx0] +
          maskSmall[sy1 * wSmall + sx1]) /
        4;
      out[y * wBig + x] = v > 0.5 ? 1 : 0;
    }
  }
  return out;
}

// Extrai pontos (px, py) de máscara binária
function maskToPoints(mask, w, h, stride = 2) {
  const pts = [];
  for (let y = 0; y < h; y += stride) {
    for (let x = 0; x < w; x += stride) {
      if (mask[y * w + x] > 0) pts.push([x, y]);
    }
  }
  return pts;
}

// Resize ImageData via canvas
function resizeImageData(src, size) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const tmp = document.createElement('canvas');
  tmp.width = src.width;
  tmp.height = src.height;
  tmp.getContext('2d').putImageData(src, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(tmp, 0, 0, size, size);
  return ctx.getImageData(0, 0, size, size);
}

function dilate(mask, W, H, r) {
  const tmp = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) {
    const row = y * W;
    for (let x = 0; x < W; x++) {
      let v = 0;
      const lo = Math.max(0, x - r),
        hi = Math.min(W - 1, x + r);
      for (let nx = lo; nx <= hi; nx++)
        if (mask[row + nx]) {
          v = 1;
          break;
        }
      tmp[row + x] = v;
    }
  }
  const out = new Uint8Array(W * H);
  for (let x = 0; x < W; x++) {
    for (let y = 0; y < H; y++) {
      let v = 0;
      const lo = Math.max(0, y - r),
        hi = Math.min(H - 1, y + r);
      for (let ny = lo; ny <= hi; ny++)
        if (tmp[ny * W + x]) {
          v = 1;
          break;
        }
      out[y * W + x] = v;
    }
  }
  return out;
}
function erode(mask, W, H, r) {
  const tmp = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) {
    const row = y * W;
    for (let x = 0; x < W; x++) {
      let v = 1;
      const lo = Math.max(0, x - r),
        hi = Math.min(W - 1, x + r);
      for (let nx = lo; nx <= hi; nx++)
        if (!mask[row + nx]) {
          v = 0;
          break;
        }
      tmp[row + x] = v;
    }
  }
  const out = new Uint8Array(W * H);
  for (let x = 0; x < W; x++) {
    for (let y = 0; y < H; y++) {
      let v = 1;
      const lo = Math.max(0, y - r),
        hi = Math.min(H - 1, y + r);
      for (let ny = lo; ny <= hi; ny++)
        if (!tmp[ny * W + x]) {
          v = 0;
          break;
        }
      out[y * W + x] = v;
    }
  }
  return out;
}
function morphClose(mask, W, H, r) {
  return r > 0 ? erode(dilate(mask, W, H, r), W, H, r) : mask;
}

function segmentByTopology(bucketPts, anchorPts, hasInkCol, W, H, plot, P) {
  if (bucketPts.length < 10) {
    const pr = buildCurve(anchorPts);
    return pr.length >= 2 ? [pr] : [];
  }
  const mask = new Uint8Array(W * H);
  for (const p of bucketPts) {
    const x = Math.round(p[0]),
      y = Math.round(p[1]);
    if (x >= 0 && x < W && y >= 0 && y < H) mask[y * W + x] = 1;
  }
  const closed = morphClose(mask, W, H, P.CLOSE_R);
  const blobs = Pipeline.connectedBlobs(closed, W, H, { minArea: P.MIN_AREA, maxArea: 1e12, plot });
  const label = new Int32Array(W * H).fill(-1);
  const valid = [];
  for (const b of blobs) {
    if (b.area < P.MIN_AREA) continue;
    const id = valid.length;
    for (const q of b.px) label[q] = id;
    valid.push(b);
  }
  if (!valid.length) {
    const pr = buildCurve(anchorPts);
    return pr.length >= 2 ? [pr] : [];
  }
  const groups = valid.map(() => []);
  for (const p of bucketPts) {
    const x = Math.round(p[0]),
      y = Math.round(p[1]);
    if (x < 0 || x >= W || y < 0 || y >= H) continue;
    const id = label[y * W + x];
    if (id >= 0) groups[id].push([p[0], p[1]]);
  }
  let segs = groups
    .filter((g) => g.length >= 1)
    .map((g) => buildCurve(g))
    .filter((s) => s.length >= 1);
  if (!segs.length) {
    const pr = buildCurve(anchorPts);
    return pr.length >= 2 ? [pr] : [];
  }
  segs.sort((a, b) => a[0][0] - b[0][0]);

  const runs = [[segs[0]]];
  for (let s = 1; s < segs.length; s++) {
    const prevRun = runs[runs.length - 1];
    const a = prevRun[prevRun.length - 1];
    const b = segs[s];
    const aEnd = a[a.length - 1],
      aPrev = a.length >= 2 ? a[a.length - 2] : a[0];
    const bStart = b[0];
    const xgap = bStart[0] - aEnd[0];
    const dax = aEnd[0] - aPrev[0];
    const slope = Math.abs(dax) > 1e-6 ? (aEnd[1] - aPrev[1]) / dax : 0;
    const yPred = aEnd[1] + slope * (bStart[0] - aEnd[0]);
    const yDiff = Math.min(Math.abs(bStart[1] - yPred), Math.abs(bStart[1] - aEnd[1]));
    const dynamicYtol = P.MERGE_YTOL * (1 + Math.abs(slope));
    if (xgap >= -2 && xgap <= P.MERGE_XGAP && yDiff <= dynamicYtol) prevRun.push(b);
    else runs.push([b]);
  }
  const anchorByCol = new Map();
  for (const p of anchorPts) {
    const xi = Math.round(p[0]);
    if (!anchorByCol.has(xi)) anchorByCol.set(xi, []);
    anchorByCol.get(xi).push(p[1]);
  }
  return runs.map((run) => {
    const all = [];
    for (const seg of run) for (const p of seg) all.push([p[0], p[1]]);
    const prof = buildCurve(all);
    const have = new Set(prof.map((p) => Math.round(p[0])));
    const x0 = prof[0][0],
      x1 = prof[prof.length - 1][0];
    const fill = [];
    for (const [xi, ys] of anchorByCol) {
      if (xi <= x0 || xi >= x1 || have.has(xi)) continue;
      if (hasInkCol(xi)) fill.push([xi, median(ys)]);
    }
    return fill.length ? buildCurve(prof.concat(fill)) : prof;
  });
}

class LFPipeline {
  constructor(modelPath, opts = {}) {
    this.modelPath = modelPath;
    this.size = 512;
    this.scoreThr = opts.scoreThr || 0.5;
    this.useRefine = opts.useRefine !== false;
    this.maxQueries = opts.maxQueries || 30;
    this.session = null;
  }

  async init() {
    if (typeof ort === 'undefined') {
      throw new Error(
        'onnxruntime-web (ort) não carregado. Adicione <script src="https://cdn.jsdelivr.net/npm/onnxruntime-web@1.18.0/dist/ort.min.js">',
      );
    }
    // Threads no WASM só funcionam com crossOriginIsolated (SharedArrayBuffer).
    // Sem isso, forçar numThreads>1 só gera warning e roda single-thread mesmo
    // (ver coi-serviceworker.js pra habilitar via Service Worker).
    // Medido (mesma máquina, modelo int8): 1t=3900ms, 2t=2130ms, 4t=1200ms,
    // 8t=1030ms, 16t=930ms (ganho marginal acima de 8). Cap em 8 evita
    // sobrecarregar dispositivos fracos sem abrir mão de quase todo o ganho.
    if (typeof window !== 'undefined' && window.crossOriginIsolated) {
      ort.env.wasm.numThreads = Math.min(8, (typeof navigator !== 'undefined' && navigator.hardwareConcurrency) || 4);
    } else {
      ort.env.wasm.numThreads = 1;
    }
    // Suprime warnings ruidosos do ort sobre initializers não-usados
    // (eles vêm do PaddleDetection det.onnx, não do nosso Mask2Former).
    ort.env.logLevel = 'error';
    // graphOptimizationLevel 'disabled': 'basic' custava ~32s no create()
    // (otimizador de grafo é patológico neste int8; ~37s até no ORT nativo).
    // Em ort-web 1.18 nem o 'basic' funde QDQ, então desligar não muda a
    // execução: init 32.4s→4.2s com infer idêntico (~1.8s).
    this.session = await ort.InferenceSession.create(this.modelPath, {
      executionProviders: ['wasm'],
      graphOptimizationLevel: 'disabled',
    });
    return this;
  }

  async infer(imageData, opts = {}) {
    console.log('LF_INFERENCE_RUNNING_V2', { useRefine: opts.useRefine !== false, TOL_DYNAMIC: true });
    const K = opts.K || 6;
    const useRefine = opts.useRefine !== false;
    const scoreThr = opts.scoreThr || this.scoreThr;

    const t0 = performance.now();
    // 1. Resize + tensor
    const resized = resizeImageData(imageData, this.size);
    const tensor = this.toTensor(resized);
    const tPrep = performance.now() - t0;

    // 2. Inferência ONNX
    const t1 = performance.now();
    const out = await this.session.run({ pixel_values: tensor });
    const tInfer = performance.now() - t1;

    // 3. Pós-process: extrair máscaras
    const t2 = performance.now();
    const masksData = out.masks_queries_logits.data;
    const classesData = out.class_queries_logits.data;
    const maskShape = out.masks_queries_logits.dims;
    const Q = maskShape[1];
    const mh = maskShape[2],
      mw = maskShape[3];
    const numClasses = classesData.length / Q;

    const curves = [];
    for (let q = 0; q < Q; q++) {
      // Score via softmax da classe 0
      const logits = [];
      for (let c = 0; c < numClasses; c++) {
        logits.push(classesData[q * numClasses + c]);
      }
      const maxL = Math.max.apply(null, logits);
      let expSum = 0;
      const exp = logits.map((l) => {
        const e = Math.exp(l - maxL);
        expSum += e;
        return e;
      });
      const score = exp[0] / expSum;

      if (score < scoreThr) continue;

      // Sigmoid da máscara
      const maskBin = new Uint8Array(mh * mw);
      for (let i = 0; i < mh * mw; i++) {
        const v = masksData[q * mh * mw + i];
        const sig = v >= 0 ? 1 / (1 + Math.exp(-v)) : Math.exp(v) / (1 + Math.exp(v));
        maskBin[i] = sig > 0.5 ? 1 : 0;
      }

      // Upsample pra 512x512
      const maskUp = upsampleMask(maskBin, mw, mh, this.size, this.size);

      // Pontos
      const pts512 = maskToPoints(maskUp, this.size, this.size, 2);
      const sx = imageData.width / this.size;
      const sy = imageData.height / this.size;
      const pts = pts512.map((p) => [p[0] * sx, p[1] * sy]);

      if (pts.length >= 5) {
        curves.push({ q, score, points: pts });
      }
    }

    const K_temp = useRefine ? Math.max(K + 4, 8) : K;
    const topK = selectQueries(curves, K_temp, opts.legendBox, opts.nmsTol, opts.plot, opts);

    // 4. Spline / refino
    let traces = topK.map((c, i) => ({
      id: i,
      color: `c${i}`,
      points: c.points,
      score: c.score,
      xRange: [0, imageData.width],
      style: 'solid',
      duty: 1.0,
    }));

    if (useRefine) {
      traces = this.refine(traces, imageData, K, {
        plot: opts.plot,
        legendBox: opts.legendBox,
        refineMergeTol: opts.refineMergeTol,
        mergeGuardK: opts.mergeGuardK,
      });
    } else {
      traces = traces.map((t) => {
        const sorted = buildCurve(t.points);
        const pts = adaptiveSmooth(sorted);
        return { ...t, points: pts };
      });
    }

    const tPost = performance.now() - t2;
    const tTotal = performance.now() - t0;
    traces._timings = {
      prep: tPrep.toFixed(1),
      infer: tInfer.toFixed(1),
      post: tPost.toFixed(1),
      total: tTotal.toFixed(1),
      n_queries: Q,
      n_curves: traces.length,
    };
    return traces;
  }

  toTensor(imgData) {
    const SIZE = this.size;
    const data = imgData.data;
    const out = new Float32Array(3 * SIZE * SIZE);
    const mean = [0.485, 0.456, 0.406],
      std = [0.229, 0.224, 0.225];
    for (let i = 0; i < SIZE * SIZE; i++) {
      for (let c = 0; c < 3; c++) {
        out[c * SIZE * SIZE + i] = (data[i * 4 + c] / 255 - mean[c]) / std[c];
      }
    }
    return new ort.Tensor('float32', out, [1, 3, SIZE, SIZE]);
  }

  // Refino por atribuição de tinta ("fill"): usa as máscaras cruas do modelo
  // como ÂNCORAS FIXAS e atribui cada pixel de tinta (Otsu, menos grade e
  // legenda) à curva mais próxima — MAS só quando a atribuição é inequívoca
  // (curva mais próxima ≥4px mais perto que a 2ª). Nos cruzamentos, várias
  // curvas ficam equidistantes → não atribui, deixando a máscara do modelo
  // decidir. Modelos NÃO são re-estimados (evita drift que degradava os casos
  // de muitas curvas). Medido: +10pt de recall médio, sem regressão em 10
  // cenários (synth_5 78.8→94.2). Antes: inkMask não tinha .fragments e este
  // passo só suavizava (era um no-op de refino).
  refine(traces, imageData, K, opts = {}) {
    const smoothOnly = () =>
      traces.map((t) => {
        const sorted = buildCurve(t.points.map((p) => (Array.isArray(p) ? p : [p.x, p.y])));
        const pts = adaptiveSmooth(sorted);
        return { ...t, points: pts };
      });
    if (!Pipeline || !Pipeline.inkMask) return smoothOnly();

    let inkPts, ink;
    try {
      ink = Pipeline.inkMask(imageData);
      inkPts = inkPointsFromMask(imageData, opts.plot, opts.legendBox);
    } catch (e) {
      return smoothOnly();
    }
    if (!inkPts || inkPts.length < 8) return smoothOnly();

    const MARGIN = 4;
    const anchors = traces.map((t) => t.points.map((p) => (Array.isArray(p) ? p : [p.x, p.y])));
    const models = anchors.map((pts) => curveModel(buildCurve(pts)));

    // Gate de COR: a tolerância geométrica acima (TOL) é dinâmica e pode chegar
    // a 200px — generosa o bastante pra, num cruzamento ou perto de uma
    // assíntota vertical (ex.: tan(x)), pixels de tinta de UMA curva serem
    // atribuídos à curva VIZINHA só por estarem geometricamente mais pertos do
    // modelo (errado) dela do que de qualquer outro. Quando as curvas têm CORES
    // bem distintas entre si, a cor do próprio pixel de tinta já diz de qual
    // curva ele é — não precisa arriscar no geométrico. Só ativa quando TODAS as
    // curvas têm cores mutuamente distantes (evita regressão em P&B/cinza, onde
    // as cores são iguais/quase iguais e o geométrico é o único sinal disponível).
    const refColors = anchors.map((pts) => referenceColor(imageData, pts));
    const COLOR_SEP = 45,
      COLOR_TOL = 70;
    let distinctColors = refColors.length >= 2;
    for (let i = 0; i < refColors.length && distinctColors; i++) {
      for (let j = i + 1; j < refColors.length; j++) {
        if (colorDist(refColors[i], refColors[j]) < COLOR_SEP) {
          distinctColors = false;
          break;
        }
      }
    }

    const buckets = anchors.map(() => []);

    for (const p of inkPts) {
      let b1 = Infinity,
        b2 = Infinity,
        bi = -1;
      for (let m = 0; m < models.length; m++) {
        if (distinctColors && colorDist([p[2], p[3], p[4]], refColors[m]) > COLOR_TOL) continue;
        const yy = models[m](p[0]);
        if (Number.isNaN(yy)) continue;
        const d = Math.abs(p[1] - yy);
        if (d < b1) {
          b2 = b1;
          b1 = d;
          bi = m;
        } else if (d < b2) {
          b2 = d;
        }
      }
      const TOL = Math.max(15, Math.min(200, b2 - MARGIN));
      if (bi >= 0 && b1 <= TOL && b2 - b1 >= MARGIN) {
        // Se o ponto está longe da âncora (>15px), exige conectividade vertical
        if (b1 > 15 && ink && ink.mask) {
          const yy = models[bi](p[0]);
          const y0 = Math.min(p[1], yy);
          const y1 = Math.max(p[1], yy);
          let gap = 0;
          let connected = true;
          for (let y = Math.round(y0); y <= Math.round(y1); y++) {
            let hasInk = false;
            for (let dx = -4; dx <= 4; dx++) {
              const nx = Math.round(p[0]) + dx;
              if (nx >= 0 && nx < ink.w) {
                if (ink.mask[Math.round(y) * ink.w + nx] > 0) {
                  hasInk = true;
                  break;
                }
              }
            }
            if (!hasInk) {
              gap++;
              if (gap > 4) {
                connected = false;
                break;
              }
            } else {
              gap = 0;
            }
          }
          if (!connected) continue;
        }
        buckets[bi].push(p);
      }
    }

    // Extensão por conectividade 8-vizinhos: propaga cada bucket ao longo de traços contínuos
    // de tinta para recuperar ramos de assíntota em que a âncora do modelo ficou curta/cortada.
    const distToModel = (m, x, y) => {
      const yy = models[m](x);
      return Number.isNaN(yy) ? Infinity : Math.abs(y - yy);
    };
    const W_IMG = imageData.width,
      H_IMG = imageData.height;
    const seedOwner = new Int32Array(W_IMG * H_IMG).fill(-1);
    const seedQueue = [];
    const seedInkMap = new Map();
    for (const p of inkPts) {
      const x = Math.round(p[0]),
        y = Math.round(p[1]);
      if (x >= 0 && x < W_IMG && y >= 0 && y < H_IMG) seedInkMap.set(y * W_IMG + x, p);
    }
    for (let m = 0; m < buckets.length; m++) {
      for (const p of buckets[m]) {
        const x = Math.round(p[0]),
          y = Math.round(p[1]);
        if (x >= 0 && x < W_IMG && y >= 0 && y < H_IMG) {
          const idx = y * W_IMG + x;
          if (seedOwner[idx] === -1) {
            seedOwner[idx] = m;
            seedQueue.push(p);
          }
        }
      }
    }
    let seedHead = 0;
    while (seedHead < seedQueue.length) {
      const p = seedQueue[seedHead++];
      const cx = Math.round(p[0]),
        cy = Math.round(p[1]);
      const m = seedOwner[cy * W_IMG + cx];
      const d_m = distToModel(m, cx, cy);

      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const nx = cx + dx,
            ny = cy + dy;
          if (nx >= 0 && nx < W_IMG && ny >= 0 && ny < H_IMG) {
            const nidx = ny * W_IMG + nx;
            if (seedOwner[nidx] === -1 && seedInkMap.has(nidx)) {
              let closerToOther = false;
              for (let m2 = 0; m2 < models.length; m2++) {
                if (m2 === m) continue;
                const d_other = distToModel(m2, nx, ny);
                if (d_other < d_m - 15) {
                  if (distinctColors) {
                    const np = seedInkMap.get(nidx);
                    const cDistCur = colorDist([np[2], np[3], np[4]], refColors[m]);
                    const cDistOther = colorDist([np[2], np[3], np[4]], refColors[m2]);
                    if (cDistCur < 45 && cDistOther > 55) {
                      continue;
                    }
                  }
                  closerToOther = true;
                  break;
                }
              }
              if (closerToOther) continue;

              const np = seedInkMap.get(nidx);
              if (distinctColors && colorDist([np[2], np[3], np[4]], refColors[m]) > COLOR_TOL) continue;

              seedOwner[nidx] = m;
              buckets[m].push(np);
              seedQueue.push(np);
            }
          }
        }
      }
    }

    function profileOf(points) {
      const bucket = new Map();
      for (const p of points) {
        const xi = Math.round(p[0]);
        let a = bucket.get(xi);
        if (!a) {
          a = [];
          bucket.set(xi, a);
        }
        a.push(p[1]);
      }
      const m = new Map();
      for (const [xi, a] of bucket) {
        a.sort((x, y) => x - y);
        const n = a.length,
          half = n >> 1;
        m.set(xi, n & 1 ? a[half] : (a[half - 1] + a[half]) / 2);
      }
      return m;
    }

    function profileDist(pa, pb) {
      const ds = [];
      for (const [xi, ya] of pa) {
        const yb = pb.get(xi);
        if (yb !== undefined) ds.push(Math.abs(ya - yb));
      }
      if (ds.length < 5) return 1e9;
      ds.sort((x, y) => x - y);
      const n = ds.length,
        half = n >> 1;
      return n & 1 ? ds[half] : (ds[half - 1] + ds[half]) / 2;
    }

    const active = new Array(traces.length).fill(true);
    const refineMergeTol = opts.refineMergeTol != null ? opts.refineMergeTol : 8;
    const mergeGuardK = opts.mergeGuardK ? K : 0; // não fundir abaixo de K curvas
    let activeCount = traces.length;
    const mergedBuckets = buckets.map((b) => b.slice());
    const mergedAnchors = anchors.map((a) => a.slice());
    const mergedScores = traces.map((t) => t.score);

    // ── Correção de consistência de rótulo ──
    // Quando 2+ curvas se cruzam, o modelo pode atribuir as máscaras de forma
    // inconsistente (ex: em x=250, raw[0] pega a curva de baixo; em x=350,
    // raw[0] pega a curva de cima). Detecta e corrige usando a tendência
    // global: para cada coluna, escolhe a query que está mais perto da
    // "curva de referência" (baseada na média dos últimos pontos).
    if (traces.length >= 2) {
      const profs = mergedBuckets.map(profileOf);
      // Calcula a tendência global de cada trace (média dos últimos 5 pontos)
      const trends = profs.map((prof) => {
        const ys = [...prof.values()].slice(-5);
        return ys.length ? ys.reduce((a, b) => a + b, 0) / ys.length : 0;
      });

      for (let i = 0; i < traces.length; i++) {
        if (!active[i] || profs[i].size < 10) continue;
        for (let j = i + 1; j < traces.length; j++) {
          if (!active[j] || profs[j].size < 10) continue;

          // Encontra colunas onde ambos têm pontos
          const commonCols = [];
          for (const [x, y] of profs[i]) {
            if (profs[j].has(x)) commonCols.push(x);
          }
          if (commonCols.length < 20) continue;

          // Para cada coluna, verifica se trace[i] e trace[j] estão "trocados"
          // (ou seja, trace[i] está mais perto de trend[j] e vice-versa)
          let swapCount = 0;
          for (const x of commonCols) {
            const yi = profs[i].get(x);
            const yj = profs[j].get(x);
            const distI = Math.abs(yi - trends[i]);
            const distJ = Math.abs(yj - trends[j]);
            const crossI = Math.abs(yi - trends[j]);
            const crossJ = Math.abs(yj - trends[i]);
            // Se trace[i] está mais perto de trend[j] e trace[j] está mais
            // perto de trend[i], então estão trocados
            if (crossI < distI && crossJ < distJ) swapCount++;
          }

          // Se >30% das colunas estão trocadas, há inconsistência
          if (swapCount / commonCols.length > 0.3) {
            console.log(
              `[LFPipeline] Inconsistência de rótulo entre traces ${i} e ${j}: ${swapCount}/${commonCols.length} colunas trocadas`,
            );
            // Corrige: para cada coluna trocada, troca os pontos
            for (const x of commonCols) {
              const yi = profs[i].get(x);
              const yj = profs[j].get(x);
              const distI = Math.abs(yi - trends[i]);
              const distJ = Math.abs(yj - trends[j]);
              const crossI = Math.abs(yi - trends[j]);
              const crossJ = Math.abs(yj - trends[i]);
              if (crossI < distI && crossJ < distJ) {
                // Troca
                profs[i].set(x, yj);
                profs[j].set(x, yi);
              }
            }
          }
        }
      }
    }

    for (let i = 0; i < traces.length; i++) {
      if (!active[i]) continue;
      const profI = profileOf(mergedBuckets[i]);
      if (profI.size < 5) continue;

      for (let j = i + 1; j < traces.length; j++) {
        if (!active[j]) continue;
        const profJ = profileOf(mergedBuckets[j]);
        if (profJ.size < 5) continue;

        if (refineMergeTol <= 0 || activeCount <= mergeGuardK) continue;
        const dist = profileDist(profI, profJ);
        if (dist < refineMergeTol) {
          mergedBuckets[i] = mergedBuckets[i].concat(mergedBuckets[j]);
          mergedAnchors[i] = mergedAnchors[i].concat(mergedAnchors[j]);
          mergedScores[i] = Math.max(mergedScores[i], mergedScores[j]);
          active[j] = false;
          activeCount--;
        }
      }
    }

    // Presença de tinta POR CURVA (não global!) em cada coluna x, pra distinguir
    // "sem ink desta curva aqui = singularidade matemática real" (ex.: 1/x em
    // x=0, onde as 2 pernas saem da faixa visível de y ANTES de se encontrarem,
    // sem nenhum pixel desenhado entre elas) de "ink existe mas o ink-refine não
    // pegou" (thin/faint line — aí sim vale preencher com a âncora crua do
    // modelo). Um Set GLOBAL de colunas-com-tinta erraria aqui: perto de x=0 a
    // MAGENTA (tan) tem tinta na mesma coluna que falta ao VERDE (1/x), então
    // "há tinta na coluna" (de outra curva) mascararia a ausência da própria.
    // Usa a MESMA cor de referência do gate anterior pra filtrar por curva;
    // sem cores distintas (P&B), cai no comportamento antigo (qualquer tinta).
    const colColors = new Map(); // x -> [[r,g,b], ...]
    for (const p of inkPts) {
      const xi = Math.round(p[0]);
      let a = colColors.get(xi);
      if (!a) {
        a = [];
        colColors.set(xi, a);
      }
      a.push([p[2], p[3], p[4]]);
    }
    const colHasInkFor = (i, xi) => {
      const cs = colColors.get(xi);
      if (!cs || !cs.length) return false;
      if (!distinctColors) return true;
      return cs.some((c) => colorDist(c, refColors[i]) <= COLOR_TOL);
    };

    const P = {
      CLOSE_R: opts.CLOSE_R != null ? opts.CLOSE_R : 0,
      MIN_AREA: opts.MIN_AREA != null ? opts.MIN_AREA : 1,
      MERGE_XGAP: opts.MERGE_XGAP != null ? opts.MERGE_XGAP : 28,
      MERGE_YTOL: opts.MERGE_YTOL != null ? opts.MERGE_YTOL : 14,
    };
    const W = imageData.width,
      H = imageData.height;

    let finalTraces = [];
    for (let i = 0; i < traces.length; i++) {
      if (!active[i]) continue;

      const segs = segmentByTopology(
        mergedBuckets[i],
        mergedAnchors[i],
        (xi) => colHasInkFor(i, xi),
        W,
        H,
        opts.plot,
        P,
      );
      // Flatten segmentos em uma curva contínua
      let prof = [];
      for (const seg of segs) for (const p of seg) prof.push([p[0], p[1]]);
      if (!prof.length) {
        prof = buildCurve(mergedAnchors[i]);
      }
      if (!prof.length) continue;

      // Marca "gapAfter" onde há DESCONTINUIDADE REAL (assíntota, ex.: tan(x))
      // Critério: (1) buraco em x > GAP_PX, (2) sem tinta DESTA cor no buraco,
      // (3) curva realmente ROMPE — salto de y grande OU ambos lados na borda do plot
      const GAP_PX = 4;
      const plotH = opts.plot && opts.plot.bottom > opts.plot.top ? opts.plot.bottom - opts.plot.top : imageData.height;
      const pTop = opts.plot ? opts.plot.top : 0;
      const pBot = opts.plot ? opts.plot.bottom : imageData.height;
      const yMid = (pTop + pBot) / 2;
      const edgeBand = 0.1 * plotH;
      const nearVEdge = (y) => y - pTop < edgeBand || pBot - y < edgeBand;
      const out = prof.map((p, idx) => {
        if (idx === prof.length - 1) return [p[0], p[1], false];
        const nextX = prof[idx + 1][0],
          nextY = prof[idx + 1][1];
        const yJump = Math.abs(nextY - p[1]);
        const bothEdges = nearVEdge(p[1]) && nearVEdge(nextY);
        const crossedMidAxis = (p[1] - yMid) * (nextY - yMid) < 0 && nextX - p[0] > 6;

        if (yJump > 0.25 * plotH || bothEdges || crossedMidAxis) {
          return [p[0], p[1], true];
        }
        if (nextX - p[0] <= GAP_PX) return [p[0], p[1], false];
        let hasInk = colColors.size === 0;
        if (!hasInk) {
          for (let x = Math.round(p[0]) + 1; x < Math.round(nextX); x++) {
            if (colHasInkFor(i, x)) {
              hasInk = true;
              break;
            }
          }
        }
        return [p[0], p[1], !hasInk];
      });

      finalTraces.push({
        ...traces[i],
        score: mergedScores[i],
        points: out,
        n_fragments: mergedBuckets[i].length,
      });
    }

    finalTraces.sort((a, b) => b.score - a.score);
    finalTraces = finalTraces.slice(0, K);

    finalTraces.forEach((t, idx) => {
      t.id = idx;
      t.color = `c${idx}`;
    });

    return finalTraces;
  }
}

export { LFPipeline };
