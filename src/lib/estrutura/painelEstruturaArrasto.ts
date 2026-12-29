// Opções e utilitários do arrasto SortableJS da árvore: as opções comuns, a
// devolução da linha ao lugar de onde o Sortable a tirou e a leitura da ordem
// que o DOM mostra na lista de blocos.

import type { Attachment } from 'svelte/attachments';
import type { SortableEvent } from 'sortablejs';
import { ligarSortable } from './sortable';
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

/** A prévia substitui slides. Uma ligação estável por id mantém o arrasto ativo durante a troca. */
export function criarArrastoDeBlocos(acoes: {
  escolher: (slideId: number) => void;
  iniciar: (slideId: number, lista: HTMLElement, item: HTMLElement) => void;
  prever: (item: HTMLElement) => void;
  soltar: (evento: SortableEvent) => void;
}) {
  const ligacoes = new Map<number, Attachment<HTMLElement>>();
  return (slideId: number): Attachment<HTMLElement> => {
    const pronta = ligacoes.get(slideId);
    if (pronta) return pronta;
    const ligar: Attachment<HTMLElement> = (lista) => ligarSortable(lista, {
      ...COMUM,
      group: 'blocos',
      draggable: '[data-bloco]',
      onChoose: () => acoes.escolher(slideId),
      onStart: (evento) => acoes.iniciar(slideId, lista, evento.item),
      // O Sortable já moveu a linha. A prévia lê a ordem atual do DOM.
      onChange: (evento) => acoes.prever(evento.item),
      onEnd: acoes.soltar,
    });
    ligacoes.set(slideId, ligar);
    return ligar;
  };
}

export function criarArrastoDeSlides(
  iniciar: () => void,
  soltar: (de: number, para: number, item: HTMLElement) => void,
): Attachment<HTMLElement> {
  return (lista) => ligarSortable(lista, {
    ...COMUM,
    group: { name: 'slides', pull: false, put: false },
    draggable: '.estrutura-slide',
    handle: '.estrutura-slide-topo > .estrutura-linha',
    onStart: iniciar,
    onEnd: (evento) => {
      const de = evento.oldDraggableIndex ?? evento.oldIndex ?? 0;
      const para = evento.newDraggableIndex ?? evento.newIndex ?? 0;
      devolver(evento.item, lista, de);
      soltar(de, para, evento.item);
    },
  });
}
