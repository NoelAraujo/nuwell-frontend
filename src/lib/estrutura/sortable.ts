/**
 * O SortableJS (~36 KB, 13% do bundle inicial) carregado só quando uma lista do
 * painel Estrutura aparece: o painel é uma gaveta, e quem não arrasta nada não
 * precisa dele. Todas as listas reaproveitam a mesma promessa.
 */
import type Sortable from 'sortablejs';

let promessa: Promise<typeof Sortable> | null = null;

export function carregarSortable(): Promise<typeof Sortable> {
  promessa ??= import('sortablejs')
    .then((modulo) => modulo.default)
    .catch((erro: unknown) => {
      promessa = null;
      throw erro;
    });
  return promessa;
}

/**
 * Liga um Sortable a uma lista assim que o módulo chegar e devolve o desligar
 * (serve de retorno de `{@attach}`). Se a lista sair antes do download terminar,
 * nada é criado. Sem rede a lista fica sem arrasto; os comandos do menu seguem.
 */
export function ligarSortable(lista: HTMLElement, opcoes: Sortable.Options): () => void {
  let sortable: Sortable | null = null;
  let viva = true;
  void carregarSortable().then(
    (SortableJS) => {
      if (viva) sortable = SortableJS.create(lista, opcoes);
    },
    () => {
      /* sem rede: a lista fica sem arrasto */
    },
  );
  return () => {
    viva = false;
    sortable?.destroy();
  };
}
