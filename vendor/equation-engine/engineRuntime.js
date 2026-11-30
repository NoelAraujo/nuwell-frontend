import { math, nerdamer } from "./engineMath.js";

let plotlyRuntime = null;
let plotlyPromise = null;
const adapters = new WeakMap();

// Alguns renderers legados ainda usam title: 'texto'. O Plotly 3 exige o
// objeto {text}. A compatibilidade fica na fronteira, sem alterar os solvers.
function normalizeTitles(value) {
  if (Array.isArray(value)) return value.map(normalizeTitles);
  if (!value || Object.getPrototypeOf(value) !== Object.prototype) return value;
  return Object.fromEntries(Object.entries(value).map(([key, child]) => [key,
    key === 'title' && typeof child === 'string' ? { text: child } : normalizeTitles(child),
  ]));
}
function adaptPlotly(plotly) {
  if (!adapters.has(plotly)) {
    const adapter = Object.create(plotly);
    adapter.newPlot = (container, data, layout, config) => plotly.newPlot(container, data, normalizeTitles({
      ...layout,
      // O motor legado posiciona a legenda sob o eixo X. No estúdio e no slide,
      // mantém a legenda dentro da figura, no canto superior direito.
      legend: { ...layout?.legend, orientation: 'v', x: 1, y: 1, xanchor: 'right', yanchor: 'top', xref: 'paper', yref: 'paper' },
    }), config);
    adapter.relayout = (container, layout) => plotly.relayout(container, normalizeTitles(layout));
    adapters.set(plotly, adapter);
  }
  return adapters.get(plotly);
}

export function requireMath() {
  if (typeof math?.parse !== "function") throw new Error("mathjs indisponível.");
  return math;
}

export function requireNerdamer() {
  if (typeof nerdamer !== "function") throw new Error("Nerdamer indisponível.");
  return nerdamer;
}

export function requirePlotly() {
  const plotly = plotlyRuntime || globalThis.Plotly;
  if (typeof plotly?.newPlot !== "function") throw new Error("Plotly ainda não foi carregado.");
  return adaptPlotly(plotly);
}

export function getPlotlyRuntime() {
  try {
    return requirePlotly();
  } catch {
    return null;
  }
}

export async function ensurePlotly() {
  if (getPlotlyRuntime()) return requirePlotly();
  if (!plotlyPromise) {
    plotlyPromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = new URL("./plotly.min.js", import.meta.url).href;
      script.async = true;
      script.onload = () => {
        const plotly = globalThis.Plotly;
        if (typeof plotly?.newPlot !== "function") {
          reject(new Error("O bundle local do Plotly não expôs a API esperada."));
          return;
        }
        plotlyRuntime = plotly;
        resolve(adaptPlotly(plotly));
      };
      script.onerror = () => reject(new Error("Não foi possível carregar o bundle local do Plotly."));
      document.head.append(script);
    }).catch((error) => {
      plotlyPromise = null;
      throw error;
    });
  }
  return plotlyPromise;
}

export const ensurePlotlyAvailable = ensurePlotly;
export async function ensureMathjsAvailable() { return requireMath(); }
export function ensureFiniteNumber(value, fallback = Number.NaN) {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : fallback;
}
