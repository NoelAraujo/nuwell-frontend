import { $ } from '../core/dom.js';
import { commit } from '../core/history.js';
import { editor } from '../core/state.js';
import { Drawing } from '../drawing/shapes.js';
import { select } from '../core/selection.js';
import { syncTree } from '../objects/tree.js';
import { backgroundArt } from './appearance.js';
import { depth, startDrag } from '../viewport/input.js';

const sides = ['#42875d', '#126dae', '#a74530', '#306957', '#174959'];
function art(l, edit = false) {
  return backgroundArt(l) + Drawing.render(l.items, edit ? editor.shapeId : null, edit);
}
function svg(l, size) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 400 400">${art(l)}</svg>`;
}
// Miniatura da camada na árvore e nos mapas de saída e chegada do fluxo.
const thumb = (l) => svg(l, 32).replace('<svg ', '<svg class="thumb" aria-hidden="true" ');
function rebuildScene() {
  $('handles').replaceChildren();
  editor.engine.buildScene();
  editor.layers.forEach((l, i) => {
    const handle = document.createElement('button');
    handle.className = 'handle';
    handle.dataset.layer = i;
    handle.textContent = i + 1;
    handle.setAttribute('aria-label', 'Profundidade de ' + l.name);
    handle.onclick = (e) => {
      if (e.detail === 0) select('layer', i);
    };
    handle.onpointerdown = (e) => startDrag(e, i);
    handle.onkeydown = (e) => {
      if (!['ArrowUp', 'ArrowDown'].includes(e.key)) return;
      e.preventDefault();
      select('layer', i);
      depth(editor.view[i + 4] + (e.key === 'ArrowUp' ? 5 : -5));
      commit();
    };
    $('handles').append(handle);
  });
  syncTree(true);
}

export { art, rebuildScene, sides, svg, thumb };
