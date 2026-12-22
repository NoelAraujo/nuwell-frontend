import { commit } from './history.js';
import { renderEditor } from './render.js';
import { activeLayer, editor, isLocked } from './state.js';
import { select, selection } from './selection.js';
import { insertLayer, removeLayer } from '../layers/actions.js';
import { refreshDesign } from '../layers/appearance.js';
import { removeAnchors, stopMarking } from '../objects/bench.js';
import { addSolid, syncInspector } from '../objects/inspector.js';
import { feedback } from '../objects/transfer.js';
import { chosenSolids, extraSelection } from '../viewport/orbit.js';

const canDuplicate = (kind) => ['layer', 'solid', 'mark'].includes(kind);
const canDelete = (kind) => kind !== 'scene' && (kind !== 'layer' || editor.layers.length > 1);

/** Põe cópias na camada ativa e deixa todas selecionadas. */
function placeCopies(list, shift) {
  const copies = list.map((o) => ({
    ...structuredClone(o),
    id: crypto.randomUUID(),
    x: shift ? (o.x > 385 ? o.x - 65 : o.x + 65) : o.x,
    locked: false,
    hidden: false,
  }));
  const last = copies.pop();
  activeLayer().objects = [...(activeLayer().objects || []), ...copies];
  addSolid(last);
  for (const o of copies) extraSelection.add(o.id);
  if (copies.length) syncInspector();
}
function duplicateSelection() {
  const { kind, id } = selection();
  if (!canDuplicate(kind)) return;
  stopMarking();
  if (kind === 'layer') insertLayer(true);
  else if (kind === 'solid') {
    const names = chosenSolids().map(({ o }) => ({ ...o, name: o.name + ' 2' }));
    placeCopies(names, true);
  } else {
    const l = activeLayer(),
      m = structuredClone(l.marks.find((m) => m.id === id));
    m.id = crypto.randomUUID();
    if (m.type === 'pin') m.dy = (m.dy || 0) - 40;
    l.marks.push(m);
    editor.markId = m.id;
    refreshDesign();
  }
}
let clipboard = null;
const canPaste = () => !!clipboard;
function copySelection() {
  const list = chosenSolids();
  if (selection().kind !== 'solid') return false;
  clipboard = { layer: activeLayer().uid, list: structuredClone(list.map((s) => s.o)) };
  feedback(list.length > 1 ? list.length + ' objetos copiados' : list[0].o.name + ' copiado', true);
  return true;
}
function pasteObjects() {
  if (!clipboard) return false;
  stopMarking();
  // Em outra camada, a cópia fica na mesma posição.
  placeCopies(clipboard.list, clipboard.layer === activeLayer().uid);
  return true;
}
function selectAll() {
  const l = activeLayer(),
    list = (l.objects || []).filter((o) => !o.hidden && !isLocked(o, l));
  if (!list.length) return feedback('Não há objetos livres nesta camada', true);
  select('solid', editor.layerIndex, list.at(-1).id);
  for (const o of list.slice(0, -1)) extraSelection.add(o.id);
  syncInspector();
}
function deleteSelection() {
  const { kind, id } = selection(),
    l = activeLayer();
  if (!canDelete(kind)) {
    if (kind === 'layer') feedback('A cena precisa de ao menos uma camada', true);
    return;
  }
  stopMarking();
  editor.timeline.stop();
  if (kind === 'layer') return l.locked ? feedback(l.name + ' está bloqueada', true) : removeLayer();
  if (kind === 'solid') {
    const chosen = chosenSolids(),
      gone = chosen.filter(({ i, o }) => !isLocked(o, editor.layers[i])).map((s) => s.o.id);
    if (gone.length < chosen.length)
      feedback(gone.length ? 'Os objetos bloqueados foram mantidos' : 'Bloqueado. Use L para desbloquear', true);
    if (!gone.length) return;
    removeAnchors(gone);
    for (const layer of editor.layers) {
      if (gone.includes(layer.motion?.body)) layer.motion.body = '';
      if (layer.objects) layer.objects = layer.objects.filter((o) => !gone.includes(o.id));
    }
  } else if (kind === 'mark') l.marks = l.marks.filter((m) => m.id !== id);
  else if (kind === 'motion') delete l.motion;
  else if (kind === 'plot') delete l.plot;
  else Object.assign(l, { target: '', reverse: false, both: false });
  select('layer');
  refreshDesign();
}
const itemsToFlag = () => {
  const { kind } = selection();
  return kind === 'solid' ? chosenSolids().map((s) => s.o) : kind === 'layer' ? [activeLayer()] : [];
};
/** Bloqueia ou libera a seleção, ou os itens indicados. */
function toggleLock(list = itemsToFlag()) {
  if (!list.length) return false;
  const value = !list.every((item) => item.locked);
  stopMarking();
  for (const item of list) item.locked = value;
  renderEditor();
  commit();
  return true;
}
function toggleHidden(list = itemsToFlag()) {
  if (!list.length) return false;
  if (list[0] === activeLayer()) toggleLayer(editor.layerIndex);
  else {
    const value = !list.every((o) => o.hidden);
    for (const o of list) o.hidden = value;
    renderEditor();
    commit();
  }
  return true;
}
function toggleLayer(i) {
  editor.layers[i].visible = !editor.layers[i].visible;
  refreshDesign();
}

export {
  canDelete,
  canDuplicate,
  canPaste,
  copySelection,
  deleteSelection,
  duplicateSelection,
  pasteObjects,
  selectAll,
  toggleHidden,
  toggleLayer,
  toggleLock,
};
