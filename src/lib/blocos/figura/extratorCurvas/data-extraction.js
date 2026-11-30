/**
 * pipeline3.js — Pipeline minimal de extração de curvas por segmentação de cores.
 *
 * Contém apenas a rota de segmentação baseada em cor (K-means) e traçado por
 * mediana de coluna. Mantém a infraestrutura de detecção de fundo, plot e OCR
 * para compatibilidade.
 */

const Pipeline = {};
// Expõe ao global do browser para que módulos de separação (separation_color.js,
// separation_mono.js) carregados depois possam anexar métodos ao mesmo objeto.
if (typeof window !== 'undefined') window.Pipeline = Pipeline;

// Utilitário: converte um <img> carregado em ImageData.
Pipeline.toImageData = function (img, maxDim = 1600) {
  const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * scale));
  const h = Math.max(1, Math.round(img.naturalHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);

  return { imageData: ctx.getImageData(0, 0, w, h), scale };
};

// Etapa 1 — Detecta a cor de fundo do gráfico.
Pipeline.detectBackground = function (imageData, opts = {}) {
  const { width: w, height: h, data } = imageData;
  const borderFrac = opts.borderFrac ?? 0.02;
  const t = Math.max(2, Math.round(Math.min(w, h) * borderFrac));

  const buckets = new Map();
  let total = 0;

  const sample = (x, y) => {
    const i = (y * w + x) * 4;
    const r = data[i],
      g = data[i + 1],
      b = data[i + 2];
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    let bkt = buckets.get(key);
    if (!bkt) {
      bkt = { count: 0, r: 0, g: 0, b: 0 };
      buckets.set(key, bkt);
    }
    bkt.count++;
    bkt.r += r;
    bkt.g += g;
    bkt.b += b;
    total++;
  };

  for (let y = 0; y < t; y++)
    for (let x = 0; x < w; x++) {
      sample(x, y);
      sample(x, h - 1 - y);
    }
  for (let x = 0; x < t; x++)
    for (let y = t; y < h - t; y++) {
      sample(x, y);
      sample(w - 1 - x, y);
    }

  let best = null;
  for (const bkt of buckets.values()) {
    if (!best || bkt.count > best.count) best = bkt;
  }

  const r = Math.round(best.r / best.count);
  const g = Math.round(best.g / best.count);
  const b = Math.round(best.b / best.count);
  const hex = '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('');

  return { r, g, b, hex, confidence: best.count / total };
};

// Etapa 1b — Remove o fundo da imagem.
Pipeline.removeBackground = function (imageData, bg, opts = {}) {
  const { width: w, height: h, data } = imageData;
  const threshold = opts.threshold ?? 40;
  const t2 = threshold * threshold;

  const out = new ImageData(new Uint8ClampedArray(data), w, h);
  const mask = new Uint8Array(w * h);
  let ink = 0;

  for (let p = 0, i = 0; p < mask.length; p++, i += 4) {
    const dr = data[i] - bg.r;
    const dg = data[i + 1] - bg.g;
    const db = data[i + 2] - bg.b;
    if (dr * dr + dg * dg + db * db > t2) {
      mask[p] = 1;
      ink++;
    } else {
      out.data[i + 3] = 0;
    }
  }

  return { imageData: out, mask, inkFraction: ink / mask.length };
};

