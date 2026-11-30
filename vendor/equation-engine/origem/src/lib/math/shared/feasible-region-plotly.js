/**
 * Shared feasible-region Plotly trace + layout builder.
 *
 * Used by both:
 *   - FeasibleRegionContainer.tsx (React overlay)
 *   - slidesMathDetectionRuntime.js (vanilla-JS inline engine)
 *
 * Each consumer resolves theme colours from CSS and passes them in
 * as a plain object — this module has zero DOM dependencies.
 */

// ─── Palette scale helper ────────────────────────────────────────────────────
import { getAccentHeatmapScale, getHeatmapPaletteScale } from './heatmap-accent-scale.js';

/**
 * @param {string} [paletteKey] – e.g. 'bicolor', 'viridis'
 * @returns {Array<[number, string]>}
 */
export function getFeasibleRegionPaletteScale(paletteKey) {
  if (paletteKey && paletteKey !== 'bicolor') {
    return getHeatmapPaletteScale(paletteKey);
  }
  return getAccentHeatmapScale();
}

// ─── Axis label formatting ───────────────────────────────────────────────────

/**
 * Format a decision variable name as HTML axis label (e.g. 'x1' → 'x<sub>1</sub>').
 * @param {string} variable
 * @returns {string}
 */
export function formatAxisLabel(variable) {
  const match = /^([a-zA-Z]+)(\d+)$/.exec(String(variable));
  if (!match) return variable;
  return `${match[1]}<sub>${match[2]}</sub>`;
}

// ─── Trace builder ───────────────────────────────────────────────────────────

/**
 * @typedef {Object} FeasibleRegionThemeColors
 * @property {string} accent
 * @property {string} result
 * @property {string} warning
 * @property {string} error
 * @property {string} text
 * @property {string} textMuted
 * @property {string} surface
 * @property {string} border
 * @property {string[]} constraintColors
 */

/**
 * @typedef {Object} FeasibleRegionOptions
 * @property {boolean} [showLegend]    – legend below/inside the figure
 * @property {boolean} [showLevelCurves] – iso-Z contour lines over the domain
 * @property {boolean} [showGradient]  – ∇Z arrow leaving the binding edge
 * @property {number}  [lineWidth]     – constraint line thickness in px
 * @property {number}  [fontScale]     – multiplies every font size in the chart
 * @property {Array<number>|null} [windowX] – Plotly xaxis.range override ([min,max])
 * @property {Array<number>|null} [windowY] – Plotly yaxis.range override ([min,max])
 */

/** Constraint line width when the caller does not pick one. */
export const DEFAULT_LINE_WIDTH = 3;
/** Base Plotly font sizes, multiplied by `fontScale`. */
const BASE_TICK_FONT = 12;
const BASE_TITLE_FONT = 14;

/** Level curves are drawn thinner than the constraints so they read as guides. */
function levelCurveWidth(lineWidth) {
  return Math.max(0.8, lineWidth * 0.45);
}

/**
 * Apply theme + palette to the Plotly traces from the engine model, and append
 * the optional level-curve overlay.
 *
 * @param {Object|Array<Record<string, unknown>>} model – the engine model (an
 *   array of raw traces is still accepted for callers holding only `model.traces`)
 * @param {FeasibleRegionThemeColors} theme
 * @param {Array<[number, string]>} [paletteScale]
 * @param {FeasibleRegionOptions} [options]
 * @returns {Array<Record<string, unknown>>}
 */
