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
import type DeducaoComponent from '../block-studio/equacao/deducao/Deducao.svelte';
import type Objeto3dComponent from '../blocos/objeto3d/Objeto3d.svelte';
import type Cena3dComponent from '../blocos/cena3d/Cena3d.svelte';
import type GraficoCurvasPlotlyComponent from '../blocos/figura/extratorCurvas/GraficoCurvasPlotly.svelte';
import type MovimentoComponent from '../blocos/movimento/Movimento.svelte';
import type ArtigoComponent from '../blocos/artigo/Artigo.svelte';
import type GrafosComponent from '../blocos/grafos/Grafos.svelte';
import type FundoDinamicoComponent from '../blocos/dinamico/FundoDinamico.svelte';
import type ComparacaoComponent from '../blocos/comparacao/Comparacao.svelte';
import type DispositivoComponent from '../blocos/dispositivo/Dispositivo.svelte';
import type TimelineComponent from '../blocos/timeline/Timeline.svelte';
import type FormasComponent from '../blocos/formas/Formas.svelte';
import type VazadoComponent from '../blocos/vazado/Vazado.svelte';
import type VideoBlocoComponent from '../blocos/video/VideoBloco.svelte';
import type RelogioBlocoComponent from '../blocos/relogio/RelogioBloco.svelte';
import type AtividadeBlocoComponent from '../blocos/atividade/AtividadeBloco.svelte';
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
export const DeducaoLoader = new SobDemanda<typeof DeducaoComponent>(
  () => import('../block-studio/equacao/deducao/Deducao.svelte'),
);
// Blocos especializados/pesados (Three.js, Plotly, shaders, vídeo, grafos, etc.):
// decks de texto, listas, figuras e equações não baixam nem avaliam esses módulos.
export const Objeto3dLoader = new SobDemanda<typeof Objeto3dComponent>(
  () => import('../blocos/objeto3d/Objeto3d.svelte'),
);
export const Cena3dLoader = new SobDemanda<typeof Cena3dComponent>(() => import('../blocos/cena3d/Cena3d.svelte'));
export const GraficoCurvasPlotlyLoader = new SobDemanda<typeof GraficoCurvasPlotlyComponent>(
  () => import('../blocos/figura/extratorCurvas/GraficoCurvasPlotly.svelte'),
);
export const MovimentoLoader = new SobDemanda<typeof MovimentoComponent>(
  () => import('../blocos/movimento/Movimento.svelte'),
);
export const ArtigoLoader = new SobDemanda<typeof ArtigoComponent>(() => import('../blocos/artigo/Artigo.svelte'));
export const GrafosLoader = new SobDemanda<typeof GrafosComponent>(() => import('../blocos/grafos/Grafos.svelte'));
export const FundoDinamicoLoader = new SobDemanda<typeof FundoDinamicoComponent>(
  () => import('../blocos/dinamico/FundoDinamico.svelte'),
);
export const ComparacaoLoader = new SobDemanda<typeof ComparacaoComponent>(
  () => import('../blocos/comparacao/Comparacao.svelte'),
);
export const DispositivoLoader = new SobDemanda<typeof DispositivoComponent>(
  () => import('../blocos/dispositivo/Dispositivo.svelte'),
);
export const TimelineLoader = new SobDemanda<typeof TimelineComponent>(
  () => import('../blocos/timeline/Timeline.svelte'),
);
export const FormasLoader = new SobDemanda<typeof FormasComponent>(() => import('../blocos/formas/Formas.svelte'));
export const VazadoLoader = new SobDemanda<typeof VazadoComponent>(() => import('../blocos/vazado/Vazado.svelte'));
export const VideoBlocoLoader = new SobDemanda<typeof VideoBlocoComponent>(
  () => import('../blocos/video/VideoBloco.svelte'),
);
export const RelogioBlocoLoader = new SobDemanda<typeof RelogioBlocoComponent>(
  () => import('../blocos/relogio/RelogioBloco.svelte'),
);
export const AtividadeBlocoLoader = new SobDemanda<typeof AtividadeBlocoComponent>(
  () => import('../blocos/atividade/AtividadeBloco.svelte'),
);

const carregamentosPendentes = new Set<Promise<unknown>>();

/** Dispara o carregamento sob demanda; falha vira aviso, nunca quebra o slide. */
export function pedirComponente(loader: { pedir(): Promise<unknown> }, nome: string) {
  const promessa = loader.pedir().catch((erro) => console.warn(`[nuwell:lazy] Falha ao carregar ${nome}:`, erro));
  carregamentosPendentes.add(promessa);
  void promessa.then(() => {
    carregamentosPendentes.delete(promessa);
  });
}

/** Aguarda todos os componentes de slide já solicitados sob demanda. */
export async function aguardarComponentesSlidePendentes(): Promise<void> {
  while (carregamentosPendentes.size > 0) {
    await Promise.allSettled([...carregamentosPendentes]);
  }
}
