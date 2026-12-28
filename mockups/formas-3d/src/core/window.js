import { $ } from './dom.js';
import { closeSheet, sheetOpen } from './sheets.js';

export function setupWindow() {
  const studio = $('studio');
  const bar = $('windowBar');
  const expand = $('expandStudio');
  studio.oncancel = (event) => {
    if (event.target === studio) event.preventDefault();
  };
  // Os atalhos da cena não valem dentro de uma folha.
  document.addEventListener('keydown', (event) => {
    if (sheetOpen() && event.key === 'Escape') {
      event.preventDefault();
      closeSheet();
    }
    if (sheetOpen() || event.target.closest('.sheet')) event.stopPropagation();
  });
  function maximize() {
    const full = studio.classList.toggle('maximized');
    expand.title = full ? 'Restaurar tamanho' : 'Maximizar';
    expand.setAttribute('aria-label', expand.title);
    if (!full) keepOnScreen();
  }
  expand.onclick = maximize;
  bar.ondblclick = (e) => {
    if (!e.target.closest('button')) maximize();
  };
  function position(x, y) {
    studio.style.margin = '0';
    studio.style.left = Math.max(0, Math.min(x, innerWidth - studio.offsetWidth)) + 'px';
    studio.style.top = Math.max(0, Math.min(y, innerHeight - studio.offsetHeight)) + 'px';
  }
  function keepOnScreen() {
    if (studio.classList.contains('maximized') || !studio.style.left) return;
    position(studio.offsetLeft, studio.offsetTop);
  }
  window.addEventListener('resize', keepOnScreen);
  new ResizeObserver(keepOnScreen).observe(studio);
  bar.onpointerdown = (e) => {
    if (e.button !== 0 || e.target.closest('button') || studio.classList.contains('maximized')) return;
    const x = e.clientX - studio.offsetLeft,
      y = e.clientY - studio.offsetTop;
    bar.setPointerCapture(e.pointerId);
    bar.onpointermove = (event) => position(event.clientX - x, event.clientY - y);
  };
  bar.onlostpointercapture = () => (bar.onpointermove = null);
  // O estúdio é a página: não se fecha; dentro do site, quem o fecha é o site.
  studio.showModal();
}
/** Registrado por último: Esc desfaz um passo por vez e nunca fecha o estúdio por acidente. */
export function guardEscape() {
  window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') event.preventDefault();
  });
}
