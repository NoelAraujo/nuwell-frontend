import { untrack } from 'svelte';
import { mensagemErro } from './graficos/index';
import type { VisualizacaoHandle } from './graficos/tipos';
import { ajustarCanvasVisualizacao, type ConfiguracaoCanvas } from './visualizacao';

const CLASSE_CANVAS = 'equation-visualization-canvas';

export interface OpcoesVisualizacaoCanvas {
  host: () => HTMLElement | undefined;
  /** Muda quando a figura precisa ser desenhada de novo. */
  assinatura: () => string;
  /** Desenha a figura no canvas. Roda sem rastreamento: só `assinatura` recria a figura. */
  desenhar: (canvas: HTMLElement, sinal: AbortSignal) => Promise<VisualizacaoHandle>;
  /** Como o canvas se ajusta ao bloco; é relido (e reaplicado) quando muda. */
  ajuste: () => ConfiguracaoCanvas | undefined;
  layout: () => { title: string; fontScale: number };
  /** O gráfico já ajusta o canvas vazio ao criá-lo, antes do primeiro desenho. */
  ajustarAoCriar?: boolean;
}

export interface VisualizacaoCanvas {
  readonly handle: VisualizacaoHandle | null;
  readonly erro: string;
  readonly carregando: boolean;
}

/**
 * Ciclo de vida compartilhado das figuras da equação (gráfico e mapa de calor): cria o canvas e desenha com cancelamento,
 * descarta a figura anterior, reajusta ao redimensionar o bloco e repassa título e escala de fonte. Deve ser chamado na
 * inicialização do componente, porque registra `$effect`s.
 */
export function usarVisualizacaoCanvas(opcoes: OpcoesVisualizacaoCanvas): VisualizacaoCanvas {
  let handle = $state.raw<VisualizacaoHandle | null>(null);
  let erro = $state('');
  let carregando = $state(false);

  $effect(() => {
    const container = opcoes.host();
    void opcoes.assinatura();
    if (!container) return;

    const controller = new AbortController();
    const canvas = document.createElement('div');
    canvas.className = CLASSE_CANVAS;
    container.replaceChildren(canvas);
    if (opcoes.ajustarAoCriar) ajustarCanvasVisualizacao(container, canvas, untrack(opcoes.ajuste));
    carregando = true;
    erro = '';

    let atual: VisualizacaoHandle | null = null;
    untrack(() => opcoes.desenhar(canvas, controller.signal))
      .then((resultado) => {
        if (controller.signal.aborted) {
          resultado.dispose();
          return;
        }
        atual = resultado;
        handle = resultado;
        carregando = false;
      })
      .catch((falha) => {
        if (controller.signal.aborted) return;
        erro = mensagemErro(falha);
        carregando = false;
      });

    return () => {
      controller.abort();
      atual?.dispose();
      if (untrack(() => handle) === atual) handle = null;
    };
  });

  $effect(() => {
    const container = opcoes.host();
    const ajuste = opcoes.ajuste();
    const atual = handle;
    if (!container) return;
    const ajustar = () => {
      const canvas = container.querySelector<HTMLElement>(`.${CLASSE_CANVAS}`);
      if (canvas && ajustarCanvasVisualizacao(container, canvas, ajuste)) atual?.resize();
    };
    ajustar();
    const observador = new ResizeObserver(ajustar);
    observador.observe(container);
    return () => observador.disconnect();
  });

  $effect(() => {
    const atual = handle;
    const layout = opcoes.layout();
    if (atual)
      void atual.updateLayout(layout).catch((falha) => {
        if (atual === handle) erro = mensagemErro(falha);
      });
  });

  return {
    get handle() {
      return handle;
    },
    get erro() {
      return erro;
    },
    get carregando() {
      return carregando;
    },
  };
}
