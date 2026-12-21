import { $ } from '../core/dom.js';
import { editor } from '../core/state.js';
import { selectedSolid } from './inspector.js';
import { T, vec } from '../viewport/three.js';

// Stable mesh traversal order identifies the same part after reload.
function registerParts(holder, model, o) {
  const parts = [];
  model.traverse((mesh) => {
    if (!mesh.isMesh) return;
    const id = parts.length;
    mesh.userData.part = id;
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map((m) => m.clone()) : mesh.material.clone();
    const colors = [].concat(mesh.material).map((m) => m.color?.clone());
    const pos = mesh.position.clone(),
      scale = mesh.scale.clone(),
      quat = mesh.quaternion.clone();
    const size = mesh.geometry.boundingBox || new T.Box3().setFromBufferAttribute(mesh.geometry.attributes.position);
    const step = Math.max(...size.getSize(vec()).toArray()) / 100 || 0.01;
    parts.push({
      name: mesh.name || mesh.parent.name || 'Peça ' + (id + 1),
      mesh,
      update() {
        const p = o.parts?.[id] || {};
        mesh.visible = p.visible !== false;
        mesh.position.copy(pos).addScaledVector(vec(p.x || 0, p.y || 0, p.z || 0), step);
        mesh.scale.copy(scale).multiplyScalar((p.size ?? 100) / 100);
        mesh.quaternion.copy(quat);
        mesh.rotateY(((p.turn || 0) * Math.PI) / 180);
        [].concat(mesh.material).forEach((m, i) => {
          if (m.color) m.color.set(p.color || colors[i]);
        });
      },
    });
    parts.at(-1).update();
  });
  holder.userData.parts = parts;
}
const partControls = [
  ['x', 'Deslocamento X', -200, 200],
  ['y', 'Deslocamento Y', -200, 200],
  ['z', 'Deslocamento Z', -200, 200],
  ['size', 'Escala', 5, 250],
  ['turn', 'Rotação Y', -180, 180],
];
let loadedParts,
  shownPart = -1;
function syncParts() {
  const o = selectedSolid(),
    parts = editor.engine.solids.get(o?.id)?.userData.parts;
  $('parts').hidden = !parts?.length;
  if (!parts?.length) return;
  if (loadedParts !== parts) {
    $('part').replaceChildren(new Option('Modelo inteiro', -1), ...parts.map((p, i) => new Option(p.name, i)));
    loadedParts = parts;
  }
  if (!parts[editor.partIndex]) editor.partIndex = -1;
  // Clicar em uma peça na cena abre os ajustes dela.
  if (editor.partIndex >= 0 && editor.partIndex !== shownPart) $('parts').open = true;
  shownPart = editor.partIndex;
  $('part').value = editor.partIndex;
  $('partSettings').hidden = editor.partIndex < 0;
  if (editor.partIndex < 0) return;
  const config = o.parts?.[editor.partIndex] || {};
  $('partVisible').checked = config.visible !== false;
  $('partColor').value = config.color || '#97accf';
  for (const [k] of partControls) {
    const input = $('part-' + k);
    input.value = config[k] ?? (k === 'size' ? 100 : 0);
    input.previousElementSibling.lastElementChild.value = input.value + (k === 'turn' ? '°' : '%');
  }
}
function updatePart(key, value) {
  const o = selectedSolid();
  o.parts ??= {};
  if (key) {
    o.parts[editor.partIndex] ??= {};
    o.parts[editor.partIndex][key] = value;
  } else delete o.parts[editor.partIndex];
  editor.engine.solids.get(o.id).userData.parts[editor.partIndex].update();
  syncParts();
  editor.engine.invalidate();
}

export { partControls, registerParts, syncParts, updatePart };
