import { $, stage } from '../core/dom.js';
import { commit } from '../core/history.js';
import { select, selection } from '../core/selection.js';
import { activeLayer, editor, isLocked } from '../core/state.js';
import { selectLayer, setDrawingMode } from '../layers/actions.js';
import { showPanel, syncInspector } from '../objects/inspector.js';
import { feedback } from '../objects/transfer.js';
import { syncHint } from './hint.js';
import { updateView } from './input.js';
import { T, vec } from './three.js';

// Older decks store just pitch and yaw. The extra angle follows all layer depths.
function orientation(values) {
  const r = Math.PI / 180;
  return new T.Quaternion().setFromEuler(
    new T.Euler(-values[2] * r, (values[4 + editor.layers.length] || 0) * r, -values[1] * r),
  );
}
function setOrientation(values, q) {
  const e = new T.Euler().setFromQuaternion(q),
    d = 180 / Math.PI;
  values[1] = -e.z * d;
  values[2] = -e.x * d;
  values[4 + editor.layers.length] = e.y * d;
  return values;
}
function interpolateView(from, to, t) {
  if (t >= 1) return to.slice();
  const values = Array.from(
    { length: Math.max(from.length, to.length) },
    (_, i) => (from[i] ?? 0) * (1 - t) + (to[i] ?? 0) * t,
  );
  return setOrientation(values, orientation(from).slerp(orientation(to), t));
}
function orbitBy(dx, dy) {
  if (editor.lockHorizon) {
    // Mesa fixa (turntable): gira ao redor do eixo Z vertical e mantém o horizonte nivelado.
    // dx e dy são incrementais (input.js atualiza drag.x/y a cada quadro).
    editor.view[1] = ((((editor.view[1] + dx * 0.45 + 180) % 360) + 360) % 360) - 180;
    editor.view[2] = Math.max(5, Math.min(88, editor.view[2] + dy * 0.4));
    editor.view[4 + editor.layers.length] = 0;
    return;
  }
  // Screen Y points down. Premultiplying applies the change in view space.
  const distance = Math.hypot(dx, dy);
  if (!distance) return;
  const radius = Math.max(110, Math.min(stage.clientWidth, stage.clientHeight) * 0.34);
  const delta = new T.Quaternion().setFromAxisAngle(vec(dy / distance, dx / distance, 0), distance / radius);
  setOrientation(editor.view, delta.multiply(editor.drag.q).normalize());
}

// Pan is stored as fractions of the viewport, after the optional side angle.
function pan(x, y) {
  const offset = 4 + editor.layers.length;
  editor.view[offset] ??= 0;
  editor.view[offset + 1] = x;
  editor.view[offset + 2] = y;
  updateView();
}
function recenter() {
  pan(0, 0);
  commit();
  feedback('Cena centralizada', true);
}
/** Traz o objeto selecionado para o meio da prévia. */
function focusSelection() {
  if (selection().kind !== 'solid') return recenter();
  const [x, y] = editor.engine.centerOf(editor.solidId),
    offset = 5 + editor.layers.length;
  pan(
    (editor.view[offset] || 0) + 0.5 - x / stage.clientWidth,
    (editor.view[offset + 1] || 0) + 0.5 - y / stage.clientHeight,
  );
  commit();
}
let middleClick;
function middleDown(e) {
  e.preventDefault();
  const now = performance.now();
  if (
    middleClick &&
    now - middleClick.time < 450 &&
    Math.hypot(e.clientX - middleClick.x, e.clientY - middleClick.y) < 7
  ) {
    middleClick = null;
    recenter();
  } else middleClick = { time: now, x: e.clientX, y: e.clientY };
}

