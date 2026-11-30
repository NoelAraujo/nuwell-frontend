import type { Block, BlockId, Slide } from '../types';

/**
 * Numeração contínua das equações, como o ambiente `equation` do LaTeX/Beamer:
 * os blocos com `numerada` ativa são contados na ordem do documento e o
 * resultado é `id do bloco → número`. Equação com visualização ativa é figura e
 * não entra na contagem. `rascunho` substitui os dados persistidos do bloco
 * de mesmo id, para a prévia do estúdio refletir a edição antes de aplicar.
 */
export function numerarEquacoes(slides: readonly Slide[], rascunho?: Block | null): ReadonlyMap<BlockId, number> {
  const numeros = new Map<BlockId, number>();
  let proximo = 1;
  for (const slide of slides) {
    for (const bloco of slide.blocks) {
      const atual = bloco.id === rascunho?.id ? rascunho : bloco;
      if (
        atual.type !== 'equacao' ||
        atual.data.numerada !== true ||
        atual.data.grafico?.ativo === true ||
        atual.data.heatmap?.ativo === true
      )
        continue;
      numeros.set(bloco.id, proximo++);
    }
  }
  return numeros;
}

/**
 * Aceita o rótulo cru ou um `\label{...}` colado do documento LaTeX e devolve
 * a forma persistida: espaços viram hífens e chaves/barra são removidas.
 */
export function normalizarLabelEquacao(value: string): string {
  return (value.match(/\\label\{([^}]*)\}/)?.[1] ?? value)
    .trim()
    .replace(/\s+/g, '-')
    .replace(/[{}\\]/g, '');
}

/** `label` de cada equação do documento → id do primeiro bloco que a reivindica. */
export function labelsDasEquacoes(slides: readonly Slide[]): ReadonlyMap<string, BlockId> {
  const labels = new Map<string, BlockId>();
  for (const slide of slides) {
    for (const bloco of slide.blocks) {
      if (bloco.type !== 'equacao') continue;
      const label = bloco.data.label?.trim();
      if (label && !labels.has(label)) labels.set(label, bloco.id);
    }
  }
  return labels;
}
