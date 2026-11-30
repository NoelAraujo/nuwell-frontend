/** Fronteira tipada do núcleo TikZ carregado sob demanda. */
export interface PontoNucleo {
  x: number;
  y: number;
}
export interface ComandoNucleo {
  kind: 'M' | 'L' | 'C' | 'A' | 'Z';
  to: PontoNucleo;
  c1?: PontoNucleo;
  c2?: PontoNucleo;
  rx?: number;
  ry?: number;
  xAxisRotation?: number;
  largeArc?: boolean;
  sweep?: boolean;
}
export interface EstiloNucleo {
  fill?: string | null;
  stroke?: string | null;
  textColor?: string;
  opacity?: number;
  fillOpacity?: number;
  strokeOpacity?: number;
  textOpacity?: number;
  fontSize?: number;
  lineWidth?: number;
  dashArray?: number[];
  markerStart?: { tips?: unknown[] };
  markerEnd?: { tips?: unknown[] };
  shadeEnabled?: boolean;
  shading?: string;
  ballColor?: string;
}
export interface ElementoNucleo {
  kind: 'Path' | 'Text' | 'Circle' | 'Ellipse' | string;
  style: EstiloNucleo;
  sourceRef?: { sourceId?: string; sourceSpan?: { from: number; to: number } };
  commands?: ComandoNucleo[];
  shapeHint?: string;
  center?: PontoNucleo;
  radius?: number;
  rx?: number;
  ry?: number;
  rotation?: number;
  position?: PontoNucleo;
  text?: string;
}
export interface DiagnosticoNucleo {
  code?: string;
  message?: string;
}
export interface ParseTikzResult {
  figure: unknown;
  source: unknown;
}
export interface AvaliacaoTikz {
  scene: { elements: ElementoNucleo[] };
  diagnostics: Array<string | DiagnosticoNucleo>;
}
export interface NucleoTikz {
  parseTikz(source: string): ParseTikzResult;
  evaluateTikzFigure(figure: unknown, source: unknown, options: { textEngine: null }): AvaliacaoTikz;
  setNuwellAxisProbe(probe: { x: [number, number]; y: [number, number]; z: [number, number] } | null): void;
}
export async function carregarNucleoTikz(): Promise<NucleoTikz> {
  return (await import('../../../../mockups/figuras-tikz/vendor/tikz-core.js')) as unknown as NucleoTikz;
}
