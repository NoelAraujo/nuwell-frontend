import { $ } from '../core/dom.js';
import { commit } from '../core/history.js';
import { editor, isLocked } from '../core/state.js';
import { heightOf, widthOf } from '../layers/appearance.js';
import { feedback } from './transfer.js';
import { selectedSolid, syncInspector } from './inspector.js';
import { chosenSolids } from '../viewport/orbit.js';

const GRID = 25;
const key = 'nuwell.formas3d.grade';
const clamp = (n) => Math.max(-450, Math.min(450, n));
const snapping = () => $('snap').checked;
const snap = (n) => (snapping() ? Math.round(n / GRID) * GRID : Math.round(n));

/** Objetos da seleção que podem sair do lugar. Avisa quando nenhum pode. */
function movable() {
  const list = chosenSolids(),
    free = list.filter(({ i, o }) => !isLocked(o, editor.layers[i]) && editor.layers[i].motion?.body !== o.id);
  if (list.length && !free.length)
    feedback(
      list.some(({ i, o }) => isLocked(o, editor.layers[i]))
        ? 'Bloqueado. Use L para desbloquear'
        : 'A trajetória controla a posição deste objeto',
      true,
    );
  return free;
}
function refresh() {
  editor.engine.update(editor.cameraProjection);
  syncInspector();
}

// A seta anda no eixo da camada que mais se aproxima daquela direção na tela.
function axisFor(i, dx, dy) {
  const { project } = editor.engine,
    [x0, y0] = project(i, 0, 0);
  let best = null;
  for (const [axis, x, y] of [
    ['x', 100, 0],
    ['y', 0, 100],
  ]) {
    const [x1, y1] = project(i, x, y),
      along = (x1 - x0) * dx + (y1 - y0) * dy;
    if (!best || Math.abs(along) > Math.abs(best.along)) best = { axis, along };
  }
  return [best.axis, Math.sign(best.along) || 1];
}
const directions = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] };
let nudged = false;
/** Devolve true se a tecla era de movimento e havia objeto selecionado. */
function nudge(name, big) {
  const lift = { pageup: 1, pagedown: -1 }[name];
  if ((!lift && !directions[name]) || !chosenSolids().length) return false;
  const list = movable();
  editor.timeline.stop();
  const step = snapping() ? GRID : big ? 10 : 1;
  for (const { i, o } of list) {
    if (lift) o.lift = Math.max(-250, Math.min(500, snap(o.lift + lift * step)));
    else {
      const [axis, sign] = axisFor(i, ...directions[name]);
      o[axis] = clamp(snap(o[axis] + sign * step));
    }
    nudged = true;
  }
  if (list.length) refresh();
  return true;
}
// Uma tecla mantida pressionada vira um único passo do Desfazer.
function endNudge() {
  if (!nudged) return;
  nudged = false;
  commit();
}

// Chamadas tardias: com imports circulares, widthOf ainda não existe quando este módulo carrega.
const scales = { x: (l) => widthOf(l), y: (l) => heightOf(l), lift: () => 1 };
/** Alinha pelo último objeto selecionado. Camadas de tamanhos diferentes usam a mesma medida. */
function align(axis) {
  const ref = selectedSolid(),
    scale = scales[axis];
  const value = ref[axis] * scale(editor.layers[editor.layerIndex]);
  for (const { i, o } of movable()) if (o !== ref) o[axis] = clamp(value / scale(editor.layers[i]));
  refresh();
  commit();
}
function distribute(axis) {
  const scale = scales[axis];
  const at = ({ i, o }) => o[axis] * scale(editor.layers[i]);
  const list = movable().sort((a, b) => at(a) - at(b));
  if (list.length < 3) return feedback('Distribuir precisa de três objetos desbloqueados', true);
  const first = at(list[0]),
    gap = (at(list.at(-1)) - first) / (list.length - 1);
  list.forEach(({ i, o }, n) => (o[axis] = clamp((first + gap * n) / scale(editor.layers[i]))));
  refresh();
  commit();
}
function setupArrange() {
  try {
    $('snap').checked = localStorage.getItem(key) === '1';
  } catch {
    // Sem armazenamento local, a grade começa desligada.
  }
  $('snap').onchange = () => {
    try {
      localStorage.setItem(key, snapping() ? '1' : '0');
    } catch {
      // A preferência vale só nesta sessão.
    }
  };
  $('groupTools').onclick = (e) => {
    const { align: a, distribute: d } = e.target.closest('button')?.dataset || {};
    if (a) align(a);
    if (d) distribute(d);
  };
  window.addEventListener('keyup', endNudge);
  window.addEventListener('blur', endNudge);
}

export { nudge, setupArrange, snap };
