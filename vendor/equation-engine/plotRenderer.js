import { formatPlotLabel } from './plotLabels.js';
import { classifyEquationPlot } from "./origem/src/lib/math/classifyEquation.ts";
import { classifyLatex } from "./origem/src/lib/math/math-engine/types/default-registry.js";
import { AdvancedPlotEngine } from "./origem/src/lib/math/math-engine/plot-engine.js";
import { ensurePlotly } from "./engineRuntime.js";
import { addTitleToSvg, createTitleLayer } from "./titleMath.js";

export { classifyEquationPlot, classifyLatex };

const RENDERER_TYPES = new Set([
  "line_2d",
  "surface_3d",
  "surface_3d_pm",
  "contour_map",
  "polar",
  "parametric_2d",
  "parametric_3d",
  "vector_field_2d",
  "vector_field_3d",
  "ode_1st_order",
  "ode_2nd_order",
  "pde_heat",
  "definite_integral",
  "indefinite_integral",
  "parametric_surface_3d",
  "linear_constraint",
]);

export const isSupportedRenderType = (type) => RENDERER_TYPES.has(type);

export async function renderCandidate(container, input, settings = {}, signal) {
  if (!container?.replaceChildren) throw new TypeError("O container do gráfico é obrigatório.");
  if (signal?.aborted) throw abortError();
  const candidate = input?.plotCandidate || input;
  if (!candidate || !isSupportedRenderType(candidate.type)) {
    throw new TypeError(`Tipo de figura não suportado pelo renderer: ${candidate?.type || "ausente"}`);
  }

  const plotly = await ensurePlotly();
  if (signal?.aborted) throw abortError();
  const engine = new AdvancedPlotEngine(container);
  const engineSettings = { ...settings };
  const initialTitle = settings.title ?? '';
  delete engineSettings.title;
  const plotCandidate = { ...candidate };
  // A function y=f(x) has no geometric 1:1 requirement. Keeping a scale anchor
  // when only its x viewport is fixed can move the y autorange away from the
  // visible data. Implicit curves explicitly marked equalScale (e.g. circles)
  // retain the engine's equal-axis behavior.
  if ((candidate.type === "line_2d" || candidate.type === "ode_1st_order" || candidate.type === "ode_2nd_order" || candidate.type === "definite_integral" || candidate.type === "indefinite_integral") && !candidate.equalScale) {
    if (settings.enforce1to1 === undefined) engineSettings.enforce1to1 = false;
    const min = Number(settings.domainXMin ?? settings.windowXMin ?? settings.xMin);
    const max = Number(settings.domainXMax ?? settings.windowXMax ?? settings.xMax);
    if (Number.isFinite(min) && Number.isFinite(max) && max > min) {
      plotCandidate.domain =
        candidate.type === "ode_1st_order" || candidate.type === "ode_2nd_order"
          ? [min, max]
          : {
              ...(candidate.domain || {}),
              lower: min,
              upper: max,
              lowerInclusive: true,
              upperInclusive: true,
            };
    }
  }
  const abort = () => plotly.purge?.(container);
  let disposed = false;
  let titleLayer;
  signal?.addEventListener("abort", abort, { once: true });

  try {
    await engine.executePlot({ ...plotCandidate, settings: engineSettings });
    if (signal?.aborted) throw abortError();
    if (Array.isArray(candidate.seriesLabels)) {
      for (let i = 0; i < candidate.seriesLabels.length; i++) {
        await plotly.restyle(container, { name: formatPlotLabel(candidate.seriesLabels[i]) }, [i]);
      }
    }
    await updateLayout(settings);
    if (signal?.aborted) throw abortError();
  } catch (error) {
    plotly.purge?.(container);
    container.replaceChildren();
    throw error;
  } finally {
    signal?.removeEventListener("abort", abort);
  }

  async function updateLayout(layout = {}) {
    if (disposed) throw new Error("O gráfico já foi encerrado.");
    if (signal?.aborted) throw abortError();
    const update = requestedWindowLayout(layout, container.layout, container, candidate);
    if (Object.hasOwn(layout, "title")) {
      const titleText = String(layout.title ?? "").trim();
      titleLayer?.update(titleText);
      update["title.text"] = '';
      update["margin.t"] = titleText ? 48 : 24;
    }
    if (Object.hasOwn(layout, "annotations")) {
      update.annotations = normalizeAnnotations(layout.annotations);
    }
    if (Object.keys(update).length) await plotly.relayout(container, update);
    if (signal?.aborted) throw abortError();
  }
  titleLayer = createTitleLayer(container, initialTitle);
  await updateLayout({ title: initialTitle });
  return {
    titleLayer,
    dispose() {
      if (disposed) return;
      disposed = true;
      titleLayer.dispose();
      plotly.purge?.(container);
      container.replaceChildren();
    },
    resize() {
      if (!disposed) plotly.Plots?.resize?.(container);
    },
    updateLayout,
    async exportSvg() {
      if (disposed) throw new Error("O gráfico já foi encerrado.");
      const svg = await plotly.toImage(container, { format: "svg" });
      return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(addTitleToSvg(decodeDataUrl(svg), titleLayer))}`;
    },
    async exportPng() {
      if (disposed) throw new Error("O gráfico já foi encerrado.");
      const svg = await plotly.toImage(container, { format: "svg" });
      const composed = addTitleToSvg(decodeDataUrl(svg), titleLayer);
      const image = new Image();
      image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(composed)}`;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      canvas.getContext('2d')?.drawImage(image, 0, 0);
      return canvas.toDataURL('image/png');
    },
  };
}

