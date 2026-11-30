import type { OpcoesDaJanela } from '../../windows/janelas.svelte';
import type { PlotCandidate } from './graficos/index';

/** Uma só memória (posição/tamanho) para a janela de resolução, não importa quem a abre. */
export const ID_JANELA_RESOLUCAO = 'resolucao-matematica';

export const OPCOES_JANELA_RESOLUCAO: OpcoesDaJanela = {
  largura: 940,
  altura: 680,
  minLargura: 360,
  minAltura: 360,
  modal: true,
};

/** O nome da ferramenta na interface: o sistema linear tem três métodos, não só a eliminação gaussiana. */
export function rotuloDaFerramenta(candidato: Pick<PlotCandidate, 'type' | 'label'>): string {
  return candidato.type === 'gaussian' ? 'Sistema linear' : candidato.label;
}

/** Uma só memória (posição/tamanho) para a figura de uma fórmula do texto. */
export const ID_JANELA_FIGURA = 'figura-equacao';

export const OPCOES_JANELA_FIGURA: OpcoesDaJanela = {
  largura: 760,
  altura: 520,
  minLargura: 320,
  minAltura: 260,
  modal: true,
};
