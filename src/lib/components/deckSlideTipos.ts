import type { SelecaoDeComposicao } from '../deck/composicaoExperimental';
// Tipos públicos do slide: as props do componente e o estado da troca de
// posições usada pelo palco. Só interfaces — nenhum código de runtime.

import type { AcaoDeGrade } from '../deck/grade';
import type { Block, BlockId, Slide } from '../types';
import type { EquationMorphStyle, FragmentGranularity, PresentationMode } from '../slides/presentationMotion.svelte';

export type { AcaoDeGrade };

/** Estado da troca de posições, só no slide do palco. */
export interface SwapView {
  source: BlockId | null;
  target: BlockId | null;
  onchoose: (block: BlockId, element: HTMLElement) => void;
  onindicate: (block: BlockId) => void;
  onrelease: (block: BlockId) => void;
}

export interface Props {
  ajustandoDivisorias?: boolean;
  selecaoExperimental?: SelecaoDeComposicao | null;
  mostrarVagasDaPrevia?: boolean;
  slide: Slide;
  slidesDaTimeline?: readonly Slide[];
  /** Projeto desta apresentação: necessário para assets relativos do comparador. */
  projeto?: string;
  /** Prévia temporária do estúdio, na mesma célula do bloco selecionado. */
  previewBlockId?: BlockId;
  blockPreview?: import('svelte').Snippet;
  /** Classe contextual de uso no palco de apresentação. */
  class?: string;
  /** Cópia decorativa (miniatura, prévia, medição). */
  ariaHidden?: boolean;
  /** Sem `aria-label`: as prévias do seletor não se anunciam. */
  unlabelled?: boolean;
  /** Exportação: fixa a linha do tempo neste evento (uma página ou etapa por evento). */
  eventoTimeline?: number;
  /** Exportação: avança junto com as etapas de destaque dos blocos Artigo. */
  etapaArtigo?: number;
  swap?: SwapView | null;
  /**
   * Clique numa área reservada da composição (fantasma). Só o palco do editor
   * passa: sem ele as áreas vazias não são desenhadas (miniatura, apresentação).
   */
  onvaga?: (indice: number, ancora: HTMLElement) => void;
  /** Bloco realçado pelo painel Estrutura. */
  highlight?: BlockId | null;
  /** Bloco selecionado na árvore, com contorno persistente no palco. */
  selected?: BlockId | null;
  selecionadosNoPalco?: readonly BlockId[];
  /** Clique no palco: sincroniza slide, bloco e foco na árvore Estrutura. */
  onblockselect?: (slideId: number, blockId: BlockId) => void;
  /** Duplo clique no palco: inicia a edição do bloco selecionado. */
  onblockedit?: (slideId: number, blockId: BlockId) => void;
  /** Ações explícitas de configuração abrem o estúdio, separadas da edição inline. */
  onblockconfigure?: (slideId: number, blockId: BlockId, catalogos?: boolean) => void;
  onstartcodeactivity?: (
    slideId: number,
    block: Extract<Block, { type: 'codigo' }>,
    mode: 'typing' | 'reconstruction' | 'free' | 'gaps',
  ) => void;
  /** Atividade interativa: só o palco e a apresentação passam; sem isso o bloco não mostra os botões ao vivo. */
  onstartactivity?: (slideId: number, block: Extract<Block, { type: 'atividade' }>) => void;
  onendactivity?: () => void;
  /** Modo de edição ativado pela barra lateral do palco. */
  editMode?: boolean;
  /** Fora da apresentação, deixa os fundos animados se mexerem (só o palco pede; miniaturas e prévias não). */
  animarBlocos?: boolean;
  /** Palco editável: os ajustes de visualização do código gravam no bloco; prévias e apresentação não. */
  persistCodeView?: boolean;
  inlineEditBlock?: BlockId | null;
  oninlineedit?: (slideId: number, blockId: BlockId, field: string, value: string) => void;
  /** Bloco na mão durante o arrasto do painel Estrutura. */
  dragging?: BlockId | null;
  /**
   * Gesto nas divisórias da grade do palco (arrastar para redimensionar,
   * duplo clique para igualar). Sem o callback, as divisórias não são desenhadas
   * — miniaturas, apresentação e prévias ficam intocadas.
   */
  onresizegrid?: (acao: AcaoDeGrade) => void;
  /** Bloco que acabou de mudar de lugar (pisca). */
  flashing?: BlockId | null;
  /** Skeleton enquanto fontes e imagem carregam; `false` nas cópias invisíveis de medição. */
  skeleton?: boolean;
  /** `lazy` nas miniaturas e prévias: a imagem só baixa perto da área visível. */
  imageLoading?: 'eager' | 'lazy';
  /**
   * Opção global: a linha cresce com o conteúdo e o slide rola, em vez de cortar o
   * texto. Palco, apresentação e miniaturas usam a mesma opção; medição pode
   * pedir uma geometria fixa explicitamente.
   */
  alturaAcompanha?: boolean;
  /** Escala global do conteúdo: quando omitida, acompanha `contentScale.value` em tempo real. */
  escalaConteudo?: number;
  /** Exibição global de categoria, número, rodapé e crédito. */
  showLabels?: boolean;
  /**
   * `id do bloco → número` das equações numeradas do documento. Quem tem a
   * lista de slides passa o mapa (`numerarEquacoes`); sem ele, a numeração
   * conta apenas as equações deste slide.
   */
  equationNumbers?: ReadonlyMap<BlockId, number>;
  /**
   * Número de "FIGURA N" das legendas acadêmicas (`numerarFiguras`). Sem ele, conta
   * as figuras do deck aberto no editor, com este slide no lugar do de mesmo id;
   * quem mostra outro deck (biblioteca) passa o mapa.
   */
  figureNumbers?: ReadonlyMap<string, number>;
  /** Ativa fragmentos somente no player de apresentação. */
  presentation?: {
    active?: boolean;
    mode: PresentationMode;
    step: number;
    timelineInitial?: boolean;
    granularity: FragmentGranularity;
    appearStyle?: string;
    spotlightStyle?: string;
    speed?: number;
    equationMorph?: boolean;
    equationMorphStyle?: EquationMorphStyle;
    equationMorphCompletionView?: 'all' | 'last';
  };
}
