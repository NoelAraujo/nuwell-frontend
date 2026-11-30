import { analisarExpressao, type PlotCandidate } from './graficos/index';
import { detectarCandidatoHeatmap } from './heatmap/render';
import { ehCandidatoHeatmap } from './heatmap/tipos';

/** Uma figura que a fórmula pode virar (gráfico ou mapa de calor). */
export interface FiguraDoTexto {
  id: string;
  rotulo: string;
  plotCandidate: Record<string, unknown>;
}

/** O que se pode fazer com uma fórmula achada no meio do texto. */
export interface DeteccaoDoTexto {
  figuras: FiguraDoTexto[];
  /** Ferramentas com passo a passo (sistema linear, produto de matrizes…): abrem a janela de resolução. */
  ferramentas: PlotCandidate[];
}

const SEM_DETECCAO: DeteccaoDoTexto = { figuras: [], ferramentas: [] };
const ROTULO_MAPA_DE_CALOR = 'Mapa de calor';
const cache = new Map<string, Promise<DeteccaoDoTexto>>();

async function detectar(latex: string): Promise<DeteccaoDoTexto> {
  const analise = await analisarExpressao(latex);
  if (analise.errors.length) return SEM_DETECCAO;

  const figuras: FiguraDoTexto[] = analise.candidates
    .filter((candidato) => candidato.kind === 'plot' && !ehCandidatoHeatmap(candidato))
    .map((candidato) => ({ id: candidato.id, rotulo: candidato.label, plotCandidate: candidato.plotCandidate }));
  const mapaDeCalor = await detectarCandidatoHeatmap(latex, analise).catch(() => undefined);
  if (mapaDeCalor)
    figuras.push({ id: 'matrix_heatmap', rotulo: ROTULO_MAPA_DE_CALOR, plotCandidate: mapaDeCalor.plotCandidate });

  const ferramentas = analise.candidates.filter(
    (candidato) => candidato.kind === 'tool' && !ehCandidatoHeatmap(candidato),
  );
  return { figuras, ferramentas };
}

/**
 * Descobre o que uma fórmula do texto pode mostrar. O resultado é guardado por fórmula (passar o ponteiro e depois clicar
 * analisa uma vez só) e a falha do motor vira "nada a mostrar", sem deixar a promessa rejeitada no cache.
 */
export function detectarNoTexto(latex: string): Promise<DeteccaoDoTexto> {
  let pedido = cache.get(latex);
  if (!pedido) {
    pedido = detectar(latex).catch(() => SEM_DETECCAO);
    cache.set(latex, pedido);
  }
  return pedido;
}

export const temAlgoParaMostrar = (deteccao: DeteccaoDoTexto) =>
  deteccao.figuras.length + deteccao.ferramentas.length > 0;