export function buildFeasibleRegionTraces(model, theme, paletteScale, options) {
  const rawTraces = Array.isArray(model) ? model : model?.traces || [];
  const lineWidth = Number(options?.lineWidth) > 0 ? Number(options.lineWidth) : DEFAULT_LINE_WIDTH;
  const fontScale = Number(options?.fontScale) > 0 ? Number(options.fontScale) : 1;

  const traces = rawTraces.map((trace) => {
    const meta = trace.meta;
    const role = meta?.role || '';

    if (role === 'objective-heatmap') {
      const colorscale = paletteScale && paletteScale.length > 0
        ? paletteScale
        : [
            [0, theme.accent],
            [0.45, theme.result],
            [0.72, theme.warning],
            [1, theme.error],
          ];
      return {
        ...trace,
        colorscale,
        colorbar: {
          ...(trace.colorbar || {}),
          title: { text: 'Z', font: { color: theme.text, size: BASE_TITLE_FONT * fontScale } },
          tickfont: { color: theme.textMuted, size: BASE_TICK_FONT * fontScale },
          outlinecolor: theme.border,
        },
      };
    }

    if (role === 'constraint-line') {
      const index = Number.isInteger(meta?.constraintIndex) ? Number(meta.constraintIndex) : 0;
      return {
        ...trace,
        line: {
          ...(trace.line || {}),
          color: theme.constraintColors[index % theme.constraintColors.length],
          width: lineWidth,
        },
      };
    }

    if (role === 'optimum-marker') {
      return {
        ...trace,
        marker: {
          ...(trace.marker || {}),
          color: theme.text,
          // Bem maior que a espessura das linhas ao redor — é o ponto mais
          // importante da figura (a resposta do problema) e precisa se
          // destacar sobre o heatmap e as curvas de nível, não só ser visível.
          size: 16 + lineWidth * 2,
          line: { color: theme.surface, width: 2 },
        },
      };
    }

    if (role === 'optimal-edge') {
      // Quando o ótimo não é um ponto mas uma aresta inteira (∇Z perpendicular
      // a ela): o segmento que conecta os dois marcadores, na mesma cor deles,
      // mais grosso que as restrições ao redor para não passar por acidente da
      // reta da restrição que por baixo dele.
      return {
        ...trace,
        line: {
          ...(trace.line || {}),
          color: theme.text,
          width: Math.max(6, lineWidth + 3),
        },
      };
    }

    return trace;
  });

  if (options?.showLevelCurves) {
    const levelTrace = buildLevelCurveTrace(model, theme, lineWidth, fontScale);
    if (levelTrace) traces.push(levelTrace);
  }

  return traces;
}

// ─── Level curves (iso-Z lines) ──────────────────────────────────────────────

/** Quantos níveis mirar quando o passo é escolhido livremente (sem âncora). */
const TARGET_LEVEL_COUNT = 12;

/**
 * Espaçamento e origem da grade de níveis, presos de modo que Z* — o valor da
 * função objetivo na solução ótima — caia EXATAMENTE numa das curvas, em vez
 * de só passar perto.
 *
 * Z varia linearmente em (x, y), então seu extremo sobre um domínio quadrado
 * está sempre num dos quatro cantos: não precisa varrer a grade, calcular os
 * quatro basta.
 *
 * Sem uma solução ótima para ancorar (região ilimitada, por exemplo), cai de
 * volta em `ncontours` — a escolha automática do Plotly.
 *
 * @returns {{ start: number, end: number, size: number } | null}
 */
function anchoredLevelSpacing(objective, bounds, optimumValue) {
  const [c1, c2] = objective;
  const { lo, hi } = bounds;
  const corners = [c1 * lo + c2 * lo, c1 * lo + c2 * hi, c1 * hi + c2 * lo, c1 * hi + c2 * hi];
  const zMin = Math.min(...corners);
  const zMax = Math.max(...corners);

  if (!(zMax > zMin) || !Number.isFinite(optimumValue)) return null;

  const size = (zMax - zMin) / TARGET_LEVEL_COUNT;
  // Desce de Z* em múltiplos inteiros de `size` até passar do fundo do
  // domínio — isso trava a grade em Z*, então toda curva, inclusive a que
  // atravessa o ótimo, cai num múltiplo exato de `size` a partir dali.
  const stepsBelow = Math.ceil((optimumValue - zMin) / size);
  const start = optimumValue - stepsBelow * size;
  const end = zMax + size;

  return { start, end, size };
}

/**
 * Contour lines of the objective Z = c1·x1 + c2·x2 over the whole domain.
 *
 * Drawn across the full plot (not just the feasible area) so the classic
 * graphical-method reading holds: the region slides along the level curves
 * until the last one that still touches it — the optimum. That last curve is
 * forced to actually be one of the drawn levels (see anchoredLevelSpacing),
 * so the reading isn't just approximate.
 *
 * @returns {Record<string, unknown>|null}
 */
