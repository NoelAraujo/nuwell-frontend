/**
 * Contratos compartilhados da projeção bidirecional NDJSON ↔ Markdown (Modo Limpo e Modo Completo).
 *
 * Puro (sem Svelte, sem DOM): roda direto no Node (`npm test`) e no navegador.
 */
import type { AparenciaDoDeck, Deck, MetadadosDeck } from '../deck/ndjson.ts';
import type { Operacao } from '../deck/operacoes.ts';
import type { Grade } from '../deck/grade.ts';
import type { BlockAppearance, BlockId, BlockType, LayoutKey, Slide, SlideReference, Spacing } from '../types.ts';
import type { SlideMotionOverride } from '../slides/presentationMotionConfig.ts';

/** Modo de exibição/edição do painel Markdown. */
export type ModoMarkdown = 'limpo' | 'completo';

/** Diagnóstico localizado (compatível com `src/lib/importacao/markdown.ts`). */
export interface DiagnosticoMarkdown {
  nivel: 'aviso' | 'erro';
  mensagem: string;
  arquivo?: string;
  linha?: number;
}

/** Faixa de linhas (1-based, inclusiva) ocupada por um bloco no Markdown serializado. */
export interface FaixaBloco {
  slideId: number;
  blockId: BlockId;
  tipo: BlockType;
  linhaInicio: number;
  linhaFim: number;
}

/** Faixa de linhas (1-based, inclusiva) ocupada por um slide e seus blocos. */
export interface FaixaSlide {
  slideId: number;
  linhaInicio: number;
  linhaFim: number;
  blocos: FaixaBloco[];
}

/** Mapa bidirecional de linhas do Markdown ↔ slides e blocos do Deck. */
export interface MapaMarkdown {
  slides: FaixaSlide[];
}

/** Saída do serializador `deckParaMarkdown`. */
export interface ResultadoSerializacao {
  texto: string;
  mapa: MapaMarkdown;
}

/** Saída do reconciliador `reconciliarMarkdownNoDeck`. */
export type ResultadoReconciliacao =
  | { ok: true; deck: Deck; ops: Operacao[]; diagnosticos: DiagnosticoMarkdown[] }
  | { ok: false; diagnosticos: DiagnosticoMarkdown[] };

/** Cabeçalho do deck extraído de `:::deck` (Modo Completo) ou `:::header` (Modo Limpo). */
export interface CabecalhoParseado {
  titulo?: string;
  metadados?: MetadadosDeck;
  slideSize?: { widthPx: number; heightPx: number };
  aparencia?: AparenciaDoDeck;
  /** `true` quando veio de `:::deck` (Modo Completo). */
  completo: boolean;
  /** `true` quando houve diretiva explícita (`:::deck` ou `:::header`). */
  explicito: boolean;
  linhaInicio: number;
  linhaFim: number;
}

/** Bloco parseado antes da reconciliação com o `Deck` atual. */
export interface BlocoParseado {
  idExplicito?: BlockId;
  type: BlockType;
  data: Record<string, unknown>;
  aparencia?: BlockAppearance;
  /** No Modo Completo, blocos fora da grade podem levar `oculto: true`. */
  oculto?: boolean;
  /** `true` quando veio de diretiva `:::tipo` (em vez de sintaxe Markdown nativa). */
  modoDiretiva: boolean;
  linhaInicio: number;
  linhaFim: number;
}

/** Slide parseado antes da reconciliação com o `Deck` atual. */
export interface SlideParseado {
  idExplicito?: number;
  layout?: LayoutKey;
  grid?: Grade;
  category?: string;
  footer?: string;
  credit?: string;
  spacing?: Spacing;
  contentScale?: number;
  autoFragment?: boolean;
  semRotulos?: boolean;
  notes?: string;
  hidden?: boolean;
  marked?: boolean;
  subslide?: boolean;
  square?: boolean;
  secao?: string;
  subsecao?: string;
  referencias?: SlideReference[];
  motion?: SlideMotionOverride;
  origem?: Slide['origem'];
  fundo?: Slide['fundo'];
  blocos: BlocoParseado[];
  temDiretivaSlide: boolean;
  linhaInicio: number;
  linhaFim: number;
}

/** Resultado do parser estendido (`parsearMarkdownEstendido`). */
export interface ResultadoParseMarkdown {
  /** `false` quando há pelo menos um diagnóstico de nível `'erro'`. */
  ok: boolean;
  cabecalho: CabecalhoParseado;
  slides: SlideParseado[];
  diagnosticos: DiagnosticoMarkdown[];
}

/** Opções para `deckParaMarkdown`. */
export interface OpcoesSerializacaoMarkdown {
  modo?: ModoMarkdown;
  idioma?: 'pt-BR' | 'en-US';
}

/** Opções para `parsearMarkdownEstendido`. */
export interface OpcoesParseMarkdown {
  modo?: ModoMarkdown;
  arquivo?: string;
  idioma?: 'pt-BR' | 'en-US';
}

/** Opções para `reconciliarMarkdownNoDeck`. */
export interface OpcoesReconciliacaoMarkdown {
  modo: ModoMarkdown;
  mapaAnterior?: MapaMarkdown;
  idioma?: 'pt-BR' | 'en-US';
  arquivo?: string;
}

/** ID de bloco válido no contrato v3 (`ndjson.ts`). */
export const REGEX_ID_BLOCO = /^[a-z][a-z0-9-]*$/;

/** ID de slide válido no contrato v3 (`s0000001`..`s9999999`). */
export const REGEX_ID_SLIDE = /^s([0-9]{7})$/;
