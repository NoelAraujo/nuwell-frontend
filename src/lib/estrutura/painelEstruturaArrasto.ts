// Opções e utilitários do arrasto SortableJS da árvore: as opções comuns, a
// devolução da linha ao lugar de onde o Sortable a tirou e a leitura da ordem
// que o DOM mostra na lista de blocos.

import type Sortable from 'sortablejs';
import type { BlockId } from '../types';

/** As opções comuns, as mesmas do meutemplate. */
export const COMUM: Sortable.Options = {
  animation: 140,
  // O arrasto nativo do HTML5 desenha um fantasma que é captura de tela e ignora
  // as classes; o fallback usa eventos de ponteiro e desenha o clone com a cara do app.
  forceFallback: true,
  fallbackOnBody: true, // o clone não fica preso no painel que rola
  fallbackTolerance: 3, // tremor de clique não vira arrasto
  // No toque, arrastar pede SEGURAR: sem atraso, rolar a lista com o dedo pegava a linha.
  delay: 300,
  delayOnTouchOnly: true,
  touchStartThreshold: 6,
  ghostClass: 'arrastando-fantasma',
  chosenClass: 'arrastando',
  dragClass: 'arrastando-ativo',
  filter: '.chev, .estrutura-oculto, .estrutura-acoes, .estrutura-rodape, .estrutura-menu, .estrutura-confirmar',
  preventOnFilter: false,
};

/** Devolve a linha ao lugar de onde o Sortable a tirou: quem move de verdade é o Svelte. */
export function devolver(item: HTMLElement, lista: HTMLElement, indice: number) {
  item.remove();
  const vizinhos = [...lista.children];
  if (indice < vizinhos.length) lista.insertBefore(item, vizinhos[indice]!);
  else if (vizinhos.length)
    vizinhos.at(-1)!.after(item); // antes da âncora do {#each}
  else lista.prepend(item);
}

export const ordemDoDom = (lista: HTMLElement) =>
  [...lista.querySelectorAll<HTMLElement>(':scope > [data-bloco]')].map((li) => li.dataset.bloco as BlockId);
