import { descreverSuperficie } from './integralSurface.js';
import { construirIntegralVolume, estimarIntegralVolume, SURFACE_SCHEMA, VOLUME_SCHEMA } from './integralVolume.js';
import { createFontScaler } from './fontScale.js';
import { candidateNeedsEqualScale } from './origem/src/lib/math/overlays/plot/candidateAspect.ts';
import { HEATMAP_PALETTES } from './origem/src/lib/math/shared/heatmap-palettes.ts';
import { renderCandidate } from './plotRenderer.js';
import { ensurePlotly } from './engineRuntime.js';
import { OdeFieldEngine } from './origem/src/lib/math/ode-field/ode-field-engine.js';
import { odeFieldFromCandidate } from './origem/src/lib/math/ode-field/ode-from-candidate.js';
import { VectorFieldEngine } from './origem/src/lib/math/vector-field/vector-field-engine.js';
import { vectorFieldFromCandidate } from './origem/src/lib/math/vector-field/vector-field-from-candidate.js';
import { applyOdeFieldConfig } from './origem/src/lib/math/overlays/ode-field/odeFieldConfigApply.ts';
import { DEFAULT_ODE_CONFIG } from './origem/src/lib/math/overlays/ode-field/OdeFieldView.props.ts';
import { DEFAULT_VECTOR_FIELD_CONFIG } from './origem/src/lib/math/overlays/vector-field/VectorFieldView.props.ts';
import { renderMatrixHeatmapInContainer } from './origem/src/lib/math/math-modules/matrix-heatmap.js';
import { getPlotSchemaForType, HEATMAP_SCHEMA, FEASIBLE_SCHEMA, getOdeFieldSchema, getVectorFieldSchema } from './origem/src/components/overlays/shared/figureConfig/figureConfigSchemas.ts';
import { buildSimplexFeasibleRegionModel } from './origem/src/lib/math/math-modules/simplex/feasible-region-engine.ts';
import { buildFeasibleRegionTraces, buildFeasibleRegionLayout, getFeasibleRegionPaletteScale } from './origem/src/lib/math/shared/feasible-region-plotly.js';
import { addTitleToSvg, createTitleLayer } from './titleMath.js';
import { configurePresentation } from './presentation.js';
import { exportPlotlyFigure, exportCanvasFigure } from './exportFigure.js';

const isOde = type => type === 'ode_1st_order' || type === 'ode_2nd_order';
function decorate(schema) {
  return { ...schema, fields: schema.fields.map(field => field.type === 'palette' ? { ...field, choices: HEATMAP_PALETTES.map(p => ({ value: p.key, label: p.label })) } : field) };
}
const GREGAS = { alpha: 'α', beta: 'β', theta: 'θ', varphi: 'φ', phi: 'φ', rho: 'ρ', lambda: 'λ', mu: 'μ' };
const nomeEixo = nome => GREGAS[nome] ?? nome;
export function settingsSchema(candidate) { return decorate(resolveSettingsSchema(candidate)); }
function resolveSettingsSchema(candidate) {
  if (candidate.type === 'integral_volume') return candidate.superficie ? SURFACE_SCHEMA : VOLUME_SCHEMA;
  if (isOde(candidate.type)) {
    const parsed = odeFieldFromCandidate(candidate);
    if (parsed.error) throw new Error(parsed.error);
    const modes = parsed.spec?.availableViewModes || ['phase', 'time', 'split'];
    return { ...getOdeFieldSchema(modes, 'overlay'), defaults: { ...DEFAULT_ODE_CONFIG, viewMode: parsed.spec.seed ? 'time' : 'phase' } };
  }
  if (candidate.type === 'vector_field_2d') return { ...getVectorFieldSchema('overlay'), defaults: DEFAULT_VECTOR_FIELD_CONFIG };
  if (candidate.type === 'matrix_heatmap') return { ...HEATMAP_SCHEMA, defaults: {} };
  if (candidate.type === 'feasible_region') return { ...FEASIBLE_SCHEMA, defaults: {} };
  return { ...getPlotSchemaForType(candidate.type, { vars: candidate.vars, context: 'overlay' }), defaults: { showTitle: true, showGrid: true, showLegend: true, showAxisLabels: true, showSurfaceGrid: true, showColorbar: true, palette: 'bicolor', enforce1to1: candidateNeedsEqualScale(candidate) } };
}

