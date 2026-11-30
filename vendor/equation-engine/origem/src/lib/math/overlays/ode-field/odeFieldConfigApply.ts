import type { OdeFieldEngine } from '../../ode-field/ode-field-engine'
import type { OdeFieldConfig } from './OdeFieldView.props'

/**
 * `APPLY` do overlay do campo de EDO — a tabela "opção → efeito no motor".
 *
 * Vive num módulo PRÓPRIO (e não dentro do `OdeFieldContainer.tsx`) por dois
 * motivos, os dois medidos:
 *
 * 1. `react-refresh/only-export-components`: um arquivo de componente não pode
 *    exportar não-componentes sem quebrar o Fast Refresh.
 * 2. O **contrato** entre o schema do menu e este motor precisa ser testável
 *    sem renderizar a figura — e foi exatamente aí que nasceu o bug: uma chave
 *    nova no schema (`windowX*`) chegava ao `config` sem handler e o
 *    `APPLY[key](…)` estourava em runtime, derrubando a página inteira.
 */

/**
 * Como cada opção chega no motor.
 *
 * Não é um `Object.assign`: metade delas exige um efeito colateral (repovoar o
 * enxame, invalidar o heatmap, refazer as linhas de corrente), e uma tabela
 * torna visível qual exige o quê — em vez de espalhar isso por um `if` por
 * opção dentro de um efeito.
 */
type Engine = OdeFieldEngine

const APPLY: Record<keyof OdeFieldConfig, (engine: Engine, value: never) => void> = {
  viewMode: (e, v) => {
    e.viewMode = v
    e.updateCanvasPaletteAttribute()
    e.handleResize()
    e.heatmapNeedsUpdate = true
  },
  particleCount: (e, v) => {
    e.particleCount = v
    e.resetParticles()
  },
  particleSpeed: (e, v) => {
    e.particleSpeed = v
  },
  trailLength: (e, v) => {
    e.trailLength = v
  },
  heatmapOpacity: (e, v) => {
    e.heatmapOpacity = v
    e.heatmapNeedsUpdate = true
  },
  palette: (e, v) => {
    e.heatmapPalette = v
    e.heatmapNeedsUpdate = true
  },
  flowColor: (e, v) => {
    e.flowColor = v
    e.applyFlowColorAttribute()
  },
  showFlow: (e, v) => {
    e.showFlow = v
  },
  useJobardLefer: (e, v) => {
    e.useJobardLefer = v
  },
  showVectors: (e, v) => {
    e.showVectors = v
  },
  showGrid: (e, v) => {
    e.showGrid = v
  },
  showTimeFlow: (e, v) => {
    e.showTimeFlow = v
  },
  showTimeField: (e, v) => {
    e.showTimeField = v
  },
  loopPens: (e, v) => {
    e.loopPens = v
  },
  powerSaveMode: (e, v) => {
    e.powerSaveMode = v
    e.targetFps = v ? 30 : 60
  },
  showLegend: () => {
    // Só a moldura desenha a legenda; o motor não precisa saber.
  },
  equationPlacement: () => {
    // Arranjo da figura DENTRO do slide. O overlay flutuante não mostra a
    // equação, então aqui não há nada a fazer — o valor só viaja junto no
    // "Inserir no slide".
  },
  // A janela é aplicada EM BLOCO por `engine.setWindowBounds(config)` (o efeito
  // depende do MODO do painel — `phase`/`time`/`split` — e de qual dos 4 limites
  // está vazio), então aqui os 4 não têm trabalho próprio. Eles existem nesta
  // tabela porque ela é total sobre `keyof OdeFieldConfig`: a chave precisa de
  // entrada, senão voltaria o `APPLY[key] is not a function` da `15b3296`.
  windowXMin: () => {},
  windowXMax: () => {},
  windowYMin: () => {},
  windowYMax: () => {},
  phaseXMin: () => {},
  phaseXMax: () => {},
  phaseYMin: () => {},
  phaseYMax: () => {},
}

/**
 * Chaves que este motor de overlay realmente aplica.
 *
 * O modal entrega o estado **inteiro** do schema (`coerceSchemaState`), então
 * uma chave nova no schema chega ao `config` sem handler. Como `APPLY` é um
 * `Record<keyof OdeFieldConfig, …>` (total **por tipo**), o `tsc` não vê a
 * diferença e o erro só aparece em runtime:
 *
 *   `TypeError: APPLY[key] is not a function` — a figura inteira cai.
 *
 * Exportado para o teste de contrato comparar com as chaves do schema e exigir
 * que toda chave ausente esteja declarada (dívida visível, não silêncio).
 */
export const ODE_FIELD_APPLIED_KEYS: ReadonlySet<string> = new Set(Object.keys(APPLY))

/**
 * Aplica a configuração no motor. Exportada para o teste de contrato poder
 * exercitar o caminho que estourava (`APPLY[key] is not a function`) sem
 * renderizar a figura inteira.
 */
export function applyOdeFieldConfig(engine: Engine, config: OdeFieldConfig) {
  for (const key of Object.keys(config)) {
    // Chave do schema sem efeito NESTE motor não pode derrubar a figura; ela é
    // ignorada e o teste de contrato é quem cobra a decisão (aplicar ou
    // declarar como intencionalmente inerte).
    if (!Object.prototype.hasOwnProperty.call(APPLY, key)) continue
    APPLY[key as keyof OdeFieldConfig](engine, config[key as keyof OdeFieldConfig] as never)
  }
  engine.setWindowBounds(config)
}
