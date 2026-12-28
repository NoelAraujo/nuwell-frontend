export interface NetElement {
  id?: string;
  type: string;
  key: string;
  nodes: number[];
  [field: string]: unknown;
}
export interface Netlist {
  elements: NetElement[];
  nets: Record<string, number>;
  count: number;
}
export interface Piece {
  id: string;
  terminals: Record<string, number[]>;
  elements?: { id: string; type: string; nodes: string[]; [field: string]: unknown }[];
  links?: string[][];
}
export function connect(pieces: Piece[], options?: { tolerance?: number }): Netlist;
