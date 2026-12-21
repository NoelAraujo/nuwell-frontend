import type { ItemDesenho } from './tipos';

/** Lado da folha de uma camada, na unidade dos itens. */
export const LADO_DA_FOLHA: 400;
/** Vértices do contorno do item na folha; null para texto, que não tem contorno próprio. */
export function contornoDoItem(item: ItemDesenho): { pontos: [x: number, y: number][]; fechado: boolean } | null;
/** Pinta os itens, do fundo para a frente, em um canvas cuja folha ocupa `lado` pixels. */
export function pintarDesenho(ctx: CanvasRenderingContext2D, itens: ItemDesenho[], lado: number): void;
