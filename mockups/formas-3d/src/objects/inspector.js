import { itemOf } from '../../../../src/lib/cenas3d/catalog/index.js';
import { syncItem } from '../catalog/panel.js';
import { canDelete, canDuplicate, deleteSelection, duplicateSelection, toggleLock } from '../core/commands.js';
import { $ } from '../core/dom.js';
import { commit, restore } from '../core/history.js';
import { icon } from '../core/icons.js';
import { renderEditor } from '../core/render.js';
import { select, selection } from '../core/selection.js';
import { closeSheet, openSheet } from '../core/sheets.js';
import { activeLayer, createLayer, editor, isLocked } from '../core/state.js';
import { syncEffects } from '../drawing/effects.js';
import { setDrawingMode } from '../layers/actions.js';
import { refreshDesign } from '../layers/appearance.js';
import { rebuildScene } from '../layers/list.js';
import { syncPlotPanel } from '../plots/panel.js';
import { syncOptics } from '../optics/ui.js';
import { chosenSolids, extraSelection, refreshSelection } from '../viewport/orbit.js';
import { syncBench } from './bench.js';
import { syncParts } from './parts.js';
import { moveTo } from './transfer.js';
import { syncTree } from './tree.js';

const sections = {
  view: 'viewPanel',
  style: 'stylePanel',
  objects: 'objects',
  bench: 'bench',
  motion: 'motion',
  plots: 'plots',
  flow: 'flowPanel',
};
const kinds = ['Cubo', 'Esfera', 'Cilindro', 'Cone', 'Pirâmide', 'Cristal'];
const colors = ['#6960e8', '#e86f34', '#148eb1', '#e19821', '#10a27e', '#b352df'];
const fields = [
  ['sizeField', 'size3', 'Tamanho', 8, 500],
  ['positionFields', 'x', 'Posição X', -450, 450],
  ['positionFields', 'y', 'Posição Y', -450, 450],
  ['positionFields', 'lift', 'Elevação', -250, 500],
  ['rotationFields', 'turn', 'Rotação (°)', -180, 180],
  ['rotationFields', 'lean', 'Inclinação X (°)', -180, 180],
  ['rotationFields', 'bank', 'Inclinação Y (°)', -180, 180],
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
function display(name) {
  editor.panel = name;
  for (const [panel, id] of Object.entries(sections)) $(id).hidden = panel !== name;
  const drawing = editor.editing && name === 'style';
  $('properties').hidden = !drawing;
  if (drawing) $('stylePanel').hidden = true;
  document.body.classList.toggle('flowMode', name === 'flow');
}
function showPanel(name) {
  display(name);
  syncInspector();
}
function pickSolid(i, o) {
  select('solid', i, o.id);
}

let headKey = '',
  naming = null;
// O clique em outro item troca a seleção antes de o campo perder o foco.
function saveName() {
  if (!naming) return;
  const { target, field, fallback } = naming;
  naming = null;
  const value = $('selName').value.trim() || fallback;
  if (target[field] === value) return;
  target[field] = value;
  if (field === 'text') editor.engine.invalidate();
  commit();
}
function namedItem({ kind, id }) {
  const l = activeLayer();
  if (editor.editing) return null;
  if (kind === 'layer') return { target: l, field: 'name', fallback: 'Camada' };
  if (kind === 'solid') {
    const o = selectedSolid();
    if (chosenSolids().length > 1) return null;
    return { target: o, field: 'name', fallback: kinds[o.kind] };
  }
  const mark = kind === 'mark' && l.marks.find((m) => m.id === id);
  return mark?.type === 'pin' ? { target: mark, field: 'text', fallback: 'Anotação' } : null;
}
function syncHead(current) {
  const { kind, id } = current,
    l = activeLayer();
  const key = [kind, l.uid, id, editor.editing, chosenSolids().length > 1].join();
  if (key !== headKey) {
    saveName();
    headKey = key;
    document.querySelector('aside').scrollTop = 0;
  }
  const item = namedItem(current);
  const mark = kind === 'mark' && l.marks.find((m) => m.id === id);
  const exists = (kind !== 'motion' || l.motion) && (kind !== 'flow' || l.target);
  const symbol = editor.editing ? 'pencil' : mark ? mark.type : kind;
  if ($('selIcon').dataset.icon !== symbol) {
    $('selIcon').dataset.icon = symbol;
    $('selIcon').innerHTML = icon(symbol);
  }
  const title = editor.editing
    ? 'Desenho'
    : {
        scene: 'Câmera e vista',
        solid: 'Vários objetos',
        mark: 'Feixe',
        motion: 'Trajetória',
        plot: 'Gráfico 3D',
        flow: 'Fluxo',
      }[kind];
  const name = $('selName');
  name.readOnly = !item;
  name.maxLength = kind === 'mark' ? 80 : 36;
  const value = item ? item.target[item.field] : title;
  if (!naming && name.value !== value) name.value = value;
  const group = chosenSolids().length;
  $('selKind').textContent = editor.editing
    ? 'Em ' + l.name
    : kind === 'solid' && group > 1
      ? group + ' objetos selecionados'
      : {
          scene: 'Vale para a etapa atual',
          layer: 'Camada',
          solid: 'Objeto em ' + l.name,
          mark: (mark?.type === 'pin' ? 'Anotação em ' : 'Marcação em ') + l.name,
          motion: (exists ? 'Em ' : 'Nova, em ') + l.name,
          plot: 'Em ' + l.name,
          flow: (exists ? 'Sai de ' : 'Novo, a partir de ') + l.name,
        }[kind];
  $('selCopy').hidden = editor.editing || !canDuplicate(kind);
  const chosen = kind === 'solid' ? chosenSolids().map((s) => s.o) : kind === 'layer' ? [l] : [];
  const locked = chosen.length > 0 && chosen.every((item) => item.locked),
    inLayer = kind === 'solid' && l.locked;
  $('selLock').hidden = editor.editing || !chosen.length;
  if ($('selLock').getAttribute('aria-pressed') !== String(locked)) {
    $('selLock').setAttribute('aria-pressed', locked);
    $('selLock').innerHTML = icon(locked ? 'lock' : 'unlock');
    $('selLock').title = (locked ? 'Desbloquear' : 'Bloquear') + ' (L)';
    $('selLock').setAttribute('aria-label', 'Bloqueado');
  }
  $('lockNote').hidden = editor.editing || (!locked && !inLayer);
  $('lockText').textContent = inLayer ? 'Camada bloqueada' : kind === 'layer' ? 'Bloqueada' : 'Bloqueado';
  // Aparência continua editável; o que muda de lugar ou de tamanho, não.
  const fixed = kind === 'solid' ? isLocked(selectedSolid(), l) : !!l.locked;
  for (const el of document.querySelectorAll(kind === 'solid' ? '#objects .fixable' : '#stylePanel .fixable'))
    el.disabled = fixed;
  $('selDelete').hidden = editor.editing || !canDelete(kind) || !exists;
}
let parentKey = '';
function syncInspector() {
  let current = selection();
  if (editor.editing) current = { kind: 'layer', layer: editor.layerIndex, id: null };
  display(current.kind === 'layer' ? 'style' : editor.panel);
  syncPlotPanel();
  syncEffects();
  syncParts();
  syncItem();
  syncOptics();
  syncBench();
  syncHead(current);
  syncTree();
  refreshSelection();
  const o = selectedSolid(),
    many = chosenSolids().length;
  $('objects').classList.toggle('many', many > 1);
  $('spacing').hidden = many < 3;
  if (!o) return;

  const signature = JSON.stringify(editor.layers.map((l) => l.name));
  if (signature !== parentKey) {
    parentKey = signature;
    $('parent').replaceChildren(...editor.layers.map((l, i) => new Option(l.name, i)));
  }
  $('parent').value = editor.layerIndex;
  $('parent').parentNode.hidden = editor.layers.length < 2;
  $('tint').value = o.color;
  $('material').value = o.material;
  $('spin').checked = !!o.spin;
  for (const [, key] of fields) {
    const value = Math.round((o[key] ?? 0) * 100) / 100,
      number = $('num-' + key);
    $('obj-' + key).value = value;
    if (document.activeElement !== number || number.dataset.object !== o.id) {
      number.value = value;
      number.dataset.object = o.id;
    }
  }
}
/** `arrange` ajusta a peça já montada, antes de entrar no histórico. */
function addSolid(o, arrange) {
  extraSelection.clear();
  const l = activeLayer();
  l.objects ??= [];
  l.objects.push(o);
  l.visible = true;
  editor.solidId = o.id;
  editor.markId = null;
  rebuildScene();
  setDrawingMode(false);
  showPanel('objects');
  arrange?.();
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
const rotationFields = (key) => ['turn', 'lean', 'bank'].includes(key);
function setupFields() {
  for (const [parent, key, title, min, max] of fields) {
    $(parent).insertAdjacentHTML(
      'beforeend',
      `<div class="field"><label for="obj-${key}">${title}</label><input id="num-${key}" type="number" step="any" min="${min}" max="${max}" aria-label="${title}, valor exato"><input id="obj-${key}" type="range" min="${min}" max="${max}"></div>`,
    );
    const range = $('obj-' + key),
      number = $('num-' + key);
    // Ângulos aceitam décimos; o controle deslizante acompanha.
    if (rotationFields(key)) range.step = '0.1';
    const apply = (value) => {
      selectedSolid()[key] = value;
      editor.engine.update(editor.cameraProjection);
      syncInspector();
    };
    range.oninput = () => apply(+range.value);
    range.onchange = commit;
    number.oninput = () => {
      const value = number.valueAsNumber;
      if (value >= min && value <= max) apply(value);
    };
    number.onchange = () => {
      const o = selectedSolid();
      if (o && number.dataset.object === o.id) {
        const value = number.valueAsNumber;
        number.value = Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : Math.round(o[key] ?? 0);
        apply(+number.value);
      }
      commit();
    };
  }
}
function setupStudio() {
  $('browse').onclick = () => openSheet('gallery');
  $('closeGallery').onclick = closeSheet;
  $('cards').onclick = (e) => {
    if (e.target.closest('button')) closeSheet();
  };
  $('demo').onclick = demoSolids;
  const name = $('selName');
  name.onfocus = () => (naming = namedItem(selection()));
  name.onblur = () => {
    saveName();
    renderEditor();
  };
  name.onkeydown = (e) => {
    if (e.key === 'Enter') name.blur();
    if (e.key === 'Escape' && naming) {
      e.preventDefault();
      e.stopPropagation();
      name.value = naming.target[naming.field];
      name.blur();
    }
  };
  $('selCopy').onclick = duplicateSelection;
  $('selDelete').onclick = deleteSelection;
  $('selLock').onclick = () => toggleLock();
  $('unlock').onclick = () => toggleLock(activeLayer().locked ? [activeLayer()] : undefined);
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
  setupFields();
  $('tint').oninput = (e) => {
    for (const { o } of chosenSolids())
      if (!o.model && (!o.fixture || o.fixture === 'laser' || itemOf(o)?.color)) o.color = e.target.value;
    rebuildScene();
    renderEditor();
  };
  $('tint').onchange = commit;
  $('material').onchange = (e) => {
    for (const { o } of chosenSolids()) o.material = e.target.value;
    refreshDesign();
  };
  $('spin').onchange = (e) => {
    selectedSolid().spin = e.target.checked;
    refreshDesign();
  };
  $('parent').onchange = (e) => moveTo(+e.target.value);
  display('style');
}

export { addSolid, makeSolid, pickSolid, selectedSolid, setupStudio, showPanel, syncInspector };