// Etapa 2 — Detecta os eixos e a área do gráfico.
Pipeline.detectPlotArea = function (imageData, bg, opts = {}) {
  const { width: w, height: h, data } = imageData;

  // 1. Encontrar cor de fundo do plot (diferente do bg geral, não-preta e uniforme)
  const colorCounts = {};
  for (let i = 0; i < w * h * 4; i += 4) {
    const r = data[i],
      g = data[i + 1],
      b = data[i + 2];
    const dr = r - bg.r,
      dg = g - bg.g,
      db = b - bg.b;
    const dist2 = dr * dr + dg * dg + db * db;
    if (dist2 > 200 && Math.max(r, g, b) - Math.min(r, g, b) <= 10 && r + g + b > 200) {
      const key = `${r},${g},${b}`;
      colorCounts[key] = (colorCounts[key] || 0) + 1;
    }
  }
  let maxCount = 0,
    bestKey = null;
  for (const key in colorCounts) {
    if (colorCounts[key] > maxCount) {
      maxCount = colorCounts[key];
      bestKey = key;
    }
  }
  if (bestKey && maxCount > w * h * 0.05) {
    const parts = bestKey.split(',').map(Number);
    const ar = parts[0],
      ag = parts[1],
      ab = parts[2];
    const rCounts = new Int32Array(h);
    const cCounts = new Int32Array(w);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        const r = data[i],
          g = data[i + 1],
          b = data[i + 2];
        if (Math.abs(r - ar) <= 3 && Math.abs(g - ag) <= 3 && Math.abs(b - ab) <= 3) {
          rCounts[y]++;
          cCounts[x]++;
        }
      }
    }
    let abx0 = w,
      abx1 = -1,
      aby0 = h,
      aby1 = -1;
    const thX = Math.round(0.3 * w);
    const thY = Math.round(0.3 * h);
    for (let x = 0; x < w; x++) {
      if (cCounts[x] >= thY) {
        if (x < abx0) abx0 = x;
        if (x > abx1) abx1 = x;
      }
    }
    for (let y = 0; y < h; y++) {
      if (rCounts[y] >= thX) {
        if (y < aby0) aby0 = y;
        if (y > aby1) aby1 = y;
      }
    }
    if (abx1 > abx0 && aby1 > aby0) {
      const plot = { left: abx0, right: abx1, top: aby0, bottom: aby1 };
      return { hLines: [], vLines: [], xAxis: null, yAxis: null, plot };
    }
  }

  const st2 = (opts.strongThreshold ?? 100) ** 2;
  const minLineFrac = opts.minLineFrac ?? 0.35;

  const rowCount = new Int32Array(h),
    rowMin = new Int32Array(h).fill(w),
    rowMax = new Int32Array(h).fill(-1);
  const colCount = new Int32Array(w),
    colMin = new Int32Array(w).fill(h),
    colMax = new Int32Array(w).fill(-1);
  let inkL = w,
    inkR = -1,
    inkT = h,
    inkB = -1;

  for (let y = 0, i = 0; y < h; y++) {
    for (let x = 0; x < w; x++, i += 4) {
      const dr = data[i] - bg.r,
        dg = data[i + 1] - bg.g,
        db = data[i + 2] - bg.b;
      if (dr * dr + dg * dg + db * db > st2) {
        rowCount[y]++;
        if (x < rowMin[y]) rowMin[y] = x;
        if (x > rowMax[y]) rowMax[y] = x;
        colCount[x]++;
        if (y < colMin[x]) colMin[x] = y;
        if (y > colMax[x]) colMax[x] = y;
        if (x < inkL) inkL = x;
        if (x > inkR) inkR = x;
        if (y < inkT) inkT = y;
        if (y > inkB) inkB = y;
      }
    }
  }

  const findBands = (counts, mins, maxs, size, minCount) => {
    const bands = [];
    let start = -1;
    for (let i = 0; i <= size; i++) {
      const hit = i < size && counts[i] >= minCount;
      if (hit && start < 0) start = i;
      if (!hit && start >= 0) {
        let bestIdx = start,
          lo = Infinity,
          hi = -1;
        for (let j = start; j < i; j++) {
          if (counts[j] > counts[bestIdx]) bestIdx = j;
          if (mins[j] < lo) lo = mins[j];
          if (maxs[j] > hi) hi = maxs[j];
        }
        bands.push({ pos: bestIdx, lo, hi, thickness: i - start, score: counts[bestIdx] });
        start = -1;
      }
    }
    return bands;
  };

  const edge = opts.edgeMargin ?? 2;
  const hLines = findBands(rowCount, rowMin, rowMax, h, minLineFrac * w)
    .map((b) => ({ y: b.pos, x0: b.lo, x1: b.hi, thickness: b.thickness, score: b.score / w }))
    .filter((l) => l.y > edge && l.y < h - 1 - edge);
  const vLines = findBands(colCount, colMin, colMax, w, minLineFrac * h)
    .map((b) => ({ x: b.pos, y0: b.lo, y1: b.hi, thickness: b.thickness, score: b.score / h }))
    .filter((l) => l.x > edge && l.x < w - 1 - edge);

  const xAxis = hLines.length ? hLines[hLines.length - 1] : null;
  const yAxis = vLines.length ? vLines[0] : null;

  const left = yAxis ? yAxis.x : inkL;
  const right = vLines.length >= 2 ? vLines[vLines.length - 1].x : xAxis ? xAxis.x1 : inkR;

  const alignedHLines = hLines.filter((l) => {
    const wSpan = right - left;
    return l.x0 <= left + 25 && l.x1 >= right - 25 && l.x1 - l.x0 >= 0.8 * wSpan;
  });

  const topCandidate = alignedHLines.find((l) => l.y < 0.5 * h);
  const bottomCandidate = [...alignedHLines].reverse().find((l) => l.y >= 0.5 * h);

  const top = topCandidate ? topCandidate.y : yAxis ? yAxis.y0 : inkT;
  const bottom = bottomCandidate ? bottomCandidate.y : xAxis ? xAxis.y : inkB;

  const plot = { left, right, top, bottom };

  return { hLines, vLines, xAxis, yAxis, plot };
};

// Estimativa simples de curva
Pipeline.estimateCurveCount = function (imageData, area, opts = {}) {
  const { width: w, height: h, data } = imageData;
  const plot = (area && area.plot) || { left: 0, top: 0, right: w, bottom: h };
  const bg = opts.bg || { r: 255, g: 255, b: 255 };
  const inkTh2 = (opts.inkThreshold ?? 60) ** 2;
  const mergeGap = opts.mergeGap ?? 4;
  const edge = opts.edge ?? 6;
  const maxK = opts.maxK ?? 12;

  const x0 = Math.max(0, Math.round(plot.left) + edge);
  const x1 = Math.min(w, Math.round(plot.right) - edge);
  const y0 = Math.max(0, Math.round(plot.top) + edge);
  const y1 = Math.min(h, Math.round(plot.bottom) - edge);
  if (x1 - x0 < 2 || y1 - y0 < 2) return 1;

  // Check if the image has chromatic colors
  let chromaticPixels = 0;
  const totalAreaPixels = (x1 - x0) * (y1 - y0);
  for (let y = y0; y < y1; y += 2) {
    for (let x = x0; x < x1; x += 2) {
      const i = (y * w + x) * 4;
      const r = data[i],
        g = data[i + 1],
        b = data[i + 2];
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      if (max - min >= 35) {
        chromaticPixels++;
      }
    }
  }
  const isColoredImage = chromaticPixels / (totalAreaPixels / 4) > 0.005;

  const isInk = (x, y) => {
    const i = (y * w + x) * 4;
    const r = data[i],
      g = data[i + 1],
      b = data[i + 2];
    if (isColoredImage) {
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      return max - min >= 35;
    } else {
      const dr = r - bg.r,
        dg = g - bg.g,
        db = b - bg.b;
      return dr * dr + dg * dg + db * db > inkTh2;
    }
  };

  const nCols = Math.ceil((x1 - x0) / 2);
  const hlineFrac = opts.hlineFrac ?? 0.85;
  const suppress = new Uint8Array(y1 - y0);
  for (let y = y0; y < y1; y++) {
    let c = 0;
    for (let x = x0; x < x1; x += 2) if (isInk(x, y)) c++;
    if (c > hlineFrac * nCols) suppress[y - y0] = 1;
  }

  const counts = [];
  for (let x = x0; x < x1; x += 2) {
    let runs = 0,
      inRun = false,
      gap = 0;
    for (let y = y0; y < y1; y++) {
      const ink = !suppress[y - y0] && isInk(x, y);
      if (ink) {
        inRun = true;
        gap = 0;
      } else if (inRun) {
        if (++gap > mergeGap) {
          runs++;
          inRun = false;
        }
      }
    }
    if (inRun) runs++;
    if (runs > 0) counts.push(runs);
  }
  if (counts.length === 0) return 1;

  counts.sort((a, b) => a - b);
  const actualPct = opts.percentile ?? (isColoredImage ? 70 : 55);
  const idx = Math.min(counts.length - 1, Math.max(0, Math.floor((actualPct / 100) * counts.length)));
  return Math.max(1, Math.min(maxK, counts[idx]));
};

