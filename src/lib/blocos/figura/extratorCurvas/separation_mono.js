/**
 * separation_mono.js — Separação de curvas em gráficos PRETO-E-BRANCO.
 *
 * Rota MONO, complementar à rota de cor (separation_color.js). Cobre o caso em
 * que as curvas não têm cor e só se distinguem por FORMA de marcador
 * (○ ■ ▲ ◆) e/ou padrão de tracejado.
 *
 * Esta primeira versão implementa APENAS a rota scatter/marcador-SEM-linha,
 * validada em protótipo Python (test_scenarios/mono_extended/ scatter-only):
 * classificador de forma por EXTENT (área/bbox) + agrupamento por forma.
 * ARI 0.896 / acc 0.960 nos 4 cenários scatter-puro; ver memória
 * `marker_shape_experiments`. O caso marcador+LINHA e dash-only NÃO estão aqui
 * (é território de traçado de linha — próxima frente).
 *
 * Anexa ao objeto Pipeline:
 *   Pipeline.inkMask                   — máscara de tinta (Otsu + grid + legend)
 *   Pipeline.connectedBlobs            — CC 8-vizinhança (reusado por separation_mono_dash.js)
 *   Pipeline.classifyMarkerShape       — forma de um patch booleano por extent
 *   Pipeline.detectMonoMarkers         — blobs compactos (componentes conexos)
 *   Pipeline.monoScatterApplicable     — gate: mono E scatter-de-marcador
 *   Pipeline.traceCurvesByMarkersMono  — separação ponta-a-ponta (K traces)
 *
 * Carregar APÓS data-extraction.js (browser: <script> depois; node: required ao final).
 */
import Pipeline from './data-extraction.js';

// ---- utilitários de imagem (JS puro, espelham o protótipo numpy) ----

// Luminância + limiar de Otsu -> máscara de tinta (pixels escuros = true).
function inkMask(imageData) {
  const { width: w, height: h, data } = imageData;
  const gray = new Uint8Array(w * h);
  const hist = new Array(256).fill(0);
  for (let i = 0; i < w * h; i++) {
    const r = data[i * 4],
      gg = data[i * 4 + 1],
      b = data[i * 4 + 2];
    // Rec.601 luma
    const y = ((r * 299 + gg * 587 + b * 114) / 1000) | 0;
    gray[i] = y;
    hist[y]++;
  }
  // Otsu
  const total = w * h;
  let sumAll = 0;
  for (let t = 0; t < 256; t++) sumAll += t * hist[t];
  let sumB = 0,
    wB = 0,
    bestT = 0,
    bestVar = -1;
  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (wB === 0) continue;
    const wF = total - wB;
    if (wF === 0) break;
    sumB += t * hist[t];
    const mB = sumB / wB;
    const mF = (sumAll - sumB) / wF;
    const v = wB * wF * (mB - mF) * (mB - mF);
    if (v > bestVar) {
      bestVar = v;
      bestT = t;
    }
  }
  const mask = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) mask[i] = gray[i] <= bestT ? 1 : 0;
  return { mask, gray, w, h, thresh: bestT };
}

// Componentes conexos (8-vizinhança) sobre a máscara, com filtro de área e
// gate opcional por área do plot. Retorna blobs com patch booleano.
function connectedBlobs(mask, w, h, opts = {}) {
  const minArea = opts.minArea ?? 6;
  const maxArea = opts.maxArea ?? 2000;
  const plot = opts.plot ?? null;
  // inset: suprime a moldura dos eixos (banda de `inset` px junto às bordas
  // do plot) para não virar um componente gigante que atravessa tudo.
  const inset = opts.borderInset ?? 0;
  let mfillt = mask;
  if (inset > 0 && plot) {
    mfillt = mask.slice();
    const L = plot.left + inset,
      R = plot.right - inset;
    const T = plot.top + inset,
      B = plot.bottom - inset;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (x < L || x > R || y < T || y > B) mfillt[y * w + x] = 0;
  }
  mask = mfillt;
  const seen = new Uint8Array(w * h);
  const blobs = [];
  const stack = [];
  for (let s = 0; s < w * h; s++) {
    if (mask[s] === 0 || seen[s]) continue;
    stack.length = 0;
    stack.push(s);
    seen[s] = 1;
    const px = [];
    let x0 = w,
      x1 = -1,
      y0 = h,
      y1 = -1;
    while (stack.length) {
      const q = stack.pop();
      px.push(q);
      const x = q % w,
        y = (q - x) / w;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      for (let dy = -1; dy <= 1; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= h) continue;
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const nx = x + dx;
          if (nx < 0 || nx >= w) continue;
          const ni = ny * w + nx;
          if (mask[ni] && !seen[ni]) {
            seen[ni] = 1;
            stack.push(ni);
          }
        }
      }
    }
    const area = px.length;
    const bw = x1 - x0 + 1,
      bh = y1 - y0 + 1;
    const cx = px.reduce((a, q) => a + (q % w), 0) / area;
    const cy = px.reduce((a, q) => a + (q - (q % w)) / w, 0) / area;
    // guardar TODOS os componentes p/ o gate poder ver linhas; marcar se passa filtro
    const compact = area >= minArea && area <= maxArea;
    const inPlot =
      !plot || (cx >= plot.left - 4 && cx <= plot.right + 4 && cy >= plot.top - 4 && cy <= plot.bottom + 4);
    blobs.push({ cx, cy, area, x0, y0, x1, y1, w: bw, h: bh, px, compact, inPlot });
  }
  return blobs;
}

// Patch booleano (2D, linha-maior) de um blob, a partir da lista de pixels.
function blobPatch(blob, imgW) {
  const bw = blob.w,
    bh = blob.h;
  const patch = new Uint8Array(bw * bh);
  for (const q of blob.px) {
    const x = q % imgW,
      y = (q - x) / imgW;
    patch[(y - blob.y0) * bw + (x - blob.x0)] = 1;
  }
  return { patch, w: bw, h: bh };
}

// ---- classificador de forma por EXTENT (vocabulário fechado ○ ■ ▲ ◆) ----
// Limiares recalibrados p/ extent = nº-de-pixels/bbox (não contorno):
//   square >= 0.90 | circle >= 0.70 | triângulo/diamante < 0.70
//   triângulo vs diamante por simetria vertical do preenchimento.
Pipeline.classifyMarkerShape = function (patch, pw, ph) {
  let area = 0;
  for (let i = 0; i < patch.length; i++) area += patch[i];
  if (area === 0) return 'circle';
  const extent = area / (pw * ph);
  if (extent >= 0.9) return 'square';
  if (extent >= 0.7) return 'circle';
  const half = Math.floor(ph / 2);
  let top = 0,
    bot = 0;
  for (let y = 0; y < half; y++) for (let x = 0; x < pw; x++) top += patch[y * pw + x];
  for (let y = ph - half; y < ph; y++) for (let x = 0; x < pw; x++) bot += patch[y * pw + x];
  const asym = Math.abs(top - bot) / (top + bot + 1e-9);
  return asym > 0.22 ? 'triangle' : 'diamond';
};

// Normaliza uma caixa ({left,top,right,bottom} da legenda OU {x0,y0,x1,y1} de
// caixas de texto) para {L,R,T,B}.
function boxBounds(b) {
  const L = b.left ?? b.x0,
    R = b.right ?? b.x1,
    T = b.top ?? b.y0,
    B = b.bottom ?? b.y1;
  return { L, R, T, B };
}

// Reúne as regiões a excluir (legenda + caixas de texto). Usa as caixas que o
// app já calculou (opts.textBoxes) e, se não vier, detecta a legenda aqui —
// assim funciona tanto no app quanto no benchmark. Os marcadores-amostra da
// legenda (um de cada forma) senão viram pontos espúrios -> zig-zag.
function exclusionBoxes(imageData, area, opts) {
  const boxes = [];
  if (opts.textBoxes && opts.textBoxes.length) boxes.push(...opts.textBoxes);
  if (!opts.skipLegend) {
    try {
      const leg = Pipeline.detectLegend(imageData, area, { bg: opts.bg, ...opts });
      if (leg) boxes.push(leg);
    } catch {
      /* segue sem legenda */
    }
  }
  return boxes.map(boxBounds);
}

