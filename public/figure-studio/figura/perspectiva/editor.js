// Portado de nuwell-frontend/src/lib/image-perspective/imagePerspectiveRuntime.ts
// Usa o mesmo shell de diálogo especializado de remocao-fundo/adaptadores.js e perspectiveCore.js.
import {
  ensureContainer,
  EDITOR_COMMON_TEXTS,
  resolveEditorLanguage,
  loadImage,
  writeEditCommit,
  captureError,
  showEditorContainer,
  closeEditorContainer,
} from "../remocao-fundo/adaptadores.js";
import {
  correctedQuad,
  isQuadValid,
  orderCorners,
  outputSize,
  rotateQuad,
  warpImageData,
} from "../motores/perspectiveCore.js";

const CONTAINER_ID = "image-perspective-container";
const MAX_OUTPUT_SIDE = 1400;
const MAX_WORK_DIMENSION = 1600;
const DEFAULT_INSET = 0.045;
const HANDLE_MIN_RADIUS = 11;
const HANDLE_RADIUS_FRACTION = 42;
const HANDLE_HIT_RATIO = 1.6;
const POLYGON_LINE_WIDTH_DIVISOR = 520;
const HANDLE_ACTIVE_SCALE = 1.18;
const HANDLE_STROKE_WIDTH_RATIO = 1.4;
const HANDLE_NUMBER_FONT_RATIO = 1.1;
const EDGE_GUIDE_ALPHA = 0.5;
const FRAME_PADDING = 24;

const TEXTS = {
  pt: {
    ...EDITOR_COMMON_TEXTS.pt,
    title: "Corrigir perspectiva",
    hint: "Arraste os quatro pontos sobre os cantos da superfície. Duplo clique remove um ponto.",
    original: "Original",
    result: "Resultado corrigido",
    rotate: "Girar 90°",
    download: "Baixar PNG",
    loading: "Carregando…",
    empty: "Marque os quatro cantos do plano para ver o resultado.",
    invalid: "Os quatro cantos precisam formar um quadrilátero convexo — ajuste um canto.",
  },
  en: {
    ...EDITOR_COMMON_TEXTS.en,
    title: "Correct perspective",
    hint: "Drag the four points onto the surface corners. Double-click removes a point.",
    original: "Original",
    result: "Corrected result",
    rotate: "Rotate 90°",
    download: "Download PNG",
    loading: "Loading…",
    empty: "Mark the four corners of the plane to see the result.",
    invalid: "The four corners must form a convex quadrilateral — adjust a corner.",
  },
};

const ICONS = {
  reset: '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/>',
  undo: '<path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13"/>',
  cancel: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
  apply: '<polyline points="20 6 9 17 4 12"/>',
  arrow: '<line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/>',
  rotate: '<path d="M21 12a9 9 0 1 1-3-6.7"/><path d="M21 3v6h-6"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
  close: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
};

const icon = (paths) => `<svg viewBox="0 0 24 24" aria-hidden="true">${paths}</svg>`;
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

const state = {
  container: null,
  overlay: null,
  activeTarget: null,
  isOpen: false,
  lang: "pt",
  options: {},
  baseCanvas: null,
  baseCtx: null,
  basePixels: null,
  naturalWidth: 0,
  naturalHeight: 0,
  srcCanvas: null,
  srcCtx: null,
  outCanvas: null,
  outCtx: null,
  points: [],
  rotationQuarters: 0,
  activePoint: -1,
  ready: false,
  rafPending: false,
  lastWarpMs: 0,
  onApply: null,
  emptyEl: null,
  busyEl: null,
  busyLabel: null,
  srcInfo: null,
  outInfo: null,
  applyBtn: null,
  downloadBtn: null,
  srcFrame: null,
};

let sessionId = 0;

function t(key) {
  return TEXTS[state.lang]?.[key] ?? TEXTS.pt[key] ?? key;
}

function accentColor() {
  return window.NuwellStudioColors?.accent?.() || "#256779";
}

