import { formatPlotLabel } from './plotLabels.js';
const STYLE_TYPES = new Set(["scatter", "scattergl", "scatterpolar", "scatter3d"]);
const POSITIONS = new Set(["top-right", "top-left", "bottom-right", "bottom-left", "right", "bottom"]);
const SCALES = new Set(["linear", "log"]);
const CAMERAS = {
  isometric: { eye: { x: 1.7, y: 1.7, z: 1.3 }, up: { x: 0, y: 0, z: 1 }, projection: { type: "orthographic" } },
  top: { eye: { x: 0, y: 0, z: 2.5 }, up: { x: 0, y: 1, z: 0 }, projection: { type: "orthographic" } },
  front: { eye: { x: 0, y: -2.5, z: 0 }, up: { x: 0, y: 0, z: 1 }, projection: { type: "orthographic" } },
  side: { eye: { x: 2.5, y: 0, z: 0 }, up: { x: 0, y: 0, z: 1 }, projection: { type: "orthographic" } },
};
const EDITORIAL_COLORS = { background: "#ffffff", mesh: "#243c30", accent: "#256779" };
const BLUEPRINT_COLORS = { background: "#0b1824", mesh: "#7eb3ff", accent: "#e6ad54" };
const ROTATION_SPEEDS = { slow: 0.18, normal: 0.32, fast: 0.58 };

