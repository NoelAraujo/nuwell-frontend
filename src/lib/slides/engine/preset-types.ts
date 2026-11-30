import type { CameraPose, FlowTiming, PieceElement } from './config.ts';
import type { Timeline, TweenVars } from './timeline.ts';

export type FlowTimeline = Timeline;

export interface PresetContext {
  from: HTMLElement;
  to: HTMLElement;
  sign: 1 | -1;
  travelX: number;
  travelY: number;
  fromPose: CameraPose;
  toPose: CameraPose;
  timing: FlowTiming;
  cueOf: (role: string | undefined) => { i: number; yIn: number; yOut: number; rOut: number };
  maxCueOf: (pieces: readonly PieceElement[]) => number;
  piecesOf: (scene: ParentNode | null | undefined) => PieceElement[];
  camera?: HTMLElement | null;
  background?: HTMLElement | null;
  transitionLayer: HTMLElement | null;
  cover?: HTMLElement | null;
  particles: HTMLElement[];
  viewportWidth: number;
  viewportHeight: number;
  resetPiece?: TweenVars;
}

export interface PresetModule {
  run: (timeline: FlowTimeline, context: PresetContext) => void;
  timing?: Partial<FlowTiming>;
  mood?: string | null;
  motif?: string | null;
}
