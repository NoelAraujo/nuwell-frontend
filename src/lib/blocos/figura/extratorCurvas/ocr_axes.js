/**
 * ocr_axes.js — OCR (Tesseract/GOCR/OCRAD) e calibração de eixos.
 *
 * Extraído de data-extraction.js: carregamento lazy dos motores de OCR, segmentação
 * de tiras de texto e resolução/calibração dos eixos X/Y a partir dos rótulos
 * lidos. Domínio isolado do traçado de curvas (cor ou mono).
 *
 * Anexa ao mesmo objeto Pipeline:
 *   Pipeline.loadTesseract, Pipeline._getWorker, Pipeline._getGocr, Pipeline._getOcrad
 *   Pipeline._runs, Pipeline._segmentStrip, Pipeline.ocrEngines
 *   Pipeline.solveAxis, Pipeline.calibrateAxes
 *
 * Deve ser carregado APÓS data-extraction.js (browser: <script> depois; node:
 * required ao final de data-extraction.js). Pipeline.detectTextRegions/readTextRegions
 * (que ficam em data-extraction.js) chamam Pipeline._getWorker/_cropForOcr em tempo de
 * execução — a ordem de load não importa pois a resolução é por método no
 * mesmo objeto, não por closure.
 */
import Pipeline from './data-extraction.js';
const traceFallback = () => {};

// OCR Loader & Engines
Pipeline.loadTesseract = function () {
  if (!Pipeline._tessPromise) {
    Pipeline._tessPromise = new Promise((resolve, reject) => {
      if (window.Tesseract) return resolve(window.Tesseract);
      const s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
      s.onload = () => resolve(window.Tesseract);
      s.onerror = () => {
        Pipeline._tessPromise = null;
        reject(new Error('falha ao carregar Tesseract.js'));
      };
      document.head.appendChild(s);
    });
  }
  return Pipeline._tessPromise;
};

Pipeline._getWorker = async function (onProgress) {
  if (Pipeline._worker) return Pipeline._worker;
  const T = await Pipeline.loadTesseract();
  const worker = await T.createWorker('eng', 1, {
    logger: onProgress || ((m) => console.log('[Tess]', m.status, Math.round(m.progress * 100) + '%')),
  });
  Pipeline._worker = worker;
  return worker;
};

Pipeline._getGocr = function (_onProgress) {
  if (Pipeline._gocr) return Promise.resolve(Pipeline._gocr);
  if (!Pipeline._gocrPromise) {
    Pipeline._gocrPromise = new Promise((resolve, reject) => {
      if (window.GOCR) return resolve(window.GOCR);
      const s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/gocr@0.5.2/gocr.min.js';
      s.onload = () => {
        Pipeline._gocr = window.GOCR;
        resolve(window.GOCR);
      };
      s.onerror = () => {
        Pipeline._gocrPromise = null;
        reject(new Error('falha ao carregar GOCR.js'));
      };
      document.head.appendChild(s);
    });
  }
  return Pipeline._gocrPromise;
};

Pipeline._getOcrad = function (_onProgress) {
  if (Pipeline._ocrad) return Promise.resolve(Pipeline._ocrad);
  if (!Pipeline._ocradPromise) {
    Pipeline._ocradPromise = new Promise((resolve, reject) => {
      if (window.OCRAD) return resolve(window.OCRAD);
      const s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/ocrad.js@0.1.1/ocrad.js';
      s.onload = () => {
        Pipeline._ocrad = window.OCRAD;
        resolve(window.OCRAD);
      };
      s.onerror = () => {
        Pipeline._ocradPromise = null;
        reject(new Error('falha ao carregar OCRAD.js'));
      };
      document.head.appendChild(s);
    });
  }
  return Pipeline._ocradPromise;
};

Pipeline._runs = function (profile, minGap) {
  const runs = [];
  let start = -1,
    gap = 0;
  for (let i = 0; i < profile.length; i++) {
    const hit = profile[i] > 0;
    if (hit) {
      if (start < 0) start = i;
      gap = 0;
    } else if (start >= 0) {
      if (++gap >= minGap) {
        runs.push([start, i - gap]);
        start = -1;
      }
    }
  }
  if (start >= 0) runs.push([start, profile.length - 1]);
  return runs;
};