function buildLevelCurveTrace(model, theme, lineWidth, fontScale) {
  const xs = model?.xs;
  const ys = model?.ys;
  const objective = model?.objective;
  if (!Array.isArray(xs) || !Array.isArray(ys) || !Array.isArray(objective)) return null;
  if (!xs.length || !ys.length) return null;

  const [c1, c2] = objective;
  if (!Number.isFinite(c1) || !Number.isFinite(c2)) return null;
  if (Math.abs(c1) < 1e-12 && Math.abs(c2) < 1e-12) return null;

  const z = ys.map((y) => xs.map((x) => c1 * x + c2 * y));
  const spacing = anchoredLevelSpacing(objective, model.bounds, model.optimum?.value);

  return {
    x: xs,
    y: ys,
    z,
    type: 'contour',
    showscale: false,
    hoverinfo: 'skip',
    showlegend: false,
    meta: { role: 'objective-levels' },
    // Com âncora: start/end/size explícitos, e autocontour desligado — senão
    // o Plotly ignora esses três campos e volta a escolher os níveis sozinho.
    // Sem âncora (sem ótimo para prender a grade): ncontours, que é a escolha
    // automática de antes.
    ...(spacing ? { autocontour: false } : { ncontours: TARGET_LEVEL_COUNT }),
    contours: {
      ...(spacing ? { start: spacing.start, end: spacing.end, size: spacing.size } : {}),
      coloring: 'lines',
      showlabels: true,
      labelfont: { size: Math.round(10 * fontScale), color: theme.textMuted },
    },
    line: { width: levelCurveWidth(lineWidth), dash: 'dot', smoothing: 0 },
    colorscale: [
      [0, theme.textMuted],
      [1, theme.textMuted],
    ],
  };
}

// ─── Gradient arrow (∇Z) ─────────────────────────────────────────────────────

/**
 * Plotly annotation for the objective gradient ∇Z = (c1, c2).
 *
 * The arrow starts on the binding edge (computed by the engine) and points
 * along ∇Z, so it is normal to the level curves. Its length is a fixed share
 * of the axis range, shortened when needed to keep the tip inside the plot.
 *
 * @returns {Record<string, unknown>|null}
 */
function buildGradientAnnotation(model, theme, lineWidth, fontScale) {
  const anchor = model?.gradientAnchor || model?.optimum;
  const objective = model?.objective;
  if (!anchor || !Array.isArray(objective)) return null;

  const [c1, c2] = objective;
  const norm = Math.hypot(c1, c2);
  if (!Number.isFinite(norm) || norm < 1e-12) return null;

  const lo = model?.bounds?.lo ?? 0;
  const hi = model?.bounds?.hi ?? 1;
  const span = hi - lo;
  if (!(span > 0)) return null;

  const ux = c1 / norm;
  const uy = c2 / norm;

  // Longest length (up to 28% of the range) that keeps the tip inside the axes.
  let length = span * 0.28;
  if (ux > 0) length = Math.min(length, (hi - anchor.x) / ux);
  if (ux < 0) length = Math.min(length, (lo - anchor.x) / ux);
  if (uy > 0) length = Math.min(length, (hi - anchor.y) / uy);
  if (uy < 0) length = Math.min(length, (lo - anchor.y) / uy);
  if (!(length > 0)) return null;

  return {
    x: anchor.x + ux * length,
    y: anchor.y + uy * length,
    ax: anchor.x,
    ay: anchor.y,
    xref: 'x',
    yref: 'y',
    axref: 'x',
    ayref: 'y',
    showarrow: true,
    arrowhead: 3,
    arrowsize: 1.1,
    arrowwidth: Math.max(1.5, lineWidth * 0.85),
    arrowcolor: theme.text,
    text: '∇Z',
    font: { color: theme.text, size: Math.round(13 * fontScale) },
    xanchor: 'left',
    yanchor: 'bottom',
    standoff: 2,
  };
}

// ─── Grid spacing ────────────────────────────────────────────────────────────

/**
 * Escolhe o passo entre linhas de grade para um eixo que vai de 0 a `span`.
 *
 * Marcar de 1 em 1 só funciona enquanto o eixo é curto. Num problema cujo
 * ótimo fica em x=45 isso vira 46 linhas por eixo, e a grade passa a competir
 * com as retas de restrição em vez de servir de referência para elas.
 *
 * O passo é sempre 1, 2 ou 5 vezes uma potência de 10 — os múltiplos que dão
 * rótulos que se lê de cabeça — escolhido para render perto de `target`
 * intervalos. Eixos curtos continuam de 1 em 1 porque é isso que a regra
 * devolve para eles.
 *
 * @param {number} span – limite superior do eixo (o inferior é sempre 0)
 * @param {number} [target] – número desejado de intervalos
 * @returns {number}
 */
