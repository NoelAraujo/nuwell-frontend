export type PlotCandidate = Record<string, unknown>

// @ts-expect-error Local JS module is promoted in-place and validated via focused runtime tests.
export { enqueueRender, resetRenderQueue } from './ui/render-queue.js'
// @ts-expect-error Local JS module is promoted in-place and validated via focused runtime tests.
export { renderCandidatePlot, AdvancedPlotEngine, createPlotEngine } from './plot-engine.js'
// @ts-expect-error Local JS module is promoted in-place and validated via focused runtime tests.
export { analyzeMathInput } from './analysis.js'
// `parsing.js` tem tipos próprios (parsing.d.ts); os demais ainda não.
export { splitTopLevel } from './parsing.js'
// @ts-expect-error Local JS module is promoted in-place and validated via focused runtime tests.
export { deserializeDetections } from './deserializer.js'
// @ts-expect-error Local JS module is promoted in-place and validated via focused runtime tests.
export { classifyLatex } from './types/default-registry.js'
