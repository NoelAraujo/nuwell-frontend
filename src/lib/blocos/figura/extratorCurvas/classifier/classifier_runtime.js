/**
 * classifier_runtime.js — Extração de features + avaliação do modelo GB p/
 * classificação gráfico-vs-não-gráfico. Extraído de data-extraction.js para manter
 * TODO o classificador (modelo treinado + scripts de treino Python + runtime
 * JS + testes) agrupado em classifier/.
 *
 * IMPORTANTE: extractClassifierFeatures deve permanecer BIT-A-BIT idêntica ao
 * extrator de treino (classifier/extract_feats.py) — mesmo downscale nearest
 * determinístico, mesmos limiares. Alterar uma sem a outra degrada a acurácia.
 *
 * Anexa ao mesmo objeto Pipeline. Deve ser carregado APÓS data-extraction.js e
 * classifier_model.js (browser: <script> depois; node: required ao final de
 * data-extraction.js).
 */
import Pipeline from '../data-extraction.js';
import ClassifierModel from './classifier_model.js';

// ── Classificação de Imagem: Gráfico vs Não-Gráfico ──────────────────────────
//
// Modelo GradientBoosting (classifier_model.js) sobre 16 features estruturais
// extraídas em JS puro — sem OpenCV, CNN ou download externo. Treinado em ~20k
// imagens (10k gráficos matplotlib + 70 reais / 913 fotos + 9k distratores
// adversariais: documentos de texto, gradientes, cor sólida, padrões).
// Held-out: FN 0.05%, FP 0.25% (a heurística anterior tinha ~8% FN / ~60% FP em
// documentos ao escalar). As features decisivas separam gráfico de documento de
// texto: densidade de componentes conexos (documento = muitos caracteres),
// fração de colunas com tinta, e linhas vazias entre entrelinhas.
//
// IMPORTANTE: a extração aqui deve permanecer BIT-A-BIT idêntica ao extrator de
// treino (scratchpad/extract_feats.py) — mesmo downscale nearest determinístico,
// mesmos limiares. Alterar uma sem a outra degrada a acurácia.

