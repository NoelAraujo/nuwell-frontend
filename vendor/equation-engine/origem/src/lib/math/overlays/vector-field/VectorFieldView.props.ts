import type { RefObject } from 'react'

/** Uma entrada da legenda, do jeito que o motor a descreve. */
export interface VectorFieldLegendEntry {
  kind: string
  label: string
  dashed?: boolean
}

export interface VectorFieldLegend {
  entries: VectorFieldLegendEntry[]
  note: string | null
  colors: string[]
}

/**
 * Tudo que a figura deixa o usuário mexer.
 *
 * Só APARÊNCIA e SIMULAÇÃO. O campo (`P`, `Q`) não está aqui de propósito: ele
 * vem da equação do slide e não se edita no menu — a figura tem de mostrar a
 * equação que está no slide, não outra. Ver `VECTOR_FIELD_SCHEMA`.
 */
export interface VectorFieldConfig {
  /** Cabeçalho do overlay com a equação. Só existe no overlay. */
  showTitle: boolean
  showFieldLines: boolean
  fieldDensity: number
  /**
   * Linhas de corrente estáticas (Jobard–Lefer) no lugar do enxame animado.
   *
   * As duas leituras do MESMO fluxo: as partículas mostram o movimento, as
   * linhas mostram a geometria. Uma substitui a outra — somadas, o rastro de uma
   * suja a outra —, como no campo vetorial de EDO (`useJobardLefer`).
   */
  useStreamlines: boolean
  showGrid: boolean
  palette: string
  particleCount: number
  particleSpeed: number
  trailLength: number
  domain: number
  domainXMin: number | ''
  domainXMax: number | ''
  domainYMin: number | ''
  domainYMax: number | ''
  showLegend: boolean
  powerSaveMode: boolean
}

export interface VectorFieldViewProps {
  /** A equação do campo em LaTeX, montada a partir das componentes em uso. */
  titleLatex: string
  /** Mensagem quando a expressão digitada não compila. */
  renderError: string
  hostRef: RefObject<HTMLDivElement | null>
  backgroundRef: RefObject<HTMLCanvasElement | null>
  particlesRef: RefObject<HTMLCanvasElement | null>
  legend: VectorFieldLegend | null
  fps: number
  particles: number
  respawns: number
  /** Linhas de corrente calculadas — mostradas quando o modo é o estático. */
  streamlines: number
  isPaused: boolean
  config: VectorFieldConfig
  configOpen?: boolean
  onToggleConfig?: () => void
  onConfigChange?: (config: Partial<VectorFieldConfig>) => void
  onTogglePause?: () => void
  onStepFrame?: () => void
  onClear?: () => void
  onResetView?: () => void
  onInsertInSlide?: () => void
  /** Escala da fonte, como nos demais overlays. */
  fontScale?: number
  onFontScaleChange?: (fontScale: number) => void
}

/**
 * Como a figura nasce.
 *
 * Os valores são os do mockup, exceto a paleta: lá o padrão era `viridis`, aqui
 * é `bicolor`, que é a paleta divergente já usada pelo heatmap e pela região
 * factível — a figura nasce combinando com as vizinhas.
 */
export const DEFAULT_VECTOR_FIELD_CONFIG: VectorFieldConfig = {
  showTitle: true,
  showFieldLines: true,
  fieldDensity: 18,
  useStreamlines: false,
  showGrid: true,
  palette: 'bicolor',
  particleCount: 1400,
  particleSpeed: 1.0,
  trailLength: 0.92,
  domain: 4.0,
  domainXMin: '',
  domainXMax: '',
  domainYMin: '',
  domainYMax: '',
  showLegend: true,
  powerSaveMode: true,
}
