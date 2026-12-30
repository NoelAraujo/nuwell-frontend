import type { EXTRA_LAYOUTS } from './data/extraLayouts';
import type { ListItem, ConteudoCaixa } from './importacao/beamer-estrutura';
import type { OpcoesLista } from './blocos/lista/opcoes';
import type { Grade } from './deck/grade';
import type { DadosComparacao } from './blocos/comparacao/modelo';
import type { DadosCodigo } from './blocos/codigo/modelo';
import type { DadosTabela, EstiloTabela, GraficoTabela, MapaCalorTabela } from './blocos/tabela/modelo';
import type { DadosTimeline } from './blocos/timeline/modelo';
import type { DadosVideo } from './blocos/video/modelo';
import type { DadosGrafos } from './blocos/grafos/modelo';
import type { DadosCena3d } from './blocos/cena3d/modelo';
import type { DadosFormas } from './blocos/formas/modelo';
import type { DadosMovimento } from './blocos/movimento/modelo';
import type { DadosRelogio } from './blocos/relogio/modelo';
import type { DadosAtividade } from './blocos/atividade/modelo';
import type { DadosDinamico } from './blocos/dinamico/modelo';
import type { DadosVazado } from './blocos/vazado/modelo';
import type { DadosObjeto3d } from './blocos/objeto3d/modelo';
import type { DadosDispositivo } from './blocos/dispositivo/modelo';
import type { DadosArtigo } from './blocos/artigo/modelo';
import type { TitleMark, TitleStyle } from './blocos/titulo/tipos';
import type { DocumentoAnotacoesEquacao } from './math/annotations/types';
import type { Figura, TikzMotor } from './tikz/proprio/modelo';
import type { DadosCurvasExtraidas } from './blocos/figura/extratorCurvas/tipos';
import type { SlideMotionOverride } from './slides/presentationMotionConfig';

export type { Grade };

/** Layouts do slide. Cada chave tem regras próprias em `styles/base.css` (`[data-layout=…]`). */
export type LayoutKey =
  'bento' | 'split' | 'columns' | 'center' | 'photo' | 'stack' | 'coluna' | (typeof EXTRA_LAYOUTS)[number]['key'];
/** Categorias do menu de layouts, dos mais simples (colunas/linhas) aos grids compostos. */
export type LayoutFamily = 'simples' | 'grades' | 'proporcoes' | 'mosaico';
export type LayoutGoal = 'highlight' | 'compare' | 'steps' | 'organize';
export type Spacing = 'normal' | 'compact' | 'airy';

/** Id de um bloco: legível e único dentro do slide (`title`, `percent-2`). É o nome usado na grade. */
export type BlockId = string;

/** Os tipos de bloco. São os mesmos nomes do `T` do deck.ndjson (docs/PLANO-NDJSON-IA.md). */
export type BlockType =
  | 'titulo'
  | 'texto'
  | 'indicador'
  | 'figura'
  | 'lista'
  | 'equacao'
  | 'citacao'
  | 'codigo'
  | 'tabela'
  | 'caixa'
  | 'fonte'
  | 'comparacao'
  | 'dinamico'
  | 'dispositivo'
  | 'vazado'
  | 'objeto3d'
  | 'timeline'
  | 'grafos'
  | 'cena3d'
  | 'formas'
  | 'movimento'
  | 'atividade'
  | 'video'
  | 'relogio'
  | 'artigo';

/**
 * Legenda da figura: faixa sobre a imagem, acadêmica (FIGURA N, linha, texto, fonte)
 * ou texto simples abaixo. `nenhuma`: a legenda fica guardada, mas não aparece
 * (padrão das figuras novas).
 */
export type EstiloLegenda = 'nenhuma' | 'sobreposta' | 'academica' | 'simples';

/** Onde a legenda `sobreposta` fica sobre a imagem. Padrão: `faixa` (a faixa da base). */
export type PosicaoLegenda =
  'faixa' | 'inferior-esquerda' | 'inferior-direita' | 'superior-esquerda' | 'superior-direita';