Pipeline._segmentStrip = function (canvas, horizontal) {
  const width = canvas.width,
    height = canvas.height;
  const clusters = [];
  const dark = (x, y) => {
    const d = canvas.getContext('2d').getImageData(x, y, 1, 1).data;
    return d[0] < 128;
  };

  if (!horizontal) {
    const xStart = Math.floor(width * 0.4);
    const xEnd = Math.floor(width * 0.85);
    const colInk = new Int32Array(width);
    for (let y = 0; y < height; y++) for (let x = xStart; x < xEnd; x++) if (dark(x, y)) colInk[x]++;
    const colThresh = Math.floor(height * 0.3);
    const prof = new Int32Array(height);
    for (let y = 0; y < height; y++)
      for (let x = xStart; x < xEnd; x++) if (dark(x, y) && colInk[x] < colThresh) prof[y]++;
    for (const [y0, y1] of Pipeline._runs(prof, 3)) {
      let cx0 = width,
        cx1 = 0;
      for (let y = y0; y <= y1; y++)
        for (let x = xStart; x < xEnd; x++)
          if (dark(x, y) && colInk[x] < colThresh) {
            if (x < cx0) cx0 = x;
            if (x > cx1) cx1 = x;
          }
      if (cx1 < cx0) continue;
      clusters.push({
        x0: Math.max(0, cx0 - 8),
        y0: Math.max(0, y0 - 8),
        x1: Math.min(width, cx1 + 9),
        y1: Math.min(height, y1 + 9),
        cx: (cx0 + cx1) / 2,
        cy: (y0 + y1) / 2,
      });
    }
  } else {
    const yEnd = Math.ceil(height * 0.6);
    let dy0 = height,
      dy1 = 0;
    for (let y = 0; y < yEnd; y++)
      for (let x = 0; x < width; x++)
        if (dark(x, y)) {
          if (y < dy0) dy0 = y;
          if (y > dy1) dy1 = y;
        }
    if (dy1 < dy0) return clusters;
    const digitH = Math.max(4, dy1 - dy0);
    const prof = new Int32Array(width);
    for (let x = 0; x < width; x++) for (let y = 0; y < yEnd; y++) if (dark(x, y)) prof[x]++;
    for (const [x0, x1] of Pipeline._runs(prof, Math.round(digitH * 0.8))) {
      clusters.push({
        x0: Math.max(0, x0 - 6),
        y0: Math.max(0, dy0 - 6),
        x1: Math.min(width, x1 + 7),
        y1: Math.min(height, dy1 + 7),
        cx: (x0 + x1) / 2,
        cy: (dy0 + dy1) / 2,
      });
    }
  }
  return clusters.slice(0, 16);
};

