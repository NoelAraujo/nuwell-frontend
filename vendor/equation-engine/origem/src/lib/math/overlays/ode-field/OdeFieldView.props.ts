import type { RefObject } from 'react'

/** Uma entrada da legenda, do jeito que o motor a descreve. */
export interface OdeFieldLegendEntry {
  kind: string
  label: string
  dashed?: boolean
}

export interface OdeFieldLegend {
  entries: OdeFieldLegendEntry[]
  note: string | null
  colors: string[]
}

export type OdeViewMode = 'phase' | 'time' | 'split'

/**
 * Onde a equação original fica em relação à figura inline.
 * Só existe no slide — no overlay flutuante não há equação para posicionar.
 */
export type OdeEquationPlacement = 'left' | 'above' | 'hidden'

/**
 * Tudo que a figura deixa o usuário mexer. Espelha as opções do mockup, com os
 * modos separando o que vale só no retrato de fase do que vale só no tempo.
 */
export interface OdeFieldConfig {
  viewMode: OdeViewMode
  /**
   * O campo animado por trás das curvas. Desligado, sobram a grade, os eixos e
   * as soluções desenhadas. Só no retrato de fase.
   */
  showFlow: boolean
  particleCount: number
  particleSpeed: number
  trailLength: number
  heatmapOpacity: number
  palette: string
  flowColor: 'accent' | 'white' | 'gray' | 'black'
  useJobardLefer: boolean
  showVectors: boolean
  showGrid: boolean
  /** Só na resposta no tempo */
  showTimeFlow: boolean
  showTimeField: boolean
  /** Nos dois */
  loopPens: boolean
  powerSaveMode: boolean
  showLegend: boolean
  /** Só na figura inserida no slide. */
  equationPlacement: OdeEquationPlacement
  windowXMin?: string
  windowXMax?: string
  windowYMin?: string
  windowYMax?: string
  phaseXMin?: string
  phaseXMax?: string
  phaseYMin?: string
  phaseYMax?: string
}

export interface OdeFieldViewProps {
  /** Título vindo da equação do slide. */
  title: string
  /** Mensagem quando a equação não cabe no plano. */
  renderError: string
  hostRef: RefObject<HTMLDivElement | null>
  heatmapRef: RefObject<HTMLCanvasElement | null>
  particlesRef: RefObject<HTMLCanvasElement | null>
  overlayRef: RefObject<HTMLCanvasElement | null>
  legend: OdeFieldLegend | null
  fps: number
  isPaused: boolean
  config: OdeFieldConfig
  /**
   * Modos que o sistema instalado aceita. Uma EDO de 1ª ordem em t só existe
   * no retrato de fase, e aí o seletor de modo some do menu.
   */
  availableViewModes?: OdeViewMode[]
  /**
   * Como a equação chama suas variáveis. Os rótulos dos modos são escritos com
   * elas — `dy/dx` não tem eixo do tempo para nomear.
   */
  odeVars?: { indep: string; dep: string }
  configOpen?: boolean
  onToggleConfig?: () => void
  onConfigChange?: (config: Partial<OdeFieldConfig>) => void
  onTogglePause?: () => void
  onStepFrame?: () => void
  onClearSolutions?: () => void
  onResetView?: () => void
  onInsertInSlide?: () => void
  /** Escala da fonte da legenda, como nos demais overlays. */
  fontScale?: number
  onFontScaleChange?: (fontScale: number) => void
}

/** Como a figura nasce. Os mesmos valores do mockup. */
export const DEFAULT_ODE_CONFIG: OdeFieldConfig = {
  viewMode: 'phase',
  showFlow: true,
  particleCount: 1000,
  particleSpeed: 1.0,
  trailLength: 0.92,
  heatmapOpacity: 0.75,
  palette: 'bicolor',
  flowColor: 'accent',
  useJobardLefer: false,
  showVectors: true,
  showGrid: true,
  showTimeFlow: true,
  showTimeField: true,
  loopPens: false,
  powerSaveMode: true,
  showLegend: true,
  equationPlacement: 'hidden',
}
