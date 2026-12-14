/** Configuração persistida do gráfico em `BlockData['equacao'].grafico`. Chaves extras do NDJSON são preservadas. */
export interface EquacaoGrafico {
  ativo?: boolean;
  familia?: string;
  titulo?: string;
  paleta?: string;
  eixos?: boolean;
  legenda?: boolean;
  xMin?: number;
  xMax?: number;
  ajuste?: 'contain' | 'fill';
  zoom?: number;
  /** Opções específicas do renderer detectado (escala, hover, estilos de série…). */
  opcoes?: Record<string, unknown>;
  [chave: string]: unknown;
}

export interface ConfigField {
  key: string;
  type: 'checkbox' | 'text' | 'number' | 'palette' | 'range' | 'choice';
  label: string;
  min?: number;
  max?: number;
  step?: number;
  hint?: string;
  unit?: string;
  semantics?: 'window' | 'domain';
  modes?: string[];
  choices?: { value: string; label: string }[];
}
export interface ConfigSchema {
  title: string;
  fields: ConfigField[];
  defaults?: Record<string, unknown>;
}
export interface ResultadoFerramenta {
  titulo: string;
  passos: { latex?: string; texto?: string }[];
  resultado: unknown;
}
export interface GraficoCapacidades {
  plotly: boolean;
  cartesian: boolean;
  scene: boolean;
  curves: boolean;
  compare: boolean;
  legend: boolean;
}
export interface GraficoSerie {
  key: string;
  name: string;
  color: string;
  width: number;
  dash: string;
  visible: boolean;
  markers: boolean;
}
export interface VisualizacaoHandle {
  dispose: () => void;
  resize: () => void;
  updateLayout: (layout: Record<string, unknown>) => Promise<void>;
  exportSvg: (options?: Record<string, unknown>) => Promise<string>;
  exportPng: (options?: Record<string, unknown>) => Promise<string>;
  pause?: (value: boolean) => void;
  clear?: () => void;
  series?: GraficoSerie[];
  capabilities?: GraficoCapacidades;
  resetView?: () => Promise<void>;
  getCamera?: () => Record<string, unknown> | null;
  schema?: ConfigSchema;
  defaults?: Record<string, unknown>;
}
export interface Detection {
  type: { id: string; family?: string; buttonLabel: (params: Record<string, unknown>) => string };
  params: Record<string, unknown>;
  confidence: number;
}
