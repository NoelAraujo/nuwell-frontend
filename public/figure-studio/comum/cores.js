/* Paletas e Seletor de Cor compartilhados pelos estúdios de blocos.
   Inclui roda de cores (anel de matiz + quadrado S/L), controle de transparência (0–100%)
   e campos explícitos HEX e HSL visíveis simultaneamente. */
(() => {
  if (window.NuwellStudioColors) return;
  const FALLBACK_ACCENT = "#256779";

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function hslToRgb(h, s, l) {
    const hue = ((Number(h) % 360) + 360) % 360;
    const sat = clamp(Number(s), 0, 100) / 100;
    const light = clamp(Number(l), 0, 100) / 100;
    const c = (1 - Math.abs(2 * light - 1)) * sat;
    const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
    const m = light - c / 2;
    let r = 0, g = 0, b = 0;
    if (hue < 60) [r, g, b] = [c, x, 0];
    else if (hue < 120) [r, g, b] = [x, c, 0];
    else if (hue < 180) [r, g, b] = [0, c, x];
    else if (hue < 240) [r, g, b] = [0, x, c];
    else if (hue < 300) [r, g, b] = [x, 0, c];
    else [r, g, b] = [c, 0, x];
    return [
      Math.round((r + m) * 255),
      Math.round((g + m) * 255),
      Math.round((b + m) * 255),
    ];
  }

  function rgbToHsl(r, g, b) {
    const rn = clamp(r, 0, 255) / 255;
    const gn = clamp(g, 0, 255) / 255;
    const bn = clamp(b, 0, 255) / 255;
    const max = Math.max(rn, gn, bn);
    const min = Math.min(rn, gn, bn);
    const l = (max + min) / 2;
    let h = 0;
    let s = 0;
    if (max !== min) {
      const d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      switch (max) {
        case rn:
          h = (gn - bn) / d + (gn < bn ? 6 : 0);
          break;
        case gn:
          h = (bn - rn) / d + 2;
          break;
        default:
          h = (rn - gn) / d + 4;
          break;
      }
      h /= 6;
    }
    return [Math.round(h * 360) % 360, Math.round(s * 100), Math.round(l * 100)];
  }

  function parseColorWithAlpha(value) {
    if (typeof value !== "string") return null;
    const input = value.trim();
    const hex = input.match(/^#([\da-f]{3}|[\da-f]{4}|[\da-f]{6}|[\da-f]{8})$/i);
    if (hex) {
      let digits = hex[1];
      if (digits.length === 3 || digits.length === 4) {
        digits = [...digits].map((d) => d + d).join("");
      }
      const r = Number.parseInt(digits.slice(0, 2), 16);
      const g = Number.parseInt(digits.slice(2, 4), 16);
      const b = Number.parseInt(digits.slice(4, 6), 16);
      const a = digits.length === 8 ? Math.round((Number.parseInt(digits.slice(6, 8), 16) / 255) * 100) : 100;
      return { r, g, b, a };
    }
    const rgbComma = input.match(
      /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+%?))?\s*\)$/i,
    );
    if (rgbComma) {
      const [r, g, b] = rgbComma.slice(1, 4).map(Number);
      if ([r, g, b].some((c) => !Number.isFinite(c) || c < 0 || c > 255)) return null;
      let a = 100;
      if (rgbComma[4] !== undefined) {
        const rawA = rgbComma[4];
        a = rawA.endsWith("%") ? Number(rawA.slice(0, -1)) : Number(rawA) * 100;
      }
      return { r: Math.round(r), g: Math.round(g), b: Math.round(b), a: clamp(Math.round(a), 0, 100) };
    }
    const rgbSpace = input.match(
      /^rgba?\(\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+%?))?\s*\)$/i,
    );
    if (rgbSpace) {
      const [r, g, b] = rgbSpace.slice(1, 4).map(Number);
      if ([r, g, b].some((c) => !Number.isFinite(c) || c < 0 || c > 255)) return null;
      let a = 100;
      if (rgbSpace[4] !== undefined) {
        const rawA = rgbSpace[4];
        a = rawA.endsWith("%") ? Number(rawA.slice(0, -1)) : Number(rawA) * 100;
      }
      return { r: Math.round(r), g: Math.round(g), b: Math.round(b), a: clamp(Math.round(a), 0, 100) };
    }
    const hslMatch = input.match(
      /^hsla?\(\s*([\d.]+)(?:deg)?\s*[,\s]\s*([\d.]+)%\s*[,\s]\s*([\d.]+)%(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/i,
    );
    if (hslMatch) {
      const [r, g, b] = hslToRgb(Number(hslMatch[1]), Number(hslMatch[2]), Number(hslMatch[3]));
      let a = 100;
      if (hslMatch[4] !== undefined) {
        const rawA = hslMatch[4];
        a = rawA.endsWith("%") ? Number(rawA.slice(0, -1)) : Number(rawA) * 100;
      }
      return { r, g, b, a: clamp(Math.round(a), 0, 100) };
    }
    return null;
  }

  function parseColor(value) {
    const parsed = parseColorWithAlpha(value);
    return parsed ? [parsed.r, parsed.g, parsed.b] : null;
  }

  function toHex(channels) {
    return `#${channels
      .slice(0, 3)
      .map((channel) => clamp(Math.round(channel), 0, 255).toString(16).padStart(2, "0"))
      .join("")}`;
  }

  function formatHex({ r, g, b, a = 100 }) {
    const base = toHex([r, g, b]);
    if (a >= 100) return base;
    const alphaHex = clamp(Math.round((a / 100) * 255), 0, 255)
      .toString(16)
      .padStart(2, "0");
    return `${base}${alphaHex}`;
  }

  function mix(color, destination, amount) {
    const source = parseColor(color);
    const target = parseColor(destination);
    if (!source || !target) return color;
    return toHex(source.map((channel, index) => channel * (1 - amount) + target[index] * amount));
  }

  function accent() {
    try {
      const value = getComputedStyle(document.documentElement).getPropertyValue("--accent").trim();
      const channels = parseColor(value);
      if (channels) return toHex(channels);
    } catch {
      /* página sem DOM ou token ainda indisponível */
    }
    return FALLBACK_ACCENT;
  }

  function luminance(channels) {
    const [red, green, blue] = channels.map((channel) => {
      const value = channel / 255;
      return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
  }

  function contrastText(color) {
    const channels = parseColor(color) || parseColor(accent());
    const light = luminance(channels);
    const blackRatio = (light + 0.05) / 0.05;
    const whiteRatio = 1.05 / (light + 0.05);
    return blackRatio >= whiteRatio ? "#000000" : "#ffffff";
  }

  function palette(kind) {
    const base = accent();
    const white = "#ffffff";
    const black = "#000000";
    switch (kind) {
      case "text":
        return [
          { label: "Destaque", color: base },
          { label: "Destaque escuro", color: mix(base, black, 0.28) },
          { label: "Destaque profundo", color: mix(base, black, 0.5) },
          { label: "Tinta", color: mix(base, black, 0.72) },
        ];
      case "background":
        return [
          { label: "Tom suave", color: mix(white, base, 0.08) },
          { label: "Tom claro", color: mix(white, base, 0.16) },
          { label: "Tom médio", color: mix(white, base, 0.28) },
          { label: "Destaque", color: base },
        ];
      case "annotation":
        return [
          { label: "Destaque", color: base },
          { label: "Destaque escuro", color: mix(base, black, 0.3) },
          { label: "Destaque claro", color: mix(white, base, 0.45) },
          { label: "Contraste", color: mix(base, contrastText(base), 0.18) },
        ];
      default:
        return [];
    }
  }

  function escapeAttr(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/"/g, "&quot;")
      .replace(/</g, "&lt;");
  }

  function colorsMatch(a, b) {
    const ca = parseColorWithAlpha(a);
    const cb = parseColorWithAlpha(b);
    if (!ca || !cb) return String(a).toLowerCase() === String(b).toLowerCase();
    return ca.r === cb.r && ca.g === cb.g && ca.b === cb.b;
  }

  /* Linha única de cor: chip (abre a roda) + presets compactos + HEX.
     Compartilhada por todos os estúdios — o gatilho é o chip, nunca o label.
     `items` (opcional) substitui a paleta padrão de `kind`.
     `swatchAttrs` devolve atributos SEM class (use `swatchClass`).
     `extra` entra na linha (controles pequenos); `footer` fica abaixo (ações). */
  function resolveToken(value) {
    if (typeof value !== "string") return accent();
    const trimmed = value.trim();
    const match = /^var\(--harmonia-(text|background|annotation)-([0-3])\)$/.exec(trimmed);
    if (!match) return trimmed || accent();
    const cssVar = `--harmonia-${match[1]}-${match[2]}`;
    if (typeof document !== "undefined") {
      const resolved = getComputedStyle(document.documentElement).getPropertyValue(cssVar).trim();
      if (resolved) return resolved;
    }
    const items = palette(match[1]);
    return items[Number(match[2])]?.color || accent();
  }

  function colorLine(options = {}) {
    const {
      kind = "text",
      items = null,
      value = "",
      label = "",
      inputAttrs = "",
      swatchClass = "studio-swatch",
      swatchAttrs = () => "",
      triggerAttrs = "",
      extra = "",
      footer = "",
      showHex = true,
    } = options;
    const current = resolveToken(value || accent());
    const parsed =
      parseColorWithAlpha(current) ||
      parseColorWithAlpha(accent()) ||
      { r: 37, g: 103, b: 121, a: 100 };
    const hex6 = toHex([parsed.r, parsed.g, parsed.b]);
    const cssColor = parsed.a < 100 ? formatHex(parsed) : hex6;
    const list = items || palette(kind);
    const swatches = list
      .map((item, index) => {
        const attrs = swatchAttrs(item, index);
        const token = `var(--harmonia-${kind}-${index})`;
        const isActive = value === token || colorsMatch(cssColor, item.color);
        return `<button type="button" class="${swatchClass}"${attrs ? ` ${attrs}` : ""} style="--studio-swatch-color:${item.color};--studio-swatch-ink:${contrastText(item.color)}" title="${escapeAttr(item.label || item.color)}" aria-label="${escapeAttr(item.label || item.color)}" aria-pressed="${isActive}"></button>`;
      })
      .join("");
    const row = `<div class="studio-color-field studio-color-line" role="group"${label ? ` aria-label="${escapeAttr(label)}"` : ""}><label class="studio-color-custom studio-color-custom--trigger"${triggerAttrs ? ` ${triggerAttrs}` : ""} style="--custom-color-preview:${cssColor}" title="${escapeAttr(label || "Cor")}"><input type="color" value="${escapeAttr(hex6)}"${inputAttrs ? ` ${inputAttrs}` : ""} data-css-color="${escapeAttr(cssColor)}" data-alpha="${parsed.a}" aria-label="${escapeAttr(label || "Cor")}"></label><span class="studio-color-divider" aria-hidden="true"></span>${swatches}${showHex ? `<span class="studio-color-hex" data-studio-color-hex>${formatHex(parsed)}</span>` : ""}${extra}</div>`;
    return row + footer;
  }

  /* ── Seletor de Cor com Roda de Cores, Transparência, HEX e HSL ─────────── */
  const PICKER_STRINGS = {
    pt: {
      title: "Seletor de cor",
      wheel: "Roda de cores e saturação/luminosidade",
      alpha: "Transparência",
      opacity: "Opacidade",
      hex: "HEX",
      hue: "H (°)",
      sat: "S (%)",
      light: "L (%)",
      alphaShort: "A (%)",
      eyedropper: "Conta-gotas",
      close: "Fechar",
    },
    en: {
      title: "Color picker",
      wheel: "Color wheel and saturation/lightness",
      alpha: "Transparency",
      opacity: "Opacity",
      hex: "HEX",
      hue: "H (°)",
      sat: "S (%)",
      light: "L (%)",
      alphaShort: "A (%)",
      eyedropper: "Eyedropper",
      close: "Close",
    },
  };

  let activePopover = null;
  let activeInput = null;
  let cleanupListeners = null;

  function locale() {
    const lang = window.NuwellI18n?.getLocale?.() || document.documentElement.lang || "pt";
    return lang.startsWith("en") ? "en" : "pt";
  }

  function tr(key) {
    const dict = PICKER_STRINGS[locale()] || PICKER_STRINGS.pt;
    return dict[key] || PICKER_STRINGS.pt[key] || key;
  }

  function closeColorPicker() {
    cleanupListeners?.();
    cleanupListeners = null;
    activePopover?.remove();
    activePopover = null;
    activeInput = null;
  }

  const WHEEL_SIZE = 188;
  const WHEEL_CENTER = WHEEL_SIZE / 2;
  const RING_OUTER = WHEEL_SIZE / 2 - 4;
  const RING_INNER = RING_OUTER - 18;
  const BOX_HALF = Math.floor((RING_INNER - 6) / Math.SQRT2);
  const BOX_MIN = WHEEL_CENTER - BOX_HALF;
  const BOX_SIZE = BOX_HALF * 2;

  function drawColorWheel(canvas, h, s, l) {
    const ctx = canvas.getContext("2d");
    const width = canvas.width;
    const height = canvas.height;
    ctx.clearRect(0, 0, width, height);

    // 1. Anel externo de matiz (Hue 0..360°)
    for (let angle = 0; angle < 360; angle += 1) {
      const start = ((angle - 0.8) * Math.PI) / 180;
      const end = ((angle + 1.2) * Math.PI) / 180;
      ctx.beginPath();
      ctx.arc(WHEEL_CENTER, WHEEL_CENTER, (RING_OUTER + RING_INNER) / 2, start, end);
      ctx.strokeStyle = `hsl(${angle}, 100%, 50%)`;
      ctx.lineWidth = RING_OUTER - RING_INNER;
      ctx.stroke();
    }

    // 2. Quadrado interno de Saturação (eixo X: 0→100%) e Luminosidade (eixo Y: 100→0%)
    const img = ctx.createImageData(BOX_SIZE, BOX_SIZE);
    const data = img.data;
    for (let py = 0; py < BOX_SIZE; py++) {
      const lightVal = 100 - (py / (BOX_SIZE - 1)) * 100;
      for (let px = 0; px < BOX_SIZE; px++) {
        const satVal = (px / (BOX_SIZE - 1)) * 100;
        const [r, g, b] = hslToRgb(h, satVal, lightVal);
        const idx = (py * BOX_SIZE + px) * 4;
        data[idx] = r;
        data[idx + 1] = g;
        data[idx + 2] = b;
        data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, BOX_MIN, BOX_MIN);
    ctx.strokeStyle = "rgba(15, 23, 42, 0.18)";
    ctx.lineWidth = 1;
    ctx.strokeRect(BOX_MIN - 0.5, BOX_MIN - 0.5, BOX_SIZE + 1, BOX_SIZE + 1);

    // 3. Indicador no anel de matiz
    const rad = (h * Math.PI) / 180;
    const ringR = (RING_OUTER + RING_INNER) / 2;
    const hx = WHEEL_CENTER + Math.cos(rad) * ringR;
    const hy = WHEEL_CENTER + Math.sin(rad) * ringR;
    ctx.beginPath();
    ctx.arc(hx, hy, 7, 0, Math.PI * 2);
    ctx.fillStyle = `hsl(${h}, 100%, 50%)`;
    ctx.fill();
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = "#ffffff";
    ctx.stroke();
    ctx.lineWidth = 1;
    ctx.strokeStyle = "rgba(0,0,0,0.35)";
    ctx.stroke();

    // 4. Indicador no quadrado S/L
    const sx = BOX_MIN + (clamp(s, 0, 100) / 100) * BOX_SIZE;
    const sy = BOX_MIN + ((100 - clamp(l, 0, 100)) / 100) * BOX_SIZE;
    const [cr, cg, cb] = hslToRgb(h, s, l);
    ctx.beginPath();
    ctx.arc(sx, sy, 6.5, 0, Math.PI * 2);
    ctx.fillStyle = `rgb(${cr}, ${cg}, ${cb})`;
    ctx.fill();
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = "#ffffff";
    ctx.stroke();
    ctx.lineWidth = 1;
    ctx.strokeStyle = "rgba(0,0,0,0.4)";
    ctx.stroke();
  }

  function openColorPicker(input) {
    if (!(input instanceof HTMLInputElement)) return;
    if (activeInput === input && activePopover?.isConnected) {
      closeColorPicker();
      return;
    }
    closeColorPicker();
    activeInput = input;

    const initialRaw = input.dataset.cssColor || input.value || accent();
    const parsed = parseColorWithAlpha(initialRaw) || parseColorWithAlpha(accent()) || { r: 37, g: 103, b: 121, a: 100 };
    const bgAlphaInput = input
      .closest(".tool-content, .studio-controls, #panel-content")
      ?.querySelector('[data-field="bgAlpha"]');
    if (bgAlphaInput && input.dataset.field === "background") {
      const parsedBgAlpha = Number(bgAlphaInput.value);
      if (Number.isFinite(parsedBgAlpha)) parsed.a = clamp(Math.round(parsedBgAlpha), 0, 100);
    } else if (input.dataset.alpha !== undefined) {
      const savedAlpha = Number(input.dataset.alpha);
      if (Number.isFinite(savedAlpha)) parsed.a = clamp(Math.round(savedAlpha), 0, 100);
    }

    let [h, s, l] = rgbToHsl(parsed.r, parsed.g, parsed.b);
    const allowAlpha = input.dataset.colorAlpha !== "false";
    let a = allowAlpha ? parsed.a : 100;

    const hostDialog = input.closest("dialog[open]") || document.body;
    const popover = document.createElement("div");
    popover.className = "nuwell-color-popover";
    popover.dataset.nuwellColorPicker = "";
    popover.setAttribute("role", "dialog");
    popover.setAttribute("aria-label", tr("title"));

    const supportsEyeDropper = typeof window.EyeDropper === "function";
    const quickSwatches = [
      accent(),
      "#162d3a",
      "#243c30",
      "#17833f",
      "#d97706",
      "#d03b3b",
      "#8155e4",
      "#ffffff",
    ];

    popover.innerHTML = `
      <header class="ncp-head">
        <span class="ncp-preview" data-ncp="preview"><i data-ncp="previewFill"></i></span>
        <strong class="ncp-title">${tr("title")}</strong>
        ${supportsEyeDropper ? `<button type="button" class="ncp-icon-btn" data-ncp="eyedropper" title="${tr("eyedropper")}" aria-label="${tr("eyedropper")}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m2 22 1-1h3l9-9M3 21v-3l9-9m3-3 3-3a2.1 2.1 0 0 1 3 3l-3 3m-4-4 4 4"/></svg></button>` : ""}
        <button type="button" class="ncp-icon-btn" data-ncp="close" title="${tr("close")}" aria-label="${tr("close")}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg></button>
      </header>
      <div class="ncp-wheel-wrap">
        <canvas class="ncp-wheel" data-ncp="wheel" width="${WHEEL_SIZE}" height="${WHEEL_SIZE}" aria-label="${tr("wheel")}"></canvas>
      </div>
      <label class="ncp-alpha-row">
        <span>${tr("opacity")} <output data-ncp="alphaOut">${a}%</output></span>
        <div class="ncp-alpha-track" data-ncp="alphaTrack">
          <span class="ncp-alpha-thumb" data-ncp="alphaThumb" aria-hidden="true"></span>
          <input type="range" min="0" max="100" step="1" value="${a}" data-ncp="alphaRange" aria-label="${tr("alpha")}" />
        </div>
      </label>
      <div class="ncp-fields">
        <label class="ncp-field ncp-field--hex">
          <span>${tr("hex")}</span>
          <input type="text" data-ncp="hex" spellcheck="false" maxlength="9" value="${formatHex({ ...parsed, a })}" aria-label="${tr("hex")}" />
        </label>
        <label class="ncp-field">
          <span>${tr("hue")}</span>
          <input type="number" min="0" max="360" step="1" data-ncp="h" value="${h}" aria-label="${tr("hue")}" />
        </label>
        <label class="ncp-field">
          <span>${tr("sat")}</span>
          <input type="number" min="0" max="100" step="1" data-ncp="s" value="${s}" aria-label="${tr("sat")}" />
        </label>
        <label class="ncp-field">
          <span>${tr("light")}</span>
          <input type="number" min="0" max="100" step="1" data-ncp="l" value="${l}" aria-label="${tr("light")}" />
        </label>
        <label class="ncp-field">
          <span>${tr("alphaShort")}</span>
          <input type="number" min="0" max="100" step="1" data-ncp="a" value="${a}" aria-label="${tr("alphaShort")}" />
        </label>
      </div>
      <div class="ncp-swatches">
        ${quickSwatches
          .map(
            (color) =>
              `<button type="button" class="ncp-swatch" data-ncp-swatch="${color}" style="--ncp-swatch:${color}" aria-label="${color}" title="${color}"></button>`,
          )
          .join("")}
      </div>
    `;

    hostDialog.append(popover);
    activePopover = popover;

    const q = (name) => popover.querySelector(`[data-ncp="${name}"]`);
    const wheel = q("wheel");
    const previewFill = q("previewFill");
    const alphaTrack = q("alphaTrack");
    const alphaThumb = q("alphaThumb");
    const alphaRange = q("alphaRange");
    const alphaOut = q("alphaOut");
    const hexInput = q("hex");
    const hInput = q("h");
    const sInput = q("s");
    const lInput = q("l");
    const aInput = q("a");
    if (!allowAlpha) {
      alphaTrack.closest("label").hidden = true;
      aInput.closest("label").hidden = true;
    }

    function positionPopover() {
      const anchor = input.closest(".studio-color-custom, .ann-custom-color, .selection-color, label") || input;
      const anchorRect = anchor.getBoundingClientRect();
      const hostRect =
        hostDialog === document.body
          ? { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight }
          : hostDialog.getBoundingClientRect();
      const popW = popover.offsetWidth || 308;
      const popH = popover.offsetHeight || 390;
      let left = anchorRect.left - hostRect.left;
      let top = anchorRect.bottom - hostRect.top + 6;
      if (left + popW > hostRect.width - 10) left = Math.max(10, hostRect.width - popW - 10);
      if (top + popH > hostRect.height - 10) top = Math.max(10, anchorRect.top - hostRect.top - popH - 6);
      left = Math.min(left, hostRect.width - popW - 10);
      top = Math.min(top, hostRect.height - popH - 10);
      popover.style.left = `${Math.round(Math.max(8, left))}px`;
      popover.style.top = `${Math.round(Math.max(8, top))}px`;
    }

    function commitToInput(sourceControl = "", exactColor = null) {
      if (!allowAlpha) a = 100;
      const [r, g, b] = exactColor
        ? [exactColor.r, exactColor.g, exactColor.b]
        : hslToRgb(h, s, l);
      const hex6 = toHex([r, g, b]);
      const fullHex = formatHex({ r, g, b, a });
      const cssColor = a < 100 ? fullHex : hex6;

      drawColorWheel(wheel, h, s, l);
      previewFill.style.background = `rgba(${r}, ${g}, ${b}, ${a / 100})`;
      alphaTrack.style.setProperty("--ncp-rgb", `${r}, ${g}, ${b}`);
      alphaOut.textContent = `${a}%`;
      const thumbPct = clamp(a, 0, 100);
      alphaThumb.style.left = `calc(${thumbPct}% + ${(1 - thumbPct / 50) * 8}px)`;

      if (sourceControl !== "hex" && document.activeElement !== hexInput) {
        hexInput.value = fullHex;
      }
      if (sourceControl !== "hsl") {
        if (document.activeElement !== hInput) hInput.value = String(h);
        if (document.activeElement !== sInput) sInput.value = String(s);
        if (document.activeElement !== lInput) lInput.value = String(l);
      }
      if (sourceControl !== "alpha") {
        alphaRange.value = String(a);
        if (document.activeElement !== aInput) aInput.value = String(a);
      }

      input.dataset.alpha = String(a);
      input.dataset.cssColor = cssColor;
      input.value = hex6;
      const trigger = input.closest(".studio-color-custom--trigger, .studio-color-custom");
      if (trigger) trigger.style.setProperty("--custom-color-preview", cssColor);
      const colorLine = input.closest(".studio-color-line");
      const hexLabel = colorLine?.querySelector("[data-studio-color-hex]");
      if (hexLabel) hexLabel.textContent = fullHex;
      colorLine?.querySelectorAll(".studio-swatch").forEach((btn) => {
        const swatchColor =
          btn.dataset.color ||
          btn.dataset.value ||
          btn.style.getPropertyValue("--studio-swatch-color");
        if (swatchColor) btn.setAttribute("aria-pressed", String(colorsMatch(cssColor, swatchColor)));
      });

      if (bgAlphaInput && input.dataset.field === "background") {
        bgAlphaInput.value = String(a);
        bgAlphaInput.dispatchEvent(new Event("input", { bubbles: true }));
      }
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
    }

    drawColorWheel(wheel, h, s, l);
    const [r0, g0, b0] = hslToRgb(h, s, l);
    previewFill.style.background = `rgba(${r0}, ${g0}, ${b0}, ${a / 100})`;
    alphaTrack.style.setProperty("--ncp-rgb", `${r0}, ${g0}, ${b0}`);
    positionPopover();

    // Interação na roda de cores (anel externo = Hue, quadrado interno = S/L)
    let wheelMode = null;
    function updateFromWheelEvent(e) {
      const rect = wheel.getBoundingClientRect();
      const scaleX = WHEEL_SIZE / (rect.width || WHEEL_SIZE);
      const scaleY = WHEEL_SIZE / (rect.height || WHEEL_SIZE);
      const x = (e.clientX - rect.left) * scaleX;
      const y = (e.clientY - rect.top) * scaleY;
      const dx = x - WHEEL_CENTER;
      const dy = y - WHEEL_CENTER;
      const radius = Math.hypot(dx, dy);

      if (!wheelMode) {
        wheelMode = radius >= RING_INNER - 4 ? "ring" : "box";
      }
      if (wheelMode === "ring") {
        h = Math.round(((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360);
      } else {
        s = clamp(Math.round(((x - BOX_MIN) / BOX_SIZE) * 100), 0, 100);
        l = clamp(Math.round((1 - (y - BOX_MIN) / BOX_SIZE) * 100), 0, 100);
      }
      commitToInput("wheel");
    }

    wheel.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      wheelMode = null;
      wheel.setPointerCapture(e.pointerId);
      updateFromWheelEvent(e);
    });
    wheel.addEventListener("pointermove", (e) => {
      if (!wheelMode) return;
      e.preventDefault();
      updateFromWheelEvent(e);
    });
    const endWheel = () => {
      wheelMode = null;
    };
    wheel.addEventListener("pointerup", endWheel);
    wheel.addEventListener("pointercancel", endWheel);

    alphaRange.addEventListener("input", () => {
      a = clamp(Number(alphaRange.value) || 0, 0, 100);
      aInput.value = String(a);
      commitToInput("alpha");
    });

    aInput.addEventListener("input", () => {
      const next = Number(aInput.value);
      if (!Number.isFinite(next)) return;
      a = clamp(Math.round(next), 0, 100);
      alphaRange.value = String(a);
      commitToInput("alpha");
    });

    const onHslInput = () => {
      const nh = Number(hInput.value);
      const ns = Number(sInput.value);
      const nl = Number(lInput.value);
      if (Number.isFinite(nh)) h = ((Math.round(nh) % 360) + 360) % 360;
      if (Number.isFinite(ns)) s = clamp(Math.round(ns), 0, 100);
      if (Number.isFinite(nl)) l = clamp(Math.round(nl), 0, 100);
      commitToInput("hsl");
    };
    hInput.addEventListener("input", onHslInput);
    sInput.addEventListener("input", onHslInput);
    lInput.addEventListener("input", onHslInput);

    hexInput.addEventListener("input", () => {
      const raw = hexInput.value.trim();
      const normalized = raw.startsWith("#") ? raw : `#${raw}`;
      const next = parseColorWithAlpha(normalized);
      if (!next) return;
      [h, s, l] = rgbToHsl(next.r, next.g, next.b);
      if (normalized.length === 9 || normalized.length === 5) a = next.a;
      commitToInput("hex", next);
    });

    popover.addEventListener("click", async (e) => {
      const swatch = e.target.closest("[data-ncp-swatch]");
      if (swatch) {
        const next = parseColorWithAlpha(swatch.dataset.ncpSwatch);
        if (next) {
          [h, s, l] = rgbToHsl(next.r, next.g, next.b);
          hexInput.value = formatHex({ ...next, a });
          commitToInput("swatch", next);
        }
        return;
      }
      const btn = e.target.closest("[data-ncp]");
      if (!btn) return;
      if (btn.dataset.ncp === "close") {
        closeColorPicker();
      } else if (btn.dataset.ncp === "eyedropper" && supportsEyeDropper) {
        try {
          const result = await new window.EyeDropper().open();
          const next = parseColorWithAlpha(result?.sRGBHex);
          if (next) {
            [h, s, l] = rgbToHsl(next.r, next.g, next.b);
            hexInput.value = formatHex({ ...next, a });
            commitToInput("eyedropper", next);
          }
        } catch {
          /* usuário cancelou o conta-gotas */
        }
      }
    });

    const onDocPointerDown = (e) => {
      if (popover.contains(e.target) || e.target === input || input.closest("label")?.contains(e.target)) return;
      closeColorPicker();
    };
    const onDocKeyDown = (e) => {
      if (e.key === "Escape" && activePopover) {
        e.preventDefault();
        e.stopPropagation();
        closeColorPicker();
      }
    };
    document.addEventListener("pointerdown", onDocPointerDown, true);
    document.addEventListener("keydown", onDocKeyDown, true);
    window.addEventListener("resize", positionPopover);
    cleanupListeners = () => {
      document.removeEventListener("pointerdown", onDocPointerDown, true);
      document.removeEventListener("keydown", onDocKeyDown, true);
      window.removeEventListener("resize", positionPopover);
    };
  }

  if (typeof document !== "undefined") {
    document.addEventListener(
      "click",
      (event) => {
        const target = event.target;
        // Só o input de cor ou o chip (--trigger) abrem a roda.
        // Labels comuns (texto + input) não disparam o picker.
        const colorInput =
          target instanceof HTMLInputElement && target.type === "color"
            ? target
            : target.closest?.(".studio-color-custom--trigger, .ann-custom-color, .selection-color")?.querySelector?.('input[type="color"]');
        if (!colorInput || colorInput.disabled) return;
        event.preventDefault();
        openColorPicker(colorInput);
      },
      true,
    );
  }

  window.NuwellStudioColors = Object.freeze({
    accent,
    palette,
    resolveToken,
    colorLine,
    contrastText,
    parseColor,
    parseColorWithAlpha,
    rgbToHsl,
    hslToRgb,
    formatHex,
    openColorPicker,
    closeColorPicker,
    closeColorPickerFor: (root) => { if (activeInput && root.contains(activeInput)) closeColorPicker(); },
  });
})();
