// Tipos persistentes para curvas extraídas de imagens raster (ONNX / pipeline clássico → Plotly).

export interface CurvaExtraida {
  name: string;
  x: number[];
  y: number[];
  color?: string;
  dash?: 'solid' | 'dash' | 'dot' | 'dashdot';
}

export interface DadosCurvasExtraidas {
  traces: CurvaExtraida[];
  title?: string;
  xLabel?: string;
  yLabel?: string;
  xRange?: [number, number];
  yRange?: [number, number];
  palette?: string;
}
