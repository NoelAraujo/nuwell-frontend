import { $ } from '../core/dom.js';
import { commit, restore } from '../core/history.js';
import { renderEditor } from '../core/render.js';
import { activeLayer, createLayer, editor } from '../core/state.js';
import { syncEffects } from '../drawing/effects.js';
import { selectLayer, setDrawingMode } from '../layers/actions.js';
import { refreshDesign } from '../layers/appearance.js';
import { rebuildScene } from '../layers/list.js';
import { syncLab } from '../motion/panel.js';
import { removeAnchors, stopMarking, syncBench } from './bench.js';
import { syncParts } from './parts.js';
import { dragFromTree, moveTo, syncMoveBar } from './transfer.js';
import { syncPlotPanel } from '../plots/panel.js';
import { extraSelection, refreshSelection, toggleSolid } from '../viewport/orbit.js';

let treeKey = '';
const kinds = ['Cubo', 'Esfera', 'Cilindro', 'Cone', 'Pirâmide', 'Cristal'];
const colors = ['#6960e8', '#e86f34', '#148eb1', '#e19821', '#10a27e', '#b352df'];
const fields = [
  ['size3', 'Tamanho', 8, 500],
  ['x', 'Posição X', -450, 450],
  ['y', 'Posição Y', -450, 450],
  ['lift', 'Elevação', -250, 500],
  ['turn', 'Rotação', -180, 180],
  ['lean', 'Inclinação', -180, 180],
  ['bank', 'Inclinação Y', -180, 180],
];
function selectedSolid() {
  return activeLayer().objects?.find((o) => o.id === editor.solidId);
}
function makeSolid(kind, x = 0, y = 0) {
  return {
    kind,
    x,
    y,
    id: crypto.randomUUID(),
    name: kinds[kind],
    color: colors[kind],
    lift: 0,
    size3: 80,
    turn: 0,
    lean: 0,
    material: 'matte',
  };
}
function showPanel(name) {
  if (name !== 'bench') stopMarking();
  editor.panel = name;
  syncMoveBar();
  if (!editor.editing)
    document.querySelector('.hint').textContent =
      name === 'objects'
        ? 'Arraste um sólido para mover · Arraste o fundo para girar'
        : 'Arraste o fundo ou use o botão direito para girar · Duplo clique para editar';
  for (const id of ['style', 'objects', 'flow', 'motion', 'bench', 'view']) {
    $(id + 'Tab').classList.toggle('active', name === id);
    $(id + 'Tab').setAttribute('aria-pressed', name === id);
  }
  $('design').hidden = !['style', 'flow'].includes(name);
  $('flowPanel').hidden = name !== 'flow';
  $('stylePanel').hidden = name !== 'style';
  $('local').hidden = name !== 'style';
  $('plots').hidden = name !== 'plots';
  $('bench').hidden = name !== 'bench';
  syncBench();
  $('motion').hidden = name !== 'motion';
  $('objects').hidden = name !== 'objects';
  $('selection').hidden = name === 'view' || name === 'flow';
  document.body.classList.toggle('flowMode', name === 'flow');
  document.querySelectorAll('.scene').forEach((el) => (el.hidden = name !== 'view'));
  $('properties').hidden = !editor.editing || name !== 'style';
  document.querySelector('aside').scrollTop = 0;
}
function pickSolid(i, o) {
  selectLayer(i);
  editor.solidId = o.id;
  if (editor.editing) setDrawingMode(false);
  showPanel('objects');
  syncInspector();
}
function syncInspector() {
  syncPlotPanel();
  syncEffects();
  syncParts();
  syncBench();
  $('current').textContent = activeLayer().name;
  const o = selectedSolid();
  $('settings').hidden = !o;
  $('empty').hidden = !!o;
  syncMoveBar();
  const signature = JSON.stringify(
    editor.layers.map((l) => [l.uid, l.name, l.objects?.map((s) => [s.id, s.name, s.color])]),
  );
  if (signature !== treeKey) {
    treeKey = signature;
    const tree = $('tree');
    tree.innerHTML = '<h2>Objetos 3D</h2>';
    $('parent').replaceChildren();
    editor.layers.forEach((l, i) => {
      $('parent').append(new Option(l.name, i));
      if (!l.objects?.length) return;
      const title = document.createElement('small');
      title.textContent = l.name;
      tree.append(title);
      for (const s of l.objects) {
        const b = document.createElement('button');
        b.innerHTML = '<i></i><span></span>';
        b.firstChild.style.background = s.color;
        b.lastChild.textContent = s.name;
        b.dataset.id = s.id;
        b.title = 'Arraste para uma camada ou clique para selecionar';
        b.onpointerdown = (e) => {
          if (!e.shiftKey) dragFromTree(e, b, i, s.id);
        };
        b.onclick = (e) =>
          (e.shiftKey ? toggleSolid : pickSolid)(
            i,
            editor.layers[i].objects.find((v) => v.id === s.id),
          );
        tree.append(b);
      }
    });
    if (!tree.querySelector('button'))
      tree.insertAdjacentHTML('beforeend', '<small>Selecione uma camada e adicione um sólido.</small>');
  }
  for (const b of $('tree').querySelectorAll('button'))
    b.classList.toggle('active', b.dataset.id === o?.id || extraSelection.has(b.dataset.id));
  refreshSelection();
  if (!editor.editing && editor.panel === 'objects' && $('moveBar').hidden)
    document.querySelector('.hint').textContent = 'Arraste um sólido para mover · Arraste o fundo para girar';
  if (!o) return;

  if (document.activeElement !== $('objectName')) $('objectName').value = o.name;
  $('tint').value = o.color;
  $('material').value = o.material;
  $('spin').checked = !!o.spin;
  $('parent').value = editor.layerIndex;
  for (const [key] of fields) {
    const c = $('obj-' + key);
    c.value = o[key] ?? 0;
    c.previousElementSibling.lastElementChild.value = c.value + (['turn', 'lean', 'bank'].includes(key) ? '°' : ' px');
  }
}
function addSolid(o) {
  extraSelection.clear();
  const l = activeLayer();
  l.objects ??= [];
  l.objects.push(o);
  l.visible = true;
  editor.solidId = o.id;
  rebuildScene();
  setDrawingMode(false);
  showPanel('objects');
  commit();
}
function demoSolids() {
  const stack = ['Geometria', 'Órbitas', 'Base'].map((name, i) => ({
    ...createLayer(name),
    paint: ['#b9c3ff', '#89dcf2', '#8de2d2'][i],
    fill: 'solid',
    opacity: 78,
    size: 86,
    objects: [],
  }));
  stack[0].objects = [makeSolid(0, -88, 0), makeSolid(1, 88, 0)];
  stack[1].objects = [makeSolid(5, 0, 0)];
  stack[2].objects = [makeSolid(2, -100, 25), makeSolid(4, 94, 10)];
  const frames = [
    [145, -28, 65, 100],
    [155, 28, 76, 100],
    [10, 0, 0, 100],
  ].map((v, i) => {
    const values = v.concat([0, 0, 0]);
    return { name: ['Sólidos', 'Lateral', 'Frontal'][i], values, initial: values };
  });
  editor.editing = false;
  editor.solidId = stack[0].objects[0].id;
  restore(JSON.stringify({ layers: stack, index: 0, steps: { frames, current: 0 } }));
  showPanel('objects');
  commit();
}
function setupStudio() {
  $('browse').onclick = () => $('gallery').showModal();
  $('closeGallery').onclick = () => $('gallery').close();
  $('cards').onclick = (e) => {
    if (e.target.closest('button')) $('gallery').close();
  };
  $('demo').onclick = demoSolids;
  for (const name of ['style', 'objects', 'flow', 'motion', 'bench', 'view'])
    $(name + 'Tab').onclick = () => {
      if (name !== 'style' && editor.editing) setDrawingMode(false);
      showPanel(name);
      syncLab();
      if (name === 'objects' && !selectedSolid() && activeLayer().objects?.length)
        pickSolid(editor.layerIndex, activeLayer().objects[0]);
    };
  $('insert').onclick = () => {
    $('objectsTab').click();
    $('library').firstChild.focus();
  };
  const icons = [
    'M3 7L12 2L21 7V17L12 22L3 17ZM3 7L12 12L21 7M12 12V22',
    'M2 12a10 10 0 1 0 20 0a10 10 0 1 0 -20 0M3 10Q12 17 21 10M12 2Q4 12 12 22',
    'M3 6C3 1 21 1 21 6V18C21 23 3 23 3 18ZM3 6C3 11 21 11 21 6',
    'M12 2L2 19Q12 24 22 19Z',
    'M12 2L2 17L13 22L22 17ZM12 2L13 22',
    'M12 1L3 12L12 23L21 12ZM3 12H21M12 1V23',
  ];
  kinds.forEach((name, i) => {
    const b = document.createElement('button');
    b.innerHTML = `<svg width="30" height="30" viewBox="0 0 24 24"><path d="${icons[i]}" stroke="${colors[i]}" stroke-width="1.45" fill="${colors[i]}22" stroke-linejoin="round"/></svg>${name}`;
    b.onclick = () => addSolid(makeSolid(i, [0, -100, 100][(activeLayer().objects?.length || 0) % 3]));
    $('library').append(b);
  });
  for (const [key, title, min, max] of fields) {
    $('axes').insertAdjacentHTML(
      'beforeend',
      `<label for="obj-${key}">${title}<output></output></label><input id="obj-${key}" type="range" min="${min}" max="${max}">`,
    );
    const c = $('obj-' + key);
    c.oninput = () => {
      const o = selectedSolid();
      o[key] = +c.value;
      editor.engine.update(editor.cameraProjection);
      syncInspector();
    };
    c.onchange = commit;
  }
  $('objectName').onchange = (e) => {
    selectedSolid().name = e.target.value.trim() || kinds[selectedSolid().kind];
    e.target.value = selectedSolid().name;
    syncInspector();
    commit();
  };
  $('tint').oninput = (e) => {
    selectedSolid().color = e.target.value;
    rebuildScene();
    renderEditor();
  };
  $('tint').onchange = commit;
  $('material').onchange = (e) => {
    selectedSolid().material = e.target.value;
    refreshDesign();
  };
  $('spin').onchange = (e) => {
    selectedSolid().spin = e.target.checked;
    refreshDesign();
  };
  $('duplicate').onclick = () => {
    const o = selectedSolid();
    addSolid({ ...o, id: crypto.randomUUID(), x: o.x > 100 ? o.x - 65 : o.x + 65, name: o.name + ' 2' });
  };
  $('discard').onclick = () => {
    removeAnchors([editor.solidId]);
    if (activeLayer().motion?.body === editor.solidId) activeLayer().motion.body = '';
    activeLayer().objects = activeLayer().objects.filter((o) => o.id !== editor.solidId);
    editor.solidId = null;
    refreshDesign();
  };
  $('parent').onchange = (e) => moveTo(+e.target.value);
  $('rise').onclick = () => moveTo(editor.layerIndex - 1);
  $('sink').onclick = () => moveTo(editor.layerIndex + 1);
  window.addEventListener('keydown', (e) => {
    if (
      !e.altKey ||
      $('moveBar').hidden ||
      !['ArrowUp', 'ArrowDown'].includes(e.key) ||
      e.target.matches('input,select')
    )
      return;
    e.preventDefault();
    moveTo(editor.layerIndex + (e.key === 'ArrowUp' ? -1 : 1));
  });
  showPanel('style');
}

// Invert the perspective at the selected solid's elevation.

export { addSolid, makeSolid, pickSolid, selectedSolid, setupStudio, showPanel, syncInspector };
