/** cloneNode não copia pixels de canvas. Transições usam o poster do dispositivo. */
export function prepararPostersClonados(origem: ParentNode, copia: ParentNode): void {
  const originais = [...origem.querySelectorAll<HTMLElement>('.dispositivo,.objeto3d')];
  copia.querySelectorAll<HTMLElement>('.dispositivo,.objeto3d').forEach((el, indice) => {
    let imagem = el.querySelector<HTMLImageElement>('.device-poster,.object3d-poster');
    if (!imagem) {
      const canvas = originais[indice]?.querySelector('canvas');
      if (canvas?.width && canvas.height) {
        imagem = document.createElement('img');
        imagem.className = el.classList.contains('objeto3d') ? 'object3d-poster' : 'device-poster';
        imagem.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;object-fit:contain';
        imagem.src = canvas.toDataURL('image/png');
        imagem.alt = canvas.getAttribute('aria-label') || 'Dispositivo';
        el.append(imagem);
      }
    }
    if (imagem) {
      imagem.classList.remove('oculto');
      imagem.style.visibility = 'visible';
    }
    el.querySelectorAll(
      'canvas,.device-status,.device-interact,.object3d-status,.object3d-acoes,.object3d-linhas,.object3d-rotulo',
    ).forEach((no) => no.remove());
  });
}