// Placeholders p/ evitar crash no index2.html
Pipeline.detectLegend = function (imageData, area, opts = {}) {
  const { width: w, height: h, data } = imageData;
  const plot = (area && area.plot) || { left: 0, top: 0, right: w, bottom: h };
  const bg = opts.bg || { r: 255, g: 255, b: 255 };
  const win = opts.win ?? 15;
  const T = opts.densityThreshold ?? 0.15;
  const edge = opts.edge ?? 6;
  const minCells = opts.minCells ?? 40;
  const maxSpan = opts.maxSpan ?? 0.5;

  const x0 = Math.max(0, Math.round(plot.left) + edge);
  const x1 = Math.min(w, Math.round(plot.right) - edge);
  const y0 = Math.max(0, Math.round(plot.top) + edge);
  const y1 = Math.min(h, Math.round(plot.bottom) - edge);
  const pw = x1 - x0,
    ph = y1 - y0;
  if (pw < 8 || ph < 8) return null;

  const textLum = opts.textLum ?? 140;
  const textSat = opts.textSat ?? 0.35;
  const isDarkBg = bg.r + bg.g + bg.b < 380;
  const textInkAt = (x, y) => {
    const i = (y * w + x) * 4;
    const r = data[i],
      g = data[i + 1],
      b = data[i + 2];
    const mx = Math.max(r, g, b),
      mn = Math.min(r, g, b);
    const sat = mx === 0 ? 0 : (mx - mn) / mx;
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    if (isDarkBg) {
      return lum > 115 && sat < textSat;
    } else {
      return lum < textLum && sat < textSat;
    }
  };

  // Máscara de tinta de texto (coords locais do plot) + soma integral p/ densidade rápida.
  const IW = pw + 1;
  const integ = new Int32Array(IW * (ph + 1));
  for (let yy = 1; yy <= ph; yy++) {
    let rowsum = 0;
    const gy = y0 + yy - 1;
    for (let xx = 1; xx <= pw; xx++) {
      if (textInkAt(x0 + xx - 1, gy)) rowsum++;
      integ[yy * IW + xx] = integ[(yy - 1) * IW + xx] + rowsum;
    }
  }
  const r = win >> 1;
  const density = (cx, cy) => {
    const ax = Math.max(0, cx - r),
      bx = Math.min(pw, cx + r + 1);
    const ay = Math.max(0, cy - r),
      by = Math.min(ph, cy + r + 1);
    const s = integ[by * IW + bx] - integ[ay * IW + bx] - integ[by * IW + ax] + integ[ay * IW + ax];
    const a = (bx - ax) * (by - ay);
    return a ? s / a : 0;
  };

  // Máscara densa.
  const dense = new Uint8Array(pw * ph);
  for (let yy = 0; yy < ph; yy++) for (let xx = 0; xx < pw; xx++) if (density(xx, yy) > T) dense[yy * pw + xx] = 1;

  // Componentes conexos (BFS 4-conn); guarda bbox + contagem.
  const seen = new Uint8Array(pw * ph);
  const stack = [];
  const candidates = [];
  const corners = [
    [0, 0],
    [pw, 0],
    [0, ph],
    [pw, ph],
  ];
  const diag = 0.5 * (pw + ph);

  for (let s0 = 0; s0 < pw * ph; s0++) {
    if (!dense[s0] || seen[s0]) continue;
    let bx0 = pw,
      bx1 = -1,
      by0 = ph,
      by1 = -1,
      count = 0;
    stack.length = 0;
    stack.push(s0);
    seen[s0] = 1;
    while (stack.length) {
      const idx = stack.pop();
      const cx = idx % pw,
        cy = (idx - cx) / pw;
      count++;
      if (cx < bx0) bx0 = cx;
      if (cx > bx1) bx1 = cx;
      if (cy < by0) by0 = cy;
      if (cy > by1) by1 = cy;
      if (cx > 0 && dense[idx - 1] && !seen[idx - 1]) {
        seen[idx - 1] = 1;
        stack.push(idx - 1);
      }
      if (cx < pw - 1 && dense[idx + 1] && !seen[idx + 1]) {
        seen[idx + 1] = 1;
        stack.push(idx + 1);
      }
      if (cy > 0 && dense[idx - pw] && !seen[idx - pw]) {
        seen[idx - pw] = 1;
        stack.push(idx - pw);
      }
      if (cy < ph - 1 && dense[idx + pw] && !seen[idx + pw]) {
        seen[idx + pw] = 1;
        stack.push(idx + pw);
      }
    }
    const bw = bx1 - bx0,
      bh = by1 - by0;
    if (count < minCells || bw < 8 || bh < 8) continue;
    const boxArea = bw * bh;
    const fill = count / boxArea;
    const span = (bw / pw) * (bh / ph);
    if (span > maxSpan) continue; // grande demais p/ ser legenda
    if (fill < 0.15) continue; // filtro p/ descartar curvas paralelas

    // Proximidade ao canto: menor distância L1 entre um canto da caixa e um
    // canto do plot (coords locais: cantos do plot são (0,0),(pw,0),(0,ph),(pw,ph)).
    let cdist = Infinity;
    for (const px of [bx0, bx1])
      for (const py of [by0, by1])
        for (const [cxp, cyp] of corners) cdist = Math.min(cdist, Math.abs(px - cxp) + Math.abs(py - cyp));
    const cornerScore = 1 - Math.min(1, cdist / diag);
    // A legenda é COMPACTA e ENCOSTADA num canto; bandas de curva (sobretudo em
    // gráficos cinza/P&B, onde as curvas poluem a máscara de "texto") tendem a
    // ser CENTRAIS e GRANDES. Antes o score multiplicava por `boxArea` bruto, o
    // que fazia um aglomerado grande de curvas vencer a legenda real. Agora a
    // proximidade de canto pesa mais e a área entra só via sqrt (desempate leve,
    // evita que ruído minúsculo vença, sem premiar banda grande).
    const score = fill * (0.3 + 0.7 * cornerScore) * Math.sqrt(boxArea);
    candidates.push({ left: x0 + bx0, top: y0 + by0, right: x0 + bx1, bottom: y0 + by1, score });
  }

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => b.score - a.score);
  const bestBox = candidates[0];

  let mL = bestBox.left,
    mR = bestBox.right,
    mT = bestBox.top,
    mB = bestBox.bottom;
  const merged = new Set([0]);
  let changed = true;
  while (changed) {
    changed = false;
    for (let i = 1; i < candidates.length; i++) {
      if (merged.has(i)) continue;
      const box = candidates[i];

      const overlapT = Math.max(mT, box.top);
      const MathMin = Math.min(mB, box.bottom);
      const overlapH = MathMin - overlapT;
      const minH = Math.min(mB - mT, box.bottom - box.top);

      const hasVerticalOverlap = overlapH > 0 && overlapH / minH >= 0.45;
      const isVerticallyClose = Math.abs((mT + mB) / 2 - (box.top + box.bottom) / 2) <= 20;

      if (hasVerticalOverlap || isVerticallyClose) {
        const overlapL = Math.max(mL, box.left);
        const overlapR = Math.min(mR, box.right);
        const overlapW = overlapR - overlapL;

        const w1 = mR - mL;
        const w2 = box.right - box.left;
        const minW = Math.min(w1, w2);
        const overlapRatio = overlapW / minW;

        const gapX = Math.max(0, box.left - mR, mL - box.right);

        const isVerticalMatch = overlapW > 0 && overlapRatio >= 0.5;
        const isHorizontalMatch = gapX <= 180;

        if (isVerticalMatch || isHorizontalMatch) {
          mL = Math.min(mL, box.left);
          mR = Math.max(mR, box.right);
          mT = Math.min(mT, box.top);
          mB = Math.max(mB, box.bottom);
          merged.add(i);
          changed = true;
        }
      }
    }
  }

  // Extensão à esquerda para englobar os "handles" (amostras de linha coloridas
  // à esquerda de cada rótulo). Uma margem fixa (mL-35) não basta: o handle fica
  // ~40-80px à esquerda do texto e vazava como segmentos coloridos "achatados"
  // nos dados. Detecção dirigida por PERFIL DE LINHA (robusta a tracejado): para
  // cada linha da banda do texto, mede o span horizontal da tinta colorida à
  // esquerda de mL. Um handle é uma faixa curta e horizontal (span moderado),
  // não uma curva (que atravessa a janela ou é vertical). Agrupar por linha
  // captura o handle mesmo tracejado, pois o span cobre os gaps.
  // Assinatura de um handle real (verificada em case_11 vs synth_11/case_28):
  // BANDAS FINAS e EMPILHADAS de tinta colorida, com xmin/xmax ESTÁVEIS (barras
  // do mesmo comprimento, alinhadas à esquerda), uma por entrada. Ink de curva,
  // ao contrário, deriva em x linha a linha (diagonal) ou forma blocos verticais
  // grossos. Robusto a tracejado: o span [xmin,xmax] cobre os gaps do traço.
  let handleL = mL;
  {
    const coloredAt = (x, y) => {
      const i = (y * w + x) * 4;
      const r = data[i],
        g = data[i + 1],
        b = data[i + 2];
      const dr = r - bg.r,
        dg = g - bg.g,
        db = b - bg.b;
      const d2 = dr * dr + dg * dg + db * db;
      if (d2 < 40 * 40) return false; // ~fundo
      const mx = Math.max(r, g, b),
        mn = Math.min(r, g, b);
      const sat = mx === 0 ? 0 : (mx - mn) / mx;
      if (sat >= 0.25) return true; // handle cromático
      // Handle CINZA/P&B: dessaturado, mas com bom contraste vs fundo (não é
      // linha de grade fraca). Exige contraste mais forte (>=60) que o teste de
      // fundo p/ não capturar gridlines claras. As guardas de banda (fina,
      // bordas estáveis, >=2 empilhadas) impedem que tinta de curva vire handle.
      return d2 >= 60 * 60;
    };
    const winLeft = Math.max(x0 + 2, mL - 100); // janela de busca à esquerda do texto
    const bandT = Math.max(y0, mT - 4),
      bandB = Math.min(y1, mB + 4);

    // 1) Perfil por linha: extensão horizontal da tinta colorida na janela.
    const rows = [];
    for (let y = bandT; y <= bandB; y++) {
      let xmin = -1,
        xmax = -1,
        cnt = 0;
      for (let x = winLeft; x < mL - 2; x++) {
        if (coloredAt(x, y)) {
          if (xmin < 0) xmin = x;
          xmax = x;
          cnt++;
        }
      }
      rows.push(xmin < 0 ? null : { y, xmin, xmax, cnt });
    }

    // 2) Agrupa linhas contíguas em bandas; valida cada uma como "handle-band".
    const bands = [];
    let cur = [];
    const flush = () => {
      if (!cur.length) return;
      const h = cur.length;
      let xmn = Infinity,
        xmnMax = -Infinity,
        xmxMin = Infinity,
        xmxMax = -Infinity,
        okCnt = 0;
      for (const r of cur) {
        if (r.cnt >= 3) okCnt++;
        if (r.xmin < xmn) xmn = r.xmin;
        if (r.xmin > xmnMax) xmnMax = r.xmin;
        if (r.xmax < xmxMin) xmxMin = r.xmax;
        if (r.xmax > xmxMax) xmxMax = r.xmax;
      }
      const span = xmxMax - xmn;
      const xminSpread = xmnMax - xmn,
        xmaxSpread = xmxMax - xmxMin;
      // banda fina, com bordas estáveis, comprimento plausível de handle.
      // okCnt>=1: um traço FINO (1px) forma banda de 1 linha — a segurança
      // contra curvas vem da exigência de >=2 bandas ALINHADAS (passo 3).
      if (h <= 6 && okCnt >= 1 && xminSpread <= 4 && xmaxSpread <= 6 && span >= 8 && span <= 70) {
        bands.push({ xmin: xmn });
      }
      cur = [];
    };
    for (const r of rows) {
      if (r) cur.push(r);
      else flush();
    }
    flush();

    // 3) Exige >=2 bandas ALINHADAS (mesmo xmin, ±6) — empilhamento de handles.
    if (bands.length >= 2) {
      let best = null;
      for (const b of bands) {
        const cluster = bands.filter((o) => Math.abs(o.xmin - b.xmin) <= 6);
        if (cluster.length >= 2) {
          const left = Math.min(...cluster.map((o) => o.xmin));
          if (!best || cluster.length > best.n || (cluster.length === best.n && left < best.left))
            best = { n: cluster.length, left };
        }
      }
      if (best) handleL = best.left;
    }
  }

  const finalL = Math.max(x0, Math.min(mL - 35, handleL - 4));
  const finalR = Math.min(x1, mR + 80);
  const finalT = Math.max(y0, mT - 25);
  const finalB = Math.min(y1, mB + 20);

  return { left: finalL, top: finalT, right: finalR, bottom: finalB };
};
// ── Localização de textos (título, rótulos de eixo, entradas da legenda) ──
//
// Etapa puramente geométrica: identifica as CAIXAS onde o texto vive, sem OCR.
// Testável em Node (sem canvas/Tesseract). A leitura do texto em si fica em
// Pipeline.readTextRegions, que reaproveita os motores de OCR (browser).
//
// Heurísticas validadas nas cenas de teste:
//   • Título  → banda de tinta acima de plot.top.
//   • Rótulo X → banda ABAIXO de plot.bottom mais distante do eixo (os números
//     dos ticks ficam colados no eixo; o rótulo fica separado por um vão).
//   • Rótulo Y → banda à ESQUERDA de plot.left mais distante do eixo (texto
//     rotacionado 90°); os ticks ficam colados no eixo.
//   • Legenda  → dentro da caixa de Pipeline.detectLegend, uma linha de texto
//     por entrada. Perfila apenas tinta "de texto" (escura e pouco saturada)
//     para não contar as amostras coloridas de linha/marcador.
Pipeline.detectTextRegions = function (imageData, area, opts = {}) {
  const { width: w, height: h, data } = imageData;
  const bg = opts.bg || Pipeline.detectBackground(imageData);
  const plot = (area && area.plot) || { left: 0, top: 0, right: w, bottom: h };
  const textLum = opts.textLum ?? 140;
  const textSat = opts.textSat ?? 0.35;
  const minGap = opts.textGap ?? 4;

  const L = Math.round(plot.left),
    R = Math.round(plot.right);
  const T = Math.round(plot.top),
    B = Math.round(plot.bottom);

  // Tinta genérica (qualquer cor bem diferente do fundo).
  const isDarkBg = bg.r + bg.g + bg.b < 380;
  // Tinta "de texto": escura/clara dependendo do fundo, e pouco saturada.
  const textInkAt = (x, y) => {
    const i = (y * w + x) * 4;
    const r = data[i],
      g = data[i + 1],
      b = data[i + 2];
    const mx = Math.max(r, g, b),
      mn = Math.min(r, g, b);
    const sat = mx === 0 ? 0 : (mx - mn) / mx;
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    if (isDarkBg) {
      return lum > 115 && sat < textSat;
    } else {
      return lum < textLum && sat < textSat;
    }
  };

  const runs = (prof, gap) => {
    const out = [];
    let start = -1,
      g = 0;
    for (let i = 0; i < prof.length; i++) {
      if (prof[i] > 0) {
        if (start < 0) start = i;
        g = 0;
      } else if (start >= 0) {
        if (++g >= gap) {
          out.push([start, i - g]);
          start = -1;
        }
      }
    }
    if (start >= 0) out.push([start, prof.length - 1]);
    return out;
  };

  // Caixa justa da tinta dentro de [x0,x1)×[y0,y1); usa `pred` p/ testar pixel.
  const tightBox = (x0, x1, y0, y1, pred) => {
    let mnX = x1,
      mxX = -1,
      mnY = y1,
      mxY = -1,
      count = 0;
    for (let y = y0; y < y1; y++)
      for (let x = x0; x < x1; x++)
        if (pred(x, y)) {
          if (x < mnX) mnX = x;
          if (x > mxX) mxX = x;
          if (y < mnY) mnY = y;
          if (y > mxY) mxY = y;
          count++;
        }
    if (mxX < 0) return null;
    return { left: mnX, top: mnY, right: mxX, bottom: mxY, count };
  };

  // Perfil horizontal (tinta por linha) numa faixa de colunas.
  const rowProfile = (x0, x1, y0, y1, pred) => {
    const prof = new Int32Array(y1 - y0);
    for (let y = y0; y < y1; y++) {
      let c = 0;
      for (let x = x0; x < x1; x++) if (pred(x, y)) c++;
      prof[y - y0] = c;
    }
    return prof;
  };
  // Perfil vertical (tinta por coluna) numa faixa de linhas.
  const colProfile = (x0, x1, y0, y1, pred) => {
    const prof = new Int32Array(x1 - x0);
    for (let x = x0; x < x1; x++) {
      let c = 0;
      for (let y = y0; y < y1; y++) if (pred(x, y)) c++;
      prof[x - x0] = c;
    }
    return prof;
  };

  const minRowInk = Math.max(2, Math.round((R - L) * 0.01));

  // ── Título: banda de tinta acima do plot (pega a mais forte) ──
  let title = null;
  if (T > 6) {
    const prof = rowProfile(L, R, 0, T, textInkAt);
    const bands = runs(
      prof.map((c) => (c >= minRowInk ? c : 0)),
      minGap,
    ).map(([a, b]) => [a, b]);
    if (bands.length) {
      // banda com maior massa de tinta
      let best = bands[0],
        bestMass = -1;
      for (const [a, b] of bands) {
        let m = 0;
        for (let y = a; y <= b; y++) m += prof[y];
        if (m > bestMass) {
          bestMass = m;
          best = [a, b];
        }
      }
      title = tightBox(L, R, best[0], best[1] + 1, textInkAt);
    }
  }

  // Classifica a banda candidata a rótulo: rótulo = 1-2 blobs compactos;
  // ticks = ≥3 blobs espalhados (números ao longo do eixo). Validado 59/60.
  const looksLikeLabel = (box, alongX, plotSpan) => {
    if (!box) return false;
    const prof = alongX
      ? colProfile(box.left, box.right + 1, box.top, box.bottom + 1, textInkAt)
      : rowProfile(box.left, box.right + 1, box.top, box.bottom + 1, textInkAt);
    const blobs = runs([...prof], 8).length;
    const span = alongX ? box.right - box.left : box.bottom - box.top;
    return blobs <= 5 && span < 0.85 * plotSpan;
  };

  // ── Rótulo X: bandas abaixo do plot; a MAIS distante do eixo é o rótulo ──
  let xLabel = null,
    xTicks = null;
  if (B < h - 6) {
    const prof = rowProfile(L, R, B, h, textInkAt);
    const bands = runs(
      prof.map((c) => (c >= minRowInk ? c : 0)),
      minGap,
    ).map(([a, b]) => [a + B, b + B]);
    if (bands.length) {
      const [a, b] = bands[bands.length - 1];
      xLabel = tightBox(L, R, a, b + 1, textInkAt);
      if (!looksLikeLabel(xLabel, true, R - L)) xLabel = null; // era só ticks
      if (bands.length >= 2) {
        const [ta, tb] = bands[0];
        xTicks = tightBox(L, R, ta, bands[bands.length - 2][1] + 1, textInkAt) || tightBox(L, R, ta, tb + 1, textInkAt);
      }
    }
  }

  // ── Rótulo Y: texto rotacionado à esquerda dos ticks. As letras largas do
  //    rótulo furam o perfil por coluna e podem "quebrar" a palavra; por isso
  //    separamos rótulo×ticks no MAIOR vão entre bandas e pegamos o bloco à
  //    esquerda INTEIRO (não só a 1ª banda, que capturaria só as letras do meio). ──
  let yLabel = null,
    yTicks = null;
  if (L > 6) {
    const minColInk = Math.max(2, Math.round((B - T) * 0.01));
    const prof = colProfile(0, L, T, B, textInkAt);
    const bands = runs(
      [...prof].map((c) => (c >= minColInk ? c : 0)),
      minGap,
    );
    if (bands.length) {
      let splitX = bands[0][1] + 1;
      if (bands.length >= 2) {
        let maxGap = -1,
          gi = 1;
        for (let i = 1; i < bands.length; i++) {
          const gap = bands[i][0] - bands[i - 1][1];
          if (gap > maxGap) {
            maxGap = gap;
            gi = i;
          }
        }
        splitX = Math.round((bands[gi - 1][1] + bands[gi][0]) / 2);
      }
      yLabel = tightBox(0, splitX, T, B, textInkAt);
      if (!looksLikeLabel(yLabel, false, B - T)) yLabel = null; // era só ticks
      if (bands.length >= 2) yTicks = tightBox(splitX, L, T, B, textInkAt);
    }
  }

  // ── Legenda: uma linha de texto por entrada dentro da caixa detectada ──
  let legend = null;
  const box = opts.legendBox || Pipeline.detectLegend(imageData, area, { bg, ...opts });
  if (box) {
    let bx0 = Math.round(box.left),
      bx1 = Math.round(box.right) + 1;
    let by0 = Math.round(box.top),
      by1 = Math.round(box.bottom) + 1;

    const hBox = by1 - by0;
    // Procurar borda esquerda nos primeiros 4 pixels
    for (let dx = 0; dx < 4; dx++) {
      let count = 0;
      for (let y = by0; y < by1; y++) if (textInkAt(bx0 + dx, y)) count++;
      if (count > 0.65 * hBox) {
        bx0 = bx0 + dx + 2;
        break;
      }
    }
    // Procurar borda direita nos últimos 4 pixels
    for (let dx = 0; dx < 4; dx++) {
      let count = 0;
      for (let y = by0; y < by1; y++) if (textInkAt(bx1 - 1 - dx, y)) count++;
      if (count > 0.65 * hBox) {
        bx1 = bx1 - 1 - dx - 1;
        break;
      }
    }

    const boxW = bx1 - bx0;

    const minEntryInk = Math.min(3, Math.max(2, Math.round(boxW * 0.02)));
    const rowInk = (y) => {
      let c = 0;
      for (let x = bx0; x < bx1; x++) if (textInkAt(x, y)) c++;
      return c;
    };

    // A caixa de detectLegend pode truncar entradas (esparsas demais p/ a
    // densidade, ex.: equações). CRESCE a caixa verticalmente procurando
    // bandas de texto adjacentes (validado 29/31 vs 26/31 da base):
    //  • clamp à área do plot (não invade título/ticks);
    //  • distância máx. de crescimento = 1.5× altura da caixa;
    //  • banda aceita só se a tinta ocupa ≥30% da largura da caixa
    //    (curva cruzando o canto é estreita; entrada de legenda é larga);
    //  • linhas fracas (1 px, interior de glifo alto tipo fração) não
    //    quebram a extensão da banda.
    const bandWidth = (a, b) => {
      let x0 = 1e9,
        x1 = -1;
      for (let y = a; y <= b; y++)
        for (let x = bx0; x < bx1; x++)
          if (textInkAt(x, y)) {
            if (x < x0) x0 = x;
            if (x > x1) x1 = x;
          }
      return x1 >= x0 ? x1 - x0 : 0;
    };
    const yMin = T + 4,
      yMax = B - 4;
    const growLimit = Math.round((by1 - by0) * 1.5);
    const grow = (start, dir) => {
      // dir=-1 sobe, +1 desce
      let edge = start;
      const limit = dir < 0 ? Math.max(yMin, start - growLimit) : Math.min(yMax, start + growLimit);
      for (let it = 0; it < 8; it++) {
        let y = edge + dir,
          gap = 0,
          found = -1;
        while ((dir < 0 ? y >= limit : y <= limit) && gap <= 25) {
          if (rowInk(y) >= minEntryInk) {
            found = y;
            break;
          }
          gap++;
          y += dir;
        }
        if (found < 0) break;
        let e = found,
          probe = found + dir,
          g2 = 0;
        while ((dir < 0 ? probe >= limit : probe <= limit) && g2 < 4) {
          const c = rowInk(probe);
          if (c >= minEntryInk) {
            e = probe;
            g2 = 0;
          } else if (c >= 1) {
            /* linha fraca: não quebra */
          } else g2++;
          probe += dir;
        }
        const a = Math.min(found, e),
          b = Math.max(found, e);
        if (bandWidth(a, b) < 0.3 * boxW) break;
        edge = e;
      }
      return edge;
    };
    let gTop = grow(by0, -1);
    let gBot = grow(by1 - 1, +1);

    while (gTop <= gBot && rowInk(gTop) === 0) gTop++;
    while (gBot >= gTop && rowInk(gBot) === 0) gBot--;

    // Procurar borda superior nos primeiros 4 pixels verticais de gTop
    for (let dy = 0; dy < 4; dy++) {
      let count = 0;
      for (let x = bx0; x < bx1; x++) if (textInkAt(x, gTop + dy)) count++;
      if (count > 0.65 * boxW) {
        gTop = gTop + dy + 2;
        break;
      }
    }
    // Procurar borda inferior nos últimos 4 pixels verticais de gBot
    for (let dy = 0; dy < 4; dy++) {
      let count = 0;
      for (let x = bx0; x < bx1; x++) if (textInkAt(x, gBot - dy)) count++;
      if (count > 0.65 * boxW) {
        gBot = gBot - dy - 2;
        break;
      }
    }

    // Bandas na caixa crescida + bridge-merge: mescla bandas consecutivas se
    // o vão entre elas tem tinta fraca em ≥80% das linhas (interior de uma
    // equação alta, ex.: fração), pois vãos entre ENTRADAS são vazios.
    const profArr = [];
    for (let y = gTop; y <= gBot; y++) profArr.push(rowInk(y) >= minEntryInk ? 1 : 0);
    let bands = runs(profArr, Math.max(3, minGap - 1)).map(([a, b]) => [a + gTop, b + gTop]);
    const mergedBands = [];
    for (const bnd of bands) {
      if (mergedBands.length) {
        const prev = mergedBands[mergedBands.length - 1];
        const gapLen = bnd[0] - prev[1] - 1;
        if (gapLen > 0 && gapLen <= 8) {
          let inked = 0;
          for (let y = prev[1] + 1; y < bnd[0]; y++) if (rowInk(y) >= 1) inked++;
          if (inked >= 0.8 * gapLen) {
            prev[1] = bnd[1];
            continue;
          }
        }
      }
      mergedBands.push([bnd[0], bnd[1]]);
    }
    const entries = [];
    for (const [a, b] of mergedBands) {
      const bb = tightBox(bx0, bx1, a, b + 1, textInkAt);
      if (bb) entries.push(bb);
    }
    legend = { box: { left: bx0, top: by0, right: bx1 - 1, bottom: by1 - 1 }, entries };
  }

  return { title, xLabel, xTicks, yLabel, yTicks, legend, plot };
};

