declare module '*engine.bundle.js' {
  export const detectarIntegralVolume: (source: string) => Record<string, unknown> | null;
  export const classifyEquationPlot: (source: string) => {
    candidates: Record<string, unknown>[];
    error?: unknown;
    rejection?: { reason: string };
  };
  export const classifyLatex: (source: string) => import('../lib/block-studio/equacao/graficos/tipos').Detection[];
  export const isSupportedRenderType: (type: string) => boolean;
  export const renderCandidate: (
    container: HTMLElement,
    candidate: Record<string, unknown>,
    settings: Record<string, unknown>,
    signal?: AbortSignal,
  ) => Promise<import('../lib/block-studio/equacao/graficos/tipos').VisualizacaoHandle>;
  export const renderEngineCandidate: typeof renderCandidate;
  export const settingsSchema: (
    candidate: Record<string, unknown>,
  ) => import('../lib/block-studio/equacao/graficos/tipos').ConfigSchema;
  export const executarAcao: (
    detection: { id: string; params: Record<string, unknown> },
    settings: Record<string, unknown>,
  ) => Promise<import('../lib/block-studio/equacao/graficos/tipos').ResultadoFerramenta>;
  export const gaussianElimination: (
    augmented: number[][],
  ) => import('../lib/block-studio/equacao/sistemaLinear/gauss').ResultadoGaussBruto;
  export const multiplyMatrices: (
    left: number[][],
    right: number[][],
  ) => import('../lib/block-studio/equacao/produtoMatricial/modelo').ProdutoBruto;
  export const parseSimplexLatex: (latex: string) => Record<string, unknown> | null;
  export const buildSimplexFeasibleRegionModel: (problem: Record<string, unknown>) => Record<string, unknown> | null;
}
