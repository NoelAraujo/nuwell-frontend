import type { Netlist, NetElement } from './netlist';

export interface CircuitWarning {
  type: 'short' | 'open' | 'floating' | 'unstable';
  key?: string;
  nets?: number[];
}
export interface Probe {
  /** Amostras novas desde a chamada anterior (no máximo `max`): { t: number[], nome: number[] }. */
  take(): Record<string, number[]>;
  clear(): void;
  close(): void;
}
export interface Circuit {
  dc(): Circuit;
  step(dt: number, real?: number): Circuit;
  frequencies(): number[];
  reset(): void;
  readonly t: number;
  readonly converged: boolean;
  readonly warnings: CircuitWarning[];
  voltage(netId: number): number;
  current(key: string): number;
  currents(key: string): number[];
  power(key: string): number;
  stress(key: string): number;
  burnt(): Record<string, true>;
  state(key: string): { digit?: number; q?: boolean; count?: number; out?: boolean; closed?: boolean; mode?: string } | undefined;
  set(key: string, fields: Partial<NetElement>): void;
  probe(map: Record<string, number>, options?: { max?: number }): Probe;
  snapshot(): unknown;
}
export function createCircuit(netlist: Netlist, options?: { from?: Circuit }): Circuit;