/** Apply user presentation preferences to an already rendered Plotly figure. */
export async function configurePresentation(container, plotly, settings = {}, candidate = {}) {
  if (!container || typeof plotly?.relayout !== "function" || typeof plotly?.restyle !== "function") {
    throw new TypeError("configurePresentation requer container e API Plotly.");
  }
  const layout = container.layout || {};
  const traces = container.data || [];
  const scene = Boolean(layout.scene || traces.some((trace) => trace.type === "scatter3d" || trace.scene));
  const cartesian = !scene && candidate.type !== "matrix_heatmap" && traces.some((trace) => trace.xaxis !== undefined || trace.yaxis !== undefined || Array.isArray(trace.x) || Array.isArray(trace.y));
  const curves = traces.map((trace, index) => ({ trace, index })).filter(({ trace }) =>
    STYLE_TYPES.has(trace.type || "scatter") && trace.showlegend !== false && trace.visible !== "legendonly" && trace.visible !== false &&
    (trace.mode || "lines").split("+").includes("lines")
  );
  const keys = semanticKeys(curves);
  // Keep the series identity based on the original renderer name.
  for (const { trace, index } of curves) {
    const name = formatPlotLabel(trace.name);
    if (name !== trace.name) await plotly.restyle(container, { name }, [index]);
  }
  const series = curves.map(({ trace }, index) => ({
    key: keys[index], name: String(trace.name || "Série"),
    color: colorHex(trace.line?.color || trace.marker?.color), width: finiteWidth(trace.line?.width),
    dash: normalizeDash(trace.line?.dash), visible: trace.visible !== false && trace.visible !== "legendonly",
    markers: (trace.mode || "lines").split("+").includes("markers"),
  }));
  const capabilities = { plotly: true, cartesian, scene, curves: curves.length > 0, compare: cartesian && curves.length > 1, legend: (container._fullData || traces).some(trace => trace.showlegend === true) };

  const update = {};
  const partialRanges = [];
  const position = POSITIONS.has(settings.legendPosition) ? settings.legendPosition : "top-right";
  update.legend = { ...layout.legend, ...legendPlacement(position) };
  if (settings.hoverMode !== undefined) {
    const mode = ["closest", "compare", "none"].includes(settings.hoverMode) ? settings.hoverMode : "closest";
    update[scene ? "scene.hovermode" : "hovermode"] = mode === "none" ? false : mode === "compare" ? (capabilities.compare ? "x unified" : "closest") : mode;
  }
  if ((cartesian || scene) && settings.hoverPrecision !== undefined) {
    const precision = Number.isInteger(settings.hoverPrecision) && settings.hoverPrecision >= 0 && settings.hoverPrecision <= 8 ? `.${settings.hoverPrecision}f` : null;
    if (precision) { update[scene ? "scene.xaxis.hoverformat" : "xaxis.hoverformat"] = precision; update[scene ? "scene.yaxis.hoverformat" : "yaxis.hoverformat"] = precision; if (scene) update["scene.zaxis.hoverformat"] = precision; }
  }
  if (cartesian && settings.dragMode !== undefined) update.dragmode = ["zoom", "pan"].includes(settings.dragMode) ? settings.dragMode : "zoom";

  const axisNames = ["X", "Y", "Z"];
  for (const axisName of cartesian || scene ? axisNames : []) {
    const axis = axisName.toLowerCase();
    if (axis === "z" && !scene) continue;
    const prefix = scene ? `scene.${axis}axis` : `${axis}axis`;
    const title = String(settings[`axis${axisName}Title`] ?? "").trim();
    const unit = String(settings[`axis${axisName}Unit`] ?? "").trim();
    const detected = layoutAxisTitle(layout, axis, scene) || String(candidate?.vars?.[axisName === "X" ? 0 : axisName === "Y" ? 1 : 2] || "");
    const baseLabel = title || detected;
    const label = unit && baseLabel ? `${baseLabel} (${unit})` : baseLabel || unit;
    if (label) update[`${prefix}.title.text`] = label;
    const scale = SCALES.has(settings[`axis${axisName}Scale`]) ? settings[`axis${axisName}Scale`] : "linear";
    update[`${prefix}.type`] = scale === "log" ? "log" : "linear";
    if (scale === "log") {
      const values = axisValues(traces, axis, scene);
      if (!values.some((value) => value > 0)) throw new Error(`Escala logarítmica no eixo ${axisName} requer ao menos um dado positivo.`);
      const explicitRange = requestedRange(settings, axisName);
      if (explicitRange?.some((value) => value !== null && value <= 0)) throw new Error(`Os limites do eixo ${axisName} precisam ser positivos na escala logarítmica.`);
      if (!explicitRange) {
        // The existing Plotly range is often a linear automatic range (for example
        // [-6, 6]); treating it as log coordinates would produce a false viewport.
        update[`${prefix}.range`] = null;
        update[`${prefix}.autorange`] = true;
      } else {
        const converted = explicitRange.map((value) => value === null ? null : Math.log10(value));
        if (converted.includes(null)) {
          // Let Plotly measure the automatic end, then fix a finite pair. Keeping
          // null in a log range can lose the manual bound on subsequent relayouts.
          update[`${prefix}.range`] = null;
          update[`${prefix}.autorange`] = true;
          partialRanges.push({ prefix, axis, converted, values, logarithmic: true });
        } else {
          update[`${prefix}.range`] = converted;
          update[`${prefix}.autorange`] = false;
        }
      }
    } else {
      const range = requestedRange(settings, axisName);
      if (range?.includes(null)) {
        update[`${prefix}.range`] = null;
        update[`${prefix}.autorange`] = true;
        partialRanges.push({ prefix, axis, converted: range, values: axisValues(traces, axis, scene), logarithmic: false });
      } else if (range) {
        update[`${prefix}.range`] = range;
        update[`${prefix}.autorange`] = false;
      }
    }
  }

  const cameraName = CAMERAS[settings.cameraView] ? settings.cameraView : "isometric";
  const sceneTheme = scene ? resolveSceneTheme(settings) : null;
  const savedCamera = settings.camera3d;
  const validVector = vector => vector && ['x', 'y', 'z'].every(axis => typeof vector[axis] === 'number' && Number.isFinite(vector[axis]));
  const camera = savedCamera && validVector(savedCamera.eye) && validVector(savedCamera.center) && validVector(savedCamera.up)
    ? savedCamera : CAMERAS[cameraName];
  if (scene) update["scene.camera"] = camera === savedCamera
    ? { ...Object.fromEntries(["eye", "center", "up"].map(key => [key, { x: camera[key].x, y: camera[key].y, z: camera[key].z }])), ...(camera.projection?.type === "orthographic" || camera.projection?.type === "perspective" ? { projection: { type: camera.projection.type } } : {}) }
    : structuredClone(camera);
  if (sceneTheme) {
    const isLight = isLightHex(sceneTheme.background);
    update.paper_bgcolor = "rgba(0,0,0,0)";
    update.plot_bgcolor = "rgba(0,0,0,0)";
    update["scene.bgcolor"] = "rgba(0,0,0,0)";
    update["font.color"] = hexToRgba(sceneTheme.mesh, isLight ? 0.85 : 0.88);
    for (const axis of ["x", "y", "z"]) {
      const prefix = `scene.${axis}axis`;
      update[`${prefix}.showbackground`] = false;
      update[`${prefix}.gridcolor`] = hexToRgba(sceneTheme.mesh, isLight ? 0.14 : 0.24);
      update[`${prefix}.zerolinecolor`] = hexToRgba(sceneTheme.accent, isLight ? 0.88 : 0.82);
      update[`${prefix}.linecolor`] = hexToRgba(sceneTheme.mesh, isLight ? 0.28 : 0.34);
      update[`${prefix}.color`] = hexToRgba(sceneTheme.mesh, isLight ? 0.72 : 0.78);
      update[`${prefix}.tickfont.color`] = hexToRgba(sceneTheme.mesh, isLight ? 0.72 : 0.78);
      update[`${prefix}.title.font.color`] = sceneTheme.accent;
    }
  }
  if (position === "bottom") update["margin.b"] = Math.max(96, Number(layout.margin?.b || 0));
  if (Object.keys(update).length) await plotly.relayout(container, update);
  if (sceneTheme) {
    const isLight = isLightHex(sceneTheme.background);
    const surfaceScale = buildSurfaceScale(sceneTheme, isLight);
    for (let index = 0; index < traces.length; index++) {
      const trace = traces[index];
      if (trace.type === "surface") {
        await plotly.restyle(container, {
          colorscale: [surfaceScale],
          opacity: isLight ? 0.82 : 0.86,
          "contours.x.show": true,
          "contours.x.color": hexToRgba(sceneTheme.mesh, isLight ? 0.48 : 0.56),
          "contours.x.width": 1.5,
          "contours.y.show": true,
          "contours.y.color": hexToRgba(sceneTheme.mesh, isLight ? 0.36 : 0.44),
          "contours.y.width": 1.5,
          "colorbar.tickfont.color": hexToRgba(sceneTheme.mesh, isLight ? 0.76 : 0.82),
        }, [index]);
      } else if (trace.type === "scatter3d") {
        const defaultColor = index % 2 === 0 ? sceneTheme.accent : sceneTheme.mesh;
        await plotly.restyle(container, {
          "line.color": defaultColor,
          "marker.color": defaultColor,
        }, [index]);
      }
    }
  }
  if (partialRanges.length) {
    const bounds = {};
    for (const { prefix, axis, converted, values, logarithmic } of partialRanges) {
      const resolved = scene ? container._fullLayout?.scene?.[`${axis}axis`] : container._fullLayout?.[`${axis}axis`];
      const points = logarithmic ? values.filter(v => v > 0).map(Math.log10) : values;
      const extent = points.reduce(([min, max], n) => [Math.min(min, n), Math.max(max, n)], [Infinity, -Infinity]);
      const measured = resolved?.range || extent;
      const span = Math.max(1, measured[1] - measured[0]);
      const range = converted.map((value, i) => value ?? measured[i]);
      if (range[0] >= range[1]) {
        if (converted[0] === null) range[0] = range[1] - span;
        else range[1] = range[0] + span;
      }
      bounds[`${prefix}.range`] = range;
      bounds[`${prefix}.autorange`] = false;
    }
    await plotly.relayout(container, bounds);
  }


  const styleUpdates = [];
  curves.forEach(({ trace, index }, i) => {
    const style = settings.seriesStyles?.[keys[i]];
    if (!style || typeof style !== "object") return;
    const line = { ...(trace.line || {}) };
    const marker = { ...(trace.marker || {}) };
    let changed = false;
    if (typeof style.color === "string" && /^#[\da-f]{3}(?:[\da-f]{3})?(?:[\da-f]{2})?$/i.test(style.color)) { line.color = style.color; marker.color = style.color; changed = true; }
    if (Number.isFinite(style.width) && style.width >= 1 && style.width <= 8) { line.width = style.width; changed = true; }
    if (["solid", "dash", "dot"].includes(style.dash)) { line.dash = style.dash; changed = true; }
    if (changed) styleUpdates.push({ index, line, marker });
    if (typeof style.visible === "boolean") styleUpdates.push({ index, visible: style.visible });
    if (typeof style.markers === "boolean") styleUpdates.push({ index, mode: style.markers ? addMode(trace.mode, "markers") : removeMode(trace.mode, "markers") });
  });
  for (const item of styleUpdates) {
    const { index, ...rest } = item;
    await plotly.restyle(container, rest, [index]);
  }

  // Capture the fully configured viewport. Reset only restores view state and leaves
  // titles, legend, trace styling, hover and other appearance settings intact.
  const appliedLayout = container.layout || layout;
  const initialView = captureView(container._fullLayout || appliedLayout, scene, cameraName);
  const rotation = scene && settings.autoRotate === true
    ? startSceneRotation(container, plotly, cameraName, settings.autoRotateSpeed)
    : null;
  return {
    series, capabilities,
    async resetView() { if (Object.keys(initialView).length) await plotly.relayout(container, initialView); },
    ...(rotation ? { pause: rotation.pause, stopRotation: rotation.stop } : {}),
  };
}

function semanticKeys(items) {
  const counts = new Map();
  return items.map(({ trace }) => {
    const type = trace.type || "scatter";
    const name = String(trace.name || "Série");
    const base = `${type}:${name}`;
    const occurrence = (counts.get(base) || 0) + 1;
    counts.set(base, occurrence);
    return `${base}#${occurrence}`;
  });
}
function legendPlacement(position) {
  const vertical = { orientation: "v", xref: "paper", yref: "paper" };
  if (position === "right") return { ...vertical, x: 1.02, y: 1, xanchor: "left", yanchor: "top" };
  if (position === "bottom") return { ...vertical, orientation: "h", x: 0.5, y: 0, yref: "container", xanchor: "center", yanchor: "bottom" };
  const [v, h] = position.split("-");
  const left = h === "left";
  const top = v === "top";
  return { ...vertical, x: left ? 0 : 1, y: top ? 1 : 0, xanchor: left ? "left" : "right", yanchor: top ? "top" : "bottom" };
}
function layoutAxisTitle(layout, axis, scene) {
  const title = scene ? layout.scene?.[`${axis}axis`]?.title : layout[`${axis}axis`]?.title;
  return typeof title === "string" ? title : String(title?.text || "");
}
function axisValues(traces, axis, scene) {
  const key = axis;
  return traces.flatMap((trace) => {
    const value = trace[key];
    if (Array.isArray(value)) return value.flat(Infinity).filter(v => v !== null && v !== "").map(Number).filter(Number.isFinite);
    return [];
  });
}
function requestedRange(settings, axis) {
  const values = [settings[`window${axis}Min`], settings[`window${axis}Max`]];
  if (values.every((value) => value === undefined || value === null || value === "")) return null;
  const range = values.map((value) => value === undefined || value === null || value === "" ? null : Number(value));
  if (range.some((value) => value !== null && !Number.isFinite(value))) return null;
  return range;
}
function captureView(layout, scene, cameraName) {
  const result = {};
  for (const axis of ["x", "y", ...(scene ? ["z"] : [])]) {
    const prefix = scene ? `scene.${axis}axis` : `${axis}axis`;
    const source = scene ? layout.scene?.[`${axis}axis`] : layout[`${axis}axis`];
    if (Array.isArray(source?.range)) result[`${prefix}.range`] = [...source.range];
    if (source?.autorange !== undefined) result[`${prefix}.autorange`] = source.autorange;
  }
  if (scene) result["scene.camera"] = structuredClone(layout.scene?.camera || CAMERAS[cameraName]);
  return result;
}
function finiteWidth(value) { return Number.isFinite(value) ? Math.min(8, Math.max(1, value)) : 2; }
function normalizeDash(value) { return value === "dash" || value === "dot" ? value : "solid"; }
function addMode(mode = "lines", part) { const parts = mode.split("+"); return parts.includes(part) ? mode : [...parts, part].join("+"); }
function removeMode(mode = "lines", part) { return mode.split("+").filter((item) => item !== part).join("+") || "lines"; }

function colorHex(value) {
  if (typeof value === 'string' && /^#[\da-f]{6}$/i.test(value)) return value;
  const rgb = String(value || '').match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
  return rgb ? '#' + rgb.slice(1).map(v => Math.min(255, Number(v)).toString(16).padStart(2, '0')).join('') : '#2563eb';
}

function validHex(value, fallback) {
  return typeof value === 'string' && /^#[\da-f]{6}$/i.test(value) ? value : fallback;
}

function resolveSceneTheme(settings) {
  if (settings.visualStyle === 'editorial') return { ...EDITORIAL_COLORS };
  if (settings.visualStyle === 'blueprint') return { ...BLUEPRINT_COLORS };
  if (settings.visualStyle === 'custom') {
    const custom = settings.customColors && typeof settings.customColors === 'object' ? settings.customColors : {};
    return {
      background: validHex(custom.background, BLUEPRINT_COLORS.background),
      mesh: validHex(custom.mesh, BLUEPRINT_COLORS.mesh),
      accent: validHex(custom.accent, BLUEPRINT_COLORS.accent),
    };
  }
  return null;
}

function isLightHex(hex) {
  const [r, g, b] = parseHexRgb(hex);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.55;
}

function parseHexRgb(hex) {
  const clean = validHex(hex, '#0b1824').slice(1);
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function hexToRgba(hex, alpha) {
  const [r, g, b] = parseHexRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function blendHex(a, b, t) {
  const [ar, ag, ab] = parseHexRgb(a);
  const [br, bg, bb] = parseHexRgb(b);
  const mix = (x, y) => Math.round(x + (y - x) * t);
  return `rgb(${mix(ar, br)}, ${mix(ag, bg)}, ${mix(ab, bb)})`;
}

function buildSurfaceScale(theme, isLight) {
  if (isLight) {
    return [
      [0, blendHex(theme.background, theme.mesh, 0.04)],
      [0.4, blendHex(theme.background, theme.mesh, 0.1)],
      [0.78, blendHex(theme.background, theme.accent, 0.16)],
      [1, blendHex(theme.background, theme.accent, 0.28)],
    ];
  }
  return [
    [0, blendHex(theme.background, theme.mesh, 0.12)],
    [0.35, blendHex(theme.background, theme.mesh, 0.3)],
    [0.72, blendHex(theme.background, theme.mesh, 0.56)],
    [1, blendHex(theme.mesh, theme.accent, 0.72)],
  ];
}

function startSceneRotation(container, plotly, cameraName, speedKey) {
  if (typeof window === 'undefined') return { pause() {}, stop() {} };
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return { pause() {}, stop() {} };
  if (container.closest?.('.thumb-slide, .filmstrip-slide, .mesa-thumb')) return { pause() {}, stop() {} };

  const speed = ROTATION_SPEEDS[speedKey] || ROTATION_SPEEDS.normal;
  let paused = false;
  let dragging = false;
  let disposed = false;
  let updating = false;
  let rafId = 0;
  let lastTs = 0;

  const onDown = () => { dragging = true; };
  const onUp = () => { dragging = false; lastTs = 0; };
  container.addEventListener('pointerdown', onDown);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onUp);

  const step = (ts) => {
    rafId = 0;
    if (disposed || paused) return;
    if (!dragging && !document.hidden && !updating) {
      const dt = lastTs ? Math.min(0.05, (ts - lastTs) / 1000) : 0;
      lastTs = ts;
      if (dt > 0) {
        const sceneObj = container._fullLayout?.scene?._scene;
        const currentCam = sceneObj?.getCamera?.() || container._fullLayout?.scene?.camera || container.layout?.scene?.camera || CAMERAS[cameraName];
        const eye = currentCam?.eye || CAMERAS[cameraName].eye;
        const angle = speed * dt;
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        const nextEye = {
          x: eye.x * cos - eye.y * sin,
          y: eye.x * sin + eye.y * cos,
          z: eye.z,
        };
        if (sceneObj && typeof sceneObj.setCamera === 'function') {
          sceneObj.setCamera({ ...currentCam, eye: nextEye });
        } else {
          updating = true;
          Promise.resolve(plotly.relayout(container, { 'scene.camera.eye': nextEye }))
            .catch(() => {})
            .finally(() => { updating = false; });
        }
      }
    } else {
      lastTs = 0;
    }
    rafId = requestAnimationFrame(step);
  };

  rafId = requestAnimationFrame(step);

  return {
    pause(value) {
      const next = Boolean(value);
      if (next === paused || disposed) return;
      paused = next;
      if (paused && rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      } else if (!paused && !rafId) {
        lastTs = 0;
        rafId = requestAnimationFrame(step);
      }
    },
    stop() {
      if (disposed) return;
      disposed = true;
      if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
      container.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    },
  };
}
