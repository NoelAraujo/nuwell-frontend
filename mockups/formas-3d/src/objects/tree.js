import { $ } from '../core/dom.js';
import { toggleHidden, toggleLayer, toggleLock } from '../core/commands.js';
import { commit } from '../core/history.js';
import { icon } from '../core/icons.js';
import { renderEditor } from '../core/render.js';
import { select, selection } from '../core/selection.js';
import { editor } from '../core/state.js';
import { thumb } from '../layers/list.js';
import { extraSelection, toggleSolid } from '../viewport/orbit.js';
import { dragFromTree } from './transfer.js';

const collapsed = new Set();
const stars = { sun: '☀', planet: '◉', moon: '☾' };
let structure = '',
  lastSelection = '',
  ready = false;

// Os nós guardam só índices e ids: desfazer troca os objetos das camadas.
const layerOf = (node) => editor.layers[node.dataset.index];
const solidOf = (node) => layerOf(node)?.objects?.find((o) => o.id === node.dataset.id);
const markOf = (node) => layerOf(node)?.marks?.find((m) => m.id === node.dataset.id);
const targetOf = (l) => editor.layers.find((o) => o.uid === l.target);

const labels = {
  layer: (node) => layerOf(node).name,
  solid: (node) => solidOf(node).name,
  mark(node) {
    const m = markOf(node);
    if (m.type === 'pin') return m.text || 'Anotação';
    const n = layerOf(node)
      .marks.filter((o) => o.type === 'beam')
      .indexOf(m);
    return n ? 'Feixe ' + (n + 1) : 'Feixe';
  },
  motion: () => 'Trajetória',
  plot: () => 'Gráfico 3D',
  flow(node) {
    const l = layerOf(node);
    return `Fluxo ${l.both ? '↔' : l.reverse ? '←' : '→'} ${targetOf(l).name}`;
  },
};
const signature = () =>
  JSON.stringify(
    editor.layers.map((l) => [
      l.uid,
      l.star,
      l.objects?.map((o) => o.id),
      l.marks?.map((m) => [m.id, m.type]),
      !!l.motion,
      !!l.plot,
      !!targetOf(l),
    ]),
  );
const allNodes = () => [...$('layers').querySelectorAll('.node')];
const visibleNodes = () => [$('sceneNode'), ...allNodes().filter((n) => !n.closest('.children')?.hidden)];
const groupOf = (node) => node.closest('.layerGroup');
const keyOf = (node) => [node.dataset.kind, layerOf(node)?.uid, node.dataset.id].join(':');

