import type { FiguraDoTexto } from '../block-studio/equacao/figuraDeTexto';

/** A figura de uma fórmula do texto aberta na janela redimensionável; quem a desenha é o `FiguraEquacaoHost`. */
class EstadoFiguraEquacao {
  figura = $state<FiguraDoTexto | null>(null);
  latex = $state('');
  /** Muda a cada abertura: reabrir a mesma figura a redesenha do zero. */
  abertura = $state(0);

  abrir(figura: FiguraDoTexto, latex: string) {
    this.figura = figura;
    this.latex = latex;
    this.abertura += 1;
  }

  fechar() {
    this.figura = null;
  }
}

export const estadoFiguraEquacao = new EstadoFiguraEquacao();