function buildOverlay() {
  const container = ensureContainer(CONTAINER_ID, "block-studio--perspective");
  state.container = container;
  container.innerHTML = `
    <div class="pcp-overlay open" data-pcp="overlay" role="region" aria-label="${t("title")}">
      <div class="pcp-shell">
        <header class="pcp-header">
          <h2 class="pcp-title">${t("title")}</h2>
          <p class="pcp-hint">${t("hint")}</p>
          <span class="pcp-spacer"></span>
          <button type="button" class="pcp-close" data-pcp="close" title="${t("cancel")}" aria-label="${t("cancel")}">
            ${icon(ICONS.close)}
          </button>
        </header>

        <div class="pcp-body">
          <section class="pcp-stage">
            <header class="pcp-stage-label"><span>${t("original")}</span><small data-pcp="srcInfo"></small></header>
            <div class="pcp-frame" data-pcp="srcFrame">
              <canvas class="pcp-canvas pcp-canvas--source" data-pcp="source" tabindex="0" aria-label="${t("original")}"></canvas>
              <div class="pcp-busy" data-pcp="busy">
                <div class="pcp-spinner"></div><span data-pcp="busyLabel"></span>
              </div>
            </div>
          </section>

          <div class="pcp-arrow" aria-hidden="true">${icon(ICONS.arrow)}</div>

          <section class="pcp-stage">
            <header class="pcp-stage-label"><span>${t("result")}</span><small data-pcp="outInfo"></small></header>
            <div class="pcp-frame pcp-frame--result" data-pcp="outFrame">
              <canvas class="pcp-canvas pcp-canvas--result" data-pcp="output" aria-label="${t("result")}"></canvas>
              <div class="pcp-empty" data-pcp="empty" hidden>${t("empty")}</div>
            </div>
          </section>
        </div>

        <div class="pcp-toolbar" data-pcp="toolbar">
          <button type="button" class="pcp-btn" data-pcp="reset">${icon(ICONS.reset)}<span>${t("reset")}</span></button>
          <button type="button" class="pcp-btn" data-pcp="rotate">${icon(ICONS.rotate)}<span>${t("rotate")}</span></button>
          ${
            state.options.originalSrc
              ? `<button type="button" class="pcp-btn" data-pcp="restore">${icon(ICONS.undo)}<span>${t("restoreOriginal")}</span></button>`
              : ""
          }
          <button type="button" class="pcp-btn" data-pcp="download" disabled>${icon(ICONS.download)}<span>${t("download")}</span></button>
          <span class="pcp-sep"></span>
          <button type="button" class="pcp-btn" data-pcp="cancel">${icon(ICONS.cancel)}<span>${t("cancel")}</span></button>
          <button type="button" class="pcp-btn ok primary" data-pcp="apply" disabled>
            ${icon(ICONS.apply)}<span>${t("apply")}</span>
          </button>
        </div>
      </div>
    </div>
  `;

  const q = (name) => container.querySelector(`[data-pcp="${name}"]`);
  state.overlay = q("overlay");
  state.srcCanvas = q("source");
  state.outCanvas = q("output");
  state.srcCtx = state.srcCanvas.getContext("2d");
  state.outCtx = state.outCanvas.getContext("2d", { willReadFrequently: true });
  state.emptyEl = q("empty");
  state.busyEl = q("busy");
  state.busyLabel = q("busyLabel");
  state.srcInfo = q("srcInfo");
  state.outInfo = q("outInfo");
  state.applyBtn = q("apply");
  state.downloadBtn = q("download");
  state.srcFrame = q("srcFrame");

  wireToolbar();
  wirePointer();
}

function workDimensions(img) {
  const scale = Math.min(1, MAX_WORK_DIMENSION / Math.max(img.naturalWidth || img.width, img.naturalHeight || img.height));
  return {
    width: Math.max(1, Math.round((img.naturalWidth || img.width) * scale)),
    height: Math.max(1, Math.round((img.naturalHeight || img.height) * scale)),
  };
}

async function prepare(target) {
  const src =
    state.options.originalSrc ||
    target.currentSrc ||
    target.src ||
    target.getAttribute("src") ||
    "";
  if (!src) throw new Error("sem src");

  const img = await loadImage(src);
  const { width, height } = workDimensions(img);

  if (!state.baseCanvas) state.baseCanvas = document.createElement("canvas");
  state.baseCanvas.width = width;
  state.baseCanvas.height = height;
  state.baseCtx = state.baseCanvas.getContext("2d", { willReadFrequently: true });
  state.baseCtx.drawImage(img, 0, 0, width, height);
  state.naturalWidth = width;
  state.naturalHeight = height;
  state.basePixels = state.baseCtx.getImageData(0, 0, width, height).data;

  state.srcCanvas.width = width;
  state.srcCanvas.height = height;
  state.srcInfo.textContent = `${width} × ${height} px`;
  state.ready = true;
}