/** Fundo da legenda `sobreposta`. Padrão: `padrao` (o véu de hoje). */
export type FundoLegenda = 'padrao' | 'vidro' | 'solido' | 'sombra';

/** Os dados de cada tipo. Nos textos, quebras de linha (`\n`) viram `<br>`. */
export interface BlockData {
  timeline: DadosTimeline;
  grafos: DadosGrafos;
  cena3d: DadosCena3d;
  formas: DadosFormas;
  movimento: DadosMovimento;
  video: DadosVideo;
  relogio: DadosRelogio;
  artigo: DadosArtigo;
  atividade: DadosAtividade;
  objeto3d: DadosObjeto3d;
  comparacao: DadosComparacao;
  dinamico: DadosDinamico;
  dispositivo: DadosDispositivo;
  vazado: DadosVazado;
  titulo: {
    titulo: string;
    subtitulo: string;
    semSubtitulo?: boolean;
    descricao?: string;
    tipoVisual?: 'Título' | 'Texto' | 'Caixa';
    formatacao?: { titulo: TitleMark[]; subtitulo: TitleMark[] };
  };
  texto: { texto: string; negrito?: boolean; italico?: boolean };
  /** `unidade` com o espaço inicial quando há (" min"). */
  indicador: {
    valor: string;
    unidade: string;
    legenda: string;
    casasDecimais?: number;
    separador?: 'dot' | 'dot-comma';
    posicaoUnidade?: 'after' | 'before';
    minimo?: number;
    maximo?: number;
  };
  figura: {
    tipo: 'imagem';
    imagem: string;
    alt: string;
    legenda: string;
    opcoesLatex?: string;
    tikz?: string;
    tikzBibliotecas?: string[];
    /** Fonte Mermaid renderizada no navegador (alternativa ao TikZ; tem prioridade menor que ele). */
    mermaid?: string;
    /** Geometria canônica editável, quando presente. */
    figuraModelo?: Figura;
    /** Motor escolhido para compilar `tikz`. Ausente equivale a `auto`. */
    tikzMotor?: TikzMotor;
    /** Como a legenda aparece. Ausente = `sobreposta` (faixa sobre a imagem); figura nova nasce com `nenhuma`. */
    estiloLegenda?: EstiloLegenda;
    /** Crédito da imagem ("Fonte: …"), opcional. */
    fonte?: string;
    /** Só valem com `estiloLegenda: 'sobreposta'` (ausente = padrão, nunca gravado): */
    posicaoLegenda?: PosicaoLegenda;
    fundoLegenda?: FundoLegenda;
    /** Padrão true; só `false` é gravado. O véu calculado é derivado e nunca persistido. */
    contrasteAutomaticoLegenda?: boolean;
    /** Véu manual, 0 a 0,95. Só persiste com `contrasteAutomaticoLegenda: false`. */
    veuLegenda?: number;
    /** Mostrar "Figura N" na legenda sobreposta. Padrão false (legado oculta). */
    rotuloLegenda?: boolean;
    /** Tela cheia por escolha do usuário. Padrão false. */
    sangria?: boolean;
    /** Mostrar os rótulos do slide em tela cheia. Padrão false. */
    rotulosSangria?: boolean;
    /** Ponto de foco do corte `cover` em tela cheia, 0 a 1 na imagem original. Padrão {0,5; 0,5}. */
    focoImagem?: { x: number; y: number };
    /** Ampliação em tela cheia, 1 a 3. Padrão 1. */
    ampliacaoImagem?: number;
    /** Tamanho base relativo da imagem no bloco (0,01 = 1% a 2 = 200%). Padrão 1 (100%). */
    escalaImagem?: number;
    /** Edição raster do estúdio: assets persistentes, nunca data/blob URLs no NDJSON. */
    edicaoFigura?: { imagemOriginal: string; pixels: string; referencia: string; modelo: Record<string, unknown> };
    /** Curvas extraídas de gráfico raster (ONNX / separação → Plotly interativo). */
    curvasExtraidas?: DadosCurvasExtraidas;
  };
  lista: { titulo: string; itens: string[]; ordenada?: boolean; estrutura?: ListItem[] } & Omit<
    OpcoesLista,
    'ordenada'
  >;
  /** Full LaTeX formula; legacy fraction fields remain supported when latex is absent. */
  equacao: {
    latex?: string;
    numerador?: string;
    denominador?: string;
    resultado?: string;
    legenda: string;
    /** Edição visual e receitas do estúdio de equação. */
    modoEscrita?: 'math' | 'text' | 'latex';
    tamanho?: number;
    alinhamento?: 'left' | 'center' | 'right';
    alinhamentoVertical?: 'top' | 'center' | 'bottom';
    cor?: string;
    /** Texto auxiliar de anotação do bloco, separado dos alvos estruturais. */
    anotacoes?: string;
    anotacoesEquacao?: DocumentoAnotacoesEquacao;
    /** Rótulo no estilo `\label{...}`, guardado para referências LaTeX futuras. */
    label?: string;
    /** Exibe a numeração contínua `(n)` na margem direita, como o ambiente `equation`. */
    numerada?: boolean;
    grafico?: import('./block-studio/equacao/graficos/tipos').EquacaoGrafico;
    heatmap?: import('./block-studio/equacao/heatmap/tipos').EquacaoHeatmap;
    linhasVisiveis?: number;
    /** Dedução animada: passos, anotações e o modo de exibi-los. */
    deducao?: import('./block-studio/equacao/deducao/tipos').DadosDeducao;
    matriz?: string;
    vetor?: string;
    funcao?: string;
    chute?: number;
    iteracoes?: number;
    amortecer?: boolean;
  };
  citacao: { texto: string; fonte: string; estiloCitacao?: 'quoteDecorative' | 'sideBand' | 'simple' };
  codigo: DadosCodigo;
  tabela: DadosTabela;
  caixa: {
    titulo: string;
    texto: string;
    estilo: 'normal' | 'alerta' | 'exemplo';
    conteudo?: ConteudoCaixa[];
    visual?: import('./blocos/caixa/visual').VisualCaixa;
  };
  fonte: { formato: 'latex'; codigo: string; motivo: string };
}