function plotlyHandle(container, plotly, extra = {}, title = '') {
  const titleLayer = createTitleLayer(container, title);
  return {
    titleLayer,
    dispose() { titleLayer.dispose(); for (const plot of container.querySelectorAll('.js-plotly-plot')) plotly.purge(plot); plotly.purge(container); container.replaceChildren(); },
    resize() { for (const plot of container.querySelectorAll('.js-plotly-plot')) plotly.Plots.resize(plot); if (container.classList.contains('js-plotly-plot')) plotly.Plots.resize(container); },
    async updateLayout(layout) {
      if (Object.hasOwn(layout || {}, 'title')) {
        titleLayer.update(layout.title);
        await plotly.relayout(container.querySelector('.js-plotly-plot') || container, { 'title.text': '', 'margin.t': layout.title ? 48 : 24 });
      }
      const rest = Object.fromEntries(Object.entries(layout || {}).filter(([key]) => key !== 'title'));
      if (Object.keys(rest).length) await plotly.relayout(container.querySelector('.js-plotly-plot') || container, rest);
    },
    async exportSvg() {
      const raw = await plotly.toImage(container.querySelector('.js-plotly-plot') || container, { format: 'svg' });
      return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(addTitleToSvg(decodeDataUrl(raw), titleLayer))}`;
    },
    async exportPng() {
      const raw = await plotly.toImage(container.querySelector('.js-plotly-plot') || container, { format: 'svg' });
      const svg = addTitleToSvg(decodeDataUrl(raw), titleLayer);
      const image = new Image(); image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`; await image.decode();
      const canvas = document.createElement('canvas'); canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
      canvas.getContext('2d')?.drawImage(image, 0, 0); return canvas.toDataURL('image/png');
    },
    ...extra,
  };
}

export async function renderEngineCandidate(container, candidate, settings = {}, signal) {
  const handle = await renderRawCandidate(container, candidate, settings, signal);
  if (handle.pause) return handle;
  try {
    if (signal?.aborted) throw new DOMException('Renderização cancelada.', 'AbortError');
    const plotly = await ensurePlotly();
    const plot = container.querySelector('.js-plotly-plot') || container;
    const presentation = await configurePresentation(plot, plotly, settings, candidate);
    if (signal?.aborted) { presentation.stopRotation?.(); throw new DOMException('Renderização cancelada.', 'AbortError'); }
    const { stopRotation, ...presentationPublic } = presentation;
    Object.assign(handle, presentationPublic);
    if (presentationPublic.capabilities?.scene) {
      handle.getCamera = () => plot.layout?.scene?.camera ? structuredClone(plot.layout.scene.camera) : null;
    }
    if (stopRotation) {
      const origDispose = handle.dispose.bind(handle);
      handle.dispose = () => { stopRotation(); origDispose(); };
    }
    if (presentationPublic.capabilities?.scene && (settings.visualStyle === 'editorial' || settings.visualStyle === 'blueprint' || settings.visualStyle === 'custom')) {
      const titleEl = container.querySelector('.nuwell-plot-title');
      const fallbackAccent = settings.visualStyle === 'editorial' ? '#256779' : '#e6ad54';
      const customAccent = settings.visualStyle === 'custom' && typeof settings.customColors?.accent === 'string' && /^#[\da-f]{6}$/i.test(settings.customColors.accent)
        ? settings.customColors.accent
        : fallbackAccent;
      if (titleEl) titleEl.style.color = customAccent;
    }
    const scaleFonts = createFontScaler(plot, plotly, handle.titleLayer);
    const updateLayout = handle.updateLayout.bind(handle);
    handle.updateLayout = async (layout = {}) => {
      const { fontScale, ...rest } = layout;
      if (Object.keys(rest).length) await updateLayout(rest);
      if (fontScale !== undefined) await scaleFonts(fontScale);
    };
    handle.exportSvg = (options = {}) => exportPlotlyFigure(plot, plotly, handle.titleLayer, { ...settings, ...options }, 'svg');
    handle.exportPng = (options = {}) => exportPlotlyFigure(plot, plotly, handle.titleLayer, { ...settings, ...options }, 'png');
    return handle;
  } catch (error) { handle.dispose(); throw error; }
}