function defaultPoints() {
  const pad = Math.min(state.naturalWidth, state.naturalHeight) * DEFAULT_INSET;
  return [
    { x: pad, y: pad },
    { x: state.naturalWidth - pad, y: pad },
    { x: state.naturalWidth - pad, y: state.naturalHeight - pad },
    { x: pad, y: state.naturalHeight - pad },
  ];
}

function resolveInitialPoints(options) {
  if (Array.isArray(options?.initialQuad) && options.initialQuad.length === 4) {
    return options.initialQuad.map((pt) => {
      const normalized = pt.x <= 1 && pt.y <= 1 && options.initialQuad.every((p) => p.x <= 1 && p.y <= 1);
      return clampPoint({
        x: normalized ? pt.x * (state.naturalWidth - 1) : pt.x,
        y: normalized ? pt.y * (state.naturalHeight - 1) : pt.y,
      });
    });
  }
  return defaultPoints();
}

function eventPoint(e) {
  const canvas = state.srcCanvas;
  const r = canvas.getBoundingClientRect();
  const sx = r.width ? canvas.width / r.width : 1;
  const sy = r.height ? canvas.height / r.height : 1;
  return { x: (e.clientX - r.left) * sx, y: (e.clientY - r.top) * sy };
}

function handleRadius() {
  return Math.max(
    HANDLE_MIN_RADIUS,
    Math.min(state.naturalWidth, state.naturalHeight) / HANDLE_RADIUS_FRACTION,
  );
}

