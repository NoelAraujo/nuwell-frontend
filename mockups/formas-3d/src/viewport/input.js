import { $, controls, stage, views } from '../core/dom.js';
import {
  copySelection,
  deleteSelection,
  duplicateSelection,
  pasteObjects,
  selectAll,
  toggleHidden,
  toggleLock,
} from '../core/commands.js';
import { commit } from '../core/history.js';
import { renderEditor } from '../core/render.js';
import { select, selection } from '../core/selection.js';
import { closeSheet, openSheet } from '../core/sheets.js';
import { editor, isLocked } from '../core/state.js';
import { selectTool } from '../drawing/tools.js';
import { setDrawingMode } from '../layers/actions.js';
import { cancelWire, isWiring } from '../circuits/ui.js';
import { cancelMarking, finishMarking, marking } from '../objects/bench.js';
import { nudge } from '../objects/arrange.js';
import { feedback, moveTo } from '../objects/transfer.js';
import { beamTip, cancelAim, endRotate, isAiming, rotateSelection } from '../optics/ui.js';
import { openContextMenu, setupContextMenu } from './context-menu.js';
import {
  clearGroup,
  extraSelection,
  focusSelection,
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
import { nameOf, sameTarget } from './targets.js';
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
  if (editor.drag || !e.isPrimary || ![0, 2].includes(e.button) || (i != null && e.button)) return;
  e.stopPropagation();
  editor.timeline.stop();
  setHover(null);
  if (i != null) select('layer', i);
  e.target.setPointerCapture(e.pointerId);
  const q = orientation(editor.view),
    n = vec(0, 0, 1).applyQuaternion(q);
  editor.drag = { i, id: e.pointerId, x: e.clientX, y: e.clientY, start: editor.view.slice(), q, n };
  if (i == null) editor.drag.plain = !modifiedDrag(e) && !e.altKey;
}

let hovered = null,
  hoverEvent = null;