Pipeline.ocrEngines = {
  tesseract: {
    name: 'tesseract',
    async recognize(ctx) {
      const worker = await Pipeline._getWorker(ctx.onProgress);
      const run = async (psm) => {
        await worker.setParameters({ tessedit_pageseg_mode: psm });
        const { data } = await worker.recognize(ctx.canvas);
        return (data.words ?? []).map((wd) => ({
          text: wd.text,
          confidence: wd.confidence,
          cx: (wd.bbox.x0 + wd.bbox.x1) / 2,
          cy: (wd.bbox.y0 + wd.bbox.y1) / 2,
        }));
      };

      let words = await run('11');
      if (words.filter(ctx.accept).length < 2) {
        const alt = await run('6');
        if (alt.filter(ctx.accept).length > words.filter(ctx.accept).length) words = alt;
      }
      if (words.filter(ctx.accept).length >= 2) return words;

      const clusters = Pipeline._segmentStrip(ctx.canvas, ctx.horizontal);
      if (clusters.length >= 1) {
        await worker.setParameters({ tessedit_pageseg_mode: '10' });
        const seg = [];
        const extraScale = ctx.horizontal ? 1 : 2;
        for (const c of clusters) {
          const cw = c.x1 - c.x0;
          const ch = c.y1 - c.y0;
          const sub = document.createElement('canvas');
          sub.width = cw * extraScale;
          sub.height = ch * extraScale;
          const sctx = sub.getContext('2d');
          sctx.imageSmoothingEnabled = true;
          sctx.drawImage(ctx.canvas, c.x0, c.y0, cw, ch, 0, 0, sub.width, sub.height);
          const { data } = await worker.recognize(sub);
          let best = null;
          for (const wd of data.words ?? []) {
            if (!best || wd.confidence > best.confidence) best = wd;
          }
          seg.push({
            text: best ? best.text : (data.text ?? '').trim(),
            confidence: best ? best.confidence : (data.confidence ?? 0),
            cx: c.cx,
            cy: c.cy,
          });
        }
        const segAccepted = seg.filter(ctx.accept);
        if (segAccepted.length > words.filter(ctx.accept).length) words = seg;
      }
      return words;
    },
  },

  gocr: {
    name: 'gocr',
    async recognize(ctx) {
      const GOCR = await Pipeline._getGocr(ctx.onProgress);
      const results = [];
      try {
        const im = ctx.canvas.getContext('2d').getImageData(0, 0, ctx.canvas.width, ctx.canvas.height);
        const text = GOCR(im);
        const words = text.split(/\s+/).filter(Boolean);
        for (const w of words) {
          results.push({ text: w, confidence: 75, cx: ctx.canvas.width / 2, cy: ctx.canvas.height / 2 });
        }
      } catch (error) {
        traceFallback('ocr.gocr.fullStrip', error);
      }

      if (results.filter(ctx.accept).length < 2) {
        const clusters = Pipeline._segmentStrip(ctx.canvas, ctx.horizontal);
        if (clusters.length >= 1) {
          const seg = [];
          for (const c of clusters) {
            const sub = document.createElement('canvas');
            sub.width = c.x1 - c.x0;
            sub.height = c.y1 - c.y0;
            sub.getContext('2d').drawImage(ctx.canvas, c.x0, c.y0, sub.width, sub.height, 0, 0, sub.width, sub.height);
            try {
              const im = sub.getContext('2d').getImageData(0, 0, sub.width, sub.height);
              const text = GOCR(im).trim();
              if (text) seg.push({ text, confidence: 75, cx: c.cx, cy: c.cy });
            } catch (error) {
              traceFallback('ocr.gocr.segment', error);
            }
          }
          if (seg.filter(ctx.accept).length > results.filter(ctx.accept).length) {
            results.length = 0;
            results.push(...seg);
          }
        }
      }
      return results;
    },
  },

  ocrad: {
    name: 'ocrad',
    async recognize(ctx) {
      const OCRAD = await Pipeline._getOcrad(ctx.onProgress);
      const results = [];
      try {
        const im = ctx.canvas.getContext('2d').getImageData(0, 0, ctx.canvas.width, ctx.canvas.height);
        const text = OCRAD(im);
        const words = text.split(/\s+/).filter(Boolean);
        for (const w of words) {
          results.push({ text: w, confidence: 70, cx: ctx.canvas.width / 2, cy: ctx.canvas.height / 2 });
        }
      } catch (error) {
        traceFallback('ocr.ocrad.fullStrip', error);
      }

      if (results.filter(ctx.accept).length < 2) {
        const clusters = Pipeline._segmentStrip(ctx.canvas, ctx.horizontal);
        if (clusters.length >= 1) {
          const seg = [];
          for (const c of clusters) {
            const sub = document.createElement('canvas');
            sub.width = c.x1 - c.x0;
            sub.height = c.y1 - c.y0;
            sub.getContext('2d').drawImage(ctx.canvas, c.x0, c.y0, sub.width, sub.height, 0, 0, sub.width, sub.height);
            try {
              const im = sub.getContext('2d').getImageData(0, 0, sub.width, sub.height);
              const text = OCRAD(im).trim();
              if (text) seg.push({ text, confidence: 70, cx: c.cx, cy: c.cy });
            } catch (error) {
              traceFallback('ocr.ocrad.segment', error);
            }
          }
          if (seg.filter(ctx.accept).length > results.filter(ctx.accept).length) {
            results.length = 0;
            results.push(...seg);
          }
        }
      }
      return results;
    },
  },
};

