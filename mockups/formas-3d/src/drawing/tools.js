import { $ } from '../core/dom.js';
import { commit } from '../core/history.js';
import { renderEditor } from '../core/render.js';
import { activeLayer, editor, selectedShape } from '../core/state.js';
import { syncEffects } from './effects.js';
import { Drawing } from './shapes.js';
import { setDrawingMode } from '../layers/actions.js';
import { heightOf, widthOf } from '../layers/appearance.js';
import { art, rebuildScene } from '../layers/list.js';

function renderSheet() {
  syncEffects();
  $('board').style.transform =
    'translate(-50%,-50%) scale(' +
    Math.min(1, 100 / (activeLayer().ratio || 100)) +
    ',' +
    Math.min(1, (activeLayer().ratio || 100) / 100) +
    ')';
  const ghost = $('trace').checked
    ? editor.layers
        .map((l, i) =>
          i !== editor.layerIndex && l.visible
            ? `<g transform="translate(200 200) scale(${widthOf(l) / widthOf(activeLayer())} ${heightOf(l) / heightOf(activeLayer())}) translate(-200 -200)" pointer-events="none" opacity=".18">${art(l)}</g>`
            : '',
        )
        .join('')
    : '';
  $('sheet').innerHTML = ghost + art(activeLayer(), true);
  $('clone').disabled = $('delete').disabled = !selectedShape();
  $('sheet').style.cursor = editor.tool === 'select' ? 'default' : 'crosshair';
}
function selectTool(name) {
  editor.tool = name;
  for (const b of $('tools').children) b.classList.toggle('active', editor.editing && b.dataset.tool === name);
  document.querySelector('.hint').textContent = !editor.editing
    ? 'Arraste o fundo ou use o botão direito para girar · Duplo clique para editar'
    : name === 'select'
      ? 'Arraste para mover · Use os cantos para redimensionar'
      : name === 'text'
        ? 'Clique para escrever · Clique duas vezes para editar'
        : 'Arraste na prancheta para desenhar';
  if (editor.editing) renderSheet();
}
function change(items, id, final) {
  const changed = items !== activeLayer().items;
  activeLayer().items = items;
  editor.shapeId = id;
  if (selectedShape()) $('color').value = selectedShape().color;
  if (final) {
    if (changed) activeLayer().visible = true;
    selectTool('select');
    rebuildScene();
    renderEditor();
    commit();
  } else renderSheet();
}
function setupDrawing() {
  const tools = [
    ['select', 'Selecionar', 'M4 3L20 14L13 15L10 21Z'],
    ['rect', 'Retângulo', 'M4 4H20V20H4Z'],
    ['circle', 'Círculo', 'M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0'],
    ['triangle', 'Triângulo', 'M12 3L22 20H2Z'],
    ['pen', 'À mão livre', 'M4 16L17 3L21 7L8 20L3 21ZM14 6L18 10'],
    ['text', 'Texto', 'M4 7V4H20V7M12 4V20M8 20H16'],
  ];
  for (const [name, title, path] of tools) {
    const b = document.createElement('button');
    b.title = title;
    b.dataset.tool = name;
    b.innerHTML = `<svg width="21" height="21" viewBox="0 0 24 24"><path stroke="currentColor" fill="none" stroke-width="1.8" stroke-linejoin="round" d="${path}"/></svg>`;
    b.onclick = () => {
      if (!editor.editing) setDrawingMode(true);
      if (name !== 'select') editor.shapeId = null;
      selectTool(name);
    };
    $('tools').append(b);
  }
  Drawing.bind($('sheet'), {
    get: () => ({
      items: activeLayer().items,
      selectedId: editor.shapeId,
      tool: editor.editing ? editor.tool : 'none',
      color: $('color').value,
    }),
    change,
  });
  $('clone').onclick = () => {
    const c = { ...selectedShape(), id: crypto.randomUUID() };
    c.x = Math.min(400 - c.w, c.x + 15);
    c.y = Math.min(400 - c.h, c.y + 15);
    change([...activeLayer().items, c], c.id, true);
  };
  $('delete').onclick = () =>
    change(
      activeLayer().items.filter((i) => i.id !== editor.shapeId),
      null,
      true,
    );
  $('color').oninput = () => {
    if (selectedShape()) {
      selectedShape().color = $('color').value;
      renderSheet();
    }
  };
  $('color').onchange = () => {
    rebuildScene();
    renderEditor();
    commit();
  };
  for (const color of ['#293146', '#6842e9', '#1385da', '#13ad82', '#ff5927', '#ffcb35', '#ffffff']) {
    const b = document.createElement('button');
    b.style.background = color;
    b.title = color;
    b.onclick = () => {
      $('color').value = color;
      $('color').oninput();
      $('color').onchange();
    };
    $('palette').append(b);
  }
}

export { renderSheet, selectTool, setupDrawing };
