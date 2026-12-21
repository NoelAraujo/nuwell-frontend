import type { ItemDesenho } from '../../../cenas3d/tipos.ts';
import { LADO, MAXIMO_DE_ITENS, limitarItem } from './gestos.ts';

// Operações sobre a lista de itens do desenho. Cada uma devolve a lista nova e, quando importa, o índice escolhido.

export interface Resultado {
  itens: ItemDesenho[];
  /** Índice do item que fica escolhido, ou -1. */
  indice: number;
}

const DESLOCAMENTO_DA_COPIA = 15;

export const cabeMais = (itens: ItemDesenho[]) => itens.length < MAXIMO_DE_ITENS;

export function acrescentarItem(itens: ItemDesenho[], item: ItemDesenho): Resultado {
  if (!cabeMais(itens)) return { itens, indice: -1 };
  return { itens: [...itens, limitarItem(item)], indice: itens.length };
}

export function duplicarItem(itens: ItemDesenho[], indice: number): Resultado {
  const origem = itens[indice];
  if (!origem || !cabeMais(itens)) return { itens, indice };
  const copia = limitarItem({
    ...origem,
    ...(origem.pontos && { pontos: [...origem.pontos] }),
    x: Math.min(origem.x + DESLOCAMENTO_DA_COPIA, Math.max(0, LADO - origem.w)),
    y: Math.min(origem.y + DESLOCAMENTO_DA_COPIA, Math.max(0, LADO - origem.h)),
  });
  return { itens: [...itens, copia], indice: itens.length };
}

export function excluirItem(itens: ItemDesenho[], indice: number): Resultado {
  return { itens: itens.filter((_, i) => i !== indice), indice: -1 };
}

/** Troca o item de lugar na pilha: o último item é o da frente. */
export function reordenarItem(itens: ItemDesenho[], indice: number, para: 'frente' | 'tras'): Resultado {
  const destino = para === 'frente' ? itens.length - 1 : 0;
  if (!itens[indice] || indice === destino) return { itens, indice };
  const resto = itens.filter((_, i) => i !== indice);
  const item = itens[indice]!;
  return { itens: para === 'frente' ? [...resto, item] : [item, ...resto], indice: destino };
}

export function mudarItem(itens: ItemDesenho[], indice: number, campos: Partial<ItemDesenho>): ItemDesenho[] {
  if (!itens[indice]) return itens;
  return itens.map((item, i) => (i === indice ? limitarItem({ ...item, ...campos }) : item));
}
