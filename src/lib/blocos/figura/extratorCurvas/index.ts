import Pipeline from './data-extraction.js';
import './ocr_axes.js';
import './separation_color.js';
import './separation_mono.js';
import './separation_mono_dash.js';
import './classifier/classifier_runtime.js';
import { LFPipeline } from './separation_lf_inference.js';
import { extractLegend, getLegendExtractor, legendBoxFromEntries } from './legend_extractor.js';

export { Pipeline, LFPipeline, extractLegend, getLegendExtractor, legendBoxFromEntries };
export type { CurvaExtraida, DadosCurvasExtraidas } from './tipos.ts';