function drawSource() {
  if (!state.srcCtx || !state.srcCanvas || !state.baseCanvas) return;
  const ctx = state.srcCtx;
  const canvas = state.srcCanvas;
  const W = canvas.width;
  const H = canvas.height;
  const accent = accentColor();
  ctx.clearRect(0, 0, W, H);
  ctx.drawImage(state.baseCanvas, 0, 0);

  if (state.points.length === 4) {
    const lw = Math.max(2, W / POLYGON_LINE_WIDTH_DIVISOR);
    ctx.save();
    ctx.lineWidth = lw;
    ctx.strokeStyle = accent;
    ctx.fillStyle = "rgba(37, 103, 121, 0.14)";
    ctx.beginPath();
    state.points.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.globalAlpha = EDGE_GUIDE_ALPHA;
    ctx.setLineDash([lw * 3, lw * 3]);
    ctx.beginPath();
    for (let i = 0; i < 4; i++) {
      const a = state.points[i];
      const b = state.points[(i + 1) % 4];
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
    }
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;

    const r = handleRadius();
    state.points.forEach((p, i) => {
      const isActive = i === state.activePoint;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r * (isActive ? HANDLE_ACTIVE_SCALE : 1), 0, Math.PI * 2);
      ctx.fillStyle = "#ffffff";
      ctx.fill();
      ctx.lineWidth = lw * HANDLE_STROKE_WIDTH_RATIO;
      ctx.strokeStyle = accent;
      ctx.stroke();

      ctx.fillStyle = "#162d3a";
      ctx.font = `700 ${Math.round(r * HANDLE_NUMBER_FONT_RATIO)}px sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(String(i + 1), p.x, p.y + 1);
    });
    ctx.restore();
  }

  fitCanvases();
}

function fitCanvases() {
  if (!state.overlay || !state.srcFrame) return;
  const frameW = state.srcFrame.clientWidth - FRAME_PADDING;
  const frameH = state.srcFrame.clientHeight - FRAME_PADDING;
  if (frameW <= 0 || frameH <= 0) return;

  const fit = (canvas) => {
    if (!canvas || !canvas.width || !canvas.height) return;
    const ratio = Math.min(frameW / canvas.width, frameH / canvas.height, 1);
    canvas.style.width = `${Math.max(1, Math.round(canvas.width * ratio))}px`;
    canvas.style.height = `${Math.max(1, Math.round(canvas.height * ratio))}px`;
  };
  fit(state.srcCanvas);
  fit(state.outCanvas);
}

function scheduleWarp() {
  if (state.rafPending) return;
  state.rafPending = true;
  requestAnimationFrame(() => {
    state.rafPending = false;
    try {
      doWarp();
    } catch (err) {
      captureError(err, { scope: "imagePerspective:warp" });
      if (state.applyBtn) state.applyBtn.disabled = true;
      if (state.downloadBtn) state.downloadBtn.disabled = true;
      setEmpty(true, t("invalid"));
    }
  });
}

function currentQuad() {
  return rotateQuad(orderCorners(state.points), state.rotationQuarters);
}

function hasOpaquePixel(data) {
  const stride = Math.max(4, 4 * Math.floor(data.length / 4 / 400));
  for (let i = 3; i < data.length; i += stride) if (data[i] > 0) return true;
  return false;
}

function doWarp() {
  if (!state.ready || !state.outCanvas) return;
  if (state.points.length !== 4) {
    state.outCanvas.width = 0;
    state.outCanvas.height = 0;
    state.applyBtn.disabled = true;
    state.downloadBtn.disabled = true;
    setEmpty(true, t("empty"));
    return;
  }

  const quad = currentQuad();
  const valid = isQuadValid(quad);
  state.srcFrame.classList.toggle("is-invalid", !valid);
  state.applyBtn.disabled = !valid;
  state.downloadBtn.disabled = !valid;

  if (!valid) {
    setEmpty(true, t("invalid"));
    return;
  }

  const size = outputSize(quad, MAX_OUTPUT_SIDE);
  const H = correctedQuad(quad, size);
  if (!H) {
    setEmpty(true, t("invalid"));
    state.applyBtn.disabled = true;
    state.downloadBtn.disabled = true;
    return;
  }

  const t0 = performance.now();
  state.outCanvas.width = size.width;
  state.outCanvas.height = size.height;
  const data = warpImageData(
    { data: state.basePixels, width: state.naturalWidth, height: state.naturalHeight },
    size,
    H,
  );
  if (!hasOpaquePixel(data)) throw new Error("warp-empty");
  state.outCtx.putImageData(
    new ImageData(new Uint8ClampedArray(data), size.width, size.height),
    0,
    0,
  );
  state.lastWarpMs = performance.now() - t0;

  setEmpty(false);
  state.outInfo.textContent = `${size.width} × ${size.height} px · ${state.lastWarpMs.toFixed(0)} ms`;
  fitCanvases();
}

function nearestIndex(p) {
  let best = 0;
  let bestD = Infinity;
  state.points.forEach((q, i) => {
    const d = dist(p, q);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  });
  return best;
}

function clampPoint(p) {
  return {
    x: clamp(p.x, 0, state.naturalWidth - 1),
    y: clamp(p.y, 0, state.naturalHeight - 1),
  };
}

function redraw() {
  drawSource();
  scheduleWarp();
}

function wirePointer() {
  const canvas = state.srcCanvas;
  let pointerId = null;

  canvas.addEventListener("pointerdown", (e) => {
    if (!state.ready) return;
    const p = eventPoint(e);
    const r = handleRadius();
    let idx = state.points.findIndex((q) => dist(p, q) < r * HANDLE_HIT_RATIO);

    if (idx < 0) {
      if (state.points.length < 4) {
        state.points.push(clampPoint(p));
        idx = state.points.length - 1;
      } else {
        idx = nearestIndex(p);
      }
    }
    state.activePoint = idx;
    pointerId = e.pointerId;
    canvas.setPointerCapture(e.pointerId);
    e.preventDefault();
    redraw();
  });

  canvas.addEventListener("pointermove", (e) => {
    if (state.activePoint < 0 || e.pointerId !== pointerId) return;
    state.points[state.activePoint] = clampPoint(eventPoint(e));
    redraw();
    e.preventDefault();
  });

  const end = () => {
    if (state.activePoint < 0) return;
    state.activePoint = -1;
    pointerId = null;
    redraw();
  };
  canvas.addEventListener("pointerup", end);
  canvas.addEventListener("pointercancel", end);

  canvas.addEventListener("dblclick", (e) => {
    const p = eventPoint(e);
    const idx = state.points.findIndex((q) => dist(p, q) < handleRadius() * HANDLE_HIT_RATIO);
    if (idx >= 0) {
      state.points.splice(idx, 1);
      redraw();
    }
  });
}

function setEmpty(visible, message) {
  if (!state.emptyEl) return;
  if (message) state.emptyEl.textContent = message;
  state.emptyEl.hidden = !visible;
}

function showBusy(label) {
  if (!state.busyEl) return;
  state.busyLabel.textContent = label;
  state.busyEl.classList.add("show");
}

function hideBusy() {
  state.busyEl?.classList.remove("show");
}

function wireToolbar() {
  const root = state.overlay;
  const click = (name, fn) =>
    root.querySelector(`[data-pcp="${name}"]`)?.addEventListener("click", fn);

  click("close", closePerspective);
  click("cancel", closePerspective);
  click("apply", applyAndClose);
  click("reset", () => {
    state.points = defaultPoints();
    state.rotationQuarters = 0;
    redraw();
  });
  click("rotate", () => {
    state.rotationQuarters = (state.rotationQuarters + 1) % 4;
    redraw();
  });
  click("restore", () => {
    state.options.onRestore?.();
    closePerspective();
  });
  click("download", () => {
    if (!state.outCanvas?.width || !state.outCanvas?.height) return;
    const link = document.createElement("a");
    link.href = state.outCanvas.toDataURL("image/png");
    link.download = "imagem-perspectiva.png";
    link.click();
  });
}

function applyAndClose() {
  if (state.applyBtn?.disabled) return;
  if (state.points.length !== 4 || !state.ready) return;
  const quad = currentQuad();
  if (!isQuadValid(quad)) return;
  if (!state.outCanvas?.width || !state.outCanvas.height) return;

  const dataUrl = state.outCanvas.toDataURL("image/png");
  const normalizedQuad = quad.map((p) => ({
    x: state.naturalWidth > 1 ? p.x / (state.naturalWidth - 1) : 0,
    y: state.naturalHeight > 1 ? p.y / (state.naturalHeight - 1) : 0,
  }));
  if (state.activeTarget) {
    writeEditCommit(state.activeTarget, { kind: "perspective" }, state.options.originalSrc || state.activeTarget.src);
  }
  state.onApply?.(
    dataUrl,
    quad.map((p) => ({ x: Math.round(p.x), y: Math.round(p.y) })),
    normalizedQuad,
  );
  closePerspective();
}

function closePerspective() {
  if (!state.isOpen) return;
  state.isOpen = false;
  sessionId++;
  state.activePoint = -1;
  state.rotationQuarters = 0;
  window.removeEventListener("resize", fitCanvases);
  closeEditorContainer(
    CONTAINER_ID,
    ".block-studio--figure[open] [data-figure-perspective-editor]",
  );
  state.onApply = null;
  state.ready = false;
}

export async function openTarget(target, onApply, options = {}) {
  const runId = ++sessionId;
  state.activeTarget = target;
  state.lang = resolveEditorLanguage(target);
  state.onApply = typeof onApply === "function" ? onApply : options?.onApply || null;
  state.options = options || {};
  state.isOpen = true;
  state.rotationQuarters = 0;

  buildOverlay();
  showEditorContainer(CONTAINER_ID, closePerspective, {
    titleKey: "figure.perspective",
    title: { pt: TEXTS.pt.title, en: TEXTS.en.title },
    focusSelector: '[data-pcp="close"]',
  });
  showBusy(t("loading"));

  try {
    await prepare(target);
    if (!state.isOpen || runId !== sessionId) return;
    hideBusy();
    state.points = resolveInitialPoints(options);
    window.removeEventListener("resize", fitCanvases);
    window.addEventListener("resize", fitCanvases);
    requestAnimationFrame(() => {
      if (!state.isOpen || runId !== sessionId) return;
      redraw();
      requestAnimationFrame(fitCanvases);
    });
  } catch (err) {
    captureError(err, { scope: "imagePerspective:open" });
    closePerspective();
  }
}

let runtimeSingleton = null;

export async function ensureImagePerspectiveRuntime() {
  if (runtimeSingleton) return runtimeSingleton;
  runtimeSingleton = {
    openTarget,
    close: closePerspective,
  };
  return runtimeSingleton;
}

export default { openTarget, close: closePerspective };
