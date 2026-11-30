/**
 * legend_extractor_core.mjs — port JS runtime-agnostico do legend_extractor.py.
 *
 * Reproduz o stack RapidOCR (det PP-OCRv3 + cls + rec latino PP-OCRv5) e a
 * associacao rotulo<->cor via "risquinho" a esquerda do texto. Roda tanto em
 * Node (onnxruntime-node + pacote `canvas`) quanto no browser (onnxruntime-web +
 * canvas do DOM). O runtime (ort + createCanvas) e injetado.
 *
 * Params espelham o RapidOCR usado pelo Python:
 *   det:  DetResizeForTest type0, limit_type='min', limit_side_len=736,
 *         Normalize mean=[.485,.456,.406] std=[.229,.224,.225] scale=1/255;
 *         DBPostProcess thresh=0.3 box_thresh=0.5 unclip_ratio=1.6 min_size=3.
 *   cls:  [3,48,192], thresh 0.9, labels ['0','180'].
 *   rec:  [3,48,320] base, CTC 838 (blank@0), text_score=0.5.
 *   swatch: swatch_w=70 swatch_h=6 min_swatch_cols=12 bg_dist=55.
 */

// Paleta de referencia (RGB -> nome), identica ao Python.
export const PALETTE = {
  vermelho: [214, 39, 40],
  azul: [31, 119, 180],
  verde: [44, 160, 44],
  laranja: [255, 127, 14],
  roxo: [148, 103, 189],
  marrom: [140, 86, 75],
  rosa: [227, 119, 194],
  cinza: [127, 127, 127],
  amarelo: [188, 189, 34],
  ciano: [23, 190, 207],
  preto: [0, 0, 0],
  magenta: [200, 40, 160],
};

export function nearestColor(rgb) {
  const [r, g, b] = rgb;
  let best = null,
    bestD = Infinity;
  for (const name in PALETTE) {
    const [pr, pg, pb] = PALETTE[name];
    const d = (r - pr) ** 2 + (g - pg) ** 2 + (b - pb) ** 2;
    if (d < bestD) {
      bestD = d;
      best = name;
    }
  }
  return best;
}

const DET = { thresh: 0.3, boxThresh: 0.5, unclipRatio: 1.6, minSize: 3, limitSideLen: 736 };
const NORM_MEAN = [0.485, 0.456, 0.406];
const NORM_STD = [0.229, 0.224, 0.225];

export class LegendExtractor {
  /**
   * @param {object} o
   * @param {object} o.ort         onnxruntime (node ou web): {InferenceSession, Tensor}
   * @param {object} o.sessions    {det, cls, rec} InferenceSession ja criadas
   * @param {function} o.createCanvas  (w,h) -> canvas com getContext('2d')
   * @param {string[]} o.charset   837 chars (sem blank)
   */
  constructor({
    ort,
    sessions,
    createCanvas,
    charset,
    swatchW = 70,
    swatchH = 6,
    minSwatchCols = 12,
    bgDist = 55,
    textScore = 0.5,
    useCls = true,
    mergeSameRow = true,
  }) {
    this.ort = ort;
    this.det = sessions.det;
    this.cls = sessions.cls;
    this.rec = sessions.rec;
    this.createCanvas = createCanvas;
    this.charset = charset;
    this.swatchW = swatchW;
    this.swatchH = swatchH;
    this.minSwatchCols = minSwatchCols;
    this.bgDist = bgDist;
    this.textScore = textScore;
    this.useCls = useCls;
    this.mergeSameRow = mergeSameRow;
    this._detIn = this.det.inputNames[0];
    this._clsIn = this.cls.inputNames[0];
    this._recIn = this.rec.inputNames[0];
  }

  // ---- utilidades de imagem (canvas) ----
  _canvasFrom(imageData) {
    const c = this.createCanvas(imageData.width, imageData.height);
    c.getContext('2d').putImageData(imageData, 0, 0);
    return c;
  }

  // Recorta [x0,y0,x1,y1] do canvas fonte e devolve {data,width,height} RGBA.
  _crop(srcCanvas, x0, y0, x1, y1) {
    const w = x1 - x0,
      h = y1 - y0;
    const c = this.createCanvas(w, h);
    const ctx = c.getContext('2d');
    ctx.drawImage(srcCanvas, x0, y0, w, h, 0, 0, w, h);
    return ctx.getImageData(0, 0, w, h);
  }