/** Aparência opcional no nível do bloco, separada do `data` do tipo. */
export interface BlockAppearance {
  corTexto?: string;
  corSecundaria?: string;
  corFundo?: string;
  borda?: string;
  alinhamento?: 'left' | 'center' | 'right' | 'justify';
  alinhamentoVertical?: 'top' | 'center' | 'bottom';
  espaco?: number;
  titulo?: Partial<TitleStyle>;
}

export type { TitleMark, TitleStyle, DadosTabela, EstiloTabela, MapaCalorTabela, GraficoTabela };

export type Block = {
  [T in BlockType]: {
    id: BlockId;
    type: T;
    data: BlockData[T];
    aparencia?: BlockAppearance;
    /** Posição livre `[x, y, w, h]` em `%` (`0..100`), apenas para blocos flutuantes. */
    pos?: [number, number, number, number];
    /** Fixado na camada livre (ignorado pelo `Alt+L`). */
    pinned?: boolean;
    /** Blocos do slide com o mesmo número aparecem no mesmo clique da apresentação. */
    grupo?: number;
    /** Entra ocupando o espaço dos outros blocos marcados, que encolhem para o lugar deles. */
    abreEspaco?: boolean;
  };
}[BlockType];

export const DEFAULT_SLIDE_CREDIT = 'nuwell.studio / 2026';

export interface SlideReference {
  chave: string;
  rotulo: string;
  texto: string;
  ausente?: boolean;
}

