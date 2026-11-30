import type { BlockAppearance, BlockData } from '../types';

/** Mesma resolução de formato para edição, prévias, anotações e slide. */
export function equationFormatting(data?: Partial<BlockData['equacao']> | null, appearance?: BlockAppearance) {
  const size = Number(data?.tamanho ?? 32);
  const tamanho = Number.isFinite(size) && size > 0 ? size : 32;
  const alinhamento = data?.alinhamento ?? appearance?.alinhamento ?? 'center';
  const alinhamentoVertical = data?.alinhamentoVertical ?? 'center';
  return {
    cor: data?.cor ?? appearance?.corTexto,
    tamanho,
    escala: tamanho / 32,
    alinhamento,
    alinhamentoVertical,
    posicaoVertical:
      alinhamentoVertical === 'top' ? 'flex-start' : alinhamentoVertical === 'bottom' ? 'flex-end' : 'center',
    posicao: alinhamento === 'left' ? 'flex-start' : alinhamento === 'right' ? 'flex-end' : 'center',
  };
}