async function renderRawCandidate(container, candidate, settings = {}, signal) {
  if (signal?.aborted) throw new DOMException('Renderização cancelada.', 'AbortError');
  if (candidate.type === 'integral_volume') {
    const traces = construirIntegralVolume(candidate, settings);
    const estimate = settings.volumeEstimate === false ? null : estimarIntegralVolume(candidate);
    const superficie = candidate.superficie && settings.volumeSistema !== 'parametros' ? candidate.superficie : null;
    const valor = !estimate ? '' : !estimate.stable ? 'Estimativa inconclusiva: a malha não estabilizou ou há valores indefinidos.' : superficie ? `integral ≈ ${estimate.signed.toPrecision(5)}` : `Integral ≈ ${estimate.signed.toPrecision(5)} · volume absoluto ≈ ${estimate.absolute.toPrecision(5)}`;
    const summary = superficie ? [descreverSuperficie(superficie, settings.volumeRaio), valor].filter(Boolean).join(' · ') : valor;
    const plotly = await ensurePlotly();
    if (signal?.aborted) throw new DOMException('Renderização cancelada.', 'AbortError');
    await plotly.newPlot(container, traces, { margin: { l: 0, r: 0, b: 0, t: settings.title ? 48 : 10 }, annotations: summary ? [{ text: summary, x: 0.5, y: 0, xref: 'paper', yref: 'paper', showarrow: false, font: { size: 11 } }] : [], scene: { xaxis: { title: superficie ? 'x' : nomeEixo(candidate.axes[0]) }, yaxis: { title: superficie ? 'y' : nomeEixo(candidate.axes[1]) }, zaxis: { title: 'z' }, aspectmode: settings.enforce1to1 === false ? 'cube' : 'data' }, showlegend: false }, { responsive: true });
    return plotlyHandle(container, plotly, {}, settings.title || '');
  }
  if (isOde(candidate.type) || candidate.type === 'vector_field_2d') return renderField(container, candidate, settings, signal);
  if (candidate.type === 'matrix_heatmap') {
    const plotly = await ensurePlotly();
    if (signal?.aborted) throw new DOMException('Renderização cancelada.', 'AbortError');
    const ok = await renderMatrixHeatmapInContainer(candidate.latex, container, settings.palette, settings);
    if (!ok) throw new Error('Não foi possível gerar o heatmap desta matriz.');
    return plotlyHandle(container, plotly, {}, settings.title || '');
  }
  if (candidate.type === 'feasible_region') {
    const model = buildSimplexFeasibleRegionModel(candidate.problem);
    if (!model) throw new Error('Não foi possível construir a região viável destas restrições.');
    const plotly = await ensurePlotly();
    if (signal?.aborted) throw new DOMException('Renderização cancelada.', 'AbortError');
    const theme = { accent: '#256779', result: '#168463', warning: '#b77712', error: '#b42318', text: '#162d3a', textMuted: '#607484', background: '#ffffff', surface: '#ffffff', border: '#d7dfe3', grid: '#d7dfe3', constraintColors: ['#b42318', '#168463', '#b77712', '#6d4baa', '#256779', '#305fce'] };
    const options = { ...settings, windowX: [settings.windowXMin, settings.windowXMax], windowY: [settings.windowYMin, settings.windowYMax] };
    const layout = buildFeasibleRegionLayout(model, theme, options);
    if (settings.title) { layout.title = ''; layout.margin = { ...layout.margin, t: 48 }; }
    await plotly.newPlot(container, buildFeasibleRegionTraces(model, theme, getFeasibleRegionPaletteScale(settings.palette), options), layout, { responsive: true });
    return plotlyHandle(container, plotly, {}, settings.title || '');
  }
  return renderCandidate(container, candidate, { ...settings, title: settings.showTitle === false ? '' : settings.title }, signal);
}

function decodeDataUrl(value) {
  const comma = value.indexOf(',');
  if (!value.startsWith('data:') || comma < 0) return value;
  return /;base64/i.test(value.slice(0, comma))
    ? new TextDecoder().decode(Uint8Array.from(atob(value.slice(comma + 1)), (char) => char.charCodeAt(0)))
    : decodeURIComponent(value.slice(comma + 1));
}

