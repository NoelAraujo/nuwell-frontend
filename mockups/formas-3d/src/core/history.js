import { $, embedded, stage } from './dom.js';
import { downloadScene, externalScene, readSceneFile, sceneName } from './files.js';
import { renderEditor } from './render.js';
import { select } from './selection.js';
import { closeSheet } from './sheets.js';
import { createLayer, editor } from './state.js';
import { selectTool } from '../drawing/tools.js';
import { setDrawingMode } from '../layers/actions.js';
import { rebuildScene } from '../layers/list.js';
import { stopMarking } from '../objects/bench.js';
import { feedback } from '../objects/transfer.js';
import { loadPlotData } from '../plots/storage.js';
import { extraSelection } from '../viewport/orbit.js';

const key = 'nuwell.formas3d.v1';
const snapshot = () =>
  JSON.stringify({ layers: editor.layers, index: editor.layerIndex, steps: editor.timeline.exportData() });
const past = [],
  future = [];
let example, last, onSave;
/** Dentro do site, quem guarda o rascunho automático é embed.js. */
const watchSaves = (fn) => (onSave = fn);
function save() {
  $('undo').disabled = !past.length;
  $('redo').disabled = !future.length;
  // Dentro do site, a cena é a do bloco: o rascunho local do mockup não é lido nem sobrescrito.
  if (embedded) {
    onSave?.(last);
    return void ($('save').textContent = 'Concluir grava no slide');
  }
  try {
    localStorage.setItem(key, last);
    $('save').textContent = 'Salvo neste navegador';
  } catch {
    $('save').textContent = 'Sem armazenamento local';
  }
}
function commit() {
  const now = snapshot();
  if (now === last) return;
  past.push(last);
  if (past.length > 50) past.shift();
  future.length = 0;
  last = now;
  save();
}
function restore(json) {
  extraSelection.clear();
  stopMarking();
  const data = JSON.parse(json);
  editor.layers = data.layers.map((l) => ({ uid: crypto.randomUUID(), ...l }));
  for (const l of editor.layers) {
    if (l.star && !['moon', 'planet', 'sun'].includes(l.star)) {
      delete l.star;
      delete l.scene;
      delete l.target;
    }
    if (l.effect && !Array.from($('effect').options).some((opt) => opt.value === l.effect)) l.effect = 'dots';
  }
  editor.layerIndex = data.index;
  editor.shapeId = null;
  rebuildScene();
  editor.timeline.restore(data.steps);
  setDrawingMode(editor.editing);
}
function undo(from, to) {
  if (!from.length) return;
  to.push(last);
  last = from.pop();
  restore(last);
  save();
}
function setupHistory() {
  example = snapshot();
  last = example;
  $('undo').onclick = () => undo(past, future);
  $('redo').onclick = () => undo(future, past);
  $('example').onclick = () => {
    editor.editing = false;
    restore(example);
    select('layer', 0);
    commit();
  };
  $('saveFile').onclick = () => downloadScene(last, sceneName());
  $('openFile').onclick = () => $('sceneFile').click();
  $('sceneFile').onchange = async (e) => {
    const text = e.target.files[0] && (await readSceneFile(e.target.files[0]));
    e.target.value = '';
    if (!text) return;
    closeSheet();
    editor.editing = false;
    restore(text);
    select('scene');
    commit();
  };
  $('blank').onclick = () => {
    const values = [0, 0, 0, 100, 0];
    editor.editing = true;
    restore(
      JSON.stringify({
        layers: [createLayer('Camada 1')],
        index: 0,
        steps: { frames: [{ name: 'Frontal', values, initial: values }], current: 0 },
      }),
    );
    selectTool('rect');
    commit();
  };
}
async function boot() {
  try {
    last = (!embedded && localStorage.getItem(key)) || example;
    const refs = JSON.parse(last)
      .layers.map((l) => l.plot?.dataKey)
      .filter(Boolean);
    if (refs.length) await Promise.all(refs.map(loadPlotData));
    restore(last);
  } catch (err) {
    last = example;
    restore(example);
    feedback('Não foi possível reabrir os dados locais. Importe o arquivo novamente.', true);
  }
  // Uma cena aberta pela URL entra como passo novo: Desfazer volta à cena anterior.
  const outside = await externalScene();
  if (outside) {
    editor.editing = false;
    restore(outside);
    select('scene');
    commit();
  }
  save();
  new ResizeObserver(renderEditor).observe(stage);
}

/** Abre a cena vinda do site, sem histórico anterior. Devolve a fotografia já normalizada pelo editor. */
function openHosted(json) {
  editor.editing = false;
  restore(json);
  select('scene');
  past.length = future.length = 0;
  last = snapshot();
  save();
  return last;
}

export { boot, commit, openHosted, restore, setupHistory, snapshot, watchSaves };
