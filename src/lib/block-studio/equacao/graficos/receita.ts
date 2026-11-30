import type { BlockData } from '../../../types';
import type { ConfigSchema, EquacaoGrafico } from './tipos';

/** Monta o `settings` do renderer a partir do rascunho e dos padrões do schema detectado. */
export function opcoesDaEquacao(data: BlockData['equacao'], schema: ConfigSchema): Record<string, unknown> {
  const config = data.grafico ?? {};
  return {
    ...schema.defaults,
    title: config.titulo ?? '',
    palette: config.paleta ?? 'bicolor',
    showAxisLabels: config.eixos !== false,
    showLegend: config.legenda !== false,
    ...(config.xMin !== undefined ? { domainXMin: config.xMin, windowXMin: config.xMin } : {}),
    ...(config.xMax !== undefined ? { domainXMax: config.xMax, windowXMax: config.xMax } : {}),
    ...(config.opcoes ?? {}),
  };
}

/** Assinatura do que muda o desenho: título, enquadramento e metadados de exportação ficam de fora. */
export function assinaturaConfigGrafico(config: EquacaoGrafico = {}): string {
  const visual = Object.fromEntries(
    Object.entries(config).filter(([key]) => !['titulo', 'ajuste', 'zoom', 'opcoes'].includes(key)),
  );
  const opcoes = Object.fromEntries(
    Object.entries(config.opcoes ?? {}).filter(
      ([key]) => !['exportScale', 'exportBackground', 'description'].includes(key),
    ),
  );
  return JSON.stringify({ ...visual, opcoes });
}

/** Título que o renderer desenha: vazio quando o usuário desligou `showTitle`. */
export function tituloDoGrafico(config: EquacaoGrafico = {}): string {
  return config.opcoes?.showTitle === false ? '' : String(config.titulo ?? '');
}

export function assinaturaDaEquacao(data: BlockData['equacao']): string {
  return JSON.stringify({
    latex: data.latex,
    numerador: data.numerador,
    denominador: data.denominador,
    resultado: data.resultado,
    config: assinaturaConfigGrafico(data.grafico),
  });
}
