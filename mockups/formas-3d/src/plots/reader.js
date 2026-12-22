import { lerGrafico } from '../../../../src/lib/cenas3d/catalog/matematica/leitorGrafico.js';
import { plotText } from './storage.js';

const cachedPlots = new WeakMap();
function parseGraph(config) {
  if (!cachedPlots.has(config)) {
    const { background, ...result } = lerGrafico(config.source, { data: plotText(config), demo: config.demo });
    config.bg = background;
    cachedPlots.set(config, result);
  }
  return cachedPlots.get(config);
}

export { parseGraph };