// Detector de BLOCO DE TEXTO (chave de legenda) por estrutura, não por área:
// letras formam RUNS horizontais apertados (vãos <=14px; dados de scatter
// ficam a ~40-60px) e as linhas da legenda se EMPILHAM com espaçamento
// vertical regular (10-30px). >=2 linhas empilhadas = bloco -> remove os
// marcadores dentro do bbox. Pega a chave do gnuplot (texto+amostra no meio
// do plot), onde box-área e densidade falham: a amostra é 1 blob isolado
// colado à linha de texto. Roda sobre TODOS os candidatos (letras inclusas,
// antes do prune de densidade).
function textRowBlocks(cand, plot) {
  const sorted = cand.slice().sort((a, b) => a.cy - b.cy);
  const rows = [];
  for (const b of sorted) {
    const r = rows.find((r) => Math.abs(r.cy - b.cy) <= 6);
    if (r) {
      r.blobs.push(b);
      r.cy = (r.cy * (r.blobs.length - 1) + b.cy) / r.blobs.length;
    } else rows.push({ cy: b.cy, blobs: [b] });
  }
  const runs = [];
  for (const r of rows) {
    const bs = r.blobs.slice().sort((a, b) => a.cx - b.cx);
    let run = [bs[0]];
    const flush = () => {
      if (run.length >= 4) runs.push({ cy: r.cy, lo: run[0].cx, hi: run[run.length - 1].cx });
    };
    for (let i = 1; i < bs.length; i++) {
      if (bs[i].cx - bs[i - 1].cx <= 14) run.push(bs[i]);
      else {
        flush();
        run = [bs[i]];
      }
    }
    flush();
  }
  runs.sort((a, b) => a.cy - b.cy);
  const used = new Array(runs.length).fill(false);
  const blocks = [];
  const plotArea = (plot.right - plot.left) * (plot.bottom - plot.top);
  for (let i = 0; i < runs.length; i++) {
    if (used[i]) continue;
    const grp = [runs[i]];
    used[i] = true;
    let last = runs[i];
    for (let j = i + 1; j < runs.length; j++) {
      if (used[j]) continue;
      const dv = runs[j].cy - last.cy;
      const xov = Math.min(last.hi, runs[j].hi) - Math.max(runs[j].lo, last.lo);
      if (dv >= 10 && dv <= 30 && xov > 0) {
        grp.push(runs[j]);
        used[j] = true;
        last = runs[j];
      } else if (dv > 30) break;
    }
    if (grp.length < 2) continue;
    const blk = {
      x0: Math.min(...grp.map((g) => g.lo)) - 6,
      x1: Math.max(...grp.map((g) => g.hi)) + 6,
      y0: Math.min(...grp.map((g) => g.cy)) - 8,
      y1: Math.max(...grp.map((g) => g.cy)) + 8,
    };
    // guarda: bloco desmedido não é legenda — não remover dado em massa
    if (((blk.x1 - blk.x0) * (blk.y1 - blk.y0)) / (plotArea || 1) > 0.15) continue;
    blocks.push(blk);
  }
  return blocks;
}

