// Portado de nuwell-frontend/src/lib/image-annotator/ (imageAnnotatorRuntime.ts, annotatorStyles.ts, annotatorGeometry.ts, annotatorController.ts)
// Usa o mesmo shell de diálogo especializado de remocao-fundo/adaptadores.js e preserva as anotações editáveis da figura.
import {
  ensureContainer,
  ensureInlineContainer,
  EDITOR_COMMON_TEXTS,
  resolveEditorLanguage,
  loadImage,
  captureError,
  showEditorContainer,
  closeEditorContainer,
} from "../remocao-fundo/adaptadores.js";
import { drawAnnotation } from "../motorImagem.js";

const CONTAINER_ID = "image-annotator-container";
const FRAME_PADDING = 24;

const TEXTS = {
  pt: {
    ...EDITOR_COMMON_TEXTS.pt,
    title: "Anotações na imagem",
    hintDraw: "Clique para marcar a origem; depois clique para definir o destino.",
    hintSecondPoint: "Origem marcada. Mova o ponteiro e clique no destino. Esc cancela.",
    hintSinglePoint: "Clique para posicionar a anotação e escreva o texto.",
    hintSelect: "Escolha um estilo para adicionar uma anotação. Para editar, selecione uma anotação existente.",
    modeDraw: "Desenhar",
    modeSelect: "Mover",
    styles: "Estilo de anotação",
    properties: "Propriedades",
    list: "Anotações",
    emptyList: "Nenhuma anotação — desenhe sobre a imagem.",
    textLabel: "Texto / rótulo",
    descLabel: "Descrição do detalhe",
    colorLabel: "Cor",
    customColor: "Personalizada",
    strokeLabel: "Espessura",
    fontSizeLabel: "Tamanho do texto",
    delete: "Excluir selecionada",
    clear: "Limpar tudo",
    undo: "Desfazer",
    redo: "Refazer",
    download: "Baixar PNG",
    defaultText: "Detalhe",
    defaultDesc: "Observação técnica",
    pill: "Caixa de rótulo",
    glow: "Linha neon",
    focus: "Destaque circular",
    tooltip: "Tooltip",
    arrow: "Seta",
    rect: "Retângulo",
    ellipse: "Elipse",
    line: "Linha",
    text: "Texto",
  },
  en: {
    ...EDITOR_COMMON_TEXTS.en,
    title: "Image annotations",
    hintDraw: "Click to mark the start, then click to set the destination.",
    hintSecondPoint: "Start marked. Move the pointer and click the destination. Esc cancels.",
    hintSinglePoint: "Click to position the annotation and enter its text.",
    hintSelect: "Choose a style to add an annotation. To edit, select an existing annotation.",
    modeDraw: "Draw",
    modeSelect: "Move",
    styles: "Annotation style",
    properties: "Properties",
    list: "Annotations",
    emptyList: "No annotations yet — draw on the image.",
    textLabel: "Label text",
    descLabel: "Detail description",
    colorLabel: "Color",
    customColor: "Custom",
    strokeLabel: "Stroke width",
    fontSizeLabel: "Text size",
    delete: "Delete selected",
    clear: "Clear all",
    undo: "Undo",
    redo: "Redo",
    download: "Download PNG",
    defaultText: "Detail",
    defaultDesc: "Technical note",
    pill: "Callout box",
    glow: "Pointer line",
    focus: "Circle callout",
    tooltip: "Tooltip",
    arrow: "Arrow",
    rect: "Rectangle",
    ellipse: "Ellipse",
    line: "Line",
    text: "Text",
  },
};