// Recorta e binariza (Otsu) uma região; opcionalmente rotaciona -90° (rótulo Y).
// Browser-only (usa <canvas>). Devolve { canvas } pronto p/ o Tesseract.
Pipeline._cropForOcr = function (src, w, h, box, opts = {}) {
  const pad = opts.pad ?? 3;
  const up = opts.upscale ?? 3;
  const rotate = !!opts.rotate;
  let x0 = Math.max(0, Math.round(box.left) - pad);
  let y0 = Math.max(0, Math.round(box.top) - pad);
  let x1 = Math.min(w, Math.round(box.right) + pad);
  let y1 = Math.min(h, Math.round(box.bottom) + pad);
  if (x1 - x0 < 4 || y1 - y0 < 4) return null;
  const cw = (x1 - x0) * up,
    chh = (y1 - y0) * up;

  const c = document.createElement('canvas');
  c.width = rotate ? chh : cw;
  c.height = rotate ? cw : chh;
  const cx = c.getContext('2d');
  cx.fillStyle = '#ffffff';
  cx.fillRect(0, 0, c.width, c.height);
  cx.imageSmoothingEnabled = true;
  if (rotate) {
    // Rótulo Y é escrito de baixo p/ cima: gira 90° HORÁRIO p/ leitura
    // horizontal (validado por OCR: CW lê "Eixo Y"; CCW lê de cabeça p/ baixo).
    cx.translate(chh, 0);
    cx.rotate(Math.PI / 2);
  }
  cx.drawImage(src, x0, y0, x1 - x0, y1 - y0, 0, 0, cw, chh);

  const im = cx.getImageData(0, 0, c.width, c.height);
  const d = im.data,
    npx = d.length / 4;

  // Modo legenda: apaga (→branco) tudo que não é tinta de texto (escura e
  // pouco saturada), removendo amostras de linha/marcador coloridas que o
  // OCR leria como glifos. Validado: conf. sobe e corrige "qraus"→"graus".
  if (opts.eraseColor) {
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i],
        g = d[i + 1],
        b = d[i + 2];
      const mx = Math.max(r, g, b),
        mn = Math.min(r, g, b);
      const sat = mx === 0 ? 0 : (mx - mn) / mx;
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      if (!(lum < 140 && sat < 0.35)) {
        d[i] = d[i + 1] = d[i + 2] = 255;
      }
    }
  }
  const hist = new Float64Array(256);
  for (let i = 0; i < d.length; i += 4) hist[Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2])]++;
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
    const mB = sumB / wB,
      mF = (sumAll - sumB) / wF;
    const between = wB * wF * (mB - mF) * (mB - mF);
    if (between > bestVar) {
      bestVar = between;
      bestT = t;
    }
  }
  let dark = 0;
  for (let i = 0; i < d.length; i += 4) {
    const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    const v = lum < bestT ? 0 : 255;
    if (v === 0) dark++;
    d[i] = d[i + 1] = d[i + 2] = v;
    d[i + 3] = 255;
  }
  if (dark > d.length / 8) for (let i = 0; i < d.length; i += 4) d[i] = d[i + 1] = d[i + 2] = 255 - d[i];
  cx.putImageData(im, 0, 0);
  return { canvas: c };
};

