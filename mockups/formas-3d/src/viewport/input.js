import { $, controls, stage, views } from '../core/dom.js';
import { commit } from '../core/history.js';
import { renderEditor } from '../core/render.js';
import { editor } from '../core/state.js';
import { selectTool } from '../drawing/tools.js';
import { selectLayer } from '../layers/actions.js';
import {
  clearGroup,
  extraSelection,
  middleDown,
  modifiedDrag,
  orbitBy,
  orientation,
  pan,
  recenter,
  toggleSolid,
  transformSelection,
  viewportWheel,
} from './orbit.js';
import { vec } from './three.js';

function updateView() {
  editor.timeline.update();
  renderEditor();
}
function depth(z) {
  editor.view[editor.layerIndex + 4] = Math.max(-200, Math.min(200, z));
  updateView();
}
function startDrag(e, i) {
  if (editor.drag || !e.isPrimary || ![0, 2].includes(e.button)) return;
  e.stopPropagation();
  editor.timeline.stop();
  if (i != null) selectLayer(i);
  e.target.setPointerCapture(e.pointerId);
  const q = orientation(editor.view),
    n = vec(0, 0, 1).applyQuaternion(q);
  editor.drag = { i, id: e.pointerId, x: e.clientX, y: e.clientY, start: editor.view.slice(), q, n };
  if (i == null) modifiedDrag(e);
}
function setupCamera() {
  controls.forEach((c, i) => {
    c.oninput = () => {
      editor.view[i === 4 ? 4 + editor.layerIndex : i] = +c.value;
      updateView();
    };
    c.onchange = commit;
  });
  $('sideTurn').oninput = (e) => {
    editor.view[4 + editor.layers.length] = +e.target.value;
    updateView();
  };
  $('sideTurn').onchange = commit;
  views.forEach(
    (b, i) =>
      (b.onclick = () => {
        editor.view[4 + editor.layers.length] = 0;
        editor.view.splice(
          1,
          2,
          ...[
            [0, 0],
            [-36, 61],
            [-12, 82],
          ][i],
        );
        updateView();
        commit();
      }),
  );
  $('reset').onclick = editor.timeline.reset;
  $('guides').onchange = renderEditor;
  stage.onpointerdown = (e) => {
    if (editor.editing || e.target.closest('nav,button,#moveBar')) return;
    if (e.button === 1) return middleDown(e);
    startDrag(e, null);
  };
  stage.onauxclick = (e) => {
    if (!editor.editing && e.button === 1) e.preventDefault();
  };
  stage.onpointermove = (e) => {
    if (!editor.drag || editor.drag.id !== e.pointerId) return;
    const { x, y, i, start, n } = editor.drag;
    const dx = e.clientX - x,
      dy = e.clientY - y;
    if (editor.drag.pan) {
      if (!editor.drag.moved && Math.hypot(dx, dy) < 4) return;
      editor.drag.moved = true;
      return pan(editor.drag.pan.x + dx / stage.clientWidth, editor.drag.pan.y + dy / stage.clientHeight);
    }
    if (editor.drag.objects) return transformSelection(dx, dy);
    if (i != null) {
      const delta = (dx * n.x - dy * n.y) / (editor.cameraProjection.scale * Math.max(0.1, n.x * n.x + n.y * n.y));
      return depth(Math.round(start[i + 4] + delta));
    }
    orbitBy(dx, dy);
    editor.drag.x = e.clientX;
    editor.drag.y = e.clientY;
    editor.drag.q = orientation(editor.view);
    updateView();
  };
  stage.onpointerup = (e) => {
    if (editor.drag?.id === e.pointerId && editor.drag.pan && !editor.drag.moved) {
      const hit = editor.drag.pan.hit;
      if (hit?.o) toggleSolid(hit.i, hit.o);
    }
  };
  stage.onlostpointercapture = (e) => {
    if (editor.drag?.id !== e.pointerId) return;
    const click = editor.drag.pan && !editor.drag.moved;
    editor.drag = null;
    if (!click) commit();
  };
  stage.addEventListener('wheel', viewportWheel, { passive: false });
  $('centerView').onclick = recenter;
  $('clearGroup').onclick = clearGroup;
  $('helpMouse').onclick = () => $('mouseKeys').showModal();
  $('closeKeys').onclick = () => $('mouseKeys').close();
  window.addEventListener('keydown', (e) => {
    if (e.target.matches('input,textarea,select')) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      $(e.shiftKey ? 'redo' : 'undo').click();
    }
    if (!editor.editing && e.key === 'Escape' && extraSelection.size) clearGroup();
    if (editor.editing && e.key === 'Escape') {
      editor.shapeId = null;
      selectTool('select');
    }
    if (editor.editing && editor.shapeId && ['Backspace', 'Delete'].includes(e.key)) $('delete').click();
  });
}

export { depth, setupCamera, startDrag, updateView };