  // Redimensiona um ImageData p/ (dw,dh) com bilinear (canvas) -> ImageData.
  _resize(imageData, dw, dh) {
    const src = this._canvasFrom(imageData);
    const c = this.createCanvas(dw, dh);
    const ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(src, 0, 0, imageData.width, imageData.height, 0, 0, dw, dh);
    return ctx.getImageData(0, 0, dw, dh);
  }

  // ---- DETECCAO ----
  async _detect(subCanvas, W, H) {
    // resize type0, limit_type='min'
    let ratio = 1;
    if (Math.min(H, W) < DET.limitSideLen) ratio = DET.limitSideLen / Math.min(H, W);
    let rh = Math.round((H * ratio) / 32) * 32;
    let rw = Math.round((W * ratio) / 32) * 32;
    rh = Math.max(rh, 32);
    rw = Math.max(rw, 32);
    const ratioH = rh / H,
      ratioW = rw / W;

    const full = subCanvas.getContext('2d').getImageData(0, 0, W, H);
    const resized = this._resize(full, rw, rh);
    const d = resized.data;
    const n = rw * rh;
    const inp = new Float32Array(3 * n);
    for (let i = 0; i < n; i++) {
      const r = d[i * 4] / 255,
        g = d[i * 4 + 1] / 255,
        b = d[i * 4 + 2] / 255;
      inp[i] = (r - NORM_MEAN[0]) / NORM_STD[0];
      inp[n + i] = (g - NORM_MEAN[1]) / NORM_STD[1];
      inp[2 * n + i] = (b - NORM_MEAN[2]) / NORM_STD[2];
    }
    const t = new this.ort.Tensor('float32', inp, [1, 3, rh, rw]);
    const out = await this.det.run({ [this._detIn]: t });
    const prob = out[this.det.outputNames[0]].data; // Float32 [1,1,rh,rw]

    const boxes = this._dbBoxes(prob, rw, rh, ratioW, ratioH, W, H);
    // ordena topo->baixo, esq->dir (como sorted_boxes do RapidOCR)
    boxes.sort((a, b) => (Math.abs(a.y0 - b.y0) < 10 ? a.x0 - b.x0 : a.y0 - b.y0));
    return boxes;
  }

  // DBPostProcess simplificado (componentes conexos + bbox axis-aligned + unclip).
  _dbBoxes(prob, rw, rh, ratioW, ratioH, W, H) {
    const bin = new Uint8Array(rw * rh);
    for (let i = 0; i < bin.length; i++) bin[i] = prob[i] > DET.thresh ? 1 : 0;

    // rotulagem por componentes conexos (8-conex), iterativa (stack).
    const labels = new Int32Array(rw * rh).fill(0);
    const comps = [];
    const stack = new Int32Array(rw * rh);
    let cur = 0;
    for (let sy = 0; sy < rh; sy++) {
      for (let sx = 0; sx < rw; sx++) {
        const si = sy * rw + sx;
        if (!bin[si] || labels[si]) continue;
        cur++;
        let sp = 0;
        stack[sp++] = si;
        labels[si] = cur;
        let minx = sx,
          maxx = sx,
          miny = sy,
          maxy = sy,
          cnt = 0;
        while (sp > 0) {
          const p = stack[--sp];
          const py = (p / rw) | 0,
            px = p - py * rw;
          cnt++;
          if (px < minx) minx = px;
          if (px > maxx) maxx = px;
          if (py < miny) miny = py;
          if (py > maxy) maxy = py;
          for (let dy = -1; dy <= 1; dy++) {
            const ny = py + dy;
            if (ny < 0 || ny >= rh) continue;
            for (let dx = -1; dx <= 1; dx++) {
              const nx = px + dx;
              if (nx < 0 || nx >= rw) continue;
              const q = ny * rw + nx;
              if (bin[q] && !labels[q]) {
                labels[q] = cur;
                stack[sp++] = q;
              }
            }
          }
        }
        comps.push({ minx, maxx, miny, maxy, cnt });
      }
    }

    const boxes = [];
    for (const c of comps) {
      const bw = c.maxx - c.minx + 1,
        bh = c.maxy - c.miny + 1;
      if (Math.min(bw, bh) < DET.minSize) continue;
      // score 'fast': media da prob na bbox
      let s = 0;
      for (let y = c.miny; y <= c.maxy; y++) {
        const row = y * rw;
        for (let x = c.minx; x <= c.maxx; x++) s += prob[row + x];
      }
      s /= bw * bh;
      if (s < DET.boxThresh) continue;
      // unclip: dist = area*ratio/perimeter, expande bbox
      const area = bw * bh,
        perim = 2 * (bw + bh);
      const dist = (area * DET.unclipRatio) / perim;
      let x0 = c.minx - dist,
        y0 = c.miny - dist;
      let x1 = c.maxx + 1 + dist,
        y1 = c.maxy + 1 + dist;
      // volta p/ coords do sub (imagem original antes do resize do det)
      x0 = Math.max(0, Math.floor(x0 / ratioW));
      y0 = Math.max(0, Math.floor(y0 / ratioH));
      x1 = Math.min(W, Math.ceil(x1 / ratioW));
      y1 = Math.min(H, Math.ceil(y1 / ratioH));
      if (x1 - x0 < 2 || y1 - y0 < 2) continue;
      boxes.push({ x0, y0, x1, y1, score: s });
    }
    return boxes;
  }

