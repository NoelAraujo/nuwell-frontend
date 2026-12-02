// Tipos do painel Estrutura: as props da casca flutuante, o destino de uma
// figura (slide + bloco anterior) e o alvo que pisca na árvore (slide ou bloco).

import type { BlockId } from '../types';
import type { DirecaoInsercao } from '../deck/grade';

export interface Props {
  /** O painel está aberto? O trilho esquerdo lê isso (`bind:aberta`). */
  aberta?: boolean;
  /** Fixado: não fecha ao clicar fora (o pino do cabeçalho). */
  fixado?: boolean;
}

export type DestinoDeBloco = {
  slideId: number;
  depois: BlockId | null;
  origem: 'paleta' | 'menu';
  vaga?: number;
  /** Borda do bloco clicada no palco: a inserção abre a coluna/linha naquele lado. */
  direcao?: DirecaoInsercao;
};

/** Identidade de uma linha da árvore (`data-chave`): o slide, ou um bloco dentro dele. */
export type AlvoDaArvore = { slide: number; bloco: BlockId | null };
