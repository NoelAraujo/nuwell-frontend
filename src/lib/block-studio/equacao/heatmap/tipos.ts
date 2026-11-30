import type { PlotCandidate } from '../graficos/index';

export interface CandidatoHeatmap {
  plotCandidate: Record<string, unknown>;
}

export interface EquacaoHeatmap {
  ativo?: boolean;
  palette?: string;
  showZero?: boolean;
  hideLabels?: boolean;
  titulo?: string;
  ajuste?: 'contain' | 'fill';
}

export function ehCandidatoHeatmap(candidate: PlotCandidate): boolean {
  return candidate.id === 'matrix_heatmap' || candidate.plotCandidate.type === 'matrix_heatmap';
}

export function migrarConfiguracaoHeatmapLegada(dados: Record<string, unknown>): Record<string, unknown> {
  const grafico = dados.grafico;
  if (!grafico || typeof grafico !== 'object' || Array.isArray(grafico)) return dados;
  const configGrafico = grafico as Record<string, unknown>;
  if (configGrafico.familia !== 'matrix_heatmap') return dados;

  const opcoes =
    configGrafico.opcoes && typeof configGrafico.opcoes === 'object' && !Array.isArray(configGrafico.opcoes)
      ? (configGrafico.opcoes as Record<string, unknown>)
      : {};
  const mapaExistente =
    dados.heatmap && typeof dados.heatmap === 'object' && !Array.isArray(dados.heatmap)
      ? (dados.heatmap as Record<string, unknown>)
      : {};
  const heatmap = {
    ...mapaExistente,
    ativo: mapaExistente.ativo ?? configGrafico.ativo === true,
    ...(mapaExistente.palette === undefined && (opcoes.palette ?? configGrafico.paleta) !== undefined
      ? { palette: opcoes.palette ?? configGrafico.paleta }
      : {}),
    ...(mapaExistente.showZero === undefined && opcoes.showZero !== undefined ? { showZero: opcoes.showZero } : {}),
    ...(mapaExistente.hideLabels === undefined && opcoes.hideLabels !== undefined
      ? { hideLabels: opcoes.hideLabels }
      : {}),
    ...(mapaExistente.titulo === undefined && configGrafico.titulo !== undefined
      ? { titulo: configGrafico.titulo }
      : {}),
    ...(mapaExistente.ajuste === undefined && configGrafico.ajuste !== undefined
      ? { ajuste: configGrafico.ajuste }
      : {}),
  };
  const { grafico: _graficoLegado, ...resto } = dados;
  return { ...resto, heatmap };
}
