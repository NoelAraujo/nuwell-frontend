import { $ } from '../core/dom.js';
import {
  canDelete,
  canDuplicate,
  canPaste,
  copySelection,
  deleteSelection,
  duplicateSelection,
  pasteObjects,
  toggleHidden,
  toggleLock,
} from '../core/commands.js';
import { icon } from '../core/icons.js';
import { select, selection } from '../core/selection.js';
import { editor } from '../core/state.js';
import { setDrawingMode } from '../layers/actions.js';
import { isOptical, mainOf, placeInBeam, startAim } from '../optics/ui.js';
import { chosenSolids, extraSelection, focusSelection, recenter } from './orbit.js';
import { iconOf, nameOf, sameTarget } from './targets.js';

let opener = null;
const items = () => [...$('contextMenu').querySelectorAll('button:enabled')];
function closeContextMenu(restoreFocus = false) {
  if ($('contextMenu').hidden) return;
  $('contextMenu').hidden = true;
  if (restoreFocus && opener?.isConnected) opener.focus({ preventScroll: true });
}
function add(image, label, run, keys = '') {
  const b = document.createElement('button');
  b.type = 'button';
  b.setAttribute('role', 'menuitem');
  b.tabIndex = -1;
  b.innerHTML = icon(image) + '<span></span>' + (keys && '<kbd></kbd>');
  b.querySelector('span').textContent = label;
  if (keys) b.lastChild.textContent = keys;
  b.onclick = () => {
    closeContextMenu(true);
    run();
  };
  $('contextMenu').append(b);
  return b;
}
function rule() {
  if ($('contextMenu').children.length) $('contextMenu').append(document.createElement('hr'));
}
/** `under` lista os alvos sob o cursor, da frente para trás. */
function openContextMenu(e, under) {
  const menu = $('contextMenu'),
    studio = $('studio');
  // O botão direito age sobre o que está sob o cursor, sem desfazer uma seleção que já esteja ali.
  const kept = under.some((t) => sameTarget(t, selection()) || extraSelection.has(t.id));
  if (!kept) {
    const { kind, layer, id } = under[0] || { kind: 'scene' };
    select(kind, layer, id);
  }
  const current = selection();
  menu.replaceChildren();
  if (under.length > 1) {
    const title = document.createElement('small');
    title.textContent = 'Selecionar aqui';
    menu.append(title);
    for (const t of under.slice(0, 8)) {
      const b = add(iconOf(t), nameOf(t), () => select(t.kind, t.layer, t.id));
      if (sameTarget(t, current)) b.setAttribute('aria-current', 'true');
    }
    rule();
  }
  if (current.kind === 'layer') add('pencil', 'Desenhar nesta camada', () => setDrawingMode(true));
  const chosen = current.kind === 'solid' ? chosenSolids().map((s) => s.o) : [editor.layers[current.layer]];
  const what = chosen.length > 1 ? chosen.length + ' objetos' : nameOf(current);
  if (canDuplicate(current.kind)) add('copy', 'Duplicar ' + what, duplicateSelection, 'Ctrl D');
  if (current.kind === 'solid') add('copy', 'Copiar', copySelection, 'Ctrl C');
  if (canPaste()) add('paste', 'Colar em ' + editor.layers[current.layer].name, pasteObjects, 'Ctrl V');
  if (['solid', 'layer'].includes(current.kind)) {
    const locked = chosen.every((item) => item.locked),
      shown = current.kind === 'layer' ? chosen[0].visible : !chosen.every((o) => o.hidden);
    add(locked ? 'unlock' : 'lock', (locked ? 'Desbloquear ' : 'Bloquear ') + what, () => toggleLock(), 'L');
    add(shown ? 'eye-off' : 'eye', (shown ? 'Ocultar ' : 'Mostrar ') + what, () => toggleHidden(), 'H');
  }
  if (canDelete(current.kind)) add('trash', 'Excluir ' + what, deleteSelection, 'Del').classList.add('danger');
  if (current.kind !== 'scene' || canPaste()) rule();
  if (current.kind === 'solid' && chosen.length === 1 && isOptical(chosen[0])) {
    add('beam-in', 'Colocar no feixe', placeInBeam);
    if (['source', 'mirror', 'splitter'].includes(mainOf(chosen[0].id)?.type))
      add('aim', 'Mandar a luz para…', startAim);
    rule();
  }
  if (current.kind === 'solid') add('center', 'Centralizar em ' + nameOf(current), focusSelection, 'F');
  else add('center', 'Centralizar vista', recenter);
  opener = document.activeElement;
  menu.hidden = false;
  const box = studio.getBoundingClientRect();
  const fit = (at, length, room) => Math.max(8, Math.min(at, room - length - 8)) + 'px';
  menu.style.left = fit(e.clientX - box.left - studio.clientLeft, menu.offsetWidth, studio.clientWidth);
  menu.style.top = fit(e.clientY - box.top - studio.clientTop, menu.offsetHeight, studio.clientHeight);
  items()[0]?.focus({ preventScroll: true });
}
function setupContextMenu() {
  const menu = $('contextMenu');
  menu.oncontextmenu = (e) => e.preventDefault();
  menu.onkeydown = (e) => {
    const list = items(),
      i = list.indexOf(document.activeElement);
    const next = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: list.length - 1 }[e.key];
    if (next !== undefined) list[(next + list.length) % list.length]?.focus();
    else if (['Escape', 'Tab'].includes(e.key)) closeContextMenu(true);
    else if (!['Enter', ' '].includes(e.key)) return;
    // Enter e espaço acionam o próprio botão.
    if (!['Enter', ' '].includes(e.key)) e.preventDefault();
    e.stopPropagation();
  };
  document.addEventListener(
    'pointerdown',
    (e) => {
      if (!menu.contains(e.target)) closeContextMenu();
    },
    true,
  );
  window.addEventListener('blur', () => closeContextMenu());
  $('studio').addEventListener('close', () => closeContextMenu());
}

export { closeContextMenu, openContextMenu, setupContextMenu };
