import { ordemDeLeitura } from '../../deck/grade.ts';
import type { Block, Slide } from '../../types';
import type { EventoTimeline } from './modelo.ts';

export interface TrechoTimeline {
  slideId: number;
  bloco: Extract<Block, { type: 'timeline' }>;
  /** Posição do primeiro evento deste trecho na linha inteira. */
  inicio: number;
}

export interface LinhaTimeline {
  trechos: TrechoTimeline[];
  eventos: EventoTimeline[];
}

export function agruparLinhasTimeline(slides: readonly Slide[]): Map<string, LinhaTimeline> {
  const linhas = new Map<string, LinhaTimeline>();
  for (const slide of slides) {
    const blocos = new Map(slide.blocks.map((bloco) => [bloco.id, bloco]));
    for (const id of ordemDeLeitura(slide.grid)) {
      const bloco = blocos.get(id);
      if (bloco?.type !== 'timeline' || !bloco.data.linha) continue;
      let linha = linhas.get(bloco.data.linha);
      if (!linha) {
        linha = { trechos: [], eventos: [] };
        linhas.set(bloco.data.linha, linha);
      }
      linha.trechos.push({ slideId: slide.id, bloco, inicio: linha.eventos.length });
      for (const evento of bloco.data.eventos) linha.eventos.push(evento);
    }
  }
  return linhas;
}

export function localizarTrechoTimeline(linha: LinhaTimeline, slideId: number, blocoId: string) {
  const indice = linha.trechos.findIndex((trecho) => trecho.slideId === slideId && trecho.bloco.id === blocoId);
  if (indice < 0) return null;
  return {
    trecho: linha.trechos[indice]!,
    anterior: linha.trechos[indice - 1] ?? null,
    seguinte: linha.trechos[indice + 1] ?? null,
    eventos: linha.eventos,
  };
}

/** Quantos estados a exportação precisa para que o detalhe de cada evento do slide seja lido. */
export function estadosDeExportacaoTimeline(slide: Slide): number {
  return Math.max(
    1,
    ...slide.blocks.map((bloco) =>
      bloco.type === 'timeline' && bloco.data.detalhe !== false ? bloco.data.eventos.length : 1,
    ),
  );
}

/** Retira o vínculo de uma cópia independente já clonada. */
export function desvincularCopiaTimeline(bloco: Block): void {
  if (bloco.type === 'timeline') delete bloco.data.linha;
}

export function transicaoEntreSlidesTimeline(
  slides: readonly Slide[],
  deSlideId: number,
  paraSlideId: number,
): { mesmaLinha: true; preset: 'slide-x' | 'slide-y' | 'none' } | null {
  for (const linha of agruparLinhasTimeline(slides).values()) {
    const origem = linha.trechos.find((trecho) => trecho.slideId === deSlideId);
    const destino = linha.trechos.find((trecho) => trecho.slideId === paraSlideId);
    if (!origem || !destino) continue;
    if (origem.bloco.data.transicao === 'corte' || destino.bloco.data.transicao === 'corte') {
      return { mesmaLinha: true, preset: 'none' };
    }
    const orientacao = origem.bloco.data.orientacao ?? destino.bloco.data.orientacao ?? 'horizontal';
    return { mesmaLinha: true, preset: orientacao === 'vertical' ? 'slide-y' : 'slide-x' };
  }
  return null;
}