  // ---- CLASSIFICACAO DE ANGULO (0/180) ----
  async _clsRotate(cropData) {
    // resize p/ 48x192 (mantendo largura proporcional, pad zeros)
    const imgH = 48,
      imgW = 192;
    const ratio = cropData.width / cropData.height;
    let rw = Math.ceil(imgH * ratio);
    if (rw > imgW) rw = imgW;
    const rz = this._resize(cropData, rw, imgH);
    const inp = new Float32Array(3 * imgH * imgW);
    const n = imgH * imgW;
    for (let y = 0; y < imgH; y++) {
      for (let x = 0; x < rw; x++) {
        const si = (y * rw + x) * 4,
          di = y * imgW + x;
        inp[di] = (rz.data[si] / 255 - 0.5) / 0.5;
        inp[n + di] = (rz.data[si + 1] / 255 - 0.5) / 0.5;
        inp[2 * n + di] = (rz.data[si + 2] / 255 - 0.5) / 0.5;
      }
    }
    const t = new this.ort.Tensor('float32', inp, [1, 3, imgH, imgW]);
    const out = await this.cls.run({ [this._clsIn]: t });
    const p = out[this.cls.outputNames[0]].data; // [neg, 180]
    return p[1] > 0.9 && p[1] > p[0]; // rotacionar 180?
  }

  // ---- RECONHECIMENTO (CTC) ----
  async _recognize(cropData) {
    const imgH = 48;
    const whRatio = cropData.width / cropData.height;
    const maxRatio = Math.max(320 / 48, whRatio);
    const imgW = Math.floor(imgH * maxRatio);
    let rw = Math.ceil(imgH * whRatio);
    if (rw > imgW) rw = imgW;
    const rz = this._resize(cropData, rw, imgH);
    const n = imgH * imgW;
    const inp = new Float32Array(3 * n);
    for (let y = 0; y < imgH; y++) {
      for (let x = 0; x < rw; x++) {
        const si = (y * rw + x) * 4,
          di = y * imgW + x;
        inp[di] = (rz.data[si] / 255 - 0.5) / 0.5;
        inp[n + di] = (rz.data[si + 1] / 255 - 0.5) / 0.5;
        inp[2 * n + di] = (rz.data[si + 2] / 255 - 0.5) / 0.5;
      }
    }
    const t = new this.ort.Tensor('float32', inp, [1, 3, imgH, imgW]);
    const out = await this.rec.run({ [this._recIn]: t });
    const o = out[this.rec.outputNames[0]];
    const [, T, C] = o.dims; // [1, T, 838]
    const data = o.data;
    // CTC greedy: argmax por timestep, colapsa repetidos e blank(0)
    let text = '',
      prevIdx = -1,
      sum = 0,
      cnt = 0;
    for (let ti = 0; ti < T; ti++) {
      let best = 0,
        bestP = -Infinity;
      const base = ti * C;
      for (let ci = 0; ci < C; ci++) {
        const v = data[base + ci];
        if (v > bestP) {
          bestP = v;
          best = ci;
        }
      }
      if (best !== 0 && best !== prevIdx) {
        text += this.charset[best - 1] ?? '';
        sum += bestP;
        cnt++;
      }
      prevIdx = best;
    }
    const score = cnt ? sum / cnt : 0;
    return { text, score };
  }

  // ---- COR DO RISQUINHO (porta _swatch_color) ----
  _bgColor(arr, W, H) {
    const px = [];
    const corners = [
      [0, 0],
      [W - 8, 0],
      [0, H - 8],
      [W - 8, H - 8],
    ];
    for (const [cx, cy] of corners) {
      for (let y = 0; y < 8; y++)
        for (let x = 0; x < 8; x++) {
          const i = ((cy + y) * W + (cx + x)) * 4;
          px.push([arr[i], arr[i + 1], arr[i + 2]]);
        }
    }
    return [0, 1, 2].map((k) => {
      const vals = px.map((p) => p[k]).sort((a, b) => a - b);
      return vals[vals.length >> 1];
    });
  }

