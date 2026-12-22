import type { Group, Object3D } from 'three';
import type { ObjetoCena } from '../tipos';

export interface ResultadoOptico {
  segments: unknown[];
  hits: unknown[];
  paths: Record<string, unknown>;
}
export interface OpcoesOptica {
  root: Group;
  solids: Map<string, Object3D>;
  planes: Group[];
  invalidate: () => void;
  layers: () => { objects: ObjetoCena[]; visible: boolean }[];
  sizeOf?: (camada: unknown) => [number, number];
}
export interface SistemaOptico {
  /** Chamado a cada quadro pintado, depois de root.updateMatrixWorld. Devolve true se retraçou. */
  sync(): boolean;
  redeliver(id: string): void;
  dispose(): void;
  result(): ResultadoOptico;
  lightOf(id: string): unknown;
  elementsOf(id: string): unknown[];
  onTrace(fn: (resultado: ResultadoOptico) => void): () => boolean;
  labToLayer(p: number[], camada: number): { x: number; y: number; lift: number };
  layerToLab(p: { x: number; y: number; lift?: number }, camada: number): number[];
  invalidate(): void;
}
export function makeOptics(opcoes: OpcoesOptica): SistemaOptico;
