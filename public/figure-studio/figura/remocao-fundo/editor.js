import {
  ensureContainer,
  moveContainerToRoot,
  EDITOR_COMMON_TEXTS,
  resolveEditorLanguage,
  loadImage,
  writeEditCommit,
  readEditOriginal,
  hasEditCommit,
  addBreadcrumb,
  captureError,
  traceFallback,
  showEditorContainer,
  closeEditorContainer,
} from "./adaptadores.js";
import { composeChromaMask } from "../motores/chromaStack.js";
const TEXTS = {
  pt: {
    ...EDITOR_COMMON_TEXTS.pt,
    title: "Remover fundo",
    ia: "Remover com IA",
    byColor: "Por cor",
    brush: "Pincel",
    wand: "Varinha",
    preview: "Visualizar",
    erase: "Apagar",
    restore: "Restaurar",
    color: "Cor",
    tolerance: "Toler\xE2ncia",
    size: "Tamanho",
    download: "Baixar PNG",
    close: "Fechar (Esc)",
    processing: "Processando \u2026",
    downloadingModel: "Baixando modelo de IA (s\xF3 na 1\xAA vez)\u2026",
    processingGpu: "Processando com IA (GPU)\u2026",
    processingCpu: "Processando com IA (CPU)\u2026",
    hintChroma: "Clique na imagem para acrescentar cores para remo\xE7\xE3o.",
    deleteColor: "Excluir cor",
    emptyList: "Nenhuma cor na lista \u2014 clique na imagem.",
    chipsHeader: "Cores",
    clearChips: "Limpar",
    chipsHint:
      "Clique num chip para editar toler\xE2ncia e alternar remover/restaurar.",
    resize: "Redimensionar (proporcional)",
    fit: "Ajustar",
    hintWandRemove:
      "Varinha: clique numa regi\xE3o para marcar p/ REMOVER toda a \xE1rea de cor parecida.",
    hintWandKeep:
      "Varinha: clique numa regi\xE3o para RESTAURAR toda a \xE1rea de cor parecida.",
    hintBrushRemove:
      "Pincel: arraste sobre a imagem para marcar p/ REMOVER (magenta).",
    hintBrushKeep:
      "Pincel: arraste sobre a imagem para RESTAURAR (tira o magenta).",
  },
  en: {
    ...EDITOR_COMMON_TEXTS.en,
    title: "Remove background",
    ia: "Remove with AI",
    byColor: "By color",
    brush: "Brush",
    wand: "Wand",
    preview: "Preview",
    erase: "Erase",
    restore: "Restore",
    color: "Color",
    tolerance: "Tolerance",
    size: "Size",
    download: "Download PNG",
    close: "Close (Esc)",
    processing: "Processing \u2026",
    downloadingModel: "Downloading AI model (first time only)\u2026",
    processingGpu: "Processing with AI (GPU)\u2026",
    processingCpu: "Processing with AI (CPU)\u2026",
    hintChroma: "Click the image to add colors for removal.",
    deleteColor: "Remove color",
    emptyList: "No colors yet \u2014 click the image.",
    chipsHeader: "Colors",
    clearChips: "Clear",
    chipsHint: "Click a chip to edit tolerance and toggle remove/restore.",
    resize: "Resize (proportional)",
    fit: "Fit",
    hintWandRemove:
      "Wand: click a region to mark the whole similar-color area for REMOVAL.",
    hintWandKeep:
      "Wand: click a region to RESTORE the whole similar-color area.",
    hintBrushRemove:
      "Brush: drag over the image to mark for REMOVAL (magenta).",
    hintBrushKeep:
      "Brush: drag over the image to RESTORE (removes the magenta).",
    aiError: "Background removal failed. Try again or use the manual tools.",
    loadError: "The image could not be opened for editing.",
    exportError: "The PNG could not be created. Please try again.",
  },
};
const CONTAINER_ID = "image-bg-remove-container";
const MAGENTA = "#e84393";
const DEFAULT_CHROMA_TOL = 55;
const DUPLICATE_COLOR_THRESHOLD = 8;
const CHROMA_LOW_MAX_DIM = 1024;
const supportsGPU = typeof navigator !== "undefined" && "gpu" in navigator;
const imglyPublicPath = import.meta.env?.VITE_IMGLY_CDN_URL;
const AI_CONFIG = {
  model: "isnet_fp16",
  device: supportsGPU ? "gpu" : "cpu",
  output: { format: "image/png" },
  ...(imglyPublicPath ? { publicPath: imglyPublicPath } : {}),
};
const state = {
  container: null,
  overlay: null,
  activeTarget: null,
  onApplyCallback: null,
  originalSrc: null,
  lang: "pt",
  isOpen: false,
  view: null,
  brushCursor: null,
  baseCanvas: null,
  baseCtx: null,
  baseData: null,
  maskCanvas: null,
  maskCtx: null,
  cutCanvas: null,
  cutCtx: null,
  ovCanvas: null,
  ovCtx: null,
  tool: "brush",
  previewResult: false,
  brush: { painting: false, mode: "remove", lastX: 0, lastY: 0 },
  chromaSnap: null,
  chromaEntries: [],
  initialChromaEntries: [],
  chromaEntriesSeeded: false,
  selectedId: null,
  chromaImage: null,
  chromaLow: null,
  chromaLowActive: false,
  renderPending: false,
};
for (const [locale, entries] of Object.entries(TEXTS)) {
  window.NuwellI18n?.register(
    locale,
    Object.fromEntries(
      Object.entries(entries).map(([key, value]) => [
        "backgroundRemoval." + key,
        value,
      ]),
    ),
  );
}
function t(key) {
  const fallback = TEXTS[state.lang][key] ?? key;
  return (
    window.NuwellI18n?.t("backgroundRemoval." + key, {}, fallback) || fallback
  );
}
function resolveLang(img) {
  return resolveEditorLanguage(img);
}
const colorDist = (r1, g1, b1, r2, g2, b2) =>
  Math.hypot(r1 - r2, g1 - g2, b1 - b2);