  _swatchColor(arr, W, H, box, bg) {
    const x0 = box.x0;
    const yc = Math.round((box.y0 + box.y1) / 2);
    const xLo = Math.max(0, x0 - this.swatchW),
      xHi = Math.max(0, x0 - 2);
    const yLo = Math.max(0, yc - this.swatchH),
      yHi = Math.min(H, yc + this.swatchH + 1);
    if (xHi <= xLo || yHi <= yLo) return null;
    const sw = xHi - xLo,
      sh = yHi - yLo;
    const dist = new Float32Array(sw * sh);
    const colInk = new Uint8Array(sw);
    let dmax = 0;
    const pix = [];
    for (let y = 0; y < sh; y++) {
      for (let x = 0; x < sw; x++) {
        const i = ((yLo + y) * W + (xLo + x)) * 4;
        const dr = arr[i] - bg[0],
          dg = arr[i + 1] - bg[1],
          db = arr[i + 2] - bg[2];
        const dd = Math.sqrt(dr * dr + dg * dg + db * db);
        dist[y * sw + x] = dd;
        pix.push([arr[i], arr[i + 1], arr[i + 2]]);
        if (dd > dmax) dmax = dd;
        if (dd > this.bgDist) colInk[x] = 1;
      }
    }
    if (dmax < this.bgDist) return null;
    let cols = 0;
    for (let x = 0; x < sw; x++) cols += colInk[x];
    if (cols < this.minSwatchCols) return null;
    // Extensao REAL do handle, em coords globais — p/ a caixa da legenda encostar
    // no handle sem sobrar espaco vazio a esquerda. Pegamos a CORRIDA CONTIGUA de
    // tinta partindo de JUNTO do texto (borda direita da janela) para a esquerda,
    // parando no 1o vao grande. Assim, quando a legenda fica DENTRO do plot e uma
    // CURVA passa pela janela, a curva (distante do texto, separada por um vao)
    // nao infla o handle. Vaos pequenos sao tolerados (handle tracejado/pontilhado).
    let first = -1,
      last = -1,
      gap = 0;
    for (let x = sw - 1; x >= 0; x--) {
      if (colInk[x]) {
        if (last < 0) last = x;
        first = x;
        gap = 0;
      } else if (last >= 0) {
        if (++gap > 12) break;
      }
    }
    if (first < 0) {
      first = 0;
      last = sw - 1;
    }
    // nucleo da linha: pixels mais distantes do fundo
    const thr = Math.max(this.bgDist, 0.6 * dmax);
    let core = [];
    for (let k = 0; k < dist.length; k++) {
      if (dist[k] > this.bgDist && dist[k] >= thr) core.push(pix[k]);
    }
    if (!core.length) {
      for (let k = 0; k < dist.length; k++) if (dist[k] > this.bgDist) core.push(pix[k]);
    }
    if (!core.length) return null;
    const rgb = [0, 1, 2].map((c) => {
      const vals = core.map((p) => p[c]).sort((a, b) => a - b);
      return Math.round(vals[vals.length >> 1]);
    });
    return { rgb, hx0: xLo + first, hx1: xLo + last + 1 };
  }

