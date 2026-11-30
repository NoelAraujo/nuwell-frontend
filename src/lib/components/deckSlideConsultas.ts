// Consultas puras sobre um bloco: o rótulo acessível da troca de posições e
// a detecção de comentários/anotações de equação.

import type { Block } from '../types';

/** Nome acessível do bloco no modo de troca. */
export function swapLabel(block: Block): string {
  const d = block.data as Record<string, unknown>;
  if (block.type === 'figura') return block.data.alt;
  if (block.type === 'comparacao')
    return `${block.data.inicial.nome || 'Imagem inicial'} / ${block.data.revelada.nome || 'Imagem revelada'}`;
  return Object.values(d)
    .flat()
    .filter((value) => typeof value === 'string')
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 90);
}

export const temComentariosOuAnotacoes = (block: Block) =>
  block.type === 'equacao' &&
  ((block.data.anotacoesEquacao?.comentarios?.length ?? 0) > 0 ||
    (block.data.anotacoesEquacao?.marcas?.length ?? 0) > 0);
