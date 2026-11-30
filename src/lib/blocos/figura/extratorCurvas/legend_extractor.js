/**
 * legend_extractor.js — wrapper de browser do LegendExtractor (core ONNX).
 *
 * Substitui a leitura de legenda por Tesseract (legado) pelo stack RapidOCR em
 * ONNX (~11MB, CPU/WASM): det + cls + rec latino. Associa rotulo<->cor via o
 * risquinho a esquerda do texto. Roda com o `ort` global (onnxruntime-web, ja
 * carregado por index.html) e canvas do DOM.
 *
 * Modelos + charset buscados do CDN externo (Hugging Face) com fallback p/ o
 * backend Railway (/api/assets/model/, guard de 2GB) — ver model-cdn.js. O
 * runtime (ort.min.js + wasm) vem do jsDelivr npm.
 *
 * Uso:
 *   import { extractLegend } from './legend_extractor.js';
 *   const entries = await extractLegend(imageData, [x0,y0,x1,y1]);  // region opcional
 *   // entries: [{label, color_rgb, color_name, text_bbox, ocr_score}, ...]
 */
import { LegendExtractor } from './legend_extractor_core.js';
import { ORT_CDN, fetchModelBuffer, fetchModelJson } from './model-cdn.js';

const MODELS = { det: 'det.onnx', cls: 'cls.onnx', rec: 'latin_rec.onnx', charset: 'latin_charset.json' };

let _instance = null;
let _initPromise = null;

// Espera o `ort` global (onnxruntime-web) que index.html carrega via <script>.
// Se por algum motivo nao estiver pronto, injeta o mesmo script sob demanda.
export function ensureOrt(timeoutMs = 15000) {
  const checkAndConfig = (ort) => {
    if (ort && ort.env && ort.env.wasm) {
      ort.env.wasm.wasmPaths = ORT_CDN;
      if (typeof window !== 'undefined' && !window.crossOriginIsolated) {
        ort.env.wasm.numThreads = 1;
      } else {
        // O pool de threads do WASM congela na 1ª InferenceSession.create da
        // página (a da legenda) — setar numThreads depois é no-op. Sem setar
        // aqui, vale o default do ort (min(4, cores/2)) e o min(8,...) do
        // LFPipeline.init nunca aplica. Medido 2026-07-19 (16 cores): pool 4→8
        // = lf.infer 1.75s→1.45s (−17%); 16 threads piora (oversubscription).
        ort.env.wasm.numThreads = Math.min(8, (typeof navigator !== 'undefined' && navigator.hardwareConcurrency) || 4);
      }
      ort.env.logLevel = 'warning';
    }
    return ort;
  };
  if (typeof window !== 'undefined' && window.ort) return Promise.resolve(checkAndConfig(window.ort));
  return new Promise((resolve, reject) => {
    const t0 = Date.now();
    const poll = () => {
      if (typeof window !== 'undefined' && window.ort) return resolve(checkAndConfig(window.ort));
      if (Date.now() - t0 > timeoutMs) return reject(new Error('onnxruntime-web (ort) indisponivel'));
      setTimeout(poll, 100);
    };
    // se nenhum <script> de ort existe, injeta (mesma origem do index.html)
    if (typeof document !== 'undefined' && !document.querySelector('script[src*="ort.min.js"]')) {
      const s = document.createElement('script');
      s.src = ORT_CDN + 'ort.min.js';
      s.crossOrigin = 'anonymous';
      s.onerror = () => reject(new Error('falha ao carregar ort.min.js'));
      document.head.appendChild(s);
    }
    poll();
  });
}