  /**
   * @param {ImageData} imageData  imagem inteira (RGBA)
   * @param {?number[]} region     [x0,y0,x1,y1] p/ restringir OCR (ex.: legend box)
   * @returns {Promise<Array>} entries [{label,color_rgb,color_name,text_bbox,ocr_score}]
   */
  async extract(imageData, region = null) {
    const W = imageData.width,
      H = imageData.height;
    const arr = imageData.data;
    const bg = this._bgColor(arr, W, H);
    const fullCanvas = this._canvasFrom(imageData);

    let ox = 0,
      oy = 0,
      subCanvas = fullCanvas,
      subW = W,
      subH = H;
    if (region) {
      const [rx0, ry0, rx1, ry1] = region.map((v) => Math.round(v));
      ox = rx0;
      oy = ry0;
      subW = rx1 - rx0;
      subH = ry1 - ry0;
      subCanvas = this.createCanvas(subW, subH);
      subCanvas.getContext('2d').drawImage(fullCanvas, rx0, ry0, subW, subH, 0, 0, subW, subH);
    }

    const boxes = await this._detect(subCanvas, subW, subH);
    const entries = [];
    for (const b of boxes) {
      // Swatch PRIMEIRO (barato, sem ONNX): entrada de legenda tem risquinho a
      // esquerda; titulo/eixo/tick nao. Assim, ao rodar o OCR no PLOT INTEIRO
      // (localizacao robusta da legenda), pulamos o rec (caro) nos textos que
      // nao sao legenda. Comportamento identico ao anterior p/ as entradas.
      const gb = { x0: b.x0 + ox, y0: b.y0 + oy, x1: b.x1 + ox, y1: b.y1 + oy };
      const sw = this._swatchColor(arr, W, H, gb, bg);
      if (!sw) continue; // sem risquinho -> nao e entrada de legenda
      const rgb = sw.rgb;
      const cropData = this._crop(subCanvas, b.x0, b.y0, b.x1, b.y1);
      let cd = cropData;
      if (this.useCls && cropData.width > 4 && cropData.height > 4) {
        try {
          if (await this._clsRotate(cropData)) cd = this._rotate180(cropData);
        } catch {
          /* cls opcional */
        }
      }
      const { text, score } = await this._recognize(cd);
      if (!text || score < this.textScore) continue;
      // fragmentos de handle/marcador ("-", ".", "•", "--") nao sao rotulos:
      // exige ao menos uma letra ou digito. (nao fundir na label p/ nao quebrar
      // o swatch, que busca a cor A ESQUERDA do texto.)
      if (!/[\p{L}\p{N}]/u.test(text)) continue;
      entries.push({
        label: text.trim(),
        color_rgb: rgb,
        color_name: nearestColor(rgb),
        text_bbox: [gb.x0, gb.y0, gb.x1, gb.y1],
        handle_x0: sw.hx0, // esquerda REAL do risquinho (p/ caixa justa)
        ocr_score: score,
      });
    }
    entries.sort((a, b) => a.text_bbox[1] - b.text_bbox[1]);
    return this.mergeSameRow ? this._mergeRowEntries(entries) : entries;
  }

  // Funde entries na MESMA linha (uma label multi-palavra que o det quebrou em
  // varias boxes -> "Curva"+"1"). Itens de legenda legitimos ficam em LINHAS
  // diferentes, entao so colapsa splits. Mantem a cor da entry MAIS A ESQUERDA
  // (adjacente ao risquinho) e junta os textos em ordem-x.
  _mergeRowEntries(entries) {
    if (entries.length < 2) return entries;
    const out = [];
    for (const e of entries) {
      const eh = e.text_bbox[3] - e.text_bbox[1];
      const prev = out[out.length - 1];
      if (prev) {
        const ph = prev.text_bbox[3] - prev.text_bbox[1];
        const ov = Math.min(prev.text_bbox[3], e.text_bbox[3]) - Math.max(prev.text_bbox[1], e.text_bbox[1]);
        if (ov > 0.5 * Math.min(ph, eh)) {
          // mesma linha -> funde no item da esquerda
          const left = e.text_bbox[0] < prev.text_bbox[0] ? e : prev;
          const parts = [prev, e].sort((a, b) => a.text_bbox[0] - b.text_bbox[0]);
          prev.label = parts
            .map((p) => p.label)
            .join(' ')
            .replace(/\s+/g, ' ')
            .trim();
          prev.color_rgb = left.color_rgb;
          prev.color_name = left.color_name;
          if (typeof e.handle_x0 === 'number') prev.handle_x0 = Math.min(prev.handle_x0 ?? e.handle_x0, e.handle_x0);
          prev.text_bbox = [
            Math.min(prev.text_bbox[0], e.text_bbox[0]),
            Math.min(prev.text_bbox[1], e.text_bbox[1]),
            Math.max(prev.text_bbox[2], e.text_bbox[2]),
            Math.max(prev.text_bbox[3], e.text_bbox[3]),
          ];
          prev.ocr_score = Math.min(prev.ocr_score, e.ocr_score);
          continue;
        }
      }
      out.push({ ...e });
    }
    return out;
  }

  _rotate180(cropData) {
    const { width: w, height: h, data } = cropData;
    const c = this.createCanvas(w, h);
    const ctx = c.getContext('2d');
    const out = ctx.createImageData(w, h);
    for (let i = 0; i < w * h; i++) {
      const j = w * h - 1 - i;
      out.data[i * 4] = data[j * 4];
      out.data[i * 4 + 1] = data[j * 4 + 1];
      out.data[i * 4 + 2] = data[j * 4 + 2];
      out.data[i * 4 + 3] = data[j * 4 + 3];
    }
    return out;
  }
}