function decodeDataUrl(value) {
  const comma = value.indexOf(',');
  if (!value.startsWith('data:') || comma < 0) return value;
  const metadata = value.slice(0, comma);
  const payload = value.slice(comma + 1);
  if (/;base64/i.test(metadata)) return new TextDecoder().decode(Uint8Array.from(atob(payload), (char) => char.charCodeAt(0)));
  return decodeURIComponent(payload);
}

function requestedWindowLayout(settings, currentLayout, container, candidate) {
  const update = {};
  const rangeFor = (minKey, maxKey) => {
    const bound = (value) => {
      if (value === undefined || value === null || (typeof value === "string" && !value.trim())) return null;
      const number = Number(value);
      return Number.isFinite(number) ? number : null;
    };
    const minimum = bound(settings[minKey]);
    const maximum = bound(settings[maxKey]);
    if (minimum === null && maximum === null) return null;
    if (minimum !== null && maximum !== null && maximum <= minimum) return null;
    return [minimum, maximum];
  };

  const xRange = rangeFor("windowXMin", "windowXMax");
  const yRange = rangeFor("windowYMin", "windowYMax");
  const zRange = rangeFor("windowZMin", "windowZMax");
  const hasScene = Boolean(currentLayout?.scene);
  if (hasScene) {
    if (xRange) update["scene.xaxis.range"] = xRange;
    if (yRange) update["scene.yaxis.range"] = yRange;
    if (zRange) update["scene.zaxis.range"] = zRange;
    return update;
  }

  if (xRange) update["xaxis.range"] = xRange;
  if (yRange) update["yaxis.range"] = yRange;
  if (currentLayout?.xaxis?.scaleanchor && (xRange || yRange)) {
    update["xaxis.constrain"] = "domain";
  } else if (currentLayout?.yaxis?.scaleanchor && (xRange || yRange)) {
    update["yaxis.constrain"] = "domain";
  }
  if (xRange && !yRange && ["line_2d", "ode_1st_order", "ode_2nd_order", "definite_integral", "indefinite_integral"].includes(candidate?.type) && !candidate.equalScale && settings.enforce1to1 === undefined) {
    const visibleY = (container?.data || []).flatMap((trace) => {
      if (!Array.isArray(trace.x) || !Array.isArray(trace.y)) return [];
      return trace.x.flatMap((x, index) => {
        const y = trace.y[index];
        if (!Number.isFinite(x) || !Number.isFinite(y)) return [];
        if (xRange[0] !== null && x < xRange[0]) return [];
        if (xRange[1] !== null && x > xRange[1]) return [];
        return [y];
      });
    });
    if (visibleY.length) {
      const minimum = Math.min(...visibleY);
      const maximum = Math.max(...visibleY);
      const padding = maximum > minimum ? (maximum - minimum) * 0.05 : Math.max(Math.abs(maximum) * 0.05, 1);
      update["yaxis.range"] = [minimum - padding, maximum + padding];
    }
  }
  return update;
}

function normalizeAnnotations(annotations) {
  if (!Array.isArray(annotations)) return [];
  return annotations.slice(0, 50).flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const text = String(item.text ?? "");
    const x = item.x;
    const y = item.y;
    const validCoordinate = (value) => (typeof value === "number" && Number.isFinite(value)) || typeof value === "string";
    if (!text.trim() || !validCoordinate(x) || !validCoordinate(y)) return [];
    const annotation = {
      text,
      x,
      y,
      showarrow: item.showarrow !== false,
    };
    if (typeof item.color === "string" && /^#[\da-f]{3,8}$/i.test(item.color)) annotation.font = { color: item.color };
    return [annotation];
  });
}

function abortError() {
  return new DOMException("Renderização do gráfico cancelada.", "AbortError");
}

