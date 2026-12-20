import { $ } from '../core/dom.js';
import { commit } from '../core/history.js';
import { activeLayer, editor } from '../core/state.js';
import { addSolid, pickSolid, selectedSolid, syncInspector } from './inspector.js';

function dragSolid(e, el, i, o) {
  e.stopPropagation();
  editor.timeline.stop();
  pickSolid(i, o);
  if (activeLayer().motion?.body === o.id) {
    feedback('Posição controlada pela trajetória na aba Física', true);
    return;
  }
  const local = (event) => editor.engine.local(event, i, o.lift + o.size3 / 2);
  const start = local(e),
    x = o.x,
    y = o.y;
  const limit = (n) => Math.max(-450, Math.min(450, Math.round(n)));
  trackTransfer(
    e,
    el,
    i,
    (event) => {
      const [a, b] = local(event);
      o.x = limit(x + a - start[0]);
      o.y = limit(y + b - start[1]);
      editor.engine.update(editor.cameraProjection);
      syncInspector();
    },
    () => {
      o.x = x;
      o.y = y;
      editor.engine.update(editor.cameraProjection);
      syncInspector();
    },
  );
}

function syncMoveBar() {
  const o = selectedSolid();
  $('moveBar').hidden = editor.editing || editor.panel !== 'objects' || !o || editor.layers.length < 2;
  if (!$('moveBar').hidden)
    document.querySelector('.hint').textContent = 'Arraste para mover · Botão direito para girar';
  $('movingName').textContent = o?.name || '';
  $('rise').disabled = editor.layerIndex === 0;
  $('sink').disabled = editor.layerIndex === editor.layers.length - 1;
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
  editor.timeline.stop();
  if (activeLayer().motion?.body === o.id) activeLayer().motion.body = '';
  activeLayer().objects = activeLayer().objects.filter((s) => s !== o);
  editor.layerIndex = target;
  editor.shapeId = null;
  addSolid(o);
  feedback(o.name + ' → ' + activeLayer().name, true);
}
function dragFromTree(e, b, i, id) {
  const o = editor.layers[i].objects.find((o) => o.id === id);
  pickSolid(i, o);
  trackTransfer(e, b, i);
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
    document.querySelectorAll('[data-layer]').forEach((node) => {
      node.classList.toggle('dropHere', +node.dataset.layer === dest);
    });
    feedback(dest < 0 ? 'Solte sobre uma camada ou seu nome' : 'Solte para mover → ' + editor.layers[dest].name);
  }
  function pointer(event) {
    if (event.pointerId !== id) return;
    if (!started && Math.hypot(event.clientX - e.clientX, event.clientY - e.clientY) < 7) return;
    if (!started) feedback('Solte sobre uma camada ou seu nome');
    started = true;
    const nodes = document.elementsFromPoint(event.clientX, event.clientY);
    // Only the frontmost surface is a destination. Ignore the dragged mesh.
    const hit = nodes.find((node) => node.matches('.face,.layer,.handle'))?.closest('[data-layer]');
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
    window.removeEventListener('keydown', cancel);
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
    if (event.key === 'Escape') finish(event);
  }
  el.addEventListener('pointermove', pointer);
  el.addEventListener('pointerup', finish);
  el.addEventListener('lostpointercapture', finish);
  window.addEventListener('keydown', cancel);
}

export { dragFromTree, dragSolid, feedback, moveTo, syncMoveBar };
