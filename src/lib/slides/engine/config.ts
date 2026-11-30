/* =======================================================================
   Flow Engine — config.ts
   Constantes PURAS do motor. Nada aqui toca no DOM, no Swiper ou no menu:
   este arquivo inteiro pode ser copiado para o frontend sem alteração.

   Unidades: o motor trabalha em SEGUNDOS. As durações do motor estão em
   segundos de propósito — a conversão a partir de metadados em ms (se um
   dia existirem) deve acontecer na borda, nunca aqui.
   ======================================================================= */

/* ── Ritmo padrão ──────────────────────────────────────────────────────
   Cada preset pode declarar o seu próprio ritmo exportando `timing`; o
   core faz o merge por cima destes valores. */
export interface FlowTiming {
  beat: number;
  travel: number;
  ease: string;
}

export interface Cue {
  i: number;
  yIn: number;
  yOut: number;
  rOut: number;
}

export interface PieceElement extends HTMLElement {
  dataset: DOMStringMap & { role?: string };
}

export const DEFAULT_TIMING: FlowTiming = {
  /** segundos de stagger por unidade de cue do papel */
  beat: 0.07,
  /** segundos da viagem de uma peça (entrada ou saída) */
  travel: 0.85,
  /** easing padrão das peças */
  ease: 'power2.inOut',
};

/* ── Coreografia: ordem de leitura de cada papel ───────────────────────
   `i` é a posição na ordem de leitura (era o "beat"). Dela derivam os
   atrasos de entrada e saída.

   yIn/yOut/rOut são deslocamentos locais em px e graus, para que a peça
   não viaje só na horizontal — dá assimetria de composição. */
export const CHOREO: Record<string, Cue> = {
  badge: { i: 0, yIn: -15, yOut: -10, rOut: 0 },
  title: { i: 1, yIn: 20, yOut: -25, rOut: -1 },
  desc: { i: 2, yIn: 15, yOut: 20, rOut: 0 },
  matrix: { i: 2, yIn: -20, yOut: 20, rOut: 0 },
  hero: { i: 3, yIn: 30, yOut: -30, rOut: 1 },
  viz: { i: 3, yIn: 25, yOut: 25, rOut: 0 },
  theorem: { i: 4, yIn: 20, yOut: 15, rOut: 0 },
  action: { i: 4, yIn: 15, yOut: 20, rOut: 0 },
};

/** Cue de um papel; papéis desconhecidos caem no fim da fila. */
export function cueOf(role: string | undefined): Cue {
  return (role ? CHOREO[role] : undefined) ?? { i: 1, yIn: 0, yOut: 0, rOut: 0 };
}

/** Maior cue presente num conjunto de peças — define o fim da cascata. */
export function maxCueOf(pieces: readonly PieceElement[]): number {
  let max = 0;
  pieces.forEach((piece) => {
    max = Math.max(max, cueOf(piece.dataset.role).i);
  });
  return max;
}

/* ── Estado neutro de uma peça ─────────────────────────────────────────
   Reset único e completo. Cada propriedade que qualquer preset anima
   PRECISA estar aqui, senão sobra resíduo entre transições. */
export const RESET_PIECE = {
  x: 0,
  y: 0,
  z: 0,
  scale: 1,
  scaleX: 1,
  scaleY: 1,
  skewX: 0,
  skewY: 0,
  rotationX: 0,
  rotationY: 0,
  rotationZ: 0,
  opacity: 1,
  filter: 'none',
  transformOrigin: 'center center',
  clipPath: 'none',
};

/* ── Poses de câmera ───────────────────────────────────────────────────
   Pose final por cena, indexada pelo id do preset. Presets que não
   declaram pose usam POSE_NEUTRAL. */
export interface CameraPose {
  x: number;
  y: number;
  scale: number;
  rotationZ: number;
}

const poseZero: CameraPose = { x: 0, y: 0, scale: 1, rotationZ: 0 };

export const POSES: Record<string, CameraPose[]> = {
  parallax: [poseZero, { x: 0, y: 0, scale: 1.04, rotationZ: 0 }, { x: 0, y: 0, scale: 1.08, rotationZ: 0 }],
};

export const POSE_NEUTRAL: CameraPose = poseZero;

/* ── Profundidade Z por papel (parallax) ─────────────────────────── */
export const STACK_Z: Record<string, number> = {
  badge: 120,
  title: 80,
  desc: 40,
  hero: 0,
  matrix: -40,
  viz: -80,
  theorem: 20,
  action: 60,
};

export const STACK_DELAY_SCALE = 0.0006;