// Extrai o vetor de 16 features na mesma ordem de FEAT_NAMES do treino.
Pipeline.extractClassifierFeatures = function (imageData) {
  const { width: sw, height: sh, data: src } = imageData;

  // downscale nearest determinístico: lado maior <= 220 (idêntico ao Python)
  const sc = 220 / Math.max(sw, sh);
  let W, H, get;
  if (sc < 1) {
    W = Math.max(1, Math.floor(sw * sc));
    H = Math.max(1, Math.floor(sh * sc));
    const xi = new Int32Array(W),
      yi = new Int32Array(H);
    for (let x = 0; x < W; x++) xi[x] = Math.min(sw - 1, Math.floor((x * sw) / W));
    for (let y = 0; y < H; y++) yi[y] = Math.min(sh - 1, Math.floor((y * sh) / H));
    get = (x, y) => (yi[y] * sw + xi[x]) * 4;
  } else {
    W = sw;
    H = sh;
    get = (x, y) => (y * sw + x) * 4;
  }
  const N = W * H;

  // buffers da imagem reamostrada
  const R = new Float32Array(N),
    G = new Float32Array(N),
    B = new Float32Array(N),
    GR = new Float32Array(N);
  for (let y = 0, p = 0; y < H; y++) {
    for (let x = 0; x < W; x++, p++) {
      const i = get(x, y);
      const r = src[i],
        g = src[i + 1],
        b = src[i + 2];
      R[p] = r;
      G[p] = g;
      B[p] = b;
      GR[p] = 0.299 * r + 0.587 * g + 0.114 * b;
    }
  }

  // cor de fundo = bucket 4-bit mais comum; flat_cov = top-3 buckets / N
  const hist = new Map();
  for (let p = 0; p < N; p++) {
    const key = ((R[p] >> 4) << 8) | ((G[p] >> 4) << 4) | (B[p] >> 4);
    hist.set(key, (hist.get(key) || 0) + 1);
  }
  let k1 = 0,
    c1 = -1,
    c2 = 0,
    c3 = 0;
  for (const [key, c] of hist) {
    if (c > c1) {
      c3 = c2;
      c2 = c1;
      c1 = c;
      k1 = key;
    } else if (c > c2) {
      c3 = c2;
      c2 = c;
    } else if (c > c3) {
      c3 = c;
    }
  }
  const flat_cov = (c1 + c2 + c3) / N;
  const bgr = (k1 >> 8) * 16 + 8,
    bgg = ((k1 >> 4) & 15) * 16 + 8,
    bgb = (k1 & 15) * 16 + 8;

  // máscara de tinta (dist euclidiana > 45)
  const ink = new Uint8Array(N);
  let inkCount = 0;
  for (let p = 0; p < N; p++) {
    const dr = R[p] - bgr,
      dg = G[p] - bgg,
      db = B[p] - bgb;
    if (Math.sqrt(dr * dr + dg * dg + db * db) > 45) {
      ink[p] = 1;
      inkCount++;
    }
  }
  const ink_frac = inkCount / N;

  // mean run horizontal/vertical = tinta_total / nº_subidas
  let risesH = 0;
  for (let y = 0; y < H; y++) {
    const row = y * W;
    if (ink[row]) risesH++;
    for (let x = 1; x < W; x++) if (ink[row + x] && !ink[row + x - 1]) risesH++;
  }
  let risesV = 0;
  for (let x = 0; x < W; x++) {
    if (ink[x]) risesV++;
    for (let y = 1; y < H; y++) if (ink[y * W + x] && !ink[(y - 1) * W + x]) risesV++;
  }
  const mrun_h = inkCount / Math.max(1, risesH);
  const mrun_v = inkCount / Math.max(1, risesV);

  // axis: maior run contínuo de pixels escuros (gray<120 & ink) por linha/coluna
  let axRow = 0;
  for (let y = 0; y < H; y++) {
    const row = y * W;
    let run = 0;
    for (let x = 0; x < W; x++) {
      const p = row + x;
      if (ink[p] && GR[p] < 120) {
        run++;
        if (run > axRow) axRow = run;
      } else run = 0;
    }
  }
  let axCol = 0;
  for (let x = 0; x < W; x++) {
    let run = 0;
    for (let y = 0; y < H; y++) {
      const p = y * W + x;
      if (ink[p] && GR[p] < 120) {
        run++;
        if (run > axCol) axCol = run;
      } else run = 0;
    }
  }
  const axis_h = axRow / W,
    axis_v = axCol / H;

  // componentes conexos 4-conectados (union-find sobre a máscara de tinta)
  const label = new Int32Array(N).fill(-1);
  let ncomp = 0;
  const stack = new Int32Array(N);
  const sizes = [];
  const bbox = []; // [minx,miny,maxx,maxy]
  for (let start = 0; start < N; start++) {
    if (!ink[start] || label[start] !== -1) continue;
    const id = ncomp++;
    let sp = 0;
    stack[sp++] = start;
    label[start] = id;
    let sz = 0,
      minx = W,
      miny = H,
      maxx = 0,
      maxy = 0;
    while (sp > 0) {
      const p = stack[--sp];
      const px = p % W,
        py = (p / W) | 0;
      sz++;
      if (px < minx) minx = px;
      if (px > maxx) maxx = px;
      if (py < miny) miny = py;
      if (py > maxy) maxy = py;
      if (px > 0) {
        const q = p - 1;
        if (ink[q] && label[q] === -1) {
          label[q] = id;
          stack[sp++] = q;
        }
      }
      if (px < W - 1) {
        const q = p + 1;
        if (ink[q] && label[q] === -1) {
          label[q] = id;
          stack[sp++] = q;
        }
      }
      if (py > 0) {
        const q = p - W;
        if (ink[q] && label[q] === -1) {
          label[q] = id;
          stack[sp++] = q;
        }
      }
      if (py < H - 1) {
        const q = p + W;
        if (ink[q] && label[q] === -1) {
          label[q] = id;
          stack[sp++] = q;
        }
      }
    }
    sizes.push(sz);
    bbox.push([minx, miny, maxx, maxy]);
  }
  let big = 0,
    maxSz = 0,
    maxIdx = -1;
  for (let i = 0; i < ncomp; i++) {
    if (sizes[i] >= 8) big++;
    if (sizes[i] > maxSz) {
      maxSz = sizes[i];
      maxIdx = i;
    }
  }
  const ncomp_norm = ncomp / (N / 1000);
  const big_norm = big / (N / 1000);
  const maxcomp = ncomp ? maxSz / N : 0;
  const comp_w = maxIdx >= 0 ? (bbox[maxIdx][2] - bbox[maxIdx][0] + 1) / W : 0;
  const comp_h = maxIdx >= 0 ? (bbox[maxIdx][3] - bbox[maxIdx][1] + 1) / H : 0;

  // perfil de tinta por linha → periodicidade (autocorr) + linhas vazias
  const rowInk = new Float32Array(H);
  let emptyRows = 0;
  for (let y = 0; y < H; y++) {
    let c = 0;
    const row = y * W;
    for (let x = 0; x < W; x++) c += ink[row + x];
    rowInk[y] = c / W;
    if (rowInk[y] < 0.01) emptyRows++;
  }
  const empty_rows = emptyRows / H;
  let mean = 0;
  for (let y = 0; y < H; y++) mean += rowInk[y];
  mean /= H;
  let ac0 = 0;
  for (let y = 0; y < H; y++) {
    const d = rowInk[y] - mean;
    ac0 += d * d;
  }
  let peak_period = 0;
  if (ac0 > 1e-6) {
    const half = (H / 2) | 0;
    for (let lag = 4; lag < half; lag++) {
      let s = 0;
      for (let y = 0; y + lag < H; y++) s += (rowInk[y] - mean) * (rowInk[y + lag] - mean);
      const v = s / ac0;
      if (v > peak_period) peak_period = v;
    }
  }

  // col_frac + suavidade da curva (centroide vertical por coluna)
  let colWith = 0;
  const centroids = [];
  for (let x = 0; x < W; x++) {
    let sum = 0,
      wsum = 0;
    for (let y = 0; y < H; y++) {
      const v = ink[y * W + x];
      sum += v;
      wsum += v * y;
    }
    if (sum > 0) {
      colWith++;
      centroids.push(wsum / sum);
    }
  }
  const col_frac = colWith / W;
  let curve_smooth = 0;
  if (centroids.length > 5) {
    const diffs = [];
    for (let i = 1; i < centroids.length; i++) diffs.push(Math.abs(centroids[i] - centroids[i - 1]));
    diffs.sort((a, b) => a - b);
    const med = diffs[(diffs.length / 2) | 0];
    curve_smooth = 1 / (1 + med);
  }

  // saturação média da tinta
  let satSum = 0;
  for (let p = 0; p < N; p++) {
    if (!ink[p]) continue;
    const mx = Math.max(R[p], G[p], B[p]),
      mn = Math.min(R[p], G[p], B[p]);
    satSum += mx > 0 ? (mx - mn) / (mx + 1e-6) : 0;
  }
  const ink_sat = inkCount ? satSum / inkCount : 0;

  return [
    flat_cov,
    ink_frac,
    mrun_h,
    mrun_v,
    axis_h,
    axis_v,
    ncomp_norm,
    big_norm,
    maxcomp,
    comp_w,
    comp_h,
    peak_period,
    empty_rows,
    col_frac,
    curve_smooth,
    ink_sat,
  ];
};

