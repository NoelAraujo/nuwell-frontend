// MOVER BLOCOS: dentro do slide e entre slides (painel Estrutura).
//
// Puro: recebe slides e devolve slides NOVOS (nunca muta), para a prévia do
// arrasto recalcular tudo a partir da fotografia tirada no começo do gesto.

import { limparReferenciasAtividade, semReferenciasDeOutroSlide } from '../blocos/atividade/ligacao.ts';
import { distribuir, inserirJunto, ordemDeLeitura, remover } from './grade';
import { freeBlockId } from '../data/slides';
import type { BlockId, Slide } from '../types';

/**
 * Dentro do slide: os blocos visíveis trocam de área conforme a ordem nova. O
 * bloco na posição N passa a ocupar a N-ésima área da leitura (as áreas não
 * mudam de forma; muda quem está em cada uma).
 */
export function reordenar(slide: Slide, ordem: readonly BlockId[]): Slide {
  return { ...slide, grid: distribuir(slide.grid, ordem) };
}

/**
 * Entre slides: o bloco sai de `origem` (a área dele vai para um vizinho) e
 * entra em `destino` na posição `posicao` da leitura, dividindo a área do bloco
 * que estava ali (ou do último, quando entra no fim). Se o id já existe no
 * destino, ganha um id livre (`percent` → `percent-2`).
 */
export function moverEntreSlides(
  origem: Slide,
  destino: Slide,
  id: BlockId,
  posicao: number,
): { origem: Slide; destino: Slide; id: BlockId } {
  const bloco = origem.blocks.find((item) => item.id === id);
  if (!bloco) return { origem, destino, id };
  const novoId = freeBlockId(destino, id);
  const ordem = ordemDeLeitura(destino.grid);
  const depois = posicao >= ordem.length;
  const vizinho = ordem[depois ? ordem.length - 1 : posicao] ?? null;
  return {
    id: novoId,
    origem: {
      ...origem,
      blocks: limparReferenciasAtividade(
        origem.blocks.filter((item) => item.id !== id),
        id,
      ),
      grid: remover(origem.grid, id),
    },
    destino: {
      ...destino,
      blocks: [
        ...destino.blocks,
        // O grupo de revelação é do slide de origem: lá na frente o número seria de outro grupo.
        semReferenciasDeOutroSlide({
          ...(JSON.parse(JSON.stringify(bloco)) as typeof bloco),
          id: novoId,
          grupo: undefined,
        }),
      ],
      grid: inserirJunto(destino.grid, novoId, vizinho, depois),
    },
  };
}
