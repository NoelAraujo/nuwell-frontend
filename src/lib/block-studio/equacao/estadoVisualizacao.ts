import type { BlockData } from '../../types';

type DadosEquacao = BlockData['equacao'] | null | undefined;

export function graficoEquacaoAtivo(dados: DadosEquacao): boolean {
  return dados?.grafico?.ativo === true;
}

export function heatmapEquacaoAtivo(dados: DadosEquacao): boolean {
  return dados?.heatmap?.ativo === true;
}