// ---- detecção de marcadores (blobs compactos dentro do plot) ----
Pipeline.detectMonoMarkers = function (imageData, area, opts = {}) {
  const plot = area && area.plot ? area.plot : area;
  const { mask, w, h } = inkMask(imageData);
  const all = connectedBlobs(mask, w, h, {
    plot,
    minArea: opts.minArea ?? 6,
    maxArea: opts.maxArea ?? 2000,
    borderInset: opts.borderInset ?? 0,
  });
  const candidates = all.filter((b) => b.compact && b.inPlot);
  const pad = 3;

  // Só trata uma caixa como LEGENDA se ela for COMPACTA (área pequena face ao
  // plot). Uma legenda real é uma caixinha de canto (~2-3% do plot); quando
  // detectLegend erra e cai num aglomerado de DADOS (ex.: gp_14, key do
  // gnuplot fora do plot -> pega um cluster grande, ~8%), a caixa é grande e
  // NÃO é excluída — senão perderíamos dados reais. Contar marcadores não
  // separa (a legenda do mpl fica sobre a área de dados no canto).
  const plotArea = (plot.right - plot.left) * (plot.bottom - plot.top);
  const maxLegendFrac = opts.maxLegendFrac ?? 0.06;
  const inBox = (b, cx, cy) => cx >= b.L - pad && cx <= b.R + pad && cy >= b.T - pad && cy <= b.B + pad;
  const activeExcl = exclusionBoxes(imageData, area, opts).filter((box) => {
    const frac = ((box.R - box.L) * (box.B - box.T)) / (plotArea || 1);
    return frac <= maxLegendFrac; // caixa grande -> é dado, mantém
  });

  // blocos de texto (chave de legenda) por estrutura de runs empilhados
  const blocks = opts.skipTextBlocks ? [] : textRowBlocks(candidates, plot);
  const inTextBlock = (cx, cy) => blocks.some((b) => cx >= b.x0 && cx <= b.x1 && cy >= b.y0 && cy <= b.y1);

  let markers = [];
  for (const b of candidates) {
    if (activeExcl.some((box) => inBox(box, b.cx, b.cy))) continue; // legenda/texto -> ignora
    if (inTextBlock(b.cx, b.cy)) continue; // chave de legenda -> ignora
    const p = blobPatch(b, w);
    b.shape = Pipeline.classifyMarkerShape(p.patch, p.w, p.h);
    markers.push(b);
  }

  // Prune de DENSIDADE: legenda/título/rótulos de texto viram muitos blobs
  // pequenos amontoados (coluna com y-span ~10-12% do plot, vãos de ~15px);
  // dados de scatter são ESPAÇADOS (vizinho mais próximo ~40-60px, mesmo no
  // caso denso). Remove marcadores com vizinhos demais num raio pequeno.
  // Pega a legenda mesmo quando detectLegend erra o box (ex.: gp_14, legenda
  // no meio dos dados no canto superior-direito).
  // denThreshold=6: a legenda/texto tem 12-20 vizinhos amontoados; grade
  // pontilhada e cruzamentos só somam 3-4 -> não disparam. Calibrado no
  // sweep (3-5 removia dado do gp_14 por causa da grade pontilhada do gnuplot).
  const R = opts.denRadius ?? 22;
  const R2 = R * R;
  const denTh = opts.denThreshold ?? 6;
  markers = markers.filter((m) => {
    let n = 0;
    for (const o of markers) {
      if (o === m) continue;
      const dx = m.cx - o.cx,
        dy = m.cy - o.cy;
      if (dx * dx + dy * dy <= R2 && ++n >= denTh) return false;
    }
    return true;
  });

  return { markers, allBlobs: all, mask, w, h, plot, exclusion: activeExcl, textBlocks: blocks };
};

// Fração de pixels cromáticos DENTRO do plot (mesma lógica de data-extraction
// detectPlotArea): amostra a cada 2px, limiar max-min>=35, corte 0.005.
function isColoredImage(imageData, plot) {
  const { width: w, height: h, data } = imageData;
  const edge = 3;
  const x0 = Math.max(0, Math.round(plot.left) + edge);
  const x1 = Math.min(w, Math.round(plot.right) - edge);
  const y0 = Math.max(0, Math.round(plot.top) + edge);
  const y1 = Math.min(h, Math.round(plot.bottom) - edge);
  if (x1 - x0 < 2 || y1 - y0 < 2) return false;
  let chroma = 0;
  const total = (x1 - x0) * (y1 - y0);
  for (let y = y0; y < y1; y += 2)
    for (let x = x0; x < x1; x += 2) {
      const i = (y * w + x) * 4;
      const mx = Math.max(data[i], data[i + 1], data[i + 2]);
      const mn = Math.min(data[i], data[i + 1], data[i + 2]);
      if (mx - mn >= 35) chroma++;
    }
  return chroma / (total / 4) > 0.005;
}