// Lê o texto de cada região localizada por detectTextRegions. Browser-only
// (Tesseract). Usa PSM 7 (linha única) p/ título/rótulos/entradas de legenda.
Pipeline.readTextRegions = async function (imageData, area, opts = {}) {
  const regions = opts.regions || Pipeline.detectTextRegions(imageData, area, opts);
  const { width: w, height: h } = imageData;

  const src = document.createElement('canvas');
  src.width = w;
  src.height = h;
  src.getContext('2d').putImageData(imageData, 0, 0);

  const worker = await Pipeline._getWorker(opts.onProgress);
  const readBox = async (box, { rotate = false, eraseColor = false } = {}) => {
    if (!box) return null;
    const crop = Pipeline._cropForOcr(src, w, h, box, { rotate, eraseColor, upscale: opts.upscale ?? 3 });
    if (!crop) return null;
    await worker.setParameters({ tessedit_pageseg_mode: '7' });
    const { data } = await worker.recognize(crop.canvas);
    return { box, text: (data.text || '').trim(), confidence: data.confidence ?? 0 };
  };

  // Rótulo que o OCR lê como sequência numérica (ou lixo com <2 letras) é
  // tick mal-classificado — descarta em vez de virar título de eixo.
  const dropIfNumeric = (r) => {
    if (!r) return r;
    const t = (r.text || '').trim();
    const alpha = (t.match(/[a-zA-Z]/g) || []).length;
    return alpha < 2 ? null : r;
  };

  const out = {
    title: await readBox(regions.title),
    xLabel: dropIfNumeric(await readBox(regions.xLabel)),
    yLabel: dropIfNumeric(await readBox(regions.yLabel, { rotate: true })),
    legend: regions.legend ? { box: regions.legend.box, entries: [] } : null,
  };
  if (regions.legend) {
    for (const e of regions.legend.entries) {
      out.legend.entries.push(await readBox(e, { eraseColor: true }));
    }
  }
  return out;
};

