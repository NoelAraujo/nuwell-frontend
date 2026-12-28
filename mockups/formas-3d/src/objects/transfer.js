import { $ } from '../core/dom.js';
import { commit } from '../core/history.js';
import { select } from '../core/selection.js';
import { activeLayer, editor, isLocked } from '../core/state.js';
import { beginPlug } from '../circuits/ui.js';
import { beginSnap } from '../optics/ui.js';
import { snap } from './arrange.js';
import { addSolid, selectedSolid, syncInspector } from './inspector.js';

function dragSolid(e, el, i, o) {
  e.stopPropagation();
  editor.timeline.stop();
  select('solid', i, o.id);
  if (activeLayer().motion?.body === o.id) {
    feedback('A trajetória controla a posição deste objeto', true);
    return;
  }
  // O plano do arraste não muda se o encaixe na protoboard ajustar a elevação.
  const height = o.lift + o.size3 / 2;
  const local = (event) => editor.engine.local(event, i, height);
  const start = local(e),
    x = o.x,
    y = o.y;
  const limit = (n) => Math.max(-450, Math.min(450, snap(n)));
  // Peças ópticas encaixam no feixe (Alt solta).
  const magnet = beginSnap(o, i);
  // Peças de circuito encaixam terminais e os fios ligados acompanham (Alt solta).
  const plug = beginPlug(o, i);
  trackTransfer(
    e,
    el,
    i,
    (event) => {
      const [a, b] = local(event);
      o.x = limit(x + a - start[0]);
      o.y = limit(y + b - start[1]);
      magnet?.update(event.altKey);
      plug?.update(event.altKey);
      editor.engine.update(editor.cameraProjection);
      syncInspector();
    },
    () => {
      o.x = x;
      o.y = y;
      magnet?.reset();
      plug?.reset();
      editor.engine.update(editor.cameraProjection);
      syncInspector();
    },
  );
}

let feedbackTimer;
function feedback(text, temporary = false) {
  clearTimeout(feedbackTimer);
  $('feedback').textContent = text;
  $('feedback').hidden = !text;
  if (temporary) feedbackTimer = setTimeout(() => feedback(''), 2100);
}
function moveTo(target) {
  const o = selectedSolid();
  if (!o || target === editor.layerIndex || !editor.layers[target]) return;
  if (isLocked(o, activeLayer())) return feedback('Bloqueado. Use L para desbloquear', true);
  if (editor.layers[target].locked) {
    syncInspector();
    return feedback(editor.layers[target].name + ' está bloqueada', true);
  }
  editor.timeline.stop();
  if (activeLayer().motion?.body === o.id) activeLayer().motion.body = '';
  activeLayer().objects = activeLayer().objects.filter((s) => s !== o);
  editor.layerIndex = target;
  editor.shapeId = null;
  addSolid(o);
  feedback(o.name + ' → ' + activeLayer().name, true);
}
function dragFromTree(e, b, i, id) {
  select('solid', i, id);
  if (!isLocked(selectedSolid(), activeLayer())) trackTransfer(e, b, i);
}
function trackTransfer(e, el, source, move, reset) {
  if (e.button !== 0) return;
  const id = e.pointerId;
  let started = false,
    dest = -1;
  el.setPointerCapture(id);
  function highlight(target) {
    if (dest === target) return;
    dest = target;
    document.querySelectorAll('.handle,.layerGroup').forEach((node) => {
      node.classList.toggle('dropHere', +node.dataset.layer === dest);
    });
    feedback(dest < 0 ? (move ? '' : 'Solte sobre uma camada') : 'Solte para mover → ' + editor.layers[dest].name);
  }
  function pointer(event) {
    if (event.pointerId !== id) return;
    if (!started && Math.hypot(event.clientX - e.clientX, event.clientY - e.clientY) < 7) return;
    if (!started && !move) feedback('Solte sobre uma camada');
    started = true;
    const nodes = document.elementsFromPoint(event.clientX, event.clientY);
    // Only the frontmost surface is a destination. Ignore the dragged mesh.
    const hit = nodes.map((node) => node.closest('.handle,.layerGroup')).find(Boolean);
    const candidate = hit ? +hit.dataset.layer : nodes.includes($('viewport')) ? editor.engine.hit(event, true)?.i : -1;
    highlight(candidate != null && candidate !== source ? candidate : -1);
    if (dest < 0) move?.(event);
    else reset?.();
  }
  function finish(event) {
    if (event.pointerId !== undefined && event.pointerId !== id) return;
    el.removeEventListener('pointermove', pointer);
    el.removeEventListener('pointerup', finish);
    el.removeEventListener('lostpointercapture', finish);
    window.removeEventListener('keydown', cancel, true);
    if (el.hasPointerCapture(id)) el.releasePointerCapture(id);
    if (!started) return;
    document.querySelectorAll('.dropHere').forEach((node) => node.classList.remove('dropHere'));
    feedback('');
    if (event.type !== 'pointerup') reset?.();
    else if (dest >= 0) {
      reset?.();
      moveTo(dest);
    } else if (move) commit();
  }
  function cancel(event) {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      finish(event);
    }
  }
  el.addEventListener('pointermove', pointer);
  el.addEventListener('pointerup', finish);
  el.addEventListener('lostpointercapture', finish);
  // Na captura, Esc cancela o arraste antes de mexer na seleção.
  window.addEventListener('keydown', cancel, true);
}

export { dragFromTree, dragSolid, feedback, moveTo };