/** Fundo opcional do slide: cor sólida (ou harmônica), imagem ou fundo dinâmico, os dois últimos com véu de legibilidade. */
export interface FundoSlide {
  tipo: 'cor' | 'imagem' | 'dinamico';
  /** Só os campos visuais de `CAMPOS_DO_FUNDO_DINAMICO`, sem padrões. Ausente = fundo dinâmico padrão. */
  dinamico?: Partial<DadosDinamico>;
  /** Campo vetorial: lado que o desenho deixa livre para o texto. */
  areaTexto?: DadosDinamico['alinhamento'];
  cor?: string;
  imagem?: string;
  ajuste?: 'cover' | 'contain';
  foco?: { x: number; y: number };
  opacidade?: number;
  veu?: { cor: 'escuro' | 'claro'; intensidade: number };
  desfoque?: number;
  texto?: 'auto' | 'claro' | 'escuro';
}

export type CategoriaComentarioMaterial = 'explicacao' | 'exemplo' | 'erro' | 'cabecalho' | 'exercicio' | 'solucao';

export interface ComentarioMaterial {
  id: string;
  /** Quando definido, vincula a nota a um bloco específico deste slide. */
  blockId?: BlockId;
  cat: CategoriaComentarioMaterial;
  texto: string;
}

export interface Slide {
  id: number;
  secao?: string;
  subsecao?: string;
  origem?: { arquivo: string; linha?: number };
  /** De qual layout pronto a grade nasceu: dá a tipografia (`[data-layout=…]`) e o "Em uso" do seletor. */
  layout: LayoutKey;
  /** Ausente até o usuário escolher: o slide sai sem `data-spacing`. */
  spacing?: Spacing;
  /** Sobrescritas visuais locais; ausente significa herdar o padrão global atual. */
  aparencia?: { espaco?: number; margem?: number };
  /** Multiplicador tipográfico local; combina com a escala global e acompanha o slide salvo. */
  contentScale?: number;
  /** Disable automatic reveal fragmentation for this slide. */
  autoFragment?: boolean;
  /** Sem rótulos: categoria e número em cima, rodapé e crédito embaixo saem do slide. */
  semRotulos?: boolean;
  /** Sobrescrita individual de transição e/ou animação deste slide (apagada quando o global muda). */
  motion?: SlideMotionOverride;
  /** Anotações individuais do slide, salvas junto ao deck. */
  notes?: string;
  /** Comentários estruturados (ligados a blocos ou livres) do Material do aluno. */
  material?: ComentarioMaterial[];
  /** Oculta este slide durante a apresentação, sem removê-lo do editor. */
  hidden?: boolean;
  /** Marca este slide para localizar e organizar na mesa. */
  marked?: boolean;
  /** Quando verdadeiro, este slide pertence à pilha vertical (sub-slide) do slide principal anterior (compatível com Reveal.js). */
  subslide?: boolean;
  /** Cantos retos (`.square`). */
  square: boolean;
  category: string;
  /** Número no canto do slide, já formatado ("01"). */
  number: string;
  footer: string;
  referencias?: SlideReference[];
  /** Texto de crédito no canto inferior direito; ausente usa a marca padrão do app. */
  credit?: string;
  /** Fundo individual do slide (cor sólida ou imagem com véu); ausente usa o padrão do tema. */
  fundo?: FundoSlide;
  /** Os blocos do slide. A ordem aqui não posiciona nada: quem posiciona é a grade. */
  blocks: Block[];
  /** Onde cada bloco fica. Bloco fora da grade fica oculto (e guardado). */
  grid: Grade;
}

export interface LayoutDefinition {
  key: LayoutKey;
  name: string;
  family: LayoutFamily;
  detail: string;
  goals: LayoutGoal[];
}

/** Retângulo do diagrama, na caixa 160×90 do SVG. */
export interface DiagramRect {
  /** Área reservada (sem bloco) da composição. */
  vaga?: boolean;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface LayoutMeasure {
  rects: DiagramRect[];
  fits: boolean;
  /** Primeira classe dos blocos que ficariam ocultos (`d-metric`, `d-quote`…). */
  missing: string[];
}

export interface Measurement {
  blockCount: number;
  layouts: Map<LayoutKey, LayoutMeasure>;
}