// Stub mantido p/ compat com index2/3 (usado só p/ mascarar texto no traçado).
// A capacidade nova de localização vive em detectTextRegions/readTextRegions.
Pipeline.detectTextBoxes = async function () {
  return [];
};

// Passthrough de fusão de fragmentos p/ index2.html
Pipeline.fuseFragments = function (all, K, _opts = {}) {
  const curves = all.slice(0, K).map((t, idx) => ({
    members: [idx],
    points: t.points,
  }));
  return { curves };
};

// Conversão px -> valor e CSV
Pipeline.mapToData = function (traceResult, calib, opts = {}) {
  const { traces, plot } = traceResult;
  const ax = calib.x,
    ay = calib.y;
  const spanXpx = plot.right - plot.left;
  const spanYpx = plot.top - plot.bottom;
  const mapX = (px) => {
    if (ax.type === 'log') {
      const logMin = Math.log10(ax.min);
      const logMax = Math.log10(ax.max);
      return Math.pow(10, logMin + ((logMax - logMin) * (px - plot.left)) / spanXpx);
    }
    return ax.min + ((ax.max - ax.min) * (px - plot.left)) / spanXpx;
  };

  const mapY = (py) => {
    if (ay.type === 'log') {
      const logMin = Math.log10(ay.min);
      const logMax = Math.log10(ay.max);
      return Math.pow(10, logMin + ((logMax - logMin) * (py - plot.bottom)) / spanYpx);
    }
    return ay.min + ((ay.max - ay.min) * (py - plot.bottom)) / spanYpx;
  };
  const N = opts.resample ?? 0;

  const interpY = (points, px) => {
    if (!points.length || px < points[0].x || px > points[points.length - 1].x) return null;
    let lo = 0,
      hi = points.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (points[mid].x <= px) lo = mid;
      else hi = mid;
    }
    const a = points[lo],
      b = points[hi];
    if (a.gapAfter) return null;
    if (b.x === a.x) return a.y;
    return a.y + ((b.y - a.y) * (px - a.x)) / (b.x - a.x);
  };

  let grid = null;
  let series;
  // A rota de marcadores (mono-markers) tem 1 ponto por marcador: NÃO reamostrar,
  // para que os marcadores exibidos caiam nos pontos de dado reais e a linha os
  // conecte. Reamostragem é só para as rotas de linha/cor (alinhamento do CSV).
  const isMarkerRoute = traceResult.method === 'mono-markers';
  if (N > 1 && !isMarkerRoute) {
    grid = [];
    const gridPx = [];
    for (let i = 0; i < N; i++) {
      const px = plot.left + (spanXpx * i) / (N - 1);
      gridPx.push(px);
      grid.push(mapX(px));
    }
    series = traces.map((t) => ({
      id: t.id,
      color: t.color,
      marker: t.marker,
      points: gridPx.map((px, i) => {
        const py = interpY(t.points, px);
        return {
          x: grid[i],
          y: py == null ? null : mapY(py),
          px: Math.round(px),
          py: py == null ? null : Math.round(py),
        };
      }),
    }));
  } else {
    series = traces.map((t) => ({
      id: t.id,
      color: t.color,
      marker: t.marker,
      points: t.points.map((p) => ({ x: mapX(p.x), y: mapY(p.y), px: p.x, py: Math.round(p.y) })),
    }));
  }

  return { series, grid, xMethod: ax.method, yMethod: ay.method, xType: ax.type, yType: ay.type, plot };
};

