import type { Block, BlockId, Slide } from '../../types';
import type { PosicaoLivre } from '../../deck/layoutLivre';

/** Aplica dados iniciais sem descartar os padrões criados para o tipo do bloco. */
export function aplicarDadosIniciais(bloco: Block, dados: Record<string, unknown>): void {
  bloco.data = { ...bloco.data, ...dados } as typeof bloco.data;
}

/** Coloca uma cópia em posição livre sem alterar a grade da origem. */
export function posicionarCopiaLivre(
  slideCopia: Slide,
  slideOrigem: Slide,
  idCopia: BlockId,
  posicao: PosicaoLivre,
): void {
  slideCopia.grid = slideOrigem.grid;
  const blocoCopiado = slideCopia.blocks.find((bloco) => bloco.id === idCopia)!;
  blocoCopiado.pos = [...posicao];
}
