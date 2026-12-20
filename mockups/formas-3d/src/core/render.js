import { $, controls, stage, views } from './dom.js';
import { activeLayer, editor } from './state.js';
import { renderSheet } from '../drawing/tools.js';
import { renderFlows } from '../flows/renderer.js';
import { syncDesign } from '../layers/appearance.js';
import { syncLab } from '../motion/panel.js';
import { syncInspector } from '../objects/inspector.js';
import { orientation } from '../viewport/orbit.js';
import { vec } from '../viewport/three.js';

function renderEditor() {
  const [gap, yaw, tilt, zoom] = editor.view;
  const depths = editor.layers.map((l, i) => ((editor.layers.length - 1) / 2 - i) * (gap + 12) + editor.view[4 + i]);
  const shown = depths.filter((_, i) => editor.layers[i].visible);
  const low = Math.min(...shown, 0),
    high = Math.max(...shown, 0);
  const extent = Math.max(640, 2 * Math.max(high, -low) + 320);
  const mobile = matchMedia('(max-width:740px)').matches;
  const scale =
    (Math.min(
      stage.clientWidth / 725,
      (stage.clientHeight - (mobile ? 248 : stage.clientWidth < 620 ? 160 : 110)) / extent,
    ) *
      zoom) /
    100;
  const top = mobile ? 0.545 : stage.clientWidth < 620 ? 0.56 : 0.52;
  const q = orientation(editor.view);
  const normal = vec(0, 0, 1).applyQuaternion(q);
  const panX = editor.view[5 + editor.layers.length] || 0,
    panY = editor.view[6 + editor.layers.length] || 0;
  editor.cameraProjection = { scale, top, q, depths, panX, panY };
  $('shadow').style.transform = 'translate(' + panX * stage.clientWidth + 'px,' + panY * stage.clientHeight + 'px)';
  editor.engine.update(editor.cameraProjection);
  const angle = Math.acos(Math.min(1, Math.abs(normal.z)));
  const projected = Math.hypot(normal.x, normal.y);
  const direction = projected > 0.01 ? [normal.x / projected, -normal.y / projected] : [0, -1];
  const sign = direction[1] > 0 ? -1 : 1;
  editor.layers.forEach((l, i) => {
    const z = depths[i],
      row = $('layers').children[i],
      h = $('handles').children[i];
    row.classList.toggle('selected', editor.layerIndex === i);
    row.lastChild.style.opacity = l.visible ? 1 : 0.35;
    row.lastChild.setAttribute('aria-pressed', l.visible);
    h.hidden = editor.layers.length === 1 || !l.visible || projected < 0.19 || (gap < 15 && i !== editor.layerIndex);
    h.classList.toggle('active', i === editor.layerIndex);
    h.title = l.name + ' · Arraste para ajustar a profundidade';
    const [cx, cy] = editor.engine.project(i, 0, 0);
    const offset = Math.min(stage.clientWidth * 0.44, stage.clientHeight * 0.41, 300 * scale + 20) * sign;
    h.style.left = Math.max(18, Math.min(stage.clientWidth - 18, cx - direction[1] * offset)) + 'px';
    h.style.top = Math.max(24, Math.min(stage.clientHeight - 30, cy + direction[0] * offset)) + 'px';
  });
  $('shadow').hidden = !shown.length || editor.layers.some((l) => l.visible && l.plot);
  const backdrop = editor.layers.find((l) => l.visible && l.plot)?.plot;
  stage.classList.toggle('plotScene', !!backdrop && !editor.editing);
  stage.style.setProperty('--plot-bg', backdrop?.bg || '#06001a');
  controls.forEach((c, i) => {
    c.value = Math.round(editor.view[i === 4 ? 4 + editor.layerIndex : i]);
    c.previousElementSibling.querySelector('output').value = c.value + [' px', '°', '°', '%', ' px'][i];
  });
  $('sideTurn').value = Math.round(editor.view[4 + editor.layers.length] || 0);
  $('sideTurn').previousElementSibling.querySelector('output').value = $('sideTurn').value + '°';
  views.forEach((v, i) => v.classList.toggle('active', i === (angle < 0.02 ? 0 : angle > 1.36 ? 2 : 1)));
  syncLab();
  syncDesign();
  syncInspector();
  renderFlows(depths, scale, top, angle, yaw);
  $('up').disabled = editor.layerIndex === 0;
  $('down').disabled = editor.layerIndex === editor.layers.length - 1;
  $('remove').disabled = editor.layers.length === 1;
  $('title').textContent = editor.editing
    ? activeLayer().name
    : editor.layers.find((l) => l.scene)?.scene ||
      (editor.layers.some((l) => l.base)
        ? 'Camadas do terreno'
        : editor.layers.some((l) => l.pyramid)
          ? 'Pirâmide de dados'
          : 'Minha ilustração');
  if (editor.editing) renderSheet();
}

export { renderEditor };