function makeNode(kind, index, id, art) {
  const node = document.createElement('button');
  node.className = 'node ' + kind;
  node.dataset.kind = kind;
  node.dataset.index = index;
  if (id) node.dataset.id = id;
  node.innerHTML = art + '<span></span>';
  node.onclick = (e) => {
    if (kind === 'solid') {
      const o = solidOf(node);
      // Depois de um arraste o objeto pode já estar em outra camada.
      if (!o) return;
      if (e.shiftKey) return toggleSolid(index, o);
    }
    select(kind, index, id);
  };
  if (['layer', 'solid', 'mark'].includes(kind)) node.ondblclick = () => rename(node);
  if (kind === 'solid') {
    node.onpointerdown = (e) => {
      if (e.button === 0 && !e.shiftKey) dragFromTree(e, node, index, id);
    };
    node.onpointerenter = () => editor.engine?.hover?.(id);
    node.onpointerleave = () => editor.engine?.hover?.(null);
  }
  return node;
}
function flagButton(name, run) {
  const b = document.createElement('button');
  b.className = name + ' quiet flag';
  b.onclick = run;
  return b;
}
function solidRow(i, o) {
  const row = document.createElement('div'),
    node = makeNode('solid', i, o.id, '<i></i>');
  row.className = 'item';
  row.append(
    node,
    flagButton('lock', () => toggleLock([solidOf(node)])),
    flagButton('eye', () => toggleHidden([solidOf(node)])),
  );
  return row;
}
/** Cadeado e olho só mudam de desenho quando o estado muda. */
function syncFlag(b, on, [image, off], title, label) {
  if (b.getAttribute('aria-pressed') !== String(on)) {
    b.innerHTML = icon(on ? image : off);
    b.setAttribute('aria-pressed', on);
  }
  b.title = title;
  b.setAttribute('aria-label', label);
}
function rename(node) {
  const { kind } = node.dataset;
  if (!['layer', 'solid', 'mark'].includes(kind) || node.hidden) return;
  if (kind === 'mark' && markOf(node).type !== 'pin') return;
  const input = document.createElement('input');
  input.className = 'rename';
  input.maxLength = kind === 'mark' ? 80 : 36;
  input.value = labels[kind](node);
  input.setAttribute('aria-label', 'Novo nome');
  node.hidden = true;
  node.after(input);
  input.focus();
  input.select();
  let done = false;
  function finish(save, refocus) {
    if (done) return;
    done = true;
    const name = input.value.trim();
    input.remove();
    node.hidden = false;
    if (refocus) node.focus({ preventScroll: true });
    const item = { layer: layerOf, solid: solidOf, mark: markOf }[kind](node);
    const field = kind === 'mark' ? 'text' : 'name';
    if (!save || !item || !name || name === item[field]) return;
    item[field] = name;
    renderEditor();
    commit();
  }
  input.onkeydown = (e) => {
    e.stopPropagation();
    if (!['Enter', 'Escape'].includes(e.key)) return;
    e.preventDefault();
    finish(e.key === 'Enter', true);
  };
  input.onblur = () => finish(true, false);
}
function fold(uid, value) {
  if (value) collapsed.add(uid);
  else collapsed.delete(uid);
  syncTree();
}
function buildGroup(l, i) {
  const group = document.createElement('div');
  group.className = 'layerGroup';
  group.dataset.layer = i;
  group.dataset.uid = l.uid;
  const row = document.createElement('div');
  row.className = 'layer';
  row.dataset.layer = i;
  const children = document.createElement('div');
  children.className = 'children';
  for (const o of l.objects || []) children.append(solidRow(i, o));
  for (const m of l.marks || []) children.append(makeNode('mark', i, m.id, icon(m.type === 'pin' ? 'pin' : 'beam')));
  for (const [kind, present] of [
    ['motion', l.motion],
    ['plot', l.plot],
    ['flow', targetOf(l)],
  ])
    if (present) children.append(makeNode(kind, i, null, icon(kind)));
  const toggle = document.createElement('button');
  toggle.className = 'fold quiet';
  toggle.tabIndex = -1;
  toggle.innerHTML = icon('chevron');
  toggle.disabled = !children.children.length;
  toggle.onclick = () => fold(l.uid, !collapsed.has(l.uid));
  const star = `<b class="star ${l.star}" aria-hidden="true">${stars[l.star] || ''}</b>`;
  const lock = flagButton('lock', () => toggleLock([editor.layers[i]])),
    eye = flagButton('eye', () => toggleLayer(i));
  row.append(toggle, makeNode('layer', i, null, l.star ? star : thumb(l)), lock, eye);
  group.append(row, children);
  return group;
}
function build() {
  const list = $('layers'),
    roles = new Map([...list.children].map((g) => [g.dataset.uid, g.dataset.role])),
    focused = list.contains(document.activeElement) && document.activeElement.closest('.node'),
    key = focused && keyOf(focused);
  list.replaceChildren(...editor.layers.map(buildGroup));
  for (const group of list.children) {
    const role = roles.get(group.dataset.uid);
    if (role) group.dataset.role = role;
  }
  if (key)
    allNodes()
      .find((n) => keyOf(n) === key)
      ?.focus({ preventScroll: true });
}
function refreshThumbs() {
  editor.layers.forEach((l, i) => {
    const old = $('layers').children[i].querySelector('svg.thumb');
    if (old) old.outerHTML = thumb(l);
  });
}
function setup() {
  ready = true;
  $('sceneNode').onclick = () => select('scene');
  $('outline').addEventListener('keydown', (e) => {
    const node = e.target.closest('.node');
    if (!node || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === 'F2') {
      e.preventDefault();
      rename(node);
      return;
    }
    if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      const group = groupOf(node);
      if (!group) return;
      if (node.dataset.kind === 'layer') fold(group.dataset.uid, e.key === 'ArrowLeft');
      else if (e.key === 'ArrowLeft') group.querySelector('.node.layer').focus();
      return;
    }
    const nodes = visibleNodes(),
      at = nodes.indexOf(node);
    const next = { ArrowUp: at - 1, ArrowDown: at + 1, Home: 0, End: nodes.length - 1 }[e.key];
    nodes[Math.max(0, Math.min(nodes.length - 1, next))].focus();
  });
}
// Rola só a lista, sem mover a janela quando o painel está empilhado.
function reveal(node) {
  const list = $('layers'),
    a = node.getBoundingClientRect(),
    b = list.getBoundingClientRect();
  if (a.top < b.top) list.scrollTop += a.top - b.top;
  else if (a.bottom > b.bottom) list.scrollTop += a.bottom - b.bottom;
}
/** Atualiza a árvore. `redraw` refaz também as miniaturas das camadas. */
function syncTree(redraw = false) {
  if (!ready) setup();
  const now = signature();
  if (now !== structure) {
    structure = now;
    build();
  } else if (redraw === true) refreshThumbs();

  const { kind, layer, id } = selection();
  const key = [kind, editor.layers[layer].uid, id].join(':'),
    changed = key !== lastSelection;
  lastSelection = key;
  if (changed && !['layer', 'scene'].includes(kind)) collapsed.delete(editor.layers[layer].uid);

  let current = null;
  for (const node of allNodes()) {
    const data = node.dataset;
    const primary = data.kind === kind && +data.index === layer && (data.id ?? null) === (id ?? null);
    const text = labels[data.kind](node),
      name = node.lastElementChild;
    if (name.textContent !== text) {
      name.textContent = text;
      node.title = text;
    }
    if (data.kind === 'solid') {
      const o = solidOf(node),
        [, lock, eye] = node.parentNode.querySelectorAll('button');
      node.firstElementChild.style.background = o.color;
      node.parentNode.classList.toggle('off', !!o.hidden);
      syncFlag(lock, !!o.locked, ['lock', 'unlock'], o.locked ? 'Desbloquear' : 'Bloquear', o.name + ' bloqueado');
      syncFlag(eye, !o.hidden, ['eye', 'eye-off'], o.hidden ? 'Mostrar' : 'Ocultar', o.name + ' visível');
    }
    if (data.kind === 'mark') node.firstElementChild.style.color = markOf(node).color;
    node.classList.toggle('selected', primary || (data.kind === 'solid' && extraSelection.has(data.id)));
    if (primary) {
      node.setAttribute('aria-current', 'true');
      current = node;
    } else node.removeAttribute('aria-current');
    node.tabIndex = primary ? 0 : -1;
  }
  [...$('layers').children].forEach((group, i) => {
    const l = editor.layers[i],
      [row, children] = group.children,
      toggle = row.firstElementChild,
      eye = row.lastElementChild,
      open = !collapsed.has(l.uid);
    group.classList.toggle('within', i === layer && kind !== 'layer' && kind !== 'scene');
    group.classList.toggle('off', !l.visible);
    row.classList.toggle('selected', kind === 'layer' && i === layer);
    children.hidden = !open || !children.children.length;
    toggle.setAttribute('aria-expanded', open);
    toggle.setAttribute('aria-label', (open ? 'Recolher ' : 'Expandir ') + l.name);
    syncFlag(
      row.querySelector('.lock'),
      !!l.locked,
      ['lock', 'unlock'],
      l.locked ? 'Desbloquear camada' : 'Bloquear camada e tudo que está nela',
      l.name + ' bloqueada',
    );
    syncFlag(eye, l.visible, ['eye', 'eye-off'], l.visible ? 'Ocultar camada' : 'Mostrar camada', l.name + ' visível');
  });
  const root = $('sceneNode'),
    atRoot = kind === 'scene';
  root.classList.toggle('selected', atRoot);
  if (atRoot) root.setAttribute('aria-current', 'true');
  else root.removeAttribute('aria-current');
  // A lista sempre precisa de uma parada de Tab.
  if (!current) $('layers').children[layer].querySelector('.node.layer').tabIndex = 0;
  else if (changed && !current.closest('.children')?.hidden) reveal(current);
}

export { syncTree };
