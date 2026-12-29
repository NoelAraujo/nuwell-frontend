import { sessaoEstudio } from '../sessao.svelte';
import type { PlotCandidate, ConfigSchema } from './graficos/index';
import type { GraficoCapacidades, GraficoSerie, VisualizacaoHandle } from './graficos/tipos';
import { graficoEquacaoAtivo, heatmapEquacaoAtivo } from './estadoVisualizacao';

/** Ferramentas do estúdio de equação (catálogo) e modos da prévia. */
export type FerramentaEquacao = 'latex' | 'annotate' | 'plot' | 'equationHeatmap' | 'steps' | 'deducao';

const CAPACIDADES_VAZIAS: GraficoCapacidades = {
  plotly: false,
  cartesian: false,
  scene: false,
  curves: false,
  compare: false,
  legend: false,
};

/** Estado dividido entre a prévia do gráfico e o painel de configuração. */
class UiEquacao {
  candidatos = $state<PlotCandidate[]>([]);
  schema = $state<ConfigSchema | null>(null);
  defaults = $state<Record<string, unknown>>({});
  /** Id do candidato renderizado por último. */
  ativo = $state('');
  pausado = $state(false);
  /** O gráfico montado aceita pausa/limpeza (campo de direções, animações). */
  interativo = $state(false);
  /** O handle atual respondeu e a figura está na tela. */
  pronto = $state(false);
  erro = $state('');
  carregando = $state(false);
  capabilities = $state<GraficoCapacidades>({ ...CAPACIDADES_VAZIAS });
  series = $state<GraficoSerie[]>([]);

  /** Uma geração começou: a tela mostra progresso e o resultado anterior sai. */
  iniciar() {
    this.carregando = true;
    this.erro = '';
    this.pronto = false;
    this.candidatos = [];
    this.ativo = '';
    this.interativo = false;
    this.pausado = false;
  }

  /** O handle montado publica schema, séries e capacidades para o painel. */
  concluir(handle: VisualizacaoHandle) {
    this.carregando = false;
    this.erro = '';
    this.pronto = true;
    this.series = handle.series ?? [];
    this.capabilities = handle.capabilities ?? { ...CAPACIDADES_VAZIAS };
    this.interativo = Boolean(handle.pause);
    if (handle.schema) this.schema = handle.schema;
    if (handle.defaults) this.defaults = handle.defaults;
  }

  falhar(mensagem: string) {
    this.carregando = false;
    this.erro = mensagem;
    this.pronto = false;
  }

  /** Devolve tudo ao estado inicial — chamado quando a prévia desmonta. */
  reiniciar() {
    this.candidatos = [];
    this.schema = null;
    this.defaults = {};
    this.ativo = '';
    this.pausado = false;
    this.interativo = false;
    this.pronto = false;
    this.erro = '';
    this.carregando = false;
    this.capabilities = { ...CAPACIDADES_VAZIAS };
    this.series = [];
  }
}

export const uiEquacao = new UiEquacao();

/** O bloco de equação do rascunho exibe o gráfico no slide. */
export function graficoAtivo(): boolean {
  const rascunho = sessaoEstudio.rascunho;
  return rascunho?.type === 'equacao' && graficoEquacaoAtivo(rascunho.data);
}

/** O modo de heatmap tem configuração e ciclo de vida próprios. */
export function heatmapAtivo(): boolean {
  const rascunho = sessaoEstudio.rascunho;
  return rascunho?.type === 'equacao' && heatmapEquacaoAtivo(rascunho.data);
}

/**
 * Ações que o painel dispara e a prévia do gráfico executa. A prévia se
 * registra enquanto montada — quando ninguém responde, a chamada é ignorada.
 */
export interface AcoesGrafico {
  gerar(): void;
  exportar(formato: 'svg' | 'png'): void;
  inserir(): void;
  pausar(pausado: boolean): void;
  limpar(): void;
  restaurarVista(): void;
  guardarCamera(): void;
}

export const acoesGrafico: { atual: AcoesGrafico | null } = { atual: null };

// Cada seleção é um novo pedido, inclusive ao voltar ao mesmo passo após tocar a prévia.
export const selecaoDeducao = $state<{ atual: { passo: number; nota: boolean } | null }>({ atual: null });
