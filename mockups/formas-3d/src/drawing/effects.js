import { itemOf } from '../../../../src/lib/cenas3d/catalog/index.js';
import { $ } from '../core/dom.js';
import { commit } from '../core/history.js';
import { renderEditor } from '../core/render.js';
import { activeLayer, editor, selectedShape } from '../core/state.js';
import { renderSheet } from './tools.js';
import { refreshDesign } from '../layers/appearance.js';
import { addSolid, makeSolid, selectedSolid } from '../objects/inspector.js';
import { feedback } from '../objects/transfer.js';

const modifiers = [
  ['warp', 'Amorfismo', 100],
  ['soft', 'Desfoque', 32],
  ['alpha', 'Opacidade', 100],
];
function setupEffects() {
  for (const [id, title] of [
    ['pitch', 'Inclinação X'],
    ['roll', 'Inclinação Y'],
  ]) {
    $('angles').insertAdjacentHTML(
      'beforeend',
      '<label for="' +
        id +
        '">' +
        title +
        '<output></output></label><input id="' +
        id +
        '" type="range" min="-90" max="90">',
    );
    $(id).oninput = () => {
      activeLayer()[id] = +$(id).value;
      renderEditor();
    };
    $(id).onchange = commit;
  }
  $('plane').onchange = (e) => {
    const mode = e.target.value;
    activeLayer().pitch = mode === 'XZ' ? 90 : mode === 'Inclinado' ? 35 : 0;
    activeLayer().roll = mode === 'YZ' ? 90 : 0;
    renderEditor();
    commit();
  };
  for (const key of ['organic', 'surface']) {
    const current = key === 'organic' ? selectedShape : selectedSolid;
    for (const [name, title, max] of modifiers) {
      const id = key + name;
      $(key).insertAdjacentHTML(
        'beforeend',
        '<label for="' +
          id +
          '">' +
          title +
          '<output></output></label><input id="' +
          id +
          '" type="range" min="0" max="' +
          max +
          '">',
      );
      $(id).oninput = () => {
        current()[name] = +$(id).value;
        if (editor.editing) renderSheet();
        else {
          editor.engine.buildScene();
          editor.engine.update(editor.cameraProjection);
        }
        syncEffects();
      };
      $(id).onchange = refreshDesign;
    }
    const button = document.createElement('button');
    button.textContent = 'Variar contorno';
    button.onclick = () => {
      current().seed = Math.random() * 20;
      current().warp ||= 60;
      refreshDesign();
    };
    $(key).append(button);
  }
  $('surface').insertAdjacentHTML('beforeend', '<label>Deformação animada<input type="checkbox" id="breathe"></label>');
  const cue = document.createElement('button');
  cue.textContent = 'Gravar aparência nesta etapa';
  cue.onclick = () => {
    editor.timeline.appearance(selectedSolid());
    feedback('Aparência gravada nesta etapa', true);
  };
  $('surface').append(cue);
  $('breathe').onchange = (e) => {
    selectedSolid().breathe = e.target.checked;
    selectedSolid().warp ||= 50;
    refreshDesign();
  };
  $('modelButton').onclick = () => $('glb').click();
  $('glb').onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    e.target.value = '';
    try {
      if (file.size > 2400000) throw Error('Use GLB de até 2,4 MB.');
      const data = await file.arrayBuffer();
      const header = new DataView(data);
      if (header.getUint32(0, true) !== 0x46546c67) throw Error('Arquivo GLB inválido.');
      const json = JSON.parse(new TextDecoder().decode(new Uint8Array(data, 20, header.getUint32(12, true))));
      if ([...(json.images || []), ...(json.buffers || [])].some((i) => i.uri && !i.uri.startsWith('data:')))
        throw Error('Use um GLB com recursos incorporados.');
      const bytes = new Uint8Array(data);
      let raw = '';
      for (let i = 0; i < bytes.length; i += 8192) raw += String.fromCharCode(...bytes.subarray(i, i + 8192));
      addSolid({ ...makeSolid(0), model: btoa(raw), name: file.name });
    } catch (err) {
      feedback(err.message, true);
    }
  };
}
function syncEffects() {
  for (const [key, o] of [
    ['organic', selectedShape()],
    ['surface', selectedSolid()],
  ]) {
    $(key + 'Group').hidden = !o || !!o.model || !!o.fixture;
    if (!o) continue;
    if (key === 'surface') {
      $('breathe').checked = !!o.breathe;
      $('materialRow').hidden = !!o.model || !!o.fixture;
      $('tintRow').hidden = !!o.model || (!!o.fixture && o.fixture !== 'laser' && !itemOf(o)?.color);
    }
    for (const [name] of modifiers) {
      const c = $(key + name);
      c.value = o[name] ?? (name === 'alpha' ? 100 : 0);
      c.previousElementSibling.lastElementChild.value = c.value + (name === 'soft' ? ' px' : '%');
    }
  }
}

export { setupEffects, syncEffects };
