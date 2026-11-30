import { equationLatex } from '../../../math/equationLatex';
import type { BlockData } from '../../../types';
import {
  analisarExpressao,
  configuracoesCandidato,
  renderizarCandidato,
  type AnaliseExpressao,
} from '../graficos/index';
import type { VisualizacaoHandle } from '../graficos/tipos';
import type { CandidatoHeatmap, EquacaoHeatmap } from './tipos';

function candidatoHeatmapDoProduto(latex: string): CandidatoHeatmap {
  // A matriz do produto representa os operandos; este renderer não calcula o resultado.
  return { plotCandidate: { type: 'matrix_heatmap', latex } };
}

export async function detectarCandidatoHeatmap(
  latex: string,
  analysis?: AnaliseExpressao,
): Promise<CandidatoHeatmap | undefined> {
  const result = analysis ?? (await analisarExpressao(latex));
  if (result.errors.length) throw new Error(result.errors[0]!.message);

  const matrix = result.candidates.find((item) => item.id === 'matrix_heatmap');
  if (matrix) return { plotCandidate: matrix.plotCandidate };
  return result.candidates.some((item) => item.id === 'matrix_product') ? candidatoHeatmapDoProduto(latex) : undefined;
}

export async function renderizarHeatmap(
  container: HTMLElement,
  data: BlockData['equacao'],
  signal: AbortSignal,
): Promise<VisualizacaoHandle> {
  const latex = equationLatex(data);
  if (!latex.trim()) throw new Error('Digite uma expressão LaTeX para gerar o mapa de calor.');

  const candidate = await detectarCandidatoHeatmap(latex);
  if (signal.aborted) throw new DOMException('Renderização cancelada.', 'AbortError');
  if (!candidate) throw new Error('Esta expressão não contém uma matriz compatível com o mapa de calor.');

  const schema = await configuracoesCandidato(candidate);
  if (signal.aborted) throw new DOMException('Renderização cancelada.', 'AbortError');
  const config: EquacaoHeatmap = data.heatmap ?? {};
  const settings = {
    ...schema.defaults,
    ...(config.palette !== undefined ? { palette: config.palette } : {}),
    ...(config.showZero !== undefined ? { showZero: config.showZero } : {}),
    ...(config.hideLabels !== undefined ? { hideLabels: config.hideLabels } : {}),
    title: config.titulo ?? '',
  };

  return renderizarCandidato(container, {
    candidate: candidate.plotCandidate,
    settings,
    signal,
  });
}