Pipeline.toCSV = function (mapResult, opts = {}) {
  const dp = opts.decimals ?? 4;
  const fmt = (v) => (v == null || Number.isNaN(v) ? '' : String(+v.toFixed(dp)));
  const { series, grid } = mapResult;

  if (grid) {
    const header = ['x', ...series.map((s, i) => `curva${i + 1}`)].join(',');
    const rows = grid.map((x, r) => [fmt(x), ...series.map((s) => fmt(s.points[r].y))].join(','));
    return [header, ...rows].join('\n');
  }
  return series
    .map((s, i) => [`# curva${i + 1}`, 'x,y', ...s.points.map((p) => `${fmt(p.x)},${fmt(p.y)}`)].join('\n'))
    .join('\n\n');
};

Pipeline.mergeTraces = function (traceResult, idxA, idxB, _opts = {}) {
  return traceResult;
};

// Orquestrador unificado (entrypoint compatível com index2.html)
Pipeline.traceCurvesByMarkers = function (imageData, bg, area, opts = {}) {
  const plot = area.plot;

  // Rota MONO (scatter/marcador sem linha): só desvia quando o gate confirma
  // imagem preto-e-branco de marcadores compactos. Casos coloridos/linha/dash
  // seguem pela rota de cor abaixo, inalterados.
  if (!opts.forceColor && Pipeline.monoScatterApplicable && Pipeline.monoScatterApplicable(imageData, area, opts)) {
    return Pipeline.traceCurvesByMarkersMono(imageData, bg, area, opts);
  }

  // Executa segmentação por cor
  const clusterResult = Pipeline.clusterCurves(imageData, bg, area, opts);

  // Executa traçado
  const traceResult = Pipeline.traceCurves(clusterResult, imageData, opts);

  // Formata traces para o visualizador (index2.html)
  const traces = traceResult.traces.map((t) => ({
    id: t.id,
    color: t.color,
    points: t.points.map((p) => ({ x: p.x, y: p.y, gapAfter: p.gapAfter })),
    xRange: t.xRange,
    style: t.style,
    duty: t.duty,
  }));

  return {
    traces,
    markers: [],
    plot: plot,
    method: 'colorsplit',
    theme: null,
    inkMask: clusterResult.inkMask,
  };
};

export default Pipeline;