// Avalia o ensemble GradientBoosting sobre um vetor de features.
Pipeline._scoreClassifier = function (feats, model) {
  let s = model.log_odds;
  const trees = model.trees,
    lr = model.lr;
  for (let t = 0; t < trees.length; t++) {
    const tr = trees[t];
    let node = 0;
    while (tr.l[node] !== -1) {
      node = feats[tr.f[node]] <= tr.t[node] ? tr.l[node] : tr.r[node];
    }
    s += lr * tr.v[node];
  }
  return 1 / (1 + Math.exp(-s));
};

Pipeline.classifyImage = function (imageData, opts = {}) {
  const threshold = opts.threshold ?? 0.5;
  const model = opts.model || ClassifierModel;
  if (!model) throw new Error('classifier_model.js não carregado (ClassifierModel ausente)');

  const feats = Pipeline.extractClassifierFeatures(imageData);
  const prob = Pipeline._scoreClassifier(feats, model);

  const names = model.names || [];
  const details = {};
  for (let i = 0; i < feats.length; i++) details[names[i] || 'f' + i] = feats[i];

  const reasons = [];
  if (prob < threshold) {
    if (feats[6] > 15) reasons.push('Muitos componentes isolados (parece texto/documento)');
    else if (feats[0] > 0.97) reasons.push('Imagem quase uniforme (cor sólida/gradiente)');
    else reasons.push('Estrutura não corresponde a um gráfico');
  }

  return { isChart: prob >= threshold, confidence: prob, reasons, details };
};