function renderField(container, candidate, settings, signal) {
  const ode = isOde(candidate.type);
  const parsed = ode ? odeFieldFromCandidate(candidate) : vectorFieldFromCandidate(candidate);
  if (parsed.error) throw new Error(parsed.error);
  const config = { ...(ode ? DEFAULT_ODE_CONFIG : DEFAULT_VECTOR_FIELD_CONFIG), ...settings };
  if (ode && settings.viewMode === undefined && parsed.spec.seed) config.viewMode = 'time';
  let title = settings.showTitle === false ? '' : String(settings.title || '');
  const host = document.createElement('div');
  host.className = `equation-field-host ${ode ? 'ode-field-root' : 'vector-field-root'}`;
  host.style.cssText = `position:relative;width:100%;height:${container.clientHeight || 320}px;min-height:1px;overflow:hidden;touch-action:none`;
  const canvases = Array.from({ length: ode ? 3 : 2 }, () => {
    const canvas = document.createElement('canvas');
    canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%';
    host.append(canvas);
    return canvas;
  });
  container.replaceChildren(host);
  const titleLayer = createTitleLayer(container, title);
  const resizeHost = () => {
    const top = title ? 38 : 0;
    host.style.top = `${top}px`;
    host.style.height = `${Math.max(1, (container.clientHeight || 320) - top)}px`;
  };
  resizeHost();
  const engine = ode
    ? new OdeFieldEngine({ host, heatmapCanvas: canvases[0], particlesCanvas: canvases[1], overlayCanvas: canvases[2] })
    : new VectorFieldEngine({ host, backgroundCanvas: canvases[0], particleCanvas: canvases[1] });
  let disposed = false;
  let observer;
  const dispose = () => { if (disposed) return; disposed = true; observer?.disconnect(); titleLayer.dispose(); engine.destroy(); signal?.removeEventListener('abort', dispose); container.replaceChildren(); };
  try {
    if (ode) { applyOdeFieldConfig(engine, config); engine.setFieldSpec(parsed.spec); }
    else {
      engine.setFieldSpec(parsed.spec);
      Object.assign(engine, Object.fromEntries(['palette', 'showFieldLines', 'fieldDensity', 'showGrid', 'showLegend', 'particleCount', 'particleSpeed', 'trailLength', 'domain', 'powerSaveMode'].filter(k => config[k] !== undefined).map(k => [k, config[k]])));
      engine.setStreamlines(config.useStreamlines);
      engine.setViewBounds({ xMin: config.domainXMin, xMax: config.domainXMax, yMin: config.domainYMin, yMax: config.domainYMax });
      engine.init();
    }
    engine.start();
    observer = new ResizeObserver(() => { resizeHost(); engine.handleResize(); });
    observer.observe(container);
    signal?.addEventListener('abort', dispose, { once: true });
  } catch (error) { dispose(); throw error; }
  const exportFigure = (format, options = {}) => {
    if (disposed) throw new Error('O campo vetorial já foi encerrado.');
    return exportCanvasFigure(container, canvases, titleLayer, { ...settings, ...options, exportBackground: 'white' }, format);
  };
  return {
    dispose, resize() { if (!disposed) { resizeHost(); engine.handleResize(); } },
    async updateLayout(layout = {}) {
      if (disposed) throw new Error('O campo vetorial já foi encerrado.');
      if (Object.hasOwn(layout, 'title')) {
        const hadTitle = Boolean(title);
        title = String(layout.title ?? '');
        titleLayer.update(title);
        if (hadTitle !== Boolean(title)) { resizeHost(); engine.handleResize(); }
      }
    },
    exportSvg: (options) => exportFigure('svg', options),
    exportPng: (options) => exportFigure('png', options),
    capabilities: { plotly: false, cartesian: false, scene: false, curves: false, compare: false, legend: false },
    series: [],
    async resetView() {
      if (disposed) return;
      if (ode) engine.applyWindowBounds();
      else {
        engine.resetView();
        engine.domain = config.domain;
        engine.updateAutomaticBounds();
        engine.setViewBounds({ xMin: config.domainXMin, xMax: config.domainXMax, yMin: config.domainYMin, yMax: config.domainYMax });
      }
    },
    pause(value) { engine.setPaused(value); },
    clear() { if (ode) engine.clearSolutions(); else engine.resetParticles(); },
    schema: decorate(ode ? getOdeFieldSchema(engine.availableViewModes(), 'overlay', parsed.spec.vars) : getVectorFieldSchema('overlay')),
    defaults: { ...config, ...(ode ? { viewMode: engine.viewMode } : {}) },
  };
}