// Teste "fecha o vão": dilata a máscara (dentro do plot, inset) por raio r e
// mede a maior largura de componente. Segmentos de TRACEJADO são colineares e
// se fundem numa linha longa; marcadores de scatter ficam isolados. Retorna a
// fração da largura do plot coberta pelo maior componente após a dilatação.
function maxSpanFracAfterDilate(imageData, plot, inset, r) {
  const { width: w, height: h } = imageData;
  const { mask } = inkMask(imageData);
  const L = plot.left + inset,
    R = plot.right - inset;
  const T = plot.top + inset,
    B = plot.bottom - inset;
  const m = new Uint8Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) if (x >= L && x <= R && y >= T && y <= B) m[y * w + x] = mask[y * w + x];
  // dilatação por caixa (2r+1) separável
  const tmp = new Uint8Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let v = 0;
      for (let dx = -r; dx <= r && !v; dx++) {
        const nx = x + dx;
        if (nx >= 0 && nx < w && m[y * w + nx]) v = 1;
      }
      tmp[y * w + x] = v;
    }
  const dil = new Uint8Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let v = 0;
      for (let dy = -r; dy <= r && !v; dy++) {
        const ny = y + dy;
        if (ny >= 0 && ny < h && tmp[ny * w + x]) v = 1;
      }
      dil[y * w + x] = v;
    }
  const blobs = connectedBlobs(dil, w, h, { minArea: 1, maxArea: Infinity });
  let maxW = 0;
  for (const b of blobs) if (b.w > maxW) maxW = b.w;
  return maxW / (plot.right - plot.left || w);
}

// ---- gate: a imagem é mono E é scatter de marcador (sem linha)? ----
// Retorna boolean; opts.debug=true faz retornar o objeto de estatísticas.
Pipeline.monoScatterApplicable = function (imageData, area, opts = {}) {
  const { width: w } = imageData;
  const plot = area && area.plot ? area.plot : area;
  const plotW = plot.right - plot.left || w;

  const colored = isColoredImage(imageData, plot);
  // análise do gate com a moldura dos eixos removida (inset)
  const det = Pipeline.detectMonoMarkers(imageData, area, { ...opts, borderInset: opts.borderInset ?? 5 });
  const mk = det.markers;

  // ink total no plot e ink em componentes "grandes" (linha) vs marcadores.
  // Tinta de LEGENDA/TEXTO (blocos de texto + boxes excluídos) não conta no
  // denominador: é rótulo, não gráfico — senão remover a legenda dos
  // marcadores derruba inkMkFrac e o gate rejeita o próprio scatter.
  const inText = (b) =>
    (det.textBlocks || []).some((t) => b.cx >= t.x0 && b.cx <= t.x1 && b.cy >= t.y0 && b.cy <= t.y1) ||
    (det.exclusion || []).some((t) => b.cx >= t.L - 3 && b.cx <= t.R + 3 && b.cy >= t.T - 3 && b.cy <= t.B + 3);
  let inkPlot = 0,
    inkMk = 0,
    bigSpan = 0;
  for (const b of det.allBlobs) {
    if (!b.inPlot || inText(b)) continue;
    inkPlot += b.area;
    if (b.area > (opts.maxArea ?? 2000)) {
      // componente grande = linha/curva sólida
      if (b.w > bigSpan) bigSpan = b.w;
    }
  }
  for (const b of mk) inkMk += b.area;

  const aspects = mk.map((b) => b.w / Math.max(1, b.h)).sort((a, c) => a - c);
  const extents = mk.map((b) => b.area / (b.w * b.h)).sort((a, c) => a - c);
  const medA = aspects.length ? aspects[aspects.length >> 1] : 0;
  const medE = extents.length ? extents[extents.length >> 1] : 0;
  const inkMkFrac = inkPlot ? inkMk / inkPlot : 0;
  const bigSpanFrac = bigSpan / plotW;
  // nº de formas distintas com contagem relevante (scatter tem ~3-4)
  const shapeCounts = {};
  for (const b of mk) shapeCounts[b.shape] = (shapeCounts[b.shape] || 0) + 1;
  const nShapes = Object.values(shapeCounts).filter((c) => c >= 3).length;

  // teste de colinearidade: só calculado se passou nos baratos (é mais caro)
  let dilSpan = null;

  const stats = { colored, nMk: mk.length, inkMkFrac, bigSpanFrac, medA, medE, nShapes, shapeCounts };

  let ok = true;
  if (colored)
    ok = false; // colorido -> rota de cor
  else if (mk.length < 8)
    ok = false; // poucos blobs
  else if (bigSpanFrac > 0.25)
    ok = false; // existe linha/curva sólida longa
  else if (inkMkFrac < 0.8)
    ok = false; // muita tinta fora dos marcadores (linha/dash)
  else if (medA < 0.5 || medA > 2.0)
    ok = false; // alongado -> dash
  else if (medE < 0.5)
    ok = false; // pouco preenchido -> dash/ruído
  else if (nShapes < 2)
    ok = false; // uma forma só -> provável dash, não scatter
  else {
    // último e mais caro: tracejado se funde em linha quando dilata; scatter não
    dilSpan = maxSpanFracAfterDilate(imageData, plot, opts.borderInset ?? 5, opts.dilR ?? 3);
    if (dilSpan > 0.5) ok = false;
  }
  stats.dilSpan = dilSpan;

  stats.ok = ok;
  return opts.debug ? stats : ok;
};

