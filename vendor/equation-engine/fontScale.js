/** Keep original Plotly font sizes so changing the slider never compounds scaling. */
export function createFontScaler(plot, plotly, titleLayer) {
  const original = {};
  const layout = plot._fullLayout || plot.layout || {};
  const collect = (node, path = '') => {
    if (!node || typeof node !== 'object') return;
    for (const [key, value] of Object.entries(node)) {
      if (key.startsWith('_')) continue;
      const next = path ? `${path}.${key}` : key;
      if (/font$/i.test(key) && value && typeof value.size === 'number') original[`${next}.size`] = value.size;
      // Only layout branches that contain text; avoid Plotly's internal object graph.
      else if (/^(?:[xyz]axis\d*|scene\d*|polar\d*|angularaxis|radialaxis|legend\d*|title|coloraxis\d*|colorbar)$/.test(key)) collect(value, next);
    }
  };
  collect(layout);
  for (const [index, annotation] of (layout.annotations || []).entries()) {
    if (annotation.font?.size) original[`annotations[${index}].font.size`] = annotation.font.size;
  }
  return async (scale) => {
    const factor = Number(scale) > 0 ? Number(scale) : 1;
    const update = Object.fromEntries(Object.entries(original).map(([key, size]) => [key, size * factor]));
    // Let axis margins grow with larger labels while keeping the plot inside its canvas.
    for (const key of Object.keys(layout)) if (/^[xy]axis\d*$/.test(key)) update[`${key}.automargin`] = true;
    titleLayer?.setFontScale?.(factor);
    if (Object.keys(update).length) await plotly.relayout(plot, update);
  };
}
