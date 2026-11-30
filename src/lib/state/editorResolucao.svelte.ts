import type { PlotCandidate } from '../block-studio/equacao/graficos/index';

/**
 * A resolução (passo a passo) aberta FORA do estúdio — pelo botão "Resolver" da
 * barra do bloco. Guarda a ferramenta escolhida e o LaTeX que a originou; quem
 * desenha o diálogo é o `ResolucaoHost`.
 */
class EstadoResolucao {
  candidato = $state<PlotCandidate | null>(null);
  latex = $state('');
  /** Muda a cada abertura: reabrir a mesma ferramenta remonta o diálogo do zero. */
  abertura = $state(0);

  abrir(candidato: PlotCandidate, latex: string) {
    this.candidato = candidato;
    this.latex = latex;
    this.abertura += 1;
  }

  fechar() {
    this.candidato = null;
  }
}

export const estadoResolucao = new EstadoResolucao();
