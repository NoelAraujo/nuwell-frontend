/** Matemática pura dos gestos e da animação do dispositivo (sem DOM): fácil de ler e de testar. */

/** Limites da rotação feita por quem assiste (não altera o bloco). */
export const LIMITE_GIRO_ESPECTADOR = { yaw: 80, pitch: 40 } as const;
/** Limites da pose gravada no bloco, em graus. */
export const LIMITE_POSE = { rotacao: 180, inclinacao: 90 } as const;
/** Arrastar a largura inteira do aparelho gira 180°; a altura inteira, 100°. */
const GRAUS_POR_LARGURA = 180;
const GRAUS_POR_ALTURA = 100;
const PASSO_DO_TECLADO = 5;
/** Inclinação máxima (graus) que o ponteiro causa ao passar pelo aparelho. */
const INCLINACAO_DO_PONTEIRO = { x: 8, y: 5 } as const;
/** Deslocamento do enquadramento é uma fração do aparelho, de -100% a 100%. */
export const LIMITE_DESLOCAMENTO = 1;

export interface Ponto {
  x: number;
  y: number;
}
export interface Dimensoes {
  width: number;
  height: number;
}

export const limitar = (valor: number, minimo: number, maximo: number) => Math.max(minimo, Math.min(maximo, valor));

/** Giro (yaw/pitch) resultante de arrastar do ponto de partida até `ponto`, a partir da pose inicial do gesto. */
export function giroDoArrasto(inicio: Ponto & { yaw: number; pitch: number }, ponto: Ponto, caixa: Dimensoes) {
  return {
    yaw: limitar(
      inicio.yaw + ((ponto.x - inicio.x) / caixa.width) * GRAUS_POR_LARGURA,
      -LIMITE_GIRO_ESPECTADOR.yaw,
      LIMITE_GIRO_ESPECTADOR.yaw,
    ),
    pitch: limitar(
      inicio.pitch + ((ponto.y - inicio.y) / caixa.height) * GRAUS_POR_ALTURA,
      -LIMITE_GIRO_ESPECTADOR.pitch,
      LIMITE_GIRO_ESPECTADOR.pitch,
    ),
  };
}

/** Deslocamento do enquadramento (fração do aparelho) ao arrastar do ponto de partida até `ponto`. */
export function deslocamentoDoArrasto(
  inicio: Ponto & { dx: number; dy: number },
  ponto: Ponto,
  caixa: Dimensoes,
): Ponto {
  return {
    x: limitar(inicio.dx + (ponto.x - inicio.x) / caixa.width, -LIMITE_DESLOCAMENTO, LIMITE_DESLOCAMENTO),
    y: limitar(inicio.dy + (ponto.y - inicio.y) / caixa.height, -LIMITE_DESLOCAMENTO, LIMITE_DESLOCAMENTO),
  };
}

/** Passo das setas do teclado (múltiplos de 5), ou `null` para qualquer outra tecla. */
export function passoDoTeclado(tecla: string): Ponto | null {
  switch (tecla) {
    case 'ArrowLeft':
      return { x: -PASSO_DO_TECLADO, y: 0 };
    case 'ArrowRight':
      return { x: PASSO_DO_TECLADO, y: 0 };
    case 'ArrowUp':
      return { x: 0, y: -PASSO_DO_TECLADO };
    case 'ArrowDown':
      return { x: 0, y: PASSO_DO_TECLADO };
    default:
      return null;
  }
}

/** Inclinação leve que acompanha o ponteiro sobre o aparelho (`caixa` é o retângulo do canvas). */
export function inclinacaoDoPonteiro(ponto: Ponto, caixa: Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>) {
  return {
    x: ((ponto.x - caixa.left) / caixa.width - 0.5) * INCLINACAO_DO_PONTEIRO.x,
    y: -((ponto.y - caixa.top) / caixa.height - 0.5) * INCLINACAO_DO_PONTEIRO.y,
  };
}

/** Oscilação suave do aparelho "flutuando": graus de giro e de inclinação e deslocamento vertical, no instante `ms`. */
export function flutuacao(ms: number) {
  const segundos = ms / 1000;
  return {
    rotacao: Math.sin(segundos * 0.6) * 2.2,
    inclinacao: Math.sin(segundos * 0.9) * 1.4,
    altura: Math.sin(segundos * 1.1) * 0.035,
  };
}
