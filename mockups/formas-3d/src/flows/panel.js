import { $ } from '../core/dom.js';
import { commit, restore } from '../core/history.js';
import { renderEditor } from '../core/render.js';
import { activeLayer, createLayer, editor } from '../core/state.js';
import { selectLayer } from '../layers/actions.js';
import { tab } from '../layers/appearance.js';

function locationOn(l, id) {
  return l[id] || [l.route === 'left' ? -170 : l.route === 'right' ? 170 : 0, 0];
}
function setupPads() {
  for (const id of ['startPad', 'endPad']) {
    const pad = $(id);
    pad.innerHTML = '<svg viewBox="0 0 400 400"></svg>';
    for (let y = -2; y <= 2; y++)
      for (let x = -2; x <= 2; x++) {
        const b = document.createElement('button');
        b.title = (id === 'startPad' ? 'Saída' : 'Chegada') + ' · coluna ' + (x + 3) + ', linha ' + (y + 3);
        b.onclick = () => {
          activeLayer()[id] = [85 * x, 85 * y];
          renderEditor();
          commit();
        };
        pad.append(b);
      }
  }
  $('centerFlow').onclick = () => {
    activeLayer().startPad = [0, 0];
    activeLayer().endPad = [0, 0];
    renderEditor();
    commit();
  };
}
const previews = new WeakMap();
function syncPads(l) {
  const end = editor.layers.find((s) => s.uid === l.target);
  if (!end) return;
  for (const id of ['startPad', 'endPad']) {
    const pad = $(id),
      source = id === 'startPad' ? l : end;
    const [x, y] = locationOn(l, id);
    const current = pad.children[13 + x / 85 + (5 * y) / 85];
    if (pad.active !== current) {
      pad.active?.setAttribute('aria-pressed', false);
      current.setAttribute('aria-pressed', true);
      pad.active = current;
    }
    const thumb = $('layers').children[editor.layers.indexOf(source)]?.querySelector('svg.thumb');
    if (previews.get(pad) !== thumb) {
      pad.firstChild.innerHTML = source.star ? '' : thumb?.innerHTML || '';
      previews.set(pad, thumb);
    }
  }
}
function waterfallDemo() {
  const stack = ['Nascente', 'Lago'].map((name, i) => ({
    ...createLayer(name),
    scene: 'Cachoeira',
    base: true,
    map: i + 3,
    size: i ? 103 : 77,
    ink: '#0d9ec4',
    effect: 'water',
    spread: 100,
    density: 110,
    speed: 4,
  }));
  stack[0].target = stack[1].uid;
  const frames = [
    [223, -26, 65, 100],
    [235, 32, 72, 108],
    [190, 10, 48, 100],
  ].map((v, i) => {
    const values = v.concat([0, 0]);
    return { name: ['Queda', 'Lateral', 'Lago'][i], values, initial: values };
  });
  editor.editing = false;
  restore(JSON.stringify({ layers: stack, index: 0, steps: { frames, current: 0 } }));
  tab(true);
  commit();
}

function setupDirection() {
  $('source').onchange = () => selectLayer(+$('source').value);
  $('reverse').onclick = () => {
    activeLayer().reverse = !activeLayer().reverse;
    renderEditor();
    commit();
  };
  $('incoming').onclick = () => selectLayer(editor.layers.findIndex((l) => l.target === activeLayer().uid));
}
function syncDirection(l) {
  const number = (s) => editor.layers.indexOf(s) + 1;
  const label = (s) => number(s) + ' · ' + s.name;
  const signature = JSON.stringify([editor.layerIndex, ...editor.layers.map((o) => [o.uid, o.name])]);
  if ($('source').dataset.signature !== signature) {
    $('source').replaceChildren(...editor.layers.map((o, i) => new Option(label(o), i)));
    $('target').replaceChildren(
      new Option('Escolher camada…', ''),
      ...editor.layers.filter((o) => o !== l).map((o) => new Option(label(o), o.uid)),
    );
    $('source').dataset.signature = signature;
  }
  $('source').value = editor.layerIndex;
  const dest = editor.layers.find((o) => o.uid === l.target);
  const incoming = editor.layers.find((o) => o.target === l.uid);
  $('incoming').hidden = !incoming;
  if (incoming) $('incoming').textContent = 'Editar ligação com ' + incoming.name;
  const swap = !!l.reverse;
  const start = swap ? dest : l,
    end = swap ? l : dest;
  $('options').hidden = !dest;
  $('direction').textContent = dest
    ? (!l.visible || !dest.visible ? 'Uma camada está oculta. ' : '') + start.name + (l.both ? ' ↔ ' : ' → ') + end.name
    : editor.layers.length === 1
      ? 'Adicione uma segunda camada para criar um fluxo.'
      : 'Escolha em “Para” a camada de destino.';
  $('firstEndpoint').style.order = swap ? 1 : 0;
  $('firstEndpoint').firstElementChild.textContent = swap ? 'Para' : 'De';
  $('secondEndpoint').firstElementChild.textContent = swap ? 'De' : 'Para';
  $('reverse').disabled = !!l.both;
  $('widthLabel').textContent = l.effect === 'path' ? 'Curvatura' : 'Largura';
  $('densityLabel').textContent = l.effect === 'path' ? 'Pulsos' : 'Densidade';
  for (const [pad, layer] of [
    [$('startPad'), l],
    [$('endPad'), dest],
  ]) {
    const isFrom = layer === start;
    pad.parentNode.style.order = isFrom ? 0 : 1;
    const caption = (isFrom ? 'Saída' : 'Chegada') + ' · ' + number(layer);
    pad.previousElementSibling.textContent = caption;
    if (pad.dataset.caption !== caption) {
      pad.dataset.caption = caption;
      pad
        .querySelectorAll('button')
        .forEach((b, i) => (b.title = caption + ' · coluna ' + ((i % 5) + 1) + ', linha ' + (Math.floor(i / 5) + 1)));
    }
  }
  editor.layers.forEach((o, i) => {
    const role = o === start ? 'De' : o === end ? 'Para' : '';
    const text = role ? role + ' · ' + o.name : '';
    const handle = $('handles').children[i],
      row = $('layers').children[i];
    if (handle) handle.dataset.caption = text;
    if (row) row.dataset.role = role;
  });
}

export { locationOn, setupDirection, setupPads, syncDirection, syncPads, waterfallDemo };
