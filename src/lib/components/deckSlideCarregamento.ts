// Carregamento sob demanda dos componentes pesados do slide (código, TikZ,
// Mermaid, morphing e visualizações de equação), com o mesmo regime preguiçoso:
// nada disto entra no bundle inicial.

import type CodeBlockComponent from './CodeBlock.svelte';
import type RunCodeOverlayComponent from '../blocos/codigo/RunCodeOverlay.svelte';
import type TikzFigureComponent from './TikzFigure.svelte';
import type MermaidFigureComponent from './MermaidFigure.svelte';
import type MorphEquationComponent from '../slides/equationMorph/MorphEquation.svelte';
import type EquacaoGraficoComponent from '../block-studio/equacao/EquacaoGrafico.svelte';
import type EquacaoMapaCalorComponent from '../block-studio/equacao/EquacaoMapaCalor.svelte';
import type EquacaoAnotadaComponent from '../block-studio/equacao/EquacaoAnotada.svelte';
import { SobDemanda } from '../windows/sobDemanda.svelte';

export const CodeBlockLoader = new SobDemanda<typeof CodeBlockComponent>(() => import('./CodeBlock.svelte'));
export const RunCodeOverlayLoader = new SobDemanda<typeof RunCodeOverlayComponent>(
  () => import('../blocos/codigo/RunCodeOverlay.svelte'),
);
export const TikzFigureLoader = new SobDemanda<typeof TikzFigureComponent>(() => import('./TikzFigure.svelte'));
// Mermaid (e o import dinâmico da biblioteca) só entra quando um slide tem fonte Mermaid.
const MermaidFigureLoader = new SobDemanda<typeof MermaidFigureComponent>(() => import('./MermaidFigure.svelte'));
export { MermaidFigureLoader };
// O morphing de equação puxa o KaTeX (~90 KB gz com fontes): só baixa quando uma
// apresentação com essa opção ligada encontra equação, não no bundle inicial.
export const MorphEquationLoader = new SobDemanda<typeof MorphEquationComponent>(
  () => import('../slides/equationMorph/MorphEquation.svelte'),
);
// Gráficos, heatmaps e anotações vivem no estúdio: decks sem nenhum dos três
// não pagam o custo dos componentes nem do CSS que eles trazem.
export const EquacaoGraficoLoader = new SobDemanda<typeof EquacaoGraficoComponent>(
  () => import('../block-studio/equacao/EquacaoGrafico.svelte'),
);
export const EquacaoMapaCalorLoader = new SobDemanda<typeof EquacaoMapaCalorComponent>(
  () => import('../block-studio/equacao/EquacaoMapaCalor.svelte'),
);
export const EquacaoAnotadaLoader = new SobDemanda<typeof EquacaoAnotadaComponent>(
  () => import('../block-studio/equacao/EquacaoAnotada.svelte'),
);

/** Dispara o carregamento sob demanda; falha vira aviso, nunca quebra o slide. */
export function pedirComponente(loader: { pedir(): Promise<unknown> }, nome: string) {
  void loader.pedir().catch((erro) => console.warn(`[nuwell:lazy] Falha ao carregar ${nome}:`, erro));
}
