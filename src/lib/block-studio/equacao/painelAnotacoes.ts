/** Usa o painel de ferramentas do modal; fora dele, os controles continuam inline. */
export function painelAnotacoes(element: HTMLElement) {
  const dialog = element.closest('dialog');
  if (!dialog) return;
  const anchor = document.createComment('controles de anotações');
  element.before(anchor);
  const observer = new MutationObserver(mover);
  function mover() {
    const panel = dialog?.querySelector('[data-annotation-controls]');
    if (!panel) return;
    if (element.parentElement !== panel) panel.append(element);
    observer.disconnect();
  }
  observer.observe(dialog, { childList: true, subtree: true });
  mover();
  return {
    destroy() {
      observer.disconnect();
      if (anchor.parentNode) anchor.replaceWith(element);
      else element.remove();
    },
  };
}