const extraSelection = new Set();
function chosenSolids() {
  return editor.layers.flatMap((l, i) =>
    (l.objects || []).filter((o) => o.id === editor.solidId || extraSelection.has(o.id)).map((o) => ({ i, o })),
  );
}
const freeSolids = () => chosenSolids().filter(({ i, o }) => !isLocked(o, editor.layers[i]));
function toggleSolid(i, o) {
  if (!o) return;
  const list = chosenSolids();
  const picked = list.some((s) => s.o === o) ? list.filter((s) => s.o !== o) : list.concat({ i, o });
  const focus = picked.pop();
  extraSelection.clear();
  if (focus) {
    selectLayer(focus.i);
    editor.solidId = focus.o.id;
    for (const s of picked) extraSelection.add(s.o.id);
  } else editor.solidId = null;
  if (editor.editing) setDrawingMode(false);
  showPanel('objects');
  syncInspector();
}
function clearGroup() {
  extraSelection.clear();
  syncInspector();
}
function refreshSelection() {
  const list = chosenSolids();
  $('groupStatus').hidden = editor.editing || list.length < 2;
  $('groupCount').textContent = list.length + ' selecionados';
  const { kind, layer, id } = selection();
  const targets =
    kind === 'solid'
      ? list.map((s) => ({ kind, layer: s.i, id: s.o.id }))
      : kind === 'scene'
        ? []
        : kind === 'flow'
          ? [layer, editor.layers.findIndex((l) => l.uid === activeLayer().target)]
              .filter((i) => i >= 0)
              .map((i) => ({ kind: 'layer', layer: i, id: null }))
          : [{ kind, layer, id }];
  editor.engine?.highlight(targets);
  syncHint();
}
function transformSelection(dx, dy) {
  const angle = Math.hypot(dx, dy);
  if (!angle) return;
  const delta = new T.Quaternion().setFromAxisAngle(vec(dy / angle, dx / angle, 0), angle / 180);
  for (const { o, parent, q } of editor.drag.objects) {
    const local = parent.clone().invert().multiply(delta).multiply(parent).multiply(q);
    const rot = new T.Euler().setFromQuaternion(local, 'ZXY');
    o.lean = (rot.x * 180) / Math.PI;
    o.bank = (rot.y * 180) / Math.PI;
    o.turn = (-rot.z * 180) / Math.PI;
  }
  editor.engine.update(editor.cameraProjection);
  syncInspector();
}
function modifiedDrag(e) {
  if (e.button !== 0 || (!e.shiftKey && !e.ctrlKey)) return false;
  if (e.shiftKey) {
    const hit = editor.engine.hit(e);
    editor.drag.pan = {
      x: editor.view[5 + editor.layers.length] || 0,
      y: editor.view[6 + editor.layers.length] || 0,
      hit,
    };
    return true;
  }
  const hit = editor.engine.hit(e);
  if (hit?.o && !chosenSolids().length) select('solid', hit.i, hit.o.id);
  editor.drag.objects = freeSolids().map(({ o }) => {
    const mesh = editor.engine.solids.get(o.id);
    return { o, q: mesh.quaternion.clone(), parent: mesh.parent.getWorldQuaternion(new T.Quaternion()) };
  });
  if (!editor.drag.objects.length)
    feedback(chosenSolids().length ? 'Bloqueado. Use L para desbloquear' : 'Selecione um objeto 3D para girar', true);
  return true;
}
function viewportWheel(e) {
  if (editor.editing || e.target.closest('select,input')) return;
  e.preventDefault();
  const amount = (e.deltaY || e.deltaX) * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? stage.clientHeight : 1);
  if (!amount) return;
  if (e.ctrlKey) {
    const list = freeSolids();
    if (!list.length)
      return feedback(
        chosenSolids().length ? 'Bloqueado. Use L para desbloquear' : 'Selecione um objeto 3D para redimensionar',
        true,
      );
    const factor = Math.exp(-Math.max(-600, Math.min(600, amount)) * 0.001);
    for (const { o } of list) o.size3 = Math.max(8, Math.min(500, Math.round(o.size3 * factor * 100) / 100));
    editor.engine.update(editor.cameraProjection);
    syncInspector();
  } else {
    editor.view[3] = Math.min(280, Math.max(40, editor.view[3] - amount * (e.shiftKey ? 0.016 : 0.08)));
    updateView();
  }
  commit();
}

export {
  chosenSolids,
  clearGroup,
  extraSelection,
  focusSelection,
  interpolateView,
  middleDown,
  modifiedDrag,
  orbitBy,
  orientation,
  pan,
  recenter,
  refreshSelection,
  toggleSolid,
  transformSelection,
  viewportWheel,
};
