import { $ } from '../core/dom.js';
import { commit } from '../core/history.js';
import { renderEditor } from '../core/render.js';
import { editor } from '../core/state.js';
import { Drawing } from '../drawing/shapes.js';
import { selectLayer, setDrawingMode } from './actions.js';
import { backgroundArt } from './appearance.js';
import { depth, startDrag } from '../viewport/input.js';

const sides = ['#42875d', '#126dae', '#a74530', '#306957', '#174959'];
const eye =
  '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M2 12Q12 -3 22 12Q12 27 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>';
function art(l, edit = false) {
  return backgroundArt(l) + Drawing.render(l.items, edit ? editor.shapeId : null, edit);
}
function svg(l, size) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 400 400">${art(l)}</svg>`;
}
function rebuildScene() {
  $('layers').replaceChildren();
  $('handles').replaceChildren();
  editor.engine.buildScene();
  editor.layers.forEach((l, i) => {
    const row = document.createElement('div');
    row.className = 'layer';
    row.dataset.layer = i;
    if (l.star) row.classList.add('symbol');
    row.innerHTML = `<button title="Selecionar camada">${svg(l, 32)}</button><input aria-label="Nome da camada" maxlength="36"><button title="Desenhar nesta camada">✎</button><button title="Mostrar ou ocultar">${eye}</button>`;
    if (l.star) {
      const icon = row.firstChild;
      icon.textContent = { sun: '☀', planet: '◉', moon: '☾' }[l.star];
      icon.style.color = l.star === 'planet' || l.star === 'moon' ? '#95dcff' : '#ffdb91';
    }
    const field = row.querySelector('input');
    field.value = l.name;
    field.onfocus = () => selectLayer(i);
    field.onchange = () => {
      field.value = l.name = field.value.trim() || 'Camada';
      renderEditor();
      commit();
    };
    field.onkeydown = (e) => {
      if (e.key === 'Enter') field.blur();
    };
    row.children[0].onclick = () => selectLayer(i);
    row.children[2].onclick = () => {
      selectLayer(i);
      setDrawingMode(true);
    };
    row.children[3].onclick = () => {
      l.visible = !l.visible;
      renderEditor();
      commit();
    };
    $('layers').append(row);
    const handle = document.createElement('button');
    handle.className = 'handle';
    handle.dataset.layer = i;
    handle.textContent = i + 1;
    handle.onpointerdown = (e) => startDrag(e, i);
    handle.onkeydown = (e) => {
      if (!['ArrowUp', 'ArrowDown'].includes(e.key)) return;
      e.preventDefault();
      selectLayer(i);
      depth(editor.view[i + 4] + (e.key === 'ArrowUp' ? 5 : -5));
      commit();
    };
    $('handles').append(handle);
  });
}

export { art, rebuildScene, sides, svg };
