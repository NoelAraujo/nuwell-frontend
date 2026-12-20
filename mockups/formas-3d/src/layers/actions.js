import { $, stage } from '../core/dom.js';
import { commit } from '../core/history.js';
import { renderEditor } from '../core/render.js';
import { activeLayer, createLayer, editor } from '../core/state.js';
import { selectTool } from '../drawing/tools.js';
import { rebuildScene } from './list.js';
import { removeAnchors } from '../objects/bench.js';
import { showPanel } from '../objects/inspector.js';
import { extraSelection } from '../viewport/orbit.js';

function selectLayer(i) {
  extraSelection.clear();
  if (editor.layerIndex !== i) editor.solidId = editor.layers[i].objects?.[0]?.id || null;
  if (editor.layerIndex !== i) editor.shapeId = null;
  editor.layerIndex = i;
  renderEditor();
}
function setDrawingMode(value) {
  if (value) editor.timeline.stop();
  if (value) showPanel('style');
  editor.editing = value;
  if (value) stage.classList.remove('night');
  document.body.classList.toggle('editing', value);
  $('edit').classList.toggle('active', value);
  $('orbit').classList.toggle('active', !value);
  $('board').hidden = $('properties').hidden = !value;
  selectTool(editor.tool);
  $('changeMode').textContent = value ? 'Ver resultado em 3D' : '✎　Desenhar na camada';
  renderEditor();
}
function restructure(action) {
  editor.timeline.stop();
  const data = editor.timeline.exportData();
  action(data);
  editor.shapeId = null;
  rebuildScene();
  editor.timeline.restore(data);
  commit();
}
function insert(copy) {
  restructure((data) => {
    const l = copy ? structuredClone(activeLayer()) : createLayer('Camada ' + (editor.layers.length + 1));
    l.uid = crypto.randomUUID();
    if (copy)
      l.objects?.forEach((o) => {
        const id = crypto.randomUUID();
        for (const mark of l.marks || []) for (const a of mark.anchors) if (a.object === o.id) a.object = id;
        if (l.motion?.body === o.id) l.motion.body = id;
        o.id = id;
      });
    if (copy)
      for (const m of l.marks || []) {
        m.id = crypto.randomUUID();
        for (const a of m.anchors) if (!a.object && a.layer === activeLayer().uid) a.layer = l.uid;
      }
    if (copy) l.name += ' (cópia)';
    l.visible = true;
    editor.layers.splice(editor.layerIndex, 0, l);
    for (const f of data.frames) for (const a of [f.values, f.initial]) a.splice(4 + editor.layerIndex, 0, 0);
  });
  setDrawingMode(true);
  selectTool(copy ? 'select' : 'rect');
}
function reorder(dir) {
  restructure((data) => {
    const swap = (a, i) => {
      [a[i], a[i + dir]] = [a[i + dir], a[i]];
    };
    swap(editor.layers, editor.layerIndex);
    for (const f of data.frames) for (const a of [f.values, f.initial]) swap(a, editor.layerIndex + 4);
    editor.layerIndex += dir;
  });
}
function setupLayers() {
  $('edit').onclick = () => setDrawingMode(true);
  $('orbit').onclick = () => setDrawingMode(false);
  $('changeMode').onclick = () => setDrawingMode(!editor.editing);
  $('new').onclick = () => insert(false);
  $('copy').onclick = () => insert(true);
  $('remove').onclick = () =>
    restructure((data) => {
      for (const l of editor.layers) if (l.target === activeLayer().uid) delete l.target;
      removeAnchors(
        (activeLayer().objects || []).map((o) => o.id),
        activeLayer().uid,
      );
      editor.layers.splice(editor.layerIndex, 1);
      for (const f of data.frames) for (const a of [f.values, f.initial]) a.splice(4 + editor.layerIndex, 1);
      editor.layerIndex = Math.min(editor.layerIndex, editor.layers.length - 1);
    });
  $('up').onclick = () => reorder(-1);
  $('down').onclick = () => reorder(1);

  $('trace').onchange = renderEditor;
}

export { restructure, selectLayer, setDrawingMode, setupLayers };
