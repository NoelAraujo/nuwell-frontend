// Medidas e tempos do painel Estrutura: a folga em relação ao viewport, as
// larguras da casca e as durações de assentamento, trava de clique e piscada.

/** Folga mínima entre o painel/card flutuante e a borda do viewport. */
export const MARGEM_VIEWPORT = 12;
/** Prende `valor` (left/top) a uma janela de `tamanho`, guardando `MARGEM_VIEWPORT` das duas bordas. */
export const prenderNaJanela = (valor: number, tamanho: number, janela: number) =>
  Math.max(MARGEM_VIEWPORT, Math.min(valor, janela - tamanho - MARGEM_VIEWPORT));
/** Quanto a árvore leva para assentar, quanto dura a trava de clique pós-arrasto e a piscada. */
export const ASSENTAR_MS = 620;
export const TRAVA_CLIQUE_POS_ARRASTO_MS = 250;
export const PISCADA_MS = 2400;
/** Largura de fábrica, o piso que ainda é legível e o ponto em que a linha compacta. */
export const LARGURA_PAINEL = 306;
export const LARGURA_MINIMA = 160;
export const LARGURA_CONFORTAVEL = 250;
