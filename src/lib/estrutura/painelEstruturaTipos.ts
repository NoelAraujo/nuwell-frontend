// Tipos do painel Estrutura: as props da casca flutuante, o destino de uma
// figura (slide + bloco anterior) e o alvo que pisca na árvore (slide ou bloco).

import type { BlockId } from '../types';

export interface Props {
  /** O painel está aberto? O trilho esquerdo lê isso (`bind:aberta`). */
  aberta?: boolean;
  /** Fixado: não fecha ao clicar fora (o pino do cabeçalho). */
  fixado?: boolean;
}

export type DestinoDeBloco = { slideId: number; depois: BlockId | null; origem: 'paleta' | 'menu'; vaga?: number };

/** Identidade de uma linha da árvore (`data-chave`): o slide, ou um bloco dentro dele. */
export type AlvoDaArvore = { slide: number; bloco: BlockId | null };
