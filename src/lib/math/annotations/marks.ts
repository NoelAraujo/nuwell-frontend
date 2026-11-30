import type { DocumentoAnotacoesEquacao } from './types.ts';
import { codificarIdAnotacao } from './render.ts';

/** Apply visual mark metadata to transient KaTeX wrappers; nothing here is persisted. */
export function decorarMarcas(root: HTMLElement, documento: DocumentoAnotacoesEquacao): void {
  root.querySelectorAll<HTMLElement>('[data-annotation-mark]').forEach((element) => {
    element.removeAttribute('data-annotation-mark');
    element.style.removeProperty('--annotation-mark-color');
    element.removeAttribute('data-annotation-label');
  });
  for (const marca of documento.marcas ?? []) {
    const token = codificarIdAnotacao(marca.alvo);
    for (const element of root.querySelectorAll<HTMLElement>('[data-annotation-target]')) {
      if (!element.dataset.annotationTarget?.split(/\s+/).includes(token)) continue;
      element.dataset.annotationMark = marca.tipo;
      element.style.setProperty('--annotation-mark-color', marca.cor);
      if (marca.rotulo) element.dataset.annotationLabel = marca.rotulo;
    }
  }
}
