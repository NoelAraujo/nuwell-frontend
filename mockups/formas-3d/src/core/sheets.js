import { $ } from './dom.js';

// Folhas ocupam a área de trabalho da janela. O cabeçalho continua livre para mover o estúdio.
let current = null,
  opener = null;
function closeSheet() {
  if (!current) return false;
  current.hidden = true;
  current = null;
  $('workspace').inert = false;
  if (opener?.isConnected) opener.focus({ preventScroll: true });
  return true;
}
function openSheet(id) {
  closeSheet();
  opener = document.activeElement;
  current = $(id);
  current.hidden = false;
  current.scrollTop = 0;
  $('workspace').inert = true;
  current.querySelector('textarea,#cards button,button')?.focus({ preventScroll: true });
}
const sheetOpen = () => !!current;

export { closeSheet, openSheet, sheetOpen };
