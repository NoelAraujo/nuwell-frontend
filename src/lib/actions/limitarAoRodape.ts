/**
 * Em layouts com rolagem de slides a altura do bloco é livre, então um bloco de
 * código alto cresce para baixo e passa por baixo do rodapé (que é absoluto e fica
 * fora do fluxo). Limita a altura do bloco ao espaço até o rodapé; o conteúdo que
 * sobra rola dentro do próprio bloco.
 */
export function limitarAoRodape(root: HTMLElement, ativo = true) {
  if (root.closest('.thumb-preview, .dash-thumb-slide')) {
    return {
      update() {},
      destroy() {},
    };
  }
  let ligado = ativo;
  let frame = 0;
  let disposed = false;
  const slide = root.closest('.deck-slide');
  const rodape = slide?.querySelector<HTMLElement>('.deck-footer') ?? null;

  function medir() {
    frame = 0;
    if (disposed) return;
    if (!ligado || !rodape || !root.isConnected) {
      root.style.removeProperty('max-height');
      return;
    }
    const caixa = root.getBoundingClientRect();
    // O palco pode estar reduzido por `transform`/`zoom`; a medida do CSS é a do layout.
    const escala = caixa.height / root.offsetHeight || 1;
    const disponivel = (rodape.getBoundingClientRect().top - caixa.top) / escala;
    if (disponivel > 0) root.style.maxHeight = `${disponivel}px`;
    else root.style.removeProperty('max-height');
  }

  function agendar() {
    if (!disposed && !frame) frame = requestAnimationFrame(medir);
  }

  const resize = new ResizeObserver(agendar);
  resize.observe(root);
  if (rodape) resize.observe(rodape);
  agendar();

  return {
    update(next: boolean) {
      ligado = next;
      agendar();
    },
    destroy() {
      disposed = true;
      cancelAnimationFrame(frame);
      resize.disconnect();
      root.style.removeProperty('max-height');
    },
  };
}
