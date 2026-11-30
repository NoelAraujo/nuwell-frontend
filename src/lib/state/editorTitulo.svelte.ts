import type { BlockId } from '../types';

export interface AlvoEstudioTitulo {
  slideId: number;
  blockId: BlockId;
}

export const editorTitulo = $state<{ alvo: AlvoEstudioTitulo | null }>({ alvo: null });

export function abrirEstudioTitulo(slideId: number, blockId: BlockId) {
  editorTitulo.alvo = { slideId, blockId };
}

export function fecharEstudioTitulo() {
  editorTitulo.alvo = null;
}
