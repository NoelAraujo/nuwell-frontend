import { activeLayer, editor } from './state.js';
import { renderEditor } from './render.js';
import { setDrawingMode } from '../layers/actions.js';
import { showPanel } from '../objects/inspector.js';
import { extraSelection } from '../viewport/orbit.js';

// Cada tipo de item da cena tem um único painel de propriedades.
const panels = {
  scene: 'view',
  layer: 'style',
  solid: 'objects',
  mark: 'bench',
  motion: 'motion',
  plot: 'plots',
  flow: 'flow',
};
const kinds = Object.fromEntries(Object.entries(panels).map(([kind, panel]) => [panel, kind]));

/** Item selecionado. Um item que deixou de existir devolve a própria camada. */
function selection() {
  const l = activeLayer(),
    kind = kinds[editor.panel],
    layer = editor.layerIndex;
  const id = { solid: editor.solidId, mark: editor.markId }[kind] ?? null;
  const missing =
    (kind === 'solid' && !l.objects?.some((o) => o.id === id)) ||
    (kind === 'mark' && !l.marks?.some((m) => m.id === id)) ||
    (kind === 'plot' && !l.plot);
  return missing ? { kind: 'layer', layer, id: null } : { kind, layer, id };
}
/** Ponto único de seleção para a cena, a árvore e os menus. */
function select(kind, layer = editor.layerIndex, id = null) {
  if (editor.editing && (kind !== 'layer' || editor.layers[layer].locked)) setDrawingMode(false);
  extraSelection.clear();
  if (editor.layerIndex !== layer) editor.shapeId = null;
  editor.layerIndex = layer;
  editor.solidId = kind === 'solid' ? id : null;
  editor.markId = kind === 'mark' ? id : null;
  showPanel(panels[kind]);
  renderEditor();
}

export { panels, select, selection };