// Eixos & Calibração
Pipeline.solveAxis = function (ocrWords, plot, horizontal, opts = {}) {
  const minConf = opts.minConfidence ?? 45;
  const normalized = () => ({ method: 'normalized', min: 0, max: 1, ticks: [], rejected: 0, r2: null });

  const parseNum = (t) => {
    t = (t || '').replace(/[^0-9.,+\-eE]/g, '');
    if (!t) return NaN;
    t = t.includes(',') && !t.includes('.') ? t.replace(',', '.') : t.replace(/,/g, '');
    return parseFloat(t);
  };

  const fitLine = (pts) => {
    const n = pts.length;
    if (n < 2) return null;
    let sx = 0,
      sy = 0,
      sxx = 0,
      sxy = 0;
    for (const p of pts) {
      sx += p.px;
      sy += p.value;
      sxx += p.px * p.px;
      sxy += p.px * p.value;
    }
    const den = n * sxx - sx * sx;
    if (Math.abs(den) < 1e-7) return null;
    const slope = (n * sxy - sx * sy) / den;
    const intercept = (sy - slope * sx) / n;

    const ymean = sy / n;
    let ssTot = 0,
      ssRes = 0;
    for (const p of pts) {
      const pred = slope * p.px + intercept;
      ssTot += (p.value - ymean) ** 2;
      ssRes += (p.value - pred) ** 2;
    }
    const r2 = ssTot > 0 ? 1 - ssRes / ssTot : 1;
    return { slope, intercept, r2 };
  };

  // 1. Try Linear Fit
  let ptsLinear = [];
  for (const w of ocrWords || []) {
    const val = parseNum(w.text);
    if (Number.isFinite(val) && w.confidence >= minConf) {
      ptsLinear.push({ px: w.cx_abs, value: val, conf: w.confidence });
    }
  }

  let fitLinear = null;
  let rejectedLinear = 0;
  if (ptsLinear.length >= 2) {
    fitLinear = fitLine(ptsLinear);
    while (ptsLinear.length > 2 && fitLinear) {
      let maxErr = -1,
        worstIdx = -1;
      for (let i = 0; i < ptsLinear.length; i++) {
        const pred = fitLinear.slope * ptsLinear[i].px + fitLinear.intercept;
        const err = Math.abs(ptsLinear[i].value - pred);
        if (err > maxErr) {
          maxErr = err;
          worstIdx = i;
        }
      }
      const tolerance = 0.15 * Math.abs(ptsLinear[worstIdx].value);
      if (maxErr > tolerance) {
        ptsLinear.splice(worstIdx, 1);
        rejectedLinear++;
        fitLinear = fitLine(ptsLinear);
      } else {
        break;
      }
    }
  }

  // 2. Try Logarithmic Fit
  let ptsLog = [];
  for (const w of ocrWords || []) {
    const txt = w.text.replace(/\s+/g, '');
    let val = NaN;
    const match10 = txt.match(/^10\^?(-?\d+)$/);
    if (match10) {
      val = Math.pow(10, parseInt(match10[1], 10));
    } else {
      const v = parseNum(txt);
      if (v > 0) val = v;
    }
    if (Number.isFinite(val) && w.confidence >= minConf) {
      ptsLog.push({ px: w.cx_abs, value: val, conf: w.confidence });
    }
  }

  let fitLog = null;
  let rejectedLog = 0;
  let logPts = [];
  if (ptsLog.length >= 2) {
    logPts = ptsLog.map((p) => ({ px: p.px, value: Math.log10(p.value) }));
    fitLog = fitLine(logPts);
    while (logPts.length > 2 && fitLog) {
      let maxErr = -1,
        worstIdx = -1;
      for (let i = 0; i < logPts.length; i++) {
        const pred = fitLog.slope * logPts[i].px + fitLog.intercept;
        const err = Math.abs(logPts[i].value - pred);
        if (err > maxErr) {
          maxErr = err;
          worstIdx = i;
        }
      }
      const tolerance = 0.3; // 0.3 log units
      if (maxErr > tolerance) {
        logPts.splice(worstIdx, 1);
        rejectedLog++;
        fitLog = fitLine(logPts);
      } else {
        break;
      }
    }
  }

  const useLog =
    fitLog &&
    logPts.length >= 2 &&
    (!fitLinear ||
      fitLinear.r2 < 0.9 ||
      fitLog.r2 > fitLinear.r2 + 0.05 ||
      (fitLog.r2 > 0.95 && ptsLog.some((p) => p.value > 1000)));

  const minPx = horizontal ? plot.left : plot.bottom;
  const maxPx = horizontal ? plot.right : plot.top;

  if (useLog) {
    const keptPx = new Set(logPts.map((p) => p.px));
    const finalTicks = ptsLog.filter((p) => keptPx.has(p.px));
    return {
      method: 'ocr',
      type: 'log',
      min: Math.pow(10, fitLog.slope * minPx + fitLog.intercept),
      max: Math.pow(10, fitLog.slope * maxPx + fitLog.intercept),
      ticks: finalTicks,
      rejected: rejectedLog,
      r2: fitLog.r2,
    };
  } else {
    if (!fitLinear || ptsLinear.length < 2) return normalized();
    return {
      method: 'ocr',
      type: 'linear',
      min: fitLinear.slope * minPx + fitLinear.intercept,
      max: fitLinear.slope * maxPx + fitLinear.intercept,
      ticks: ptsLinear,
      rejected: rejectedLinear,
      r2: fitLinear.r2,
    };
  }
};

