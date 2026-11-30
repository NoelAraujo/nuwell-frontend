/**
 * classifyEquation.ts — FACHADA de classificação de equações (F1.2).
 *
 * O produto tinha DUAS entradas públicas de classificação, e cada consumidor
 * escolhia a sua:
 *
 *   - `classifyLatex` (`math-engine/types/default-registry.js`) — as DETECÇÕES,
 *     que decidem qual overlay a equação abre (gauss, determinante, limite,
 *     somatório, EDO, plot…). É a fonte da verdade.
 *   - `analyzeMathInput` (`math-engine/analysis.js`) — os CANDIDATOS de plot de
 *     uma figura 2D/3D.
 *
 * Não são dois sistemas: a segunda é uma ESTRATÉGIA da primeira (os tipos de
 * plot do registry chamam `analyzeMathInput`). A fachada existe para que essa
 * relação fique explícita e para que ninguém precise saber disso:
 *
 *   - "que overlay esta equação abre?"          → `classifyEquation`
 *   - "estou no overlay de plot, quais curvas?" → `classifyEquationPlot`
 *
 * `EquationTypeRegistry` continua sendo a fonte da verdade: a fachada não
 * classifica nada por conta própria, só encaminha e dá nome ao contrato.
 */
import { analyzeMathInput, classifyLatex } from './math-engine/index'

/** Uma detecção do registry (o mesmo formato que `classifyLatex` devolve). */
export type EquationDetection = Record<string, unknown>

/** Candidato de plot (curva/superfície) pronto para o overlay. */
export type EquationPlotCandidate = Record<string, unknown>

export interface EquationPlotAnalysis {
  plotable: boolean
  candidates: EquationPlotCandidate[]
  primaryCandidate: EquationPlotCandidate | null
  rejection?: unknown
  error?: unknown
}

/** Todas as detecções para um LaTeX — o registry é quem decide. */
export function classifyEquation(latex: string): EquationDetection[] {
  return classifyLatex(String(latex ?? '')) as EquationDetection[]
}

/**
 * Análise de plotabilidade (candidatos de figura) para um LaTeX.
 *
 * Usada pelo overlay de plot e pelos tipos de plot do registry; quem só quer
 * saber quais overlays a equação abre deve chamar `classifyEquation`.
 */
export function classifyEquationPlot(latex: string): EquationPlotAnalysis {
  return analyzeMathInput(String(latex ?? '')) as EquationPlotAnalysis
}