export function chooseGridStep(span, target = 10) {
  if (!Number.isFinite(span) || span <= 0) return 1;
  const raw = span / target;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const normalized = raw / magnitude;
  // Fronteiras no MEIO de cada degrau, não no topo: arredondar sempre para
  // cima faria um eixo de 52 saltar de 5 em 5 para 10 em 10 e devolver
  // metade dos rótulos que cabem.
  const niceMultiple = normalized < 1.5 ? 1 : normalized < 3 ? 2 : normalized < 7 ? 5 : 10;
  const step = niceMultiple * magnitude;
  // As variáveis de decisão são contagens na esmagadora maioria dos problemas,
  // então o eixo é inteiro e um passo fracionário só confunde. Abaixo de 3
  // unidades o problema é pequeno o bastante para a fração fazer sentido.
  return span < 3 ? step : Math.max(1, Math.round(step));
}

// ─── Layout builder ──────────────────────────────────────────────────────────

/**
 * Build the Plotly layout for the feasible region chart.
 *
 * @param {Object} model – the engine model
 * @param {FeasibleRegionThemeColors} theme
 * @param {FeasibleRegionOptions} [options]
 * @returns {Record<string, unknown>}
 */
/**
 * W6.8-B: janela de visualização digitada pelo usuário (`windowX*`/`windowY*`).
 * Só vira `xaxis.range`/`yaxis.range` se for um par `[min, max]` com `max > min`
 * — fora disso, o eixo cai no automático (`[0, bounds.hi]`). Vazio é a regra:
 * o motor (`toDomainBound`) já descarta `''` para evitar o `Number('') === 0`
 * que trancaria o eixo.
 *
 * @param {Array<number>|null|undefined} candidate
 * @returns {Array<number>|null}
 */
function resolveWindowRange(candidate) {
  if (!Array.isArray(candidate) || candidate.length !== 2) return null;
  const [lower, upper] = candidate;
  if (!Number.isFinite(lower) || !Number.isFinite(upper) || !(upper > lower)) return null;
  return [lower, upper];
}

export function buildFeasibleRegionLayout(model, theme, options) {
  const positiveRange = [0, model.bounds.hi];
  const lineWidth = Number(options?.lineWidth) > 0 ? Number(options.lineWidth) : DEFAULT_LINE_WIDTH;
  const fontScale = Number(options?.fontScale) > 0 ? Number(options.fontScale) : 1;
  const tickFont = { color: theme.textMuted, size: BASE_TICK_FONT * fontScale };
  const titleFont = { color: theme.textMuted, size: BASE_TITLE_FONT * fontScale };

  // A janela digitada sobrescreve o range automático (`[0, bounds.hi]`), mas
  // SÓ onde o usuário digitou um par válido. Vazio ou degenerado = mantém o
  // range automático, com `dtick` recalculado para o span novo (senão a grade
  // fica apertada demais em janelas pequenas ou esparsa demais em janelas
  // grandes).
  const windowX = resolveWindowRange(options?.windowX);
  const windowY = resolveWindowRange(options?.windowY);
  const xRange = windowX || positiveRange;
  const yRange = windowY || positiveRange;

  const axisBase = {
    zeroline: true,
    zerolinewidth: 2,
    zerolinecolor: theme.text,
    gridcolor: theme.textMuted + '30',
    gridwidth: 1,
    tickfont: tickFont,
    tick0: 0,
    autorange: false,
  };

  // Bigger fonts need more room for the tick labels and axis titles.
  const leftMargin = Math.round(56 * Math.max(1, fontScale));
  const bottomMargin = Math.round(56 * Math.max(1, fontScale));

  const annotations = [];
  if (options?.showGradient) {
    const gradient = buildGradientAnnotation(model, theme, lineWidth, fontScale);
    if (gradient) annotations.push(gradient);
  }

  return {
    margin: { l: leftMargin, r: 24, t: 18, b: bottomMargin },
    paper_bgcolor: 'rgba(0,0,0,0)',
    plot_bgcolor: theme.surface,
    showlegend: options?.showLegend ?? true,
    autosize: true,
    font: { size: BASE_TICK_FONT * fontScale },
    annotations,
    xaxis: {
      ...axisBase,
      range: xRange,
      dtick: chooseGridStep(xRange[1]),
      title: { text: formatAxisLabel(model.decisionVars[0]), font: titleFont },
    },
    yaxis: {
      ...axisBase,
      range: yRange,
      dtick: chooseGridStep(yRange[1]),
      title: { text: formatAxisLabel(model.decisionVars[1]), font: titleFont },
    },
  };
}