function setHover(target, e, quiet = false, tip = '') {
  if (!sameTarget(hovered, target)) {
    hovered = target;
    editor.engine.hover(target);
  }
  const solid = target?.kind === 'solid';
  const fixed = solid && isLocked(target.o, editor.layers[target.layer]);
  $('viewport').style.cursor = quiet || !target ? '' : solid && !fixed ? 'move' : 'pointer';
  const tag = $('hoverTag');
  tag.hidden = quiet || (!target && !tip) || (!!target && sameTarget(target, selection()));
  if (tag.hidden) return;
  tag.textContent = target ? nameOf(target) + (fixed ? ' · Bloqueado' : '') : tip;
  const box = stage.getBoundingClientRect();
  const x = e.clientX - box.left + 14,
    y = e.clientY - box.top + 18;
  tag.style.left = Math.max(4, Math.min(x, stage.clientWidth - tag.offsetWidth - 6)) + 'px';
  tag.style.top = Math.max(4, Math.min(y, stage.clientHeight - tag.offsetHeight - 6)) + 'px';
}
function hoverAt() {
  const e = hoverEvent;
  hoverEvent = null;
  if (!e || editor.drag || editor.editing) return;
  const handle = e.target.closest('.handle');
  if (marking) {
    const hit = e.target === $('viewport') && editor.engine.hit(e);
    setHover(hit?.o ? { kind: 'solid', layer: hit.i, id: hit.o.id } : null, e, true);
  } else if (handle) setHover({ kind: 'layer', layer: +handle.dataset.layer, id: null }, e, true);
  else {
    const target = e.target === $('viewport') ? (editor.engine.targets(e)[0] ?? null) : null;
    // Sem peça sob o cursor, o feixe de luz mostra comprimento de onda e potência.
    setHover(target, e, false, target || e.target !== $('viewport') ? '' : (beamTip(e) ?? ''));
  }
}
function trackHover(e) {
  if (e.pointerType === 'touch') return;
  if (e.buttons || editor.editing) {
    hoverEvent = null;
    if (hovered) setHover(null);
    return;
  }
  if (!hoverEvent) requestAnimationFrame(hoverAt);
  hoverEvent = e;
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
  views.slice(0, 3).forEach(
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
  const presentBtn = $('presentBtn');
  if (presentBtn) {
    presentBtn.onclick = () => {
      const on = !$('studio').classList.toggle('presenting');
      presentBtn.setAttribute('aria-pressed', String(!on));
      const nome = !on ? 'Sair da apresentação' : 'Apresentar';
      presentBtn.setAttribute('aria-label', nome);
      presentBtn.lastElementChild.textContent = nome;
      renderEditor();
    };
  }
  const lockBtn = $('lockHorizon');
  if (lockBtn) {
    lockBtn.onclick = () => {
      editor.lockHorizon = !editor.lockHorizon;
      lockBtn.setAttribute('aria-pressed', String(editor.lockHorizon));
      if (editor.lockHorizon) {
        editor.view[4 + editor.layers.length] = 0;
        editor.view[2] = Math.max(5, Math.min(88, editor.view[2]));
        updateView();
      }
      feedback(editor.lockHorizon ? 'Mesa fixa: plano horizontal travado' : 'Órbita livre', true);
    };
  }
  stage.onpointerdown = (e) => {
    if (editor.editing || e.target.closest('nav,button,#modeBar')) return;
    if (e.button === 1) return middleDown(e);
    startDrag(e, null);
  };
  stage.oncontextmenu = (e) => e.preventDefault();
  stage.onpointerleave = () => {
    hoverEvent = null;
    setHover(null);
  };
  stage.onauxclick = (e) => {
    if (!editor.editing && e.button === 1) e.preventDefault();
  };
  stage.onpointermove = (e) => {
    if (!editor.drag) trackHover(e);
    if (!editor.drag || editor.drag.id !== e.pointerId) return;
    const { x, y, i, start, n } = editor.drag;
    const dx = e.clientX - x,
      dy = e.clientY - y;
    // Até 4 px ainda é um clique. O giro parte do ponto pressionado.
    if (!editor.drag.moved && Math.hypot(dx, dy) < 4) return;
    editor.drag.moved = true;
    if (editor.drag.pan)
      return pan(editor.drag.pan.x + dx / stage.clientWidth, editor.drag.pan.y + dy / stage.clientHeight);
    if (editor.drag.objects) return transformSelection(dx, dy);
    if (i != null) {
      if (editor.layers[i].locked) return feedback(editor.layers[i].name + ' está bloqueada', true);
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
    if (editor.drag?.id !== e.pointerId || editor.drag.moved || editor.drag.i != null) return;
    if (editor.drag.pan) {
      const hit = editor.drag.pan.hit;
      if (hit?.o) toggleSolid(hit.i, hit.o);
    } else if (editor.drag.plain && !marking) {
      const under = editor.engine.targets(e);
      if (e.button === 2) openContextMenu(e, under);
      else if (under.length) select(under[0].kind, under[0].layer, under[0].id);
      else select('scene');
    }
  };
  stage.onlostpointercapture = (e) => {
    if (editor.drag?.id !== e.pointerId) return;
    const { moved } = editor.drag;
    editor.drag = null;
    if (moved) commit();
  };
  stage.addEventListener('wheel', viewportWheel, { passive: false });
  $('centerView').onclick = recenter;
  $('clearGroup').onclick = clearGroup;
  $('helpMouse').onclick = () => openSheet('mouseKeys');
  $('closeKeys').onclick = closeSheet;
  $('handles').onclick = (e) => {
    const handle = e.target.closest('.handle');
    if (handle && e.detail === 0) select('layer', +handle.dataset.layer);
  };
  setupContextMenu();
  window.addEventListener('keydown', shortcuts);
  window.addEventListener('keyup', endRotate);
  window.addEventListener('blur', endRotate);
}

/** Esc desfaz um passo por vez. Devolve false quando não há mais nada a desfazer. */
function stepBack() {
  if (isWiring()) cancelWire();
  else if (isAiming()) cancelAim();
  else if (marking) cancelMarking();
  else if (extraSelection.size) clearGroup();
  else if (editor.editing && (editor.shapeId || editor.tool !== 'select')) {
    editor.shapeId = null;
    selectTool('select');
  } else if (editor.editing) setDrawingMode(false);
  else if (selection().kind !== 'scene') select('scene');
  else return false;
  return true;
}
// No desenho, o atalho vale para a forma 2D.
function runOn(id, command) {
  if (editor.editing) $(id).click();
  else command();
}
function shortcuts(e) {
  if (e.defaultPrevented || e.target.closest?.('.sheet')) return;
  const command = e.ctrlKey || e.metaKey,
    key = e.key.toLowerCase();
  const field = e.target.closest?.('input,textarea,select,[contenteditable]');
  if (field) {
    if (key === 'escape') {
      e.preventDefault();
      field.blur();
      return;
    }
    // Controles sem texto não têm desfazer próprio.
    if (!command || !field.matches('[type=range],[type=checkbox],[type=color]')) return;
  }
  if (command && key === 'z') $(e.shiftKey ? 'redo' : 'undo').click();
  else if (command && key === 'd') runOn('clone', duplicateSelection);
  else if (command && key === 'a' && !editor.editing) selectAll();
  else if (command && key === 'c' && !editor.editing && !String(getSelection())) {
    if (!copySelection()) return;
  } else if (command && key === 'v' && !editor.editing) {
    if (!pasteObjects()) return;
  } else if (command) return;
  else if (key === 'escape') {
    if (!stepBack()) return;
  } else if (key === 'enter' && marking && !e.target.closest?.('#modeBar')) finishMarking();
  else if (['delete', 'backspace'].includes(key)) runOn('delete', deleteSelection);
  else if (e.altKey && ['arrowup', 'arrowdown'].includes(key) && !editor.editing && selection().kind === 'solid')
    moveTo(editor.layerIndex + (key === 'arrowup' ? -1 : 1));
  else if (e.altKey || editor.editing || marking) return;
  else if (['[', ']', '{', '}'].includes(key)) {
    if (!rotateSelection(key === ']' || key === '}', e.shiftKey || key === '{' || key === '}')) return;
  } else if (key === 'l') {
    if (!toggleLock()) return;
  } else if (key === 'h') {
    if (!toggleHidden()) return;
  } else if (key === 'f') focusSelection();
  else if (!nudge(key, e.shiftKey)) return;
  e.preventDefault();
}

export { depth, setupCamera, startDrag, updateView };