const STYLE_CARDS = [
  [
    "pill",
    '<line x1="3" y1="15" x2="14" y2="9" stroke="currentColor" stroke-width="1.8"/><rect x="13" y="3" width="19" height="12" rx="6" fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="1.5"/>',
  ],
  [
    "glow",
    '<path d="M3 16 10 6h22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  ],
  [
    "focus",
    '<circle cx="9" cy="10" r="6" fill="currentColor" fill-opacity="0.16" stroke="currentColor" stroke-width="1.6"/><path d="M9 4V2h21" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
  ],
  [
    "tooltip",
    '<path d="M5 2h22a3 3 0 0 1 3 3v7a3 3 0 0 1-3 3H15l-4 4v-4H5a3 3 0 0 1-3-3V5a3 3 0 0 1 3-3Z" fill="currentColor" fill-opacity="0.2" stroke="currentColor" stroke-width="1.6"/>',
  ],
  [
    "arrow",
    '<path d="M4 15 28 5m-7-1 7 1-3 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  ],
  [
    "rect",
    '<rect x="5" y="3" width="22" height="12" rx="2" fill="none" stroke="currentColor" stroke-width="1.8"/>',
  ],
  [
    "ellipse",
    '<ellipse cx="16" cy="9" rx="11" ry="6" fill="none" stroke="currentColor" stroke-width="1.8"/>',
  ],
  [
    "line",
    '<line x1="4" y1="15" x2="28" y2="4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  ],
  [
    "text",
    '<path d="M8 4h16M16 4v11M12 15h8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  ],
];

const ICONS = {
  draw: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
  select: '<path d="m4 4 7 17 2.5-7.5L21 11Z"/>',
  undo: '<path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13"/>',
  redo: '<path d="M21 7v6h-6"/><path d="M3 17a9 9 0 0 1 9-9 9 9 0 0 1 6 2.3L21 13"/>',
  trash: '<polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
  cancel: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
  apply: '<polyline points="20 6 9 17 4 12"/>',
  close: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
};

const icon = (paths) => `<svg viewBox="0 0 24 24" aria-hidden="true">${paths}</svg>`;
const esc = (v) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

const state = {
  container: null,
  overlay: null,
  isOpen: false,
  lang: "pt",
  naturalWidth: 900,
  naturalHeight: 520,
  baseImage: null,
  tool: "select",
  activeStyle: "pill",
  activeColor: "#256779",
  stroke: 4,
  fontSize: 24,
  annotations: [],
  selectedIndex: -1,
  past: [],
  future: [],
  drag: null,
  pending: null,
  inlineIndex: -1,
  onApply: null,
  onChange: null,
  onClose: null,
  lastAnnotations: "",
  inlineTarget: null,
};

let sessionId = 0;

function t(key) {
  return TEXTS[state.lang]?.[key] ?? TEXTS.pt[key] ?? key;
}

function paletteColors() {
  const palette = window.NuwellStudioColors?.palette?.("annotation") || [];
  const list = palette.map((item) => item.color);
  return list.length ? list : ["#256779", "#d97706", "#17833f", "#d03b3b", "#8155e4", "#162d3a"];
}

function pushHistory() {
  state.past.push(structuredClone(state.annotations));
  if (state.past.length > 20) state.past.shift();
  state.future = [];
}

function normalizeAnnotation(raw) {
  const type = raw?.type || raw?.style || "pill";
  const x = clamp(Number(raw?.x ?? 0.2), 0, 1);
  const y = clamp(Number(raw?.y ?? 0.2), 0, 1);
  const defaultOffset = ["pill", "glow", "focus"].includes(type) ? 0.16 : type === "tooltip" ? 0 : 0.18;
  const w = Number.isFinite(Number(raw?.w)) ? Number(raw.w) : defaultOffset;
  const h = Number.isFinite(Number(raw?.h)) ? Number(raw.h) : type === "tooltip" ? 0 : -defaultOffset * 0.65;
  return {
    type,
    x,
    y,
    w,
    h,
    color: raw?.color || state.activeColor,
    width: clamp(Number(raw?.width) || state.stroke, 1, 16),
    fontSize: clamp(Number(raw?.fontSize) || state.fontSize, 12, 80),
    text: String(raw?.text ?? t("defaultText")),
    description: String(raw?.description ?? (type === "focus" ? t("defaultDesc") : "")),
  };
}

function buildOverlay() {
  const container = state.inlineTarget
    ? ensureInlineContainer(CONTAINER_ID, state.inlineTarget)
    : ensureContainer(CONTAINER_ID, "block-studio--annotator");
  state.container = container;
  container.innerHTML = `
    <div class="ann-overlay open" data-ann="overlay" role="region" aria-label="${esc(t("title"))}">
      <div class="ann-shell">
        <header class="ann-header">
          <h2 class="ann-title">${esc(t("title"))}</h2>
          <p class="ann-hint" data-ann="hint">${esc(t(state.tool === "draw" ? "hintDraw" : "hintSelect"))}</p>
          <span class="ann-spacer"></span>
          <button type="button" class="ann-close" data-ann="close" title="${esc(t("cancel"))}" aria-label="${esc(t("cancel"))}">
            ${icon(ICONS.close)}
          </button>
        </header>

        <div class="ann-body">
          <div class="ann-stage" data-ann="stage">
            <div class="ann-workspace" data-ann="workspace">
              <img class="ann-image" data-ann="image" alt="" />
              <svg class="ann-svg" data-ann="svg" data-tool="${state.tool}"></svg>
              <div class="ann-inline-editor" data-ann="inline" hidden>
                <input type="text" data-ann="inlineInput" aria-label="${esc(t("textLabel"))}" />
              </div>
            </div>
          </div>

          <aside class="ann-sidebar">
            ${state.inlineTarget ? `<div class="ann-integrated-heading"><button type="button" class="ann-btn" data-ann="close">${state.lang === "en" ? "Back to options" : "Voltar às opções"}</button><h2>${esc(t("title"))}</h2><p data-ann="integratedHint" role="status" aria-live="polite">${esc(t("hintDraw"))}</p></div>` : ""}
            <section class="ann-section">
              <div class="ann-section-head">
                <h3 class="ann-section-title">${esc(t("styles"))}</h3>
              </div>
              <div class="ann-style-grid" data-ann="styleGrid">
                ${STYLE_CARDS.map(
                  ([id, svgMarkup]) => `
                    <button type="button" class="ann-style-card" data-ann-style="${id}" aria-pressed="${state.activeStyle === id}">
                      <svg viewBox="0 0 32 18" aria-hidden="true">${svgMarkup}</svg>
                      <span>${esc(t(id))}</span>
                    </button>
                  `,
                ).join("")}
              </div>
            </section>

            <section class="ann-section" data-ann="inspector">
              <div class="ann-section-head">
                <h3 class="ann-section-title">${esc(t("properties"))}</h3>
                <button type="button" class="ann-btn" data-ann="delete" ${state.selectedIndex < 0 ? "disabled" : ""}>${esc(t("delete"))}</button>
              </div>
              <label class="ann-field">
                <span>${esc(t("textLabel"))}</span>
                <input type="text" data-ann="text" value="" />
              </label>
              <label class="ann-field" data-ann="descField" hidden>
                <span>${esc(t("descLabel"))}</span>
                <textarea rows="2" data-ann="desc"></textarea>
              </label>
              <div class="ann-field">
                <span>${esc(t("colorLabel"))}</span>
                <div class="studio-controls" data-ann="swatches"></div>
              </div>
              <label class="ann-field">
                <span>${esc(t("strokeLabel"))} <output data-ann="strokeOut">${state.stroke} px</output></span>
                <input type="range" min="1" max="16" step="1" data-ann="stroke" value="${state.stroke}" />
              </label>
              <label class="ann-field">
                <span>${esc(t("fontSizeLabel"))} <output data-ann="fontSizeOut">${state.fontSize} px</output></span>
                <input type="range" min="12" max="80" step="2" data-ann="fontSize" value="${state.fontSize}" />
              </label>
            </section>

            <section class="ann-section">
              <div class="ann-section-head">
                <h3 class="ann-section-title">${esc(t("list"))} (<span data-ann="count">0</span>)</h3>
              </div>
              <div class="ann-list" data-ann="list"></div>
            </section>
          </aside>
        </div>

        <div class="ann-toolbar" data-ann="toolbar">
          <div class="ann-group" role="group">
            <button type="button" class="ann-btn" data-ann-mode="draw" aria-pressed="${state.tool === "draw"}">${icon(ICONS.draw)}<span>${esc(t("modeDraw"))}</span></button>
            <button type="button" class="ann-btn" data-ann-mode="select" aria-pressed="${state.tool === "select"}">${icon(ICONS.select)}<span>${esc(t("modeSelect"))}</span></button>
          </div>
          <span class="ann-sep"></span>
          <div class="ann-group">
            <button type="button" class="ann-btn" data-ann="undo" disabled>${icon(ICONS.undo)}<span>${esc(t("undo"))}</span></button>
            <button type="button" class="ann-btn" data-ann="redo" disabled>${icon(ICONS.redo)}<span>${esc(t("redo"))}</span></button>
            <button type="button" class="ann-btn" data-ann="clear" disabled>${icon(ICONS.trash)}<span>${esc(t("clear"))}</span></button>
            <button type="button" class="ann-btn" data-ann="download">${icon(ICONS.download)}<span>${esc(t("download"))}</span></button>
          </div>
          <span class="ann-sep"></span>
          <button type="button" class="ann-btn" data-ann="cancel">${icon(ICONS.cancel)}<span>${esc(t("cancel"))}</span></button>
          <button type="button" class="ann-btn ok primary" data-ann="apply">${icon(ICONS.apply)}<span>${esc(t("apply"))}</span></button>
        </div>
      </div>
    </div>
  `;

  state.overlay = q("overlay");
  wireEvents();
  syncUI();
}

function q(name) {
  return state.container?.querySelector(`[data-ann="${name}"]`);
}

function fitWorkspace() {
  const stage = q("stage");
  const workspace = q("workspace");
  if (!stage || !workspace || !state.naturalWidth || !state.naturalHeight) return;
  const maxW = Math.max(120, stage.clientWidth - FRAME_PADDING);
  const maxH = Math.max(120, stage.clientHeight - FRAME_PADDING);
  const ratio = Math.min(maxW / state.naturalWidth, maxH / state.naturalHeight, 1);
  workspace.style.width = `${Math.round(state.naturalWidth * ratio)}px`;
  workspace.style.height = `${Math.round(state.naturalHeight * ratio)}px`;
}

function renderSvgAnnotation(item, index, W, H, isSelected) {
  const x1 = item.x * W;
  const y1 = item.y * H;
  const x2 = (item.x + (item.w || 0)) * W;
  const y2 = (item.y + (item.h || 0)) * H;
  const color = item.color || state.activeColor;
  const stroke = item.width || 4;
  const fontSize = item.fontSize || 24;
  const label = item.text || t("defaultText");
  const unit = Math.max(W, H) / 900;
  const handleR = Math.max(6, 7 * unit);

  let body = "";
  if (item.type === "pill") {
    const isLeft = x2 < x1;
    const textW = Math.max(64, label.length * fontSize * 0.58);
    const pillH = Math.max(28, fontSize * 1.45);
    const pillW = textW + fontSize * 1.1;
    const pillX = isLeft ? x2 - pillW : x2;
    const pillY = y2 - pillH / 2;
    const textX = pillX + pillW / 2;
    body = `
      <line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${esc(color)}" stroke-width="${stroke}" stroke-linecap="round"/>
      <rect x="${pillX}" y="${pillY}" width="${pillW}" height="${pillH}" rx="${pillH / 2}" fill="#ffffff" stroke="${esc(isSelected ? "#256779" : color)}" stroke-width="${Math.max(2, stroke * 0.65)}"/>
      <text x="${textX}" y="${y2 + fontSize * 0.34}" text-anchor="middle" font-family="sans-serif" font-size="${fontSize}" font-weight="700" fill="#162d3a">${esc(label)}</text>
      <circle cx="${x1}" cy="${y1}" r="${handleR * 0.8}" fill="#162d3a" stroke="${esc(color)}" stroke-width="${Math.max(2, stroke * 0.5)}"/>
    `;
  } else if (item.type === "glow") {
    const dir = x2 < x1 ? -1 : 1;
    const bendX = dir === 1 ? Math.min(x2, x1 + Math.abs(y2 - y1)) : Math.max(x2, x1 - Math.abs(y2 - y1));
    const textW = Math.max(48, label.length * fontSize * 0.62);
    const endX = x2 + dir * (textW + 10);
    body = `
      <path d="M ${x1} ${y1} L ${bendX} ${y2} L ${endX} ${y2}" fill="none" stroke="${esc(color)}" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round"/>
      <text x="${x2 + dir * 4}" y="${y2 - 6}" text-anchor="${dir < 0 ? "end" : "start"}" font-family="sans-serif" font-size="${fontSize}" font-weight="700" fill="${esc(color)}">${esc(label)}</text>
      <circle cx="${x1}" cy="${y1}" r="${handleR * 0.7}" fill="${esc(color)}"/>
    `;
  } else if (item.type === "focus") {
    const dir = x2 < x1 ? -1 : 1;
    const r = Math.max(22, Math.hypot(x2 - x1, y2 - y1) * 0.32);
    const isUp = y2 < y1;
    const startY = y1 + (isUp ? -r : r);
    const textW = Math.max(70, Math.max(label.length, (item.description || "").length * 0.75) * fontSize * 0.56);
    const endX = x2 + dir * (textW + 12);
    const desc = item.description || "";
    body = `
      <circle cx="${x1}" cy="${y1}" r="${r}" fill="${esc(color)}" fill-opacity="0.15" stroke="${esc(color)}" stroke-width="${stroke}"/>
      <path d="M ${x1} ${startY} L ${x1} ${y2} L ${endX} ${y2}" fill="none" stroke="${esc(color)}" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round"/>
      <text x="${x2 + dir * 4}" y="${y2 - 6}" text-anchor="${dir < 0 ? "end" : "start"}" font-family="sans-serif" font-size="${fontSize}" font-weight="700" fill="${esc(color)}">${esc(label)}</text>
      ${desc ? `<text x="${x2 + dir * 4}" y="${y2 + fontSize * 0.9}" text-anchor="${dir < 0 ? "end" : "start"}" font-family="sans-serif" font-size="${Math.max(11, Math.round(fontSize * 0.76))}" fill="#344a54">${esc(desc)}</text>` : ""}
    `;
  } else if (item.type === "tooltip") {
    const textW = Math.max(64, label.length * fontSize * 0.6);
    const padX = Math.max(10, fontSize * 0.55);
    const padY = Math.max(7, fontSize * 0.4);
    const bw = textW + padX * 2;
    const bh = fontSize + padY * 2;
    const arrowH = Math.max(8, fontSize * 0.45);
    const bx = x1 - bw / 2;
    const by = y1 - bh - arrowH;
    body = `
      <path d="M ${bx + 6} ${by} H ${bx + bw - 6} Q ${bx + bw} ${by} ${bx + bw} ${by + 6} V ${by + bh - 6} Q ${bx + bw} ${by + bh} ${bx + bw - 6} ${by + bh} H ${x1 + 6} L ${x1} ${y1} L ${x1 - 6} ${by + bh} H ${bx + 6} Q ${bx} ${by + bh} ${bx} ${by + bh - 6} V ${by + 6} Q ${bx} ${by} ${bx + 6} ${by} Z" fill="${esc(color)}" stroke="#ffffff" stroke-width="${isSelected ? 2.5 : 1}"/>
      <text x="${x1}" y="${by + padY + fontSize * 0.82}" text-anchor="middle" font-family="sans-serif" font-size="${fontSize}" font-weight="700" fill="#ffffff">${esc(label)}</text>
    `;
  } else if (item.type === "rect") {
    const rx = Math.min(x1, x2), ry = Math.min(y1, y2), rw = Math.abs(x2 - x1), rh = Math.abs(y2 - y1);
    body = `<rect x="${rx}" y="${ry}" width="${Math.max(4, rw)}" height="${Math.max(4, rh)}" fill="none" stroke="${esc(color)}" stroke-width="${stroke}" stroke-linejoin="round"/>`;
  } else if (item.type === "ellipse") {
    body = `<ellipse cx="${(x1 + x2) / 2}" cy="${(y1 + y2) / 2}" rx="${Math.max(4, Math.abs(x2 - x1) / 2)}" ry="${Math.max(4, Math.abs(y2 - y1) / 2)}" fill="none" stroke="${esc(color)}" stroke-width="${stroke}"/>`;
  } else if (item.type === "text") {
    body = `<text x="${x1}" y="${y1}" font-family="sans-serif" font-size="${fontSize}" font-weight="700" fill="${esc(color)}">${esc(label)}</text>`;
  } else {
    const angle = Math.atan2(y2 - y1, x2 - x1);
    const head = Math.max(12, stroke * 4);
    const arrowHead =
      item.type === "arrow"
        ? `M ${x2 - head * Math.cos(angle - Math.PI / 6)} ${y2 - head * Math.sin(angle - Math.PI / 6)} L ${x2} ${y2} L ${x2 - head * Math.cos(angle + Math.PI / 6)} ${y2 - head * Math.sin(angle + Math.PI / 6)}`
        : "";
    body = `<path d="M ${x1} ${y1} L ${x2} ${y2} ${arrowHead}" fill="none" stroke="${esc(color)}" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round"/>`;
  }

  const handles = isSelected
    ? `
      <circle data-ann-id="${index}" data-ann-handle="start" cx="${x1}" cy="${y1}" r="${handleR}" fill="#256779" stroke="#ffffff" stroke-width="2"/>
      ${
        !["tooltip", "text"].includes(item.type)
          ? `<circle data-ann-id="${index}" data-ann-handle="end" cx="${x2}" cy="${y2}" r="${handleR}" fill="#d97706" stroke="#ffffff" stroke-width="2"/>`
          : ""
      }
    `
    : "";

  return `<g data-ann-id="${index}">${body}${handles}</g>`;
}

function renderSvg() {
  const svg = q("svg");
  if (!svg) return;
  const W = state.naturalWidth;
  const H = state.naturalHeight;
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  svg.dataset.tool = state.tool;
  svg.innerHTML = state.annotations
    .map((item, index) => renderSvgAnnotation(item, index, W, H, index === state.selectedIndex))
    .join("");
  if (state.pending) {
    const item = state.pending;
    svg.insertAdjacentHTML("beforeend", `<g data-ann-preview pointer-events="none" opacity="0.65">${renderSvgAnnotation(item, -1, W, H, false)}<circle cx="${item.x * W}" cy="${item.y * H}" r="7" fill="var(--accent)" stroke="white" stroke-width="2"/></g>`);
  }
  const serialized = JSON.stringify(state.annotations);
  if (serialized !== state.lastAnnotations) {
    state.lastAnnotations = serialized;
    state.onChange?.(structuredClone(state.annotations));
  }
}

function syncUI() {
  if (!state.container) return;
  if (state.pending) Object.assign(state.pending, { color: state.activeColor, width: state.stroke, fontSize: state.fontSize });
  renderSvg();
  const selected = state.annotations[state.selectedIndex] || null;
  const currentStyle = selected?.type || state.activeStyle;
  const currentColor = selected?.color || state.activeColor;
  const currentStroke = selected?.width || state.stroke;
  const currentFontSize = selected?.fontSize || state.fontSize;

  const hint = t(state.tool !== "draw" ? "hintSelect" : state.pending ? "hintSecondPoint" : ["tooltip", "text"].includes(state.activeStyle) ? "hintSinglePoint" : "hintDraw");
  q("hint").textContent = hint;
  if (q("integratedHint")) q("integratedHint").textContent = hint;
  state.container.querySelectorAll("[data-ann-mode]").forEach((btn) => {
    btn.setAttribute("aria-pressed", String(btn.dataset.annMode === state.tool));
  });
  state.container.querySelectorAll("[data-ann-style]").forEach((btn) => {
    btn.setAttribute("aria-pressed", String(btn.dataset.annStyle === currentStyle));
  });

  const textInput = q("text");
  if (textInput && document.activeElement !== textInput) {
    textInput.value = selected ? selected.text || "" : t("defaultText");
    textInput.disabled = !selected && ["rect", "ellipse", "line", "arrow"].includes(currentStyle);
  }
  const descField = q("descField");
  const descInput = q("desc");
  if (descField && descInput) {
    const showDesc = currentStyle === "focus";
    descField.hidden = !showDesc;
    if (document.activeElement !== descInput) {
      descInput.value = selected?.description || "";
    }
  }

  const swatches = q("swatches");
  if (swatches && !swatches.dataset.ready) {
    const colors = window.NuwellStudioColors;
    const items = colors?.palette?.("annotation") || paletteColors().map((color) => ({ color, label: color }));
    if (colors?.colorLine) {
      swatches.innerHTML = colors.colorLine({
        kind: "annotation",
        items,
        value: currentColor,
        label: t("colorLabel"),
        inputAttrs: 'data-ann="customColor"',
        swatchClass: "studio-swatch",
        swatchAttrs: (item) => `data-ann-color="${esc(item.color)}" data-color="${esc(item.color)}"`,
      });
    } else {
      swatches.innerHTML = paletteColors()
        .map(
          (color) =>
            `<button type="button" class="ann-swatch" data-ann-color="${esc(color)}" style="--ann-swatch-color:${esc(color)}" aria-label="${esc(t("colorLabel"))} ${esc(color)}" aria-pressed="${currentColor.toLowerCase() === color.toLowerCase()}"></button>`,
        )
        .join("");
    }
    swatches.dataset.ready = "true";
  }
  swatches?.querySelectorAll("[data-ann-color]").forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset.annColor?.toLowerCase() === currentColor.toLowerCase()));
  });
  const customColor = q("customColor");
  if (customColor && /^#[\da-f]{6}([\da-f]{2})?$/i.test(currentColor)) {
    customColor.value = currentColor.slice(0, 7);
    customColor.dataset.cssColor = currentColor;
    customColor.dataset.alpha = String(window.NuwellStudioColors?.parseColorWithAlpha?.(currentColor)?.a ?? 100);
    customColor.closest(".studio-color-custom--trigger")?.style.setProperty("--custom-color-preview", currentColor);
  }
  swatches?.querySelector("[data-studio-color-hex]")?.replaceChildren(document.createTextNode(currentColor.toUpperCase()));

  const strokeInput = q("stroke");
  if (strokeInput) strokeInput.value = String(currentStroke);
  const strokeOut = q("strokeOut");
  if (strokeOut) strokeOut.textContent = `${currentStroke} px`;

  const fontSizeInput = q("fontSize");
  if (fontSizeInput) fontSizeInput.value = String(currentFontSize);
  const fontSizeOut = q("fontSizeOut");
  if (fontSizeOut) fontSizeOut.textContent = `${currentFontSize} px`;

  q("delete").disabled = !selected;
  q("undo").disabled = state.past.length === 0;
  q("redo").disabled = state.future.length === 0;
  q("clear").disabled = state.annotations.length === 0;
  q("count").textContent = String(state.annotations.length);

  const list = q("list");
  if (list) {
    if (!state.annotations.length) {
      list.innerHTML = `<p class="ann-empty">${esc(t("emptyList"))}</p>`;
    } else {
      list.innerHTML = state.annotations
        .map(
          (item, index) => `
            <div class="ann-item ${index === state.selectedIndex ? "active" : ""}">
              <button type="button" class="ann-item-select" data-ann-select="${index}">
                <span class="ann-item-dot" style="background:${esc(item.color || state.activeColor)}"></span>
                <span class="ann-item-label">${esc(t(item.type) || item.type)}${item.text && !["rect", "ellipse", "line", "arrow"].includes(item.type) ? ` · ${esc(item.text)}` : ` #${index + 1}`}</span>
              </button>
              <button type="button" class="ann-item-delete" data-ann-remove="${index}" aria-label="${esc(t("delete"))}" title="${esc(t("delete"))}">×</button>
            </div>
          `,
        )
        .join("");
    }
  }
}

function svgPoint(e) {
  const svg = q("svg");
  const rect = svg.getBoundingClientRect();
  return {
    x: clamp((e.clientX - rect.left) / (rect.width || 1), 0, 1),
    y: clamp((e.clientY - rect.top) / (rect.height || 1), 0, 1),
  };
}

function openInlineEditor(index, clientX, clientY) {
  const item = state.annotations[index];
  if (!item || ["rect", "ellipse", "line", "arrow"].includes(item.type)) return;
  const inline = q("inline");
  const input = q("inlineInput");
  const workspace = q("workspace");
  if (!inline || !input || !workspace) return;
  const box = workspace.getBoundingClientRect();
  state.inlineIndex = index;
  inline.style.left = `${clamp(clientX - box.left - 90, 8, Math.max(8, box.width - 230))}px`;
  inline.style.top = `${clamp(clientY - box.top - 44, 8, Math.max(8, box.height - 48))}px`;
  inline.hidden = false;
  input.value = item.text || "";
  requestAnimationFrame(() => {
    input.focus({ preventScroll: true });
    input.select();
  });
}

function closeInlineEditor(commit = true) {
  const inline = q("inline");
  const input = q("inlineInput");
  if (!inline || inline.hidden) return;
  const item = state.annotations[state.inlineIndex];
  if (commit && item && input) {
    item.text = input.value.trim() || t("defaultText");
  }
  state.inlineIndex = -1;
  inline.hidden = true;
  syncUI();
}

function wireEvents() {
  const root = state.overlay;
  const svg = q("svg");
  const inlineInput = q("inlineInput");
  root.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && state.pending) {
      event.preventDefault();
      event.stopPropagation();
      state.pending = null;
      syncUI();
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z" &&
        !event.target.matches("input, textarea, [contenteditable]")) {
      event.preventDefault();
      event.stopPropagation();
      q(event.shiftKey ? "redo" : "undo")?.click();
    }
  });

  inlineInput?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      closeInlineEditor(true);
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      closeInlineEditor(false);
    }
  });
  inlineInput?.addEventListener("blur", () => closeInlineEditor(true));

  svg.addEventListener("pointerdown", (e) => {
    if (!e.isPrimary || e.button !== 0) return;
    closeInlineEditor(true);
    const point = svgPoint(e);
    if (state.pending) {
      e.preventDefault();
      const created = { ...state.pending, w: point.x - state.pending.x, h: point.y - state.pending.y };
      if (Math.hypot(created.w, created.h) < 0.005) return;
      pushHistory();
      state.pending = null;
      state.annotations.push(created);
      state.selectedIndex = state.annotations.length - 1;
      syncUI();
      openInlineEditor(state.selectedIndex, e.clientX, e.clientY);
      return;
    }
    const hitGroup = e.target.closest("[data-ann-id]");
    const handle = e.target.closest("[data-ann-handle]")?.dataset.annHandle;

    if (handle && hitGroup) {
      const idx = Number(hitGroup.dataset.annId);
      state.selectedIndex = idx;
      pushHistory();
      state.drag = { mode: handle, index: idx, pointerId: e.pointerId };
      svg.setPointerCapture(e.pointerId);
      e.preventDefault();
      syncUI();
      return;
    }

    if (hitGroup && (state.tool === "select" || Number(hitGroup.dataset.annId) === state.selectedIndex)) {
      const idx = Number(hitGroup.dataset.annId);
      const item = state.annotations[idx];
      state.selectedIndex = idx;
      pushHistory();
      state.drag = {
        mode: "move",
        index: idx,
        pointerId: e.pointerId,
        start: point,
        initial: { x: item.x, y: item.y },
      };
      svg.setPointerCapture(e.pointerId);
      e.preventDefault();
      syncUI();
      return;
    }

    if (state.tool === "select") {
      state.selectedIndex = -1;
      syncUI();
      return;
    }

    const isSingleClick = state.activeStyle === "tooltip" || state.activeStyle === "text";
    const created = normalizeAnnotation({
      type: state.activeStyle,
      x: point.x,
      y: point.y,
      w: 0,
      h: 0,
      color: state.activeColor,
      width: state.stroke,
      fontSize: state.fontSize,
      text: t("defaultText"),
      description: state.activeStyle === "focus" ? t("defaultDesc") : "",
    });
    if (isSingleClick) {
      pushHistory();
      state.annotations.push(created);
      state.selectedIndex = state.annotations.length - 1;
      syncUI();
      openInlineEditor(state.selectedIndex, e.clientX, e.clientY);
      return;
    }

    state.pending = created;
    state.selectedIndex = -1;
    e.preventDefault();
    syncUI();
  });

  svg.addEventListener("pointermove", (e) => {
    if (state.pending) {
      const point = svgPoint(e);
      state.pending.w = point.x - state.pending.x;
      state.pending.h = point.y - state.pending.y;
      renderSvg();
      return;
    }
    if (!state.drag || e.pointerId !== state.drag.pointerId) return;
    const point = svgPoint(e);
    const item = state.annotations[state.drag.index];
    if (!item) return;

    if (state.drag.mode === "end") {
      item.w = clamp(point.x - item.x, -item.x, 1 - item.x);
      item.h = clamp(point.y - item.y, -item.y, 1 - item.y);
    } else if (state.drag.mode === "start") {
      const endX = item.x + (item.w || 0);
      const endY = item.y + (item.h || 0);
      item.x = point.x;
      item.y = point.y;
      item.w = endX - point.x;
      item.h = endY - point.y;
    } else if (state.drag.mode === "move") {
      const dx = point.x - state.drag.start.x;
      const dy = point.y - state.drag.start.y;
      item.x = clamp(state.drag.initial.x + dx, 0, 1);
      item.y = clamp(state.drag.initial.y + dy, 0, 1);
    }
    renderSvg();
  });

  const endDrag = (e) => {
    if (!state.drag || (e.pointerId !== undefined && e.pointerId !== state.drag.pointerId)) return;
    state.drag = null;
    syncUI();
  };
  svg.addEventListener("pointerup", endDrag);
  svg.addEventListener("pointercancel", endDrag);

  svg.addEventListener("dblclick", (e) => {
    const hitGroup = e.target.closest("[data-ann-id]");
    if (!hitGroup) return;
    const idx = Number(hitGroup.dataset.annId);
    state.selectedIndex = idx;
    syncUI();
    openInlineEditor(idx, e.clientX, e.clientY);
  });

  root.addEventListener("click", (e) => {
    const button = e.target.closest("button");
    if (!button) return;

    if (button.dataset.annMode) {
      state.pending = null;
      state.tool = button.dataset.annMode;
      if (state.tool === "draw") state.selectedIndex = -1;
      syncUI();
      return;
    }
    if (button.dataset.annStyle) {
      state.pending = null;
      state.activeStyle = button.dataset.annStyle;
      if (state.tool === "select" && state.annotations[state.selectedIndex]) {
        pushHistory();
        state.annotations[state.selectedIndex].type = state.activeStyle;
        if (state.activeStyle === "focus" && !state.annotations[state.selectedIndex].description) {
          state.annotations[state.selectedIndex].description = t("defaultDesc");
        }
      } else {
        state.tool = "draw";
        state.selectedIndex = -1;
      }
      syncUI();
      return;
    }
    if (button.dataset.annColor) {
      state.activeColor = button.dataset.annColor;
      if (state.annotations[state.selectedIndex]) {
        pushHistory();
        state.annotations[state.selectedIndex].color = state.activeColor;
      }
      syncUI();
      return;
    }
    if (button.dataset.annSelect !== undefined) {
      state.pending = null;
      state.tool = "select";
      state.selectedIndex = Number(button.dataset.annSelect);
      syncUI();
      return;
    }
    if (button.dataset.annRemove !== undefined) {
      const idx = Number(button.dataset.annRemove);
      pushHistory();
      state.annotations.splice(idx, 1);
      if (state.selectedIndex >= state.annotations.length) {
        state.selectedIndex = state.annotations.length - 1;
      }
      syncUI();
      return;
    }

    const act = button.dataset.ann;
    if (["undo", "redo", "clear"].includes(act)) state.pending = null;
    if (act === "close" || act === "cancel") {
      closeAnnotator();
    } else if (act === "delete" && state.annotations[state.selectedIndex]) {
      pushHistory();
      state.annotations.splice(state.selectedIndex, 1);
      state.selectedIndex = Math.min(state.selectedIndex, state.annotations.length - 1);
      syncUI();
    } else if (act === "clear" && state.annotations.length) {
      pushHistory();
      state.annotations = [];
      state.selectedIndex = -1;
      syncUI();
    } else if (act === "undo" && state.past.length) {
      state.future.push(structuredClone(state.annotations));
      state.annotations = state.past.pop();
      state.selectedIndex = Math.min(state.selectedIndex, state.annotations.length - 1);
      syncUI();
    } else if (act === "redo" && state.future.length) {
      state.past.push(structuredClone(state.annotations));
      state.annotations = state.future.pop();
      state.selectedIndex = Math.min(state.selectedIndex, state.annotations.length - 1);
      syncUI();
    } else if (act === "download") {
      exportComposedPng();
    } else if (act === "apply") {
      closeInlineEditor(true);
      state.onApply?.(structuredClone(state.annotations));
      closeAnnotator();
    }
  });

  root.addEventListener("input", (e) => {
    const target = e.target;
    const selected = state.annotations[state.selectedIndex];
    if (target.dataset.ann === "text") {
      if (selected) selected.text = target.value;
      renderSvg();
      const label = state.container.querySelector(`[data-ann-select="${state.selectedIndex}"] .ann-item-label`);
      if (label && selected) label.textContent = `${t(selected.type)} · ${selected.text}`;
    } else if (target.dataset.ann === "desc") {
      if (selected) selected.description = target.value;
      renderSvg();
    } else if (target.dataset.ann === "customColor") {
      state.activeColor = target.dataset.cssColor || target.value;
      if (selected) selected.color = state.activeColor;
      syncUI();
    } else if (target.dataset.ann === "stroke") {
      state.stroke = Number(target.value);
      if (selected) selected.width = state.stroke;
      q("strokeOut").textContent = `${state.stroke} px`;
      renderSvg();
    } else if (target.dataset.ann === "fontSize") {
      state.fontSize = Number(target.value);
      if (selected) selected.fontSize = state.fontSize;
      q("fontSizeOut").textContent = `${state.fontSize} px`;
      renderSvg();
    }
  });
}

function exportComposedPng() {
  if (!state.baseImage) return;
  const canvas = document.createElement("canvas");
  canvas.width = state.naturalWidth;
  canvas.height = state.naturalHeight;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(state.baseImage, 0, 0, canvas.width, canvas.height);
  for (const item of state.annotations) {
    drawAnnotation(ctx, item, canvas.width, canvas.height);
  }
  const link = document.createElement("a");
  link.href = canvas.toDataURL("image/png");
  link.download = "imagem-anotada.png";
  link.click();
}

function closeAnnotator() {
  if (!state.isOpen) return;
  window.NuwellStudioColors?.closeColorPicker?.();
  state.isOpen = false;
  sessionId++;
  state.drag = null;
  state.pending = null;
  window.removeEventListener("resize", fitWorkspace);
  closeEditorContainer(
    CONTAINER_ID,
    ".block-studio--figure[open] [data-options-back], .block-studio--figure[open] [data-figure-annotate-editor]",
  );
  state.inlineTarget = null;
  state.onApply = null;
  state.onChange = null;
  const onClose = state.onClose;
  state.onClose = null;
  onClose?.();
}

export async function openTarget(target, options = {}) {
  const runId = ++sessionId;
  state.lang = resolveEditorLanguage(target);
  state.isOpen = true;
  state.tool = options.initialTool || "select";
  state.pending = null;
  state.activeStyle = options.initialStyle || "pill";
  state.activeColor = options.color || window.NuwellStudioColors?.accent?.() || "#256779";
  state.stroke = Number(options.stroke) || 4;
  state.fontSize = Number(options.fontSize) || 24;
  state.annotations = Array.isArray(options.annotations)
    ? options.annotations.map(normalizeAnnotation)
    : [];
  state.selectedIndex = -1;
  state.past = [];
  state.future = [];
  state.onApply = typeof options.onApply === "function" ? options.onApply : null;
  state.onChange = typeof options.onChange === "function" ? options.onChange : null;
  state.onClose = typeof options.onClose === "function" ? options.onClose : null;
  state.lastAnnotations = JSON.stringify(state.annotations);
  state.inlineTarget = options.inlineTarget instanceof HTMLElement ? options.inlineTarget : null;

  buildOverlay();
  showEditorContainer(CONTAINER_ID, closeAnnotator, {
    titleKey: "figure.annotate",
    title: { pt: TEXTS.pt.title, en: TEXTS.en.title },
    focusSelector: '[data-ann="close"]',
  });

  try {
    const src = target.currentSrc || target.src || target.getAttribute("src") || "";
    const img = await loadImage(src);
    if (!state.isOpen || runId !== sessionId) return;
    state.baseImage = img;
    state.naturalWidth = img.naturalWidth || img.width || 900;
    state.naturalHeight = img.naturalHeight || img.height || 520;
    const domImg = q("image");
    domImg.src = src;
    window.removeEventListener("resize", fitWorkspace);
    window.addEventListener("resize", fitWorkspace);
    requestAnimationFrame(() => {
      if (!state.isOpen || runId !== sessionId) return;
      fitWorkspace();
      syncUI();
    });
  } catch (err) {
    captureError(err, { scope: "imageAnnotator:open" });
    closeAnnotator();
  }
}

let runtimeSingleton = null;

export async function ensureImageAnnotatorRuntime() {
  if (runtimeSingleton) return runtimeSingleton;
  runtimeSingleton = {
    openTarget,
    close: closeAnnotator,
  };
  return runtimeSingleton;
}

export default { openTarget, close: closeAnnotator };
