import { $ } from '../core/dom.js';
import { editor } from '../core/state.js';
import { magicScene } from './magic.js';
import { locationOn } from './panel.js';
import { heightOf, widthOf } from '../layers/appearance.js';

function renderFlows(depths, scale, top, angle, yaw) {
  const overlay = $('streams');
  if (editor.editing) return;

  const special = [];
  const project = editor.engine.project;
  function anchor(i, [x, y]) {
    return project(i, x * widthOf(editor.layers[i]), y * heightOf(editor.layers[i]));
  }
  let n = 0;
  function path(d, color, width, extra = '') {
    let el = overlay.children[n++];
    if (!el) {
      el = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      el.setAttribute('fill', 'none');
      el.setAttribute('stroke-linecap', 'round');
      overlay.append(el);
    }
    el.setAttribute('d', d);
    el.setAttribute('stroke', color);
    el.setAttribute('stroke-width', width);
    el.setAttribute('stroke-dasharray', extra || 'none');
    el.classList.toggle('moving', !!extra && extra !== '3 6');
    return el;
  }
  if ($('guides').checked && !editor.layers.some((l) => l.scene === 'Cachoeira')) {
    for (const x of [-182, 182])
      for (const y of [-182, 182]) {
        const pts = editor.layers.flatMap((l, i) => (l.visible ? [project(i, x * widthOf(l), y * heightOf(l))] : []));
        if (pts.length > 1) path('M' + pts.join(' L'), '#42516a45', 1, '3 6');
      }
  }
  editor.layers.forEach((l, i) => {
    if (!l.visible || !l.target) return;
    const j = editor.layers.findIndex((o) => o.uid === l.target && o.visible);
    if (j < 0) return;
    const a = anchor(i, locationOn(l, 'startPad')),
      b = anchor(j, locationOn(l, 'endPad'));
    special.push(l.reverse ? { l, a: b, b: a } : { l, a, b });
  });
  magicScene(
    special,
    editor.layers.map((l, i) => ({ l, p: project(i, 0, 0) })),
    scale,
    angle,
  );
  while (overlay.children.length > n) overlay.lastChild.remove();
}

export { renderFlows };