Pipeline.calibrateAxes = async function (imageData, area, opts = {}) {
  const upscale = opts.upscale ?? 3;
  const yUpscale = opts.yUpscale ?? 6;
  const minConf = opts.minConfidence ?? 45;
  const { width: w, height: h } = imageData;
  const plot = area.plot;

  const normalized = () => ({ method: 'normalized', min: 0, max: 1, ticks: [], rejected: 0, r2: null });
  const engineOrder = opts.engines ?? ['tesseract', 'gocr', 'ocrad'];
  let anyEngine = false;
  const _ocrDeadline = Date.now() + (opts.ocrTimeoutMs ?? 5000);
  const _raceTimeout = (p, ms) =>
    Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('OCR timeout')), Math.max(0, ms)))]);

  const src = document.createElement('canvas');
  src.width = w;
  src.height = h;
  src.getContext('2d').putImageData(imageData, 0, 0);

  const crop = (x0, y0, x1, y1, up) => {
    const sc = up ?? upscale;
    x0 = Math.max(0, Math.round(x0));
    y0 = Math.max(0, Math.round(y0));
    x1 = Math.min(w, Math.round(x1));
    y1 = Math.min(h, Math.round(y1));
    if (x1 - x0 < 4 || y1 - y0 < 4) return null;
    const c = document.createElement('canvas');
    c.width = (x1 - x0) * sc;
    c.height = (y1 - y0) * sc;
    const cctx = c.getContext('2d');
    cctx.fillStyle = '#ffffff';
    cctx.fillRect(0, 0, c.width, c.height);
    cctx.imageSmoothingEnabled = true;
    cctx.drawImage(src, x0, y0, x1 - x0, y1 - y0, 0, 0, c.width, c.height);

    const colorCanvas = document.createElement('canvas');
    colorCanvas.width = c.width;
    colorCanvas.height = c.height;
    colorCanvas.getContext('2d').drawImage(c, 0, 0);

    const im = cctx.getImageData(0, 0, c.width, c.height);
    const d = im.data;
    const npx = d.length / 4;

    const hist = new Float64Array(256);
    for (let i = 0; i < d.length; i += 4) {
      hist[Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2])]++;
    }
    let sumAll = 0;
    for (let i = 0; i < 256; i++) sumAll += i * hist[i];
    let sumB = 0,
      wB = 0,
      bestVar = 0,
      bestT = 0;
    for (let t = 0; t < 256; t++) {
      wB += hist[t];
      if (wB === 0) continue;
      const wF = npx - wB;
      if (wF === 0) break;
      sumB += t * hist[t];
      const mB = sumB / wB;
      const mF = (sumAll - sumB) / wF;
      const between = wB * wF * (mB - mF) * (mB - mF);
      if (between > bestVar) {
        bestVar = between;
        bestT = t;
      }
    }
    const mid = bestT;

    let dark = 0;
    for (let i = 0; i < d.length; i += 4) {
      const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      const v = lum < mid ? 0 : 255;
      if (v === 0) dark++;
      d[i] = d[i + 1] = d[i + 2] = v;
      d[i + 3] = 255;
    }
    if (dark > d.length / 8) {
      for (let i = 0; i < d.length; i += 4) {
        d[i] = d[i + 1] = d[i + 2] = 255 - d[i];
      }
    }
    cctx.putImageData(im, 0, 0);
    return { canvas: c, colorCanvas, x0, y0, upscale: sc };
  };

  const parseNum = (t) => {
    t = (t || '').replace(/[^0-9.,+\-eE]/g, '');
    if (!t) return NaN;
    t = t.includes(',') && !t.includes('.') ? t.replace(',', '.') : t.replace(/,/g, '');
    return parseFloat(t);
  };

  const accept = (w) => {
    const v = parseNum(w.text);
    return Number.isFinite(v) && w.confidence >= minConf;
  };

  const readStrip = async (region, horizontal) => {
    if (!region) return { pts: [], words: [], engine: null };
    let best = { pts: [], words: [], engine: null };
    for (const name of engineOrder) {
      const engine = Pipeline.ocrEngines[name];
      if (!engine) continue;
      const remaining = _ocrDeadline - Date.now();
      if (remaining <= 0) break;
      let raw;
      try {
        anyEngine = true;
        raw = await _raceTimeout(
          engine.recognize({
            canvas: region.canvas,
            colorCanvas: region.colorCanvas,
            horizontal,
            onProgress: opts.onProgress,
            accept,
          }),
          remaining,
        );
      } catch (error) {
        // Motor de OCR indisponível ou sem leitura: tenta o próximo da lista.
        traceFallback('ocr.engine', error, { engine: name });
        continue;
      }
      const pts = [];
      for (const w of raw || []) {
        const val = parseNum(w.text);
        if (Number.isFinite(val) && w.confidence >= minConf) {
          const imgPx = horizontal ? region.x0 + w.cx / region.upscale : region.y0 + w.cy / region.upscale;
          pts.push({ px: imgPx, value: val, conf: w.confidence });
        }
      }
      if (pts.length > best.pts.length) {
        best = { pts, words: raw, engine: name };
      }
      if (pts.length >= 2) break;
    }
    return best;
  };

  const solveAxis = async (region, horizontal) => {
    const ocr = await readStrip(region, horizontal);
    if (!ocr.words || ocr.words.length === 0) return normalized();

    for (const w of ocr.words) {
      w.cx_abs = horizontal ? region.x0 + w.cx / region.upscale : region.y0 + w.cy / region.upscale;
    }

    return Pipeline.solveAxis(ocr.words, plot, horizontal, opts);
  };

  const hH = Math.max(22, Math.round(h * 0.075));
  const hW = Math.max(60, Math.round(w * 0.09));
  const xRegion = crop(plot.left - 4, plot.bottom + 2, plot.right + 4, plot.bottom + 2 + hH, upscale);
  const yRegion = crop(plot.left - 2 - hW, plot.top - 4, plot.left - 2, plot.bottom + 4, yUpscale);

  let xAxisRes, yAxisRes;
  try {
    xAxisRes = await solveAxis(xRegion, true);
  } catch (err) {
    xAxisRes = normalized();
    xAxisRes.error = err.message;
  }
  try {
    yAxisRes = await solveAxis(yRegion, false);
  } catch (err) {
    yAxisRes = normalized();
    yAxisRes.error = err.message;
  }

  return { x: xAxisRes, y: yAxisRes, ocrAvailable: anyEngine };
};