/** Inicializa (singleton) as 3 sessoes ONNX + charset. Lanca se banda/rede falhar. */
export function getLegendExtractor() {
  if (_instance) return Promise.resolve(_instance);
  if (_initPromise) return _initPromise;
  _initPromise = (async () => {
    const updateBusyStatus = (title, desc) => {
      if (typeof document !== 'undefined') {
        const lblTitle = document.getElementById('iceBusyTitle');
        const lblDesc = document.getElementById('iceBusyDesc');
        if (lblTitle) lblTitle.textContent = title;
        if (lblDesc) lblDesc.textContent = desc;
      }
    };

    updateBusyStatus('Carregando IA da legenda...', 'Buscando do cache local ou baixando da nuvem...');
    const ort = await ensureOrt();
    ort.env.wasm.wasmPaths = ORT_CDN;
    if (typeof window !== 'undefined' && !window.crossOriginIsolated) {
      ort.env.wasm.numThreads = 1;
    }
    ort.env.logLevel = 'warning';
    const opt = { executionProviders: ['wasm'], graphOptimizationLevel: 'basic' };

    // busca os bytes (HF -> Railway) e cria as sessões a partir do buffer
    const [detBuf, clsBuf, recBuf, charset] = await Promise.all([
      fetchModelBuffer(MODELS.det),
      fetchModelBuffer(MODELS.cls),
      fetchModelBuffer(MODELS.rec),
      fetchModelJson(MODELS.charset),
    ]);

    updateBusyStatus('Inicializando IA da legenda...', 'Compilando modelo de detecção de caixas...');
    const det = await ort.InferenceSession.create(detBuf, opt);

    updateBusyStatus('Inicializando IA da legenda...', 'Compilando modelo de classificação de orientação...');
    const cls = await ort.InferenceSession.create(clsBuf, opt);

    updateBusyStatus('Inicializando IA da legenda...', 'Compilando modelo de reconhecimento de caracteres...');
    const rec = await ort.InferenceSession.create(recBuf, opt);
    _instance = new LegendExtractor({
      ort,
      sessions: { det, cls, rec },
      charset,
      createCanvas: (w, h) => {
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        return c;
      },
    });
    return _instance;
  })().catch((err) => {
    _initPromise = null; // permite retry
    throw err;
  });
  return _initPromise;
}

/**
 * Extrai as entradas da legenda de um ImageData.
 * @param {ImageData} imageData
 * @param {?number[]} region  [x0,y0,x1,y1] (ex.: caixa do Pipeline.detectLegend)
 * @returns {Promise<Array<{label:string,color_rgb:number[],color_name:string,text_bbox:number[],ocr_score:number}>>}
 */
export async function extractLegend(imageData, region = null) {
  const ext = await getLegendExtractor();
  return ext.extract(imageData, region);
}

/**
 * Deriva a CAIXA da legenda a partir das entradas do OCR (localização robusta,
 * "opção 1"). Cada entrada já passou pelo teste de swatch (tem risquinho à
 * esquerda), então são entradas de legenda de verdade — não título/eixo/tick.
 *
 * As entradas de uma legenda são EMPILHADAS e ALINHADAS à esquerda (o texto
 * começa no mesmo x, logo após o handle). Agrupamos por esse x p/ descartar
 * algum texto-com-swatch espúrio fora da coluna, pegamos o maior grupo, e
 * estendemos à esquerda p/ englobar os handles (que ficam em [x0-swatchW, x0]).
 *
 * @param {Array<{text_bbox:number[]}>} entries  saída de extractLegend
 * @param {number} W  largura da imagem
 * @param {number} H  altura da imagem
 * @param {object} [opts] {swatchW=70, padX=6, padY=6, alignTolX=30}
 * @returns {?{left:number,top:number,right:number,bottom:number}}
 */
export function legendBoxFromEntries(entries, W, H, opts = {}) {
  if (!entries || entries.length < 2) return null;
  const swatchW = opts.swatchW ?? 70;
  const padX = opts.padX ?? 6,
    padY = opts.padY ?? 6;
  const tolX = opts.alignTolX ?? 30;

  // Maior coluna de entradas alinhadas pela esquerda do texto.
  let best = [];
  for (const anchor of entries) {
    const col = entries.filter((e) => Math.abs(e.text_bbox[0] - anchor.text_bbox[0]) <= tolX);
    if (col.length > best.length) best = col;
  }
  if (best.length < 2) best = entries; // sem coluna clara: usa todas

  // Esquerda da caixa = handle REAL mais à esquerda (medido pelo swatch), com
  // fallback p/ a extensão fixa (swatchW) se a entrada não trouxer handle_x0.
  // Isso encosta a caixa no risquinho em vez de deixar um padding largo fixo.
  let L = Infinity,
    T = Infinity,
    R = -Infinity,
    B = -Infinity;
  for (const e of best) {
    const [x0, y0, x1, y1] = e.text_bbox;
    const hL = typeof e.handle_x0 === 'number' ? e.handle_x0 : x0 - swatchW;
    if (hL < L) L = hL;
    if (y0 < T) T = y0;
    if (x1 > R) R = x1;
    if (y1 > B) B = y1;
  }
  return {
    left: Math.max(0, L - padX),
    top: Math.max(0, T - padY),
    right: Math.min(W, R + padX),
    bottom: Math.min(H, B + padY),
  };
}

export { LegendExtractor };
