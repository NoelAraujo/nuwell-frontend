import { AdvancedPlotEngine } from './plot-engine-core.js';
import { attachBasicPlots } from './plots/basic-plots.js';
import { attachVectorPlots } from './plots/vector-plots.js';
import { attachPdePlots } from './plots/pde-plots.js';
import { attachIntegralPlots } from './plots/integral-plots.js';

attachBasicPlots(AdvancedPlotEngine);
attachVectorPlots(AdvancedPlotEngine);
attachPdePlots(AdvancedPlotEngine);
attachIntegralPlots(AdvancedPlotEngine);

export { AdvancedPlotEngine };

export function createPlotEngine(container) {
  return new AdvancedPlotEngine(container);
}

export function renderCandidatePlot(container, candidate) {
  const engine = new AdvancedPlotEngine(container);
  return engine.executePlot(candidate);
}