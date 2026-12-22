import { $ } from '../core/dom.js';
import { commit, restore } from '../core/history.js';
import { renderEditor } from '../core/render.js';
import { activeLayer, createLayer, editor } from '../core/state.js';
import { presetMagic } from '../flows/magic.js';
import { setupDirection, setupPads, syncDirection, syncPads, waterfallDemo } from '../flows/panel.js';
import { setDrawingMode } from './actions.js';
import { rebuildScene } from './list.js';
import { maps } from './terrain.js';
import { showPanel } from '../objects/inspector.js';
import { feedback } from '../objects/transfer.js';
import { updateView } from '../viewport/input.js';

const widthOf = (l) => (l.size ?? 100) / 100;
const heightOf = (l) => (widthOf(l) * (l.ratio ?? 100)) / 100;
const fillOf = (l) => (l.base ? 'map' : l.fill || 'none');
const hasThickness = (l) => ['map', 'solid'].includes(fillOf(l)) && (l.opacity ?? 100) === 100;
function backgroundArt(l) {
  const image = l.fit === 'none' ? 'none' : 'xMidYMid ' + (l.fit || 'slice');
  const content = {
    map: maps[l.map],
    solid: `<rect width="400" height="400" fill="${l.paint || '#6756dc'}"/>`,
    image: `<image href="${l.image || ''}" width="400" height="400" preserveAspectRatio="${image}"/>`,
  }[fillOf(l)];
  return content ? `<g opacity="${(l.opacity ?? 100) / 100}">${content}</g>` : '';
}
const defaults = {
  size: 100,
  ratio: 100,
  opacity: 100,
  speed: 5,
  paint: '#6756dc',
  fit: 'slice',
  target: '',
  effect: 'water',
  spread: 75,
  density: 90,
  ink: '#118ed7',
  both: false,
};
function syncDesign() {
  $('arrange').hidden = editor.layers.length < 2;
  const l = activeLayer(),
    fill = fillOf(l),
    map = $('fill').querySelector('[value=map]');
  $('fill').value = fill;
  map.hidden = map.disabled = l.map === undefined;
  $('paintRow').hidden = fill !== 'solid';
  $('pick').hidden = $('fitting').hidden = fill !== 'image';
  $('opacityRow').hidden = fill === 'none';
  syncDirection(l);
  syncPads(l);
  for (const [key, fallback] of Object.entries(defaults)) {
    const el = $(key),
      v = l[key] ?? fallback;
    if (key === 'both') el.checked = v;
    else if (el.value !== String(v)) el.value = v;
    if (el.type === 'range')
      el.previousElementSibling.querySelector('output').value = v + (key === 'speed' ? '/10' : '%');
  }
}
function refreshDesign() {
  rebuildScene();
  renderEditor();
  commit();
}
function setFill(type) {
  const l = activeLayer();
  l.base = type === 'map';
  l.fill = type;
  l.paint ??= defaults.paint;
  refreshDesign();
}
async function loadImage(file) {
  if (!file) return;
  const l = activeLayer();
  try {
    const img = await createImageBitmap(file);
    const ratio = Math.min(1, 900 / Math.max(img.width, img.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.width * ratio));
    canvas.height = Math.max(1, Math.round(img.height * ratio));
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    img.close();
    if (!editor.layers.includes(l)) return;
    l.image = canvas.toDataURL('image/webp', 0.86);
    l.base = false;
    l.fill = 'image';
    refreshDesign();
  } catch {
    feedback('Não foi possível abrir a imagem. Use PNG, JPEG, WebP ou SVG.', true);
  }
}
function tab(flow) {
  showPanel(flow ? 'flow' : 'style');
}
function setupDesign() {
  $('cosmos').onclick = presetMagic;
  $('falls').onclick = waterfallDemo;
  setupPads();
  setupDirection();
  $('arrange').onclick = () => {
    editor.layers.forEach((l, i) => {
      if (l.locked) return;
      l.size = Math.round(32 + (68 * i) / (editor.layers.length - 1));
      l.ratio = 100;
    });
    setDrawingMode(false);
    editor.view[4 + editor.layers.length] = 0;
    editor.view.splice(0, 3, Math.min(112, 340 / (editor.layers.length - 1)), -35, 62);
    updateView();
    commit();
  };
  $('pyramid').onclick = pyramid;
  $('pick').onclick = () => $('upload').click();
  $('upload').onchange = (e) => {
    loadImage(e.target.files[0]);
    e.target.value = '';
  };
  $('fill').onchange = (e) => {
    if (e.target.value === 'image' && !activeLayer().image) {
      syncDesign();
      $('upload').click();
    } else setFill(e.target.value);
  };
  for (const [paint, name] of [
    ['#263353', 'Azul-escuro'],
    ['#6053de', 'Roxo'],
    ['#078aca', 'Azul'],
    ['#10aa91', 'Verde'],
    ['#ff8251', 'Laranja'],
    ['#ffffff', 'Branco'],
  ]) {
    const b = document.createElement('button');
    b.style.background = paint;
    b.title = name;
    b.setAttribute('aria-label', name);
    b.onclick = () => {
      activeLayer().paint = paint;
      setFill('solid');
    };
    $('paintRow').append(b);
  }
  for (const key of Object.keys(defaults)) {
    const input = $(key);
    input.oninput = () => {
      const l = activeLayer();
      if (key === 'target' && !input.value) {
        l.reverse = false;
        l.both = false;
      }
      l[key] = key === 'both' ? input.checked : input.type === 'range' ? +input.value : input.value;
      if (key === 'paint') {
        l.base = false;
        l.fill = 'solid';
      }
      if (key === 'opacity' || key === 'paint' || key === 'fit') rebuildScene();
      renderEditor();
    };
    input.onchange = commit;
  }
}
function pyramid() {
  const colors = ['#754ae0', '#3f68e9', '#0098bc', '#10a989'];
  const names = ['Decisão', 'Análise', 'Processamento', 'Dados brutos'];
  const stack = names.map((name, i) => {
    const s = [34, 56, 79, 104][i];
    const items = [];
    const circle = (x, y, d, color) =>
      items.push({ id: crypto.randomUUID(), type: 'circle', color, x: x - d / 2, y: y - d / 2, w: d, h: d });
    for (let j = 0; j < 4 + i * 2; j++) {
      const a = (j * Math.PI * 2) / (4 + i * 2);
      circle(200 + 135 * Math.cos(a), 200 + 135 * Math.sin(a), i ? 17 : 30, '#ffffff');
    }
    circle(200, 200, 185, ['#5431b0', '#2b50bc', '#057b9e', '#08886f'][i]);
    circle(200, 200, 139, colors[i]);
    items.push({
      id: crypto.randomUUID(),
      type: 'text',
      text: '0' + (4 - i),
      x: 150,
      y: 153,
      w: 100,
      h: 94,
      color: '#ffffff',
    });
    return {
      ...createLayer(name),
      items,
      pyramid: true,
      fill: 'solid',
      paint: colors[i],
      size: s,
      effect: 'path',
      route: 'left',
      spread: 44,
      ink: '#eb4c26',
    };
  });
  stack.forEach((l, i) => {
    if (i) l.target = stack[i - 1].uid;
  });
  const frames = [
    [0, 0, 0, 100],
    [115, -35, 62, 100],
    [135, -12, 81, 100],
    [12, -35, 58, 100],
  ].map((v, i) => {
    const values = v.concat([0, 0, 0, 0]);
    return { name: ['Frontal', 'Fluxo', 'Lateral', 'Pirâmide'][i], values, initial: values };
  });
  editor.editing = false;
  restore(JSON.stringify({ layers: stack, index: 3, steps: { frames, current: 1 } }));
  tab(true);
  commit();
}

export {
  backgroundArt,
  defaults,
  fillOf,
  hasThickness,
  heightOf,
  refreshDesign,
  setupDesign,
  syncDesign,
  tab,
  widthOf,
};