const hexToRgb = (h) => [
  parseInt(h.slice(1, 3), 16),
  parseInt(h.slice(3, 5), 16),
  parseInt(h.slice(5, 7), 16),
];
const rgbToHex = (r, g, b) =>
  "#" + [r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("");
const inBounds = (x, y, w, h) => x >= 0 && x < w && y >= 0 && y < h;
let chromaEntrySeq = 0;
const nextChromaId = () => `c${++chromaEntrySeq}`;
let modelPreloaded = false;
let aiBusy = false;
let sessionId = 0;
let applyPending = false;
let fullscreenHandler = null;
function icon(paths) {
  return `<svg viewBox="0 0 24 24" aria-hidden="true">${paths}</svg>`;
}
function buildOverlay() {
  const container = ensureContainer(CONTAINER_ID);
  container.innerHTML = `
    <div class="rbg-overlay" data-rbg="overlay">
      <div class="rbg-shell" data-rbg="shell">
        <div class="rbg-header">
          <div class="rbg-title">${t("title")}</div>
          <button class="rbg-close" data-rbg="fit" title="${t("fit")}" aria-label="${t("fit")}">
            ${icon('<path d="M8 3H5a2 2 0 0 0-2 2v3"/><path d="M21 8V5a2 2 0 0 0-2-2h-3"/><path d="M3 16v3a2 2 0 0 0 2 2h3"/><path d="M16 21h3a2 2 0 0 0 2-2v-3"/>')}
          </button>
          <button class="rbg-close" data-rbg="download" title="${t("download")}" aria-label="${t("download")}">
            ${icon('<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/>')}
          </button>
          <button class="rbg-close" data-rbg="close" title="${t("close")}" aria-label="${t("close")}">
            ${icon('<line x1="18" x2="6" y1="6" y2="18"/><line x1="6" x2="18" y1="6" y2="18"/>')}
          </button>
        </div>

        <div class="rbg-stage" data-rbg="stage">
          <canvas class="rbg-view" data-rbg="view"></canvas>
          <span class="rz-handle rz-nw" data-dir="nw" title="${t("resize")}"></span>
          <span class="rz-handle rz-ne" data-dir="ne" title="${t("resize")}"></span>
          <span class="rz-handle rz-se" data-dir="se" title="${t("resize")}"></span>
          <span class="rz-handle rz-sw" data-dir="sw" title="${t("resize")}"></span>
          <div class="rbg-error" data-rbg="error" role="alert" hidden></div>
          <div class="rbg-busy" data-rbg="busy">
            <div class="rbg-spinner"></div>
            <div data-rbg="busyLabel" role="status" aria-live="polite">${t("processing")}</div>
            <div class="rbg-progress" data-rbg="busyProgress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" aria-label="${t("downloadingModel")}" style="display:none"><div class="rbg-fill" data-rbg="busyFill"></div></div>
          </div>
        </div>

        <div class="rbg-panel" data-rbg="panel">
          <div class="rbg-chroma" data-panel="chroma">
            <div class="rbg-chroma-body" data-rbg="chromaBody"></div>
          </div>
          <div class="rbg-group" data-panel="manual">
            <button class="rbg-btn danger on" data-rbg="modeRemove">
              ${icon('<line x1="5" x2="19" y1="12" y2="12"/>')}${t("erase")}
            </button>
            <button class="rbg-btn success" data-rbg="modeKeep">
              ${icon('<line x1="12" x2="12" y1="5" y2="19"/><line x1="5" x2="19" y1="12" y2="12"/>')}${t("restore")}
            </button>
          </div>
          <div class="rbg-vsep" data-panel="manual"></div>
          <div class="rbg-field" data-panel="brush">
            <span>${t("size")}</span>
            <input type="range" data-rbg="brushSize" min="8" max="160" value="48" aria-label="${t("size")}">
            <span class="rbg-val" data-rbg="brushSizeVal">48</span>
          </div>
          <div class="rbg-field" data-panel="wand">
            <span>${t("tolerance")}</span>
            <input type="range" data-rbg="wandTol" min="0" max="150" value="40" aria-label="${t("tolerance")}">
            <span class="rbg-val" data-rbg="wandTolVal">40</span>
          </div>
          <p class="rbg-panel-hint" data-rbg="panelHint"></p>
        </div>

        <div class="rbg-toolbar">
          <button class="rbg-btn primary" data-rbg="btnIA">
            ${icon('<path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .962 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.582a.5.5 0 0 1 0 .962L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.962 0z"/>')}
            ${t("ia")}
          </button>
          <span class="rbg-sep"></span>
          <div class="rbg-group">
            <button class="rbg-btn seg" data-tool="chroma">
              ${icon('<path d="M19 11c0 3.5-3 6-7 6s-7-2.5-7-6c0-2 1.5-4 3.5-6.5C12 2 12 2 12 2s.5 0 3.5 2.5C17.5 7 19 9 19 11Z"/>')}
              ${t("byColor")}
            </button>
            <button class="rbg-btn seg" data-tool="brush">
              ${icon('<path d="m9.06 11.9 8.07-8.06a2.85 2.85 0 1 1 4.03 4.03l-8.06 8.08"/><path d="M7.07 14.94c-1.66 0-3 1.35-3 3.02 0 1.33-2.5 1.52-2 2.02 1.08 1.1 2.49 2.02 4 2.02 2.2 0 4-1.8 4-4.04a3.01 3.01 0 0 0-3-3.02z"/>')}
              ${t("brush")}
            </button>
            <button class="rbg-btn seg" data-tool="wand">
              ${icon('<path d="M15 4V2"/><path d="M15 16v-2"/><path d="M8 9h2"/><path d="M20 9h2"/><path d="M17.8 11.8 19 13"/><path d="M15 9h.01"/><path d="M17.8 6.2 19 5"/><path d="m3 21 9-9"/><path d="M12.2 6.2 11 5"/>')}
              ${t("wand")}
            </button>
          </div>
          <span class="rbg-sep"></span>
          <button class="rbg-btn seg" data-rbg="btnPreview">
            ${icon('<path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>')}
            ${t("preview")}
          </button>
          <button class="rbg-btn" data-rbg="btnReset">
            ${icon('<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/>')}
            ${t("reset")}
          </button>
          <span class="rbg-sep"></span>
          <button class="rbg-btn" data-rbg="btnCancel">
            ${icon('<line x1="18" x2="6" y1="6" y2="18"/><line x1="6" x2="18" y1="6" y2="18"/>')}
            ${t("cancel")}
          </button>
          <button class="rbg-btn ok" data-rbg="btnApply">
            ${icon('<polyline points="20 6 9 17 4 12"/>')}
            ${t("apply")}
          </button>
        </div>
      </div>
      <div class="rbg-brush-cursor" data-rbg="brushCursor"></div>
    </div>
  `;
  const overlay = container.querySelector('[data-rbg="overlay"]');
  state.container = container;
  state.overlay = overlay;
  state.view = q("view");
  state.brushCursor = q("brushCursor");
  wireEvents();
  renderChips();
}
function q(name) {
  return state.overlay.querySelector(`[data-rbg="${name}"]`);
}
function ensureBuffers(w, h) {
  if (!state.cutCanvas) {
    state.cutCanvas = document.createElement("canvas");
    state.cutCtx = state.cutCanvas.getContext("2d");
    state.ovCanvas = document.createElement("canvas");
    state.ovCtx = state.ovCanvas.getContext("2d");
  }
  if (state.cutCanvas.width !== w || state.cutCanvas.height !== h) {
    state.cutCanvas.width = w;
    state.cutCanvas.height = h;
    state.ovCanvas.width = w;
    state.ovCanvas.height = h;
  }
}
function composeCut() {
  const w = state.baseCanvas.width;
  const h = state.baseCanvas.height;
  ensureBuffers(w, h);
  const ctx = state.cutCtx;
  ctx.globalCompositeOperation = "source-over";
  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(state.baseCanvas, 0, 0);
  ctx.globalCompositeOperation = "destination-in";
  ctx.drawImage(state.maskCanvas, 0, 0);
  ctx.globalCompositeOperation = "source-over";
  return state.cutCanvas;
}
function resetMask() {
  const ctx = state.maskCtx;
  const c = state.maskCanvas;
  ctx.globalCompositeOperation = "source-over";
  ctx.clearRect(0, 0, c.width, c.height);
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, c.width, c.height);
}
function render() {
  if (!state.baseCanvas || !state.view) return;
  const w = state.view.width;
  const h = state.view.height;
  const vc = state.view.getContext("2d");
  vc.clearRect(0, 0, w, h);
  if (state.previewResult) {
    vc.drawImage(composeCut(), 0, 0);
    return;
  }
  vc.drawImage(state.baseCanvas, 0, 0);
  ensureBuffers(w, h);
  const ov = state.ovCtx;
  ov.globalCompositeOperation = "source-over";
  ov.clearRect(0, 0, w, h);
  ov.fillStyle = MAGENTA;
  ov.fillRect(0, 0, w, h);
  ov.globalCompositeOperation = "destination-out";
  ov.drawImage(state.maskCanvas, 0, 0);
  ov.globalCompositeOperation = "source-over";
  vc.save();
  vc.globalAlpha = 0.5;
  vc.drawImage(state.ovCanvas, 0, 0);
  vc.restore();
}
function requestRender() {
  if (state.renderPending) return;
  state.renderPending = true;
  requestAnimationFrame(() => {
    state.renderPending = false;
    if (state.tool === "chroma") recomputeChroma();
    render();
  });
}
function showBusy(label, withProgress = false) {
  q("busyLabel").textContent = label;
  q("busyProgress").style.display = withProgress ? "block" : "none";
  q("busyFill").style.width = "0%";
  q("busyProgress").setAttribute("aria-valuenow", "0");
  q("busy").classList.add("show");
}
function setBusyPct(c, total) {
  q("busyProgress").setAttribute(
    "aria-valuenow",
    String(total > 0 ? Math.round((c / total) * 100) : 0),
  );
  q("busyFill").style.width =
    (total > 0 ? Math.round((c / total) * 100) : 0) + "%";
}
function hideBusy() {
  q("busy").classList.remove("show");
}
function loadIntoEditor(baseImg, maskImg) {
  const w = baseImg.naturalWidth;
  const h = baseImg.naturalHeight;
  state.baseCanvas = document.createElement("canvas");
  state.baseCanvas.width = w;
  state.baseCanvas.height = h;
  state.baseCtx = state.baseCanvas.getContext("2d", {
    willReadFrequently: true,
  });
  state.baseCtx.drawImage(baseImg, 0, 0);
  try {
    state.baseData = state.baseCtx.getImageData(0, 0, w, h).data;
  } catch {
    state.baseData = null;
  }
  state.maskCanvas = document.createElement("canvas");
  state.maskCanvas.width = w;
  state.maskCanvas.height = h;
  state.maskCtx = state.maskCanvas.getContext("2d", {
    willReadFrequently: true,
  });
  if (maskImg) {
    state.maskCtx.clearRect(0, 0, w, h);
    state.maskCtx.drawImage(maskImg, 0, 0, w, h);
  } else {
    resetMask();
  }
  state.view.width = w;
  state.view.height = h;
  ensureBuffers(w, h);
  state.previewResult = false;
  state.chromaImage = null;
  state.chromaLow = null;
  state.chromaLowActive = false;
  if (state.initialTool === "chroma" && state.baseData) {
    enterChromaTool();
  } else {
    setTool(state.initialTool === "wand" ? "wand" : "brush");
  }
  const runId = sessionId;
  requestAnimationFrame(() => {
    if (state.isOpen && runId === sessionId) defaultStageSize();
  });
}
const RESIZE_MIN_W = 200;
const RESIZE_MIN_H = 140;
const STAGE_BORDER = 2;
const HANDLE_ROOM = 10;
let rzStart = null;
function imgAspect() {
  const view = state.view;
  return (view.width || 1) / (view.height || 1);
}
function maxStageW() {
  return q("shell").clientWidth - HANDLE_ROOM;
}
function maxStageH() {
  const shell = q("shell");
  const header = shell.querySelector(".rbg-header").offsetHeight;
  const panel = q("panel").offsetHeight;
  const toolbar = shell.querySelector(".rbg-toolbar").offsetHeight;
  return Math.max(
    RESIZE_MIN_H,
    shell.clientHeight - header - panel - toolbar - 56,
  );
}
function widthRange() {
  const a = imgAspect();
  const hi = Math.max(
    1,
    Math.min(maxStageW() - STAGE_BORDER, (maxStageH() - STAGE_BORDER) * a),
  );
  const lo = Math.min(hi, Math.max(RESIZE_MIN_W, RESIZE_MIN_H * a));
  return { lo, hi };
}
function setImageWidth(w) {
  const { lo, hi } = widthRange();
  const cw = Math.max(1, Math.round(Math.min(hi, Math.max(lo, w))));
  const ch = Math.max(1, Math.round(cw / imgAspect()));
  const view = state.view;
  const stage = q("stage");
  view.style.width = cw + "px";
  view.style.height = ch + "px";
  stage.style.width = cw + STAGE_BORDER + "px";
  stage.style.height = ch + STAGE_BORDER + "px";
}
function defaultStageSize() {
  setImageWidth(widthRange().hi);
}
let layoutFrame = 0;
function scheduleStageLayout(fit = false) {
  if (!state.isOpen || !state.baseCanvas || !state.view) return;
  cancelAnimationFrame(layoutFrame);
  const runId = sessionId;
  layoutFrame = requestAnimationFrame(() => {
    if (!state.isOpen || runId !== sessionId || !state.view) return;
    if (fit) defaultStageSize();
    else
      setImageWidth(
        Number.parseFloat(state.view.style.width) || state.view.clientWidth,
      );
  });
}
function onViewportResize() {
  scheduleStageLayout(true);
}
function setTool(tool) {
  if (state.tool === "chroma" && tool !== "chroma") flushChromaSettle();
  state.tool = tool;
  const panel = q("panel");
  panel.classList.add("show");
  panel.querySelectorAll("[data-panel]").forEach((el) => {
    const k = el.dataset.panel;
    el.style.display =
      tool === "chroma"
        ? k === "chroma"
          ? ""
          : "none"
        : k === "manual" ||
            (k === "brush" && tool === "brush") ||
            (k === "wand" && tool === "wand")
          ? ""
          : "none";
  });
  state.overlay.querySelectorAll(".rbg-btn.seg[data-tool]").forEach((b) => {
    const active = b.dataset.tool === tool;
    b.classList.toggle("on", active);
    b.setAttribute("aria-pressed", String(active));
  });
  if (tool !== "brush") state.brushCursor.style.display = "none";
  state.brush.painting = false;
  syncBrushUI();
  const hint = tool === "chroma" ? "" : toolHint(tool);
  const panelHint = q("panelHint");
  panelHint.textContent = hint;
  panelHint.style.display = hint ? "" : "none";
  render();
  scheduleStageLayout();
}
function enterChromaTool() {
  setTool("chroma");
  state.chromaSnap = state.maskCtx.getImageData(
    0,
    0,
    state.maskCanvas.width,
    state.maskCanvas.height,
  );
  if (!state.chromaEntriesSeeded) {
    state.chromaEntries = state.initialChromaEntries.map((e) => ({
      ...e,
      id: nextChromaId(),
    }));
    state.chromaEntriesSeeded = true;
  }
  state.selectedId = null;
  renderChips();
  applyChroma();
}
function toolHint(tool) {
  const removing = state.brush.mode === "remove";
  if (tool === "wand")
    return removing ? t("hintWandRemove") : t("hintWandKeep");
  return removing ? t("hintBrushRemove") : t("hintBrushKeep");
}
function syncBrushUI() {
  const removing = state.brush.mode === "remove";
  q("modeRemove").classList.toggle("on", removing);
  q("modeRemove").setAttribute("aria-pressed", String(removing));
  q("modeKeep").classList.toggle("on", !removing);
  q("modeKeep").setAttribute("aria-pressed", String(!removing));
  const panelHint = q("panelHint");
  panelHint.textContent = toolHint(state.tool);
  panelHint.style.display = "";
}
function chromaChip(entry) {
  const hex = rgbToHex(entry.rgb[0], entry.rgb[1], entry.rgb[2]);
  const selected = entry.id === state.selectedId ? " sel" : "";
  return `
    <button class="rbg-chip ${entry.mode}${selected}" data-act="select" data-entry-id="${entry.id}" title="${t("chipsHint")}" aria-pressed="${entry.id === state.selectedId}">
      <span class="rbg-chip-dot" style="background:${hex}"></span>
      <span class="rbg-chip-hex">${hex}</span>
      <span class="rbg-chip-badge">${entry.mode === "remove" ? t("erase") : t("restore")}</span>
    </button>`;
}
function chipEditor(entry) {
  const hex = rgbToHex(entry.rgb[0], entry.rgb[1], entry.rgb[2]);
  const removing = entry.mode === "remove";
  const modeBtn = removing
    ? `<button class="rbg-btn success on" data-act="toggle">${t("restore")}</button>`
    : `<button class="rbg-btn danger on" data-act="toggle">${t("erase")}</button>`;
  return `
    <div class="rbg-chip-editor" data-entry-id="${entry.id}">
      <span class="rbg-chip-dot" style="background:${hex}"></span>
      <input type="color" value="${hex}" data-act="color" title="${t("color")}">
      <label class="rbg-tolerance"><span>${t("tolerance")}</span><input type="range" min="0" max="150" value="${entry.tolerance}" data-act="tol"></label>
      <span class="rbg-val">${entry.tolerance}</span>
      ${modeBtn}
      <button class="rbg-btn" data-act="delete" title="${t("deleteColor")}">
        ${icon('<line x1="18" x2="6" y1="6" y2="18"/><line x1="6" x2="18" y1="6" y2="18"/>')}
      </button>
    </div>`;
}
function renderChips() {
  const body = q("chromaBody");
  const sel = state.chromaEntries.find((e) => e.id === state.selectedId);
  const hasEntries = state.chromaEntries.length > 0;
  const chips =
    state.chromaEntries.map(chromaChip).join("") ||
    `<div class="rbg-chroma-empty">${t("emptyList")}</div>`;
  body.innerHTML = `
    ${
      hasEntries
        ? `<div class="rbg-chroma-head">
      <span>${t("chipsHeader")}</span>
      <button class="rbg-link" data-act="clear">${t("clearChips")}</button>
    </div>`
        : ""
    }
    <div class="rbg-chips">${chips}</div>
    ${sel ? chipEditor(sel) : ""}`;
  scheduleStageLayout();
}
function highlightEntry(id) {
  const row = state.overlay.querySelector(`[data-entry-id="${id}"]`);
  if (!row) return;
  row.classList.remove("flash");
  void row.offsetWidth;
  row.classList.add("flash");
}
function addChromaSample(rgb) {
  const existing = state.chromaEntries.find(
    (e) =>
      colorDist(e.rgb[0], e.rgb[1], e.rgb[2], rgb[0], rgb[1], rgb[2]) <=
      DUPLICATE_COLOR_THRESHOLD,
  );
  if (existing) {
    state.selectedId = existing.id;
    highlightEntry(existing.id);
    return;
  }
  const entry = {
    id: nextChromaId(),
    rgb,
    tolerance: DEFAULT_CHROMA_TOL,
    mode: "remove",
  };
  state.chromaEntries.push(entry);
  state.selectedId = entry.id;
  renderChips();
  applyChromaFast();
}
function recomputeChroma() {
  if (
    !state.chromaSnap ||
    !state.baseData ||
    !state.maskCtx ||
    !state.maskCanvas
  )
    return;
  if (state.chromaLowActive && state.chromaLow) {
    recomputeChromaLow();
    return;
  }
  if (
    !state.chromaImage ||
    state.chromaImage.width !== state.maskCanvas.width ||
    state.chromaImage.height !== state.maskCanvas.height
  ) {
    state.chromaImage = new ImageData(
      state.maskCanvas.width,
      state.maskCanvas.height,
    );
  }
  composeChromaMask(
    state.baseData,
    state.chromaSnap.data,
    state.chromaEntries,
    state.chromaImage.data,
  );
  state.maskCtx.putImageData(state.chromaImage, 0, 0);
}
function downsampleSnap(snap, lw, lh) {
  const sw = snap.width;
  const sh = snap.height;
  const src = snap.data;
  const out = new Uint8ClampedArray(lw * lh * 4);
  for (let y = 0; y < lh; y++) {
    const sy = Math.min(sh - 1, Math.floor((y * sh) / lh));
    const srow = sy * sw;
    const drow = y * lw;
    for (let x = 0; x < lw; x++) {
      const sx = Math.min(sw - 1, Math.floor((x * sw) / lw));
      const si = (srow + sx) * 4;
      const di = (drow + x) * 4;
      out[di] = src[si];
      out[di + 1] = src[si + 1];
      out[di + 2] = src[si + 2];
      out[di + 3] = src[si + 3];
    }
  }
  return out;
}
function enterChromaLow() {
  clearChromaSettleTimer();
  if (state.chromaLowActive) return;
  if (!state.baseCanvas || !state.maskCanvas || !state.chromaSnap) return;
  const w = state.baseCanvas.width;
  const h = state.baseCanvas.height;
  if (Math.max(w, h) <= CHROMA_LOW_MAX_DIM) return;
  const scale = CHROMA_LOW_MAX_DIM / Math.max(w, h);
  const lw = Math.max(1, Math.round(w * scale));
  const lh = Math.max(1, Math.round(h * scale));
  const canvas = document.createElement("canvas");
  canvas.width = lw;
  canvas.height = lh;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "medium";
  ctx.drawImage(state.baseCanvas, 0, 0, lw, lh);
  const base = ctx.getImageData(0, 0, lw, lh).data;
  const snap = downsampleSnap(state.chromaSnap, lw, lh);
  state.chromaLow = {
    canvas,
    ctx,
    w: lw,
    h: lh,
    base,
    snap,
    imageData: new ImageData(lw, lh),
  };
  state.chromaLowActive = true;
}
function recomputeChromaLow() {
  const lo = state.chromaLow;
  if (!lo || !state.maskCtx || !state.maskCanvas) return;
  composeChromaMask(lo.base, lo.snap, state.chromaEntries, lo.imageData.data);
  lo.ctx.putImageData(lo.imageData, 0, 0);
  const mc = state.maskCtx;
  mc.save();
  mc.globalCompositeOperation = "copy";
  mc.imageSmoothingEnabled = true;
  mc.imageSmoothingQuality = "medium";
  mc.drawImage(
    lo.canvas,
    0,
    0,
    state.maskCanvas.width,
    state.maskCanvas.height,
  );
  mc.restore();
}
function exitChromaLow() {
  state.chromaLowActive = false;
}
function applyChroma() {
  if (state.tool !== "chroma") return;
  requestRender();
}
const CHROMA_SETTLE_MS = 220;
let chromaSettleTimer = null;
function clearChromaSettleTimer() {
  if (chromaSettleTimer != null) {
    clearTimeout(chromaSettleTimer);
    chromaSettleTimer = null;
  }
}
function applyChromaFast() {
  enterChromaLow();
  applyChroma();
  clearChromaSettleTimer();
  chromaSettleTimer = setTimeout(() => {
    chromaSettleTimer = null;
    exitChromaLow();
    applyChroma();
  }, CHROMA_SETTLE_MS);
}
function flushChromaSettle() {
  clearChromaSettleTimer();
  if (state.chromaLowActive) {
    exitChromaLow();
    recomputeChroma();
  }
}
function ptToImage(e) {
  const view = state.view;
  const rect = view.getBoundingClientRect();
  const scale = view.width / rect.width;
  return {
    x: (e.clientX - rect.left) * scale,
    y: (e.clientY - rect.top) * scale,
    scale,
  };
}
const brushR = () => Number(q("brushSize").value) / 2;
function stamp(x, y, r) {
  const ctx = state.maskCtx;
  ctx.save();
  if (state.brush.mode === "remove")
    ctx.globalCompositeOperation = "destination-out";
  else {
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = "#fff";
  }
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}
function stroke(x0, y0, x1, y1, r) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const steps = Math.max(1, Math.floor(Math.hypot(dx, dy) / (r / 2)));
  for (let i = 0; i <= steps; i++) {
    const p = i / steps;
    stamp(x0 + dx * p, y0 + dy * p, r);
  }
}
function magicWand(sx0, sy0) {
  if (!state.baseData) return;
  const w = state.baseCanvas.width;
  const h = state.baseCanvas.height;
  const maskImg = state.maskCtx.getImageData(0, 0, w, h);
  const mask = maskImg.data;
  const base = state.baseData;
  const si = (sy0 * w + sx0) * 4;
  const sr = base[si];
  const sg = base[si + 1];
  const sb = base[si + 2];
  const tol = Number(q("wandTol").value);
  const setAlpha = state.brush.mode === "remove" ? 0 : 255;
  const visited = new Uint8Array(w * h);
  const stack = [sx0, sy0];
  while (stack.length) {
    const y = stack.pop();
    const x = stack.pop();
    if (!inBounds(x, y, w, h)) continue;
    const idx = y * w + x;
    if (visited[idx]) continue;
    visited[idx] = 1;
    const pi = idx * 4;
    if (colorDist(base[pi], base[pi + 1], base[pi + 2], sr, sg, sb) > tol)
      continue;
    mask[pi + 3] = setAlpha;
    stack.push(x - 1, y, x + 1, y, x, y - 1, x, y + 1);
  }
  state.maskCtx.putImageData(maskImg, 0, 0);
  render();
}
function cursorMove(e) {
  const cursor = state.brushCursor;
  const size = Number(q("brushSize").value);
  cursor.style.width = size + "px";
  cursor.style.height = size + "px";
  cursor.style.left = e.clientX + "px";
  cursor.style.top = e.clientY + "px";
  cursor.style.borderColor =
    state.brush.mode === "remove" ? MAGENTA : "#34d399";
}
function togglePreview(force) {
  state.previewResult =
    typeof force === "boolean" ? force : !state.previewResult;
  if (state.previewResult && state.tool === "chroma") flushChromaSettle();
  q("btnPreview").classList.toggle("on", state.previewResult);
  q("btnPreview").setAttribute("aria-pressed", String(state.previewResult));
  if (state.previewResult) state.brushCursor.style.display = "none";
  render();
}
async function runAI() {
  if (!state.activeTarget || aiBusy) return;
  aiBusy = true;
  const runId = sessionId;
  const button = q("btnIA");
  const error = q("error");
  button.disabled = true;
  error.hidden = true;
  togglePreview(false);
  try {
    const mod = await import("./ia.js");
    if (!state.isOpen || runId !== sessionId) return;
    if (!modelPreloaded) {
      showBusy(t("downloadingModel"), true);
      try {
        await mod.preload({
          ...AI_CONFIG,
          progress: (_k, c, total) => {
            if (state.isOpen && runId === sessionId) setBusyPct(c, total);
          },
        });
        modelPreloaded = true;
      } catch (preloadError) {
        addBreadcrumb({
          category: "imageBgRemove",
          message: "AI preload failed; continuing with on-demand loading",
          level: "warning",
        });
      }
    }
    if (!state.isOpen || runId !== sessionId) return;
    showBusy(supportsGPU ? t("processingGpu") : t("processingCpu"));
    const src = state.originalSrc || state.activeTarget.src;
    try {
      const blob = await mod.removeBackground(src, AI_CONFIG);
      if (!state.isOpen || runId !== sessionId) return;
      const bmp = await createImageBitmap(blob);
      const ctx = state.maskCtx;
      ctx.globalCompositeOperation = "source-over";
      ctx.clearRect(0, 0, state.maskCanvas.width, state.maskCanvas.height);
      ctx.drawImage(bmp, 0, 0, state.maskCanvas.width, state.maskCanvas.height);
      bmp.close?.();
      setTool("brush");
    } catch (err) {
      if (AI_CONFIG.device !== "gpu" || !state.isOpen || runId !== sessionId)
        throw err;
      traceFallback("imageBgRemove:gpuInference", err);
      showBusy(t("processingCpu"));
      const fallbackConfig = { ...AI_CONFIG, device: "cpu" };
      const blob = await mod.removeBackground(src, fallbackConfig);
      if (!state.isOpen || runId !== sessionId) return;
      const bmp = await createImageBitmap(blob);
      const ctx = state.maskCtx;
      ctx.globalCompositeOperation = "source-over";
      ctx.clearRect(0, 0, state.maskCanvas.width, state.maskCanvas.height);
      ctx.drawImage(bmp, 0, 0, state.maskCanvas.width, state.maskCanvas.height);
      bmp.close?.();
      setTool("brush");
    }
  } catch (err) {
    if (state.isOpen && runId === sessionId) {
      captureError(err, { scope: "imageBgRemove:ai" });
      hideBusy();
      error.textContent = t("aiError");
      error.hidden = false;
    }
  } finally {
    if (runId === sessionId) aiBusy = false;
    if (state.isOpen && runId === sessionId) {
      hideBusy();
      button.disabled = false;
    }
  }
}
function wireEvents() {
  const overlay = state.overlay;
  const view = state.view;
  overlay.addEventListener("pointerdown", (e) => {
    if (e.target === overlay) closeEditor();
  });
  q("download").addEventListener("click", () => {
    if (!state.baseCanvas) return;
    if (state.tool === "chroma") flushChromaSettle();
    composeCut().toBlob((blob) => {
      if (!blob) return;
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "imagem-sem-fundo.png";
      a.click();
      URL.revokeObjectURL(a.href);
    }, "image/png");
  });
  q("close").addEventListener("click", closeEditor);
  q("btnCancel").addEventListener("click", closeEditor);
  q("btnIA").addEventListener("click", runAI);
  overlay.querySelectorAll(".rbg-btn.seg[data-tool]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (!state.baseCanvas) return;
      if (state.previewResult) togglePreview(false);
      const tool = btn.dataset.tool;
      if (tool === "chroma") {
        if (!state.baseData) return;
        enterChromaTool();
      } else {
        setTool(tool);
      }
    });
  });
  q("modeRemove").addEventListener("click", () => {
    state.brush.mode = "remove";
    syncBrushUI();
  });
  q("modeKeep").addEventListener("click", () => {
    state.brush.mode = "keep";
    syncBrushUI();
  });
  q("chromaBody").addEventListener("input", (e) => {
    const target = e.target;
    const row = target.closest("[data-entry-id]");
    if (!row) return;
    const entry = state.chromaEntries.find((x) => x.id === row.dataset.entryId);
    if (!entry) return;
    if (target.dataset.act === "color") {
      entry.rgb = hexToRgb(target.value);
    } else if (target.dataset.act === "tol") {
      entry.tolerance = Number(target.value);
      const val = row.querySelector(".rbg-val");
      if (val) val.textContent = String(entry.tolerance);
    } else {
      return;
    }
    enterChromaLow();
    applyChroma();
  });
  q("chromaBody").addEventListener("change", (e) => {
    const target = e.target;
    if (target.dataset.act !== "color" && target.dataset.act !== "tol") return;
    exitChromaLow();
    applyChroma();
  });
  q("chromaBody").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-act]");
    if (!btn) return;
    if (btn.dataset.act === "clear") {
      state.chromaEntries = [];
      state.selectedId = null;
      renderChips();
      applyChromaFast();
      return;
    }
    const row = btn.closest("[data-entry-id]");
    if (!row) return;
    const entry = state.chromaEntries.find((x) => x.id === row.dataset.entryId);
    if (!entry) return;
    if (btn.dataset.act === "select") {
      state.selectedId = entry.id;
      renderChips();
    } else if (btn.dataset.act === "toggle") {
      entry.mode = entry.mode === "remove" ? "keep" : "remove";
      renderChips();
      applyChromaFast();
    } else if (btn.dataset.act === "delete") {
      state.chromaEntries = state.chromaEntries.filter(
        (x) => x.id !== entry.id,
      );
      if (state.selectedId === entry.id) state.selectedId = null;
      renderChips();
      applyChromaFast();
    }
  });
  q("brushSize").addEventListener("input", (e) => {
    q("brushSizeVal").textContent = e.target.value;
  });
  q("wandTol").addEventListener("input", (e) => {
    q("wandTolVal").textContent = e.target.value;
  });
  q("btnPreview").addEventListener("click", () => {
    if (state.baseCanvas) togglePreview();
  });
  q("btnReset").addEventListener("click", () => {
    if (!state.baseCanvas) return;
    if (state.previewResult) togglePreview(false);
    resetMask();
    if (state.tool === "chroma") {
      state.chromaSnap = state.maskCtx.getImageData(
        0,
        0,
        state.maskCanvas.width,
        state.maskCanvas.height,
      );
      state.chromaEntries = [];
      state.selectedId = null;
      renderChips();
    }
    render();
  });
  q("btnApply").addEventListener("click", () => {
    if (!state.baseCanvas || !state.activeTarget || applyPending) return;
    if (state.tool === "chroma") flushChromaSettle();
    applyPending = true;
    const runId = sessionId;
    const target = state.activeTarget;
    const originalSrc = state.originalSrc ?? target.src;
    const onApply = state.onApplyCallback;
    const button = q("btnApply");
    const error = q("error");
    const chromaEntries = state.chromaEntries.map((e) => ({ ...e }));
    button.disabled = true;
    error.hidden = true;
    composeCut().toBlob((blob) => {
      if (!state.isOpen || runId !== sessionId) return;
      if (!blob) {
        applyPending = false;
        button.disabled = false;
        error.textContent = t("exportError");
        error.hidden = false;
        return;
      }
      const url = URL.createObjectURL(blob);
      writeEditCommit(target, { kind: "bg" }, originalSrc);
      target.src = url;
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === "string")
          onApply?.(reader.result, chromaEntries);
      };
      reader.onerror = () => {
        captureError(reader.error, { scope: "imageBgRemove:export" });
      };
      reader.readAsDataURL(blob);
      closeEditor();
    }, "image/png");
  });
  view.addEventListener("pointerdown", (e) => {
    if (state.previewResult) return;
    if (state.tool === "chroma" && state.baseData) {
      const p2 = ptToImage(e);
      const x = Math.round(p2.x);
      const y = Math.round(p2.y);
      if (!inBounds(x, y, view.width, view.height)) return;
      const idx = (y * view.width + x) * 4;
      addChromaSample([
        state.baseData[idx],
        state.baseData[idx + 1],
        state.baseData[idx + 2],
      ]);
      return;
    }
    if (state.tool !== "brush" && state.tool !== "wand") return;
    e.preventDefault();
    const p = ptToImage(e);
    if (state.tool === "wand") {
      const x = Math.round(p.x);
      const y = Math.round(p.y);
      if (inBounds(x, y, view.width, view.height)) magicWand(x, y);
      return;
    }
    view.setPointerCapture(e.pointerId);
    state.brush.painting = true;
    const r = brushR() * p.scale;
    stroke(p.x, p.y, p.x, p.y, r);
    state.brush.lastX = p.x;
    state.brush.lastY = p.y;
    requestRender();
  });
  view.addEventListener("pointermove", (e) => {
    if (state.previewResult || state.tool !== "brush") return;
    cursorMove(e);
    if (!state.brush.painting) return;
    const p = ptToImage(e);
    stroke(state.brush.lastX, state.brush.lastY, p.x, p.y, brushR() * p.scale);
    state.brush.lastX = p.x;
    state.brush.lastY = p.y;
    requestRender();
  });
  const endPaint = () => {
    state.brush.painting = false;
  };
  view.addEventListener("pointerup", endPaint);
  view.addEventListener("pointercancel", endPaint);
  view.addEventListener("pointerenter", (e) => {
    if (!state.previewResult && state.tool === "brush") {
      state.brushCursor.style.display = "block";
      cursorMove(e);
    }
  });
  view.addEventListener("pointerleave", () => {
    state.brushCursor.style.display = "none";
  });
  q("fit").addEventListener("click", () => defaultStageSize());
  q("stage")
    .querySelectorAll(".rz-handle")
    .forEach((handle) => {
      handle.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        e.stopPropagation();
        handle.setPointerCapture(e.pointerId);
        const view2 = state.view;
        const w = view2.clientWidth;
        const h = view2.clientHeight;
        rzStart = {
          dir: handle.dataset.dir ?? "se",
          w,
          h,
          diag: Math.hypot(w, h),
          x: e.clientX,
          y: e.clientY,
        };
      });
      handle.addEventListener("pointermove", (e) => {
        if (!rzStart) return;
        const d = rzStart.dir;
        const sx = d.indexOf("e") >= 0 ? 1 : -1;
        const sy = d.indexOf("s") >= 0 ? 1 : -1;
        const ux = rzStart.w / rzStart.diag;
        const uy = rzStart.h / rzStart.diag;
        const proj =
          sx * (e.clientX - rzStart.x) * ux + sy * (e.clientY - rzStart.y) * uy;
        const scale = Math.max(0.05, (rzStart.diag + proj) / rzStart.diag);
        setImageWidth(rzStart.w * scale);
      });
      handle.addEventListener("pointerup", () => {
        rzStart = null;
      });
      handle.addEventListener("pointercancel", () => {
        rzStart = null;
      });
    });
}
function onKey(e) {
  if (!state.isOpen) return;
  if (e.key === "Escape") closeEditor();
}
async function openEditor(target, options) {
  sessionId += 1;
  aiBusy = false;
  applyPending = false;
  const runId = sessionId;
  state.lang = resolveLang(target);
  state.activeTarget = target;
  state.onApplyCallback = options?.onApply ?? null;
  state.originalSrc =
    options?.originalSrc ?? readEditOriginal(target, "bg") ?? target.src;
  state.isOpen = true;
  window.addEventListener("resize", onViewportResize);
  state.initialTool =
    options?.initialTool ??
    (options?.chromaEntries?.length ? "chroma" : "brush");
  state.initialAI = options?.initialAI === true;
  state.chromaEntries = [];
  state.initialChromaEntries = options?.chromaEntries ?? [];
  state.chromaEntriesSeeded = false;
  state.selectedId = null;
  buildOverlay();
  showEditorContainer(CONTAINER_ID, closeEditor);
  requestAnimationFrame(() => {
    if (state.isOpen && runId === sessionId)
      state.overlay?.classList.add("open");
  });
  document.addEventListener("keydown", onKey);
  if (fullscreenHandler)
    document.removeEventListener("fullscreenchange", fullscreenHandler);
  fullscreenHandler = () => {
    if (state.isOpen && runId === sessionId) moveContainerToRoot(CONTAINER_ID);
  };
  document.addEventListener("fullscreenchange", fullscreenHandler);
  try {
    const [baseImg, currentImg] = await Promise.all([
      loadImage(state.originalSrc),
      loadImage(target.src),
    ]);
    if (!state.isOpen || runId !== sessionId) return;
    loadIntoEditor(baseImg, currentImg);
    if (state.initialAI) void runAI();
  } catch (err) {
    if (!state.isOpen || runId !== sessionId) return;
    captureError(err, { scope: "imageBgRemove:load" });
    const error = q("error");
    error.textContent = t("loadError");
    error.hidden = false;
  }
}
function closeEditor() {
  if (!state.isOpen) return;
  sessionId += 1;
  aiBusy = false;
  applyPending = false;
  clearChromaSettleTimer();
  cancelAnimationFrame(layoutFrame);
  window.removeEventListener("resize", onViewportResize);
  state.isOpen = false;
  state.onApplyCallback = null;
  state.activeTarget = null;
  state.baseCanvas = null;
  state.baseCtx = null;
  state.baseData = null;
  state.maskCanvas = null;
  state.maskCtx = null;
  state.chromaSnap = null;
  state.chromaEntries = [];
  state.selectedId = null;
  state.chromaImage = null;
  state.chromaLow = null;
  state.chromaLowActive = false;
  document.removeEventListener("keydown", onKey);
  if (fullscreenHandler)
    document.removeEventListener("fullscreenchange", fullscreenHandler);
  fullscreenHandler = null;
  const container = document.getElementById(CONTAINER_ID);
  if (container) container.innerHTML = "";
  closeEditorContainer(CONTAINER_ID);
  state.overlay = null;
  state.view = null;
  state.brushCursor = null;
  state.container = null;
}
let runtimeSingleton = null;
async function ensureImageBgRemoveRuntime() {
  if (runtimeSingleton) return runtimeSingleton;
  runtimeSingleton = {
    openTarget(target, options) {
      return openEditor(target, options);
    },
    close() {
      closeEditor();
    },
  };
  return runtimeSingleton;
}
function isBgRemovedAvailable(target) {
  return hasEditCommit(target, "bg");
}
export { ensureImageBgRemoveRuntime, isBgRemovedAvailable };