// ---- separação ponta-a-ponta: agrupa marcadores por forma -> K traces ----
Pipeline.traceCurvesByMarkersMono = function (imageData, bg, area, opts = {}) {
  const plot = area && area.plot ? area.plot : area;
  const det = Pipeline.detectMonoMarkers(imageData, area, opts);
  const mk = det.markers;

  // agrupar por forma classificada
  const groups = new Map();
  for (const b of mk) {
    if (!groups.has(b.shape)) groups.set(b.shape, []);
    groups.get(b.shape).push(b);
  }
  // ordenar grupos por tamanho e descartar grupos-ruído (<3 marcadores).
  // O K do stepper NÃO manda aqui: num scatter a estimativa por scanline é
  // fraca (colunas quase vazias), e a evidência de forma é mais forte —
  // então nunca fatiamos abaixo do nº de grupos significativos.
  let grps = [...groups.entries()].sort((a, b) => b[1].length - a[1].length);
  const minGroup = opts.minGroup ?? 3;
  const significant = grps.filter(([, blobs]) => blobs.length >= minGroup);
  if (significant.length) grps = significant;

  const traces = grps.map(([shape, blobs], idx) => {
    const points = blobs.map((b) => ({ x: b.cx, y: b.cy })).sort((p, q) => p.x - q.x);
    return {
      id: idx,
      // cor como OBJETO {r,g,b,hex} (o app lê .r/.g/.b/.hex; string quebra
      // detectMono/resolvePlotlyColor). Preto -> o app repinta com paleta.
      color: { r: 0, g: 0, b: 0, hex: '#000000' },
      marker: shape,
      points,
      xRange: points.length ? [points[0].x, points[points.length - 1].x] : [0, 0],
      style: 'marcadores',
      duty: 1.0,
    };
  });

  return { traces, markers: mk, plot, method: 'mono-markers', theme: null, inkMask: det.mask };
};

// ---- utilitários expostos (reusados por separation_mono_dash.js) ----
Pipeline.inkMask = inkMask;
Pipeline.connectedBlobs = connectedBlobs;
