import type { Group, Object3D } from 'three';
import type { ObjetoCena } from '../tipos';

export interface OpcoesCircuito {
  root: Group;
  solids: Map<string, Object3D>;
  invalidate: () => void;
  layers: () => { objects: ObjetoCena[]; visible: boolean }[];
  /** Simulação de uma montagem anterior, para o estado não recomeçar. */
  sim?: unknown;
}
export interface SistemaDeCircuito {
  sim: unknown;
  /** Chamado a cada quadro pintado, depois de root.updateMatrixWorld. Devolve true enquanto o tempo corre. */
  sync(ms?: number): boolean;
  redeliver(id: string): void;
  invalidate(): void;
  stateOf(id: string): unknown;
  paused: boolean;
  factor: number;
  /** Tempo simulado por segundo real fixado à mão; null = automática. */
  manual: number | null;
  reset(): void;
  dispose(): void;
}
export function makeCircuits(opcoes: OpcoesCircuito): SistemaDeCircuito;
