import { completarDadosCena3d, tirarPadroesCena3d, validarDadosCena3d } from '../blocos/cena3d/modelo.ts';
import { completarDadosArtigo, tirarPadroesArtigo, validarDadosArtigo } from '../blocos/artigo/modelo.ts';
import { completarDadosGrafos, validarDadosGrafos, tirarPadroesGrafos } from '../blocos/grafos/modelo.ts';
// O DECK EM NDJSON — docs/PLANO-NDJSON-IA.md §3 (F1).
//
// A 1ª linha é o cabeçalho (`f`, `v`, `t`) e cada linha seguinte é um item. O SLIDE
// é uma linha, com a grade dele (`g`); os blocos que vêm depois pertencem a ele, na
// ordem de leitura. Editar um bloco muda uma linha só — é isso que faz o diff que a
// IA devolve ser legível.
//
// O que NUNCA entra no arquivo (tudo derivado): número do slide, tamanho de fonte,
// miniatura e medida em pixel. O número, por exemplo, é recalculado ao abrir.
//
// Decisões tomadas aqui (2026-10-12), que o plano deixava em aberto:
// - o `g` é a GRADE QUE O SLIDE TEM, mais o `rolagem` que o plano não previa: o
//   layout "Uma coluna" depende dele, e sem esse campo a ida e volta perderia o
//   layout. Com o editor restrito a uma coluna ele sai sempre 1 coluna na prática;
//   o codec não mente sobre o que recebe (um slide `bento` sai com 4 colunas).
// - `i` do slide = `s` + 7 dígitos (o id interno com zeros à esquerda). Cumpre o
//   "`s` + 7 caracteres" do plano e é ESTÁVEL entre salvar e abrir, que é o que a
//   IA precisa para citar um slide. A leitura estrita recusa IDs fora desse formato.
// - no `d` do slide o campo é `cantosRetos` (booleano), e não o `cantos` do exemplo
//   do plano: aqui `true` quer dizer cantos RETOS, então o nome diz o que é.
// - leitura ESTRITA: recusa o arquivo inteiro no primeiro problema. O modo tolerante
//   (resposta de IA com cerca, vírgula sobrando, campo faltando) é o F2.
// - a lista `blocks` do slide volta na ORDEM DE LEITURA da grade, que é a ordem em
//   que o arquivo escreve. Quem posiciona é `areas`, então o slide desenha igual; a
//   única diferença é a ordem do array dentro do editor.
//
// Puro, sem Svelte e sem DOM: roda no Node (`node --test scripts/ndjson.test.mjs`).
// ⚠️ Os imports de runtime levam `.ts` de propósito (é o que o Node exige no teste).

import { tirarPadroesCodigo, validarDadosCodigo } from '../blocos/codigo/modelo.ts';
import { clonarJson } from './clonarJson.ts';
import {
  completarDadosTabela,
  tirarPadroesTabela,
  validarDadosTabela,
  type DadosTabela,
} from '../blocos/tabela/modelo.ts';
import { completarDadosAtividade, tirarPadroesAtividade, validarDadosAtividade } from '../blocos/atividade/modelo.ts';
import { completarDadosFormas, tirarPadroesFormas, validarDadosFormas } from '../blocos/formas/modelo.ts';
import {
  completarDadosMovimento,
  tirarPadroesMovimento,
  validarDadosMovimento,
  type DadosMovimento,
} from '../blocos/movimento/modelo.ts';
import { completarDadosTimeline, tirarPadroesTimeline, validarDadosTimeline } from '../blocos/timeline/modelo.ts';
import { completarDadosVideo, tirarPadroesVideo, validarDadosVideo } from '../blocos/video/modelo.ts';
import { completarDadosRelogio, tirarPadroesRelogio, validarDadosRelogio } from '../blocos/relogio/modelo.ts';
import { lerCorHarmonica } from '../coresHarmonicas.ts';
import { VAZIO, validarGrade, type Grade } from './grade.ts';
import { ordenarBlocosVisualmente } from './layoutLivre.ts';
import { TIPOS } from './catalogo.ts';
import { completarDadosComparacao, validarDadosComparacao } from '../blocos/comparacao/modelo.ts';
import { VISUAIS_CAIXA, VISUAL_PADRAO_CAIXA, ehVisualCaixa } from '../blocos/caixa/visual.ts';
import {
  ALINHAMENTOS_DINAMICO,
  completarDadosDinamico,
  dadosDeFundoDinamico,
  tirarPadroesDinamico,
  validarDadosDinamico,
  validarFundoDinamico,
  type AlinhamentoDinamico,
} from '../blocos/dinamico/modelo.ts';
import { completarDadosVazado, tirarPadroesVazado, validarDadosVazado } from '../blocos/vazado/modelo.ts';
import { completarDadosObjeto3d, validarDadosObjeto3d } from '../blocos/objeto3d/modelo.ts';
import {
  completarDadosDispositivo,
  tirarPadroesDispositivo,
  validarDadosDispositivo,
} from '../blocos/dispositivo/modelo.ts';
import { validarEstruturaBeamer } from '../importacao/beamer-validacao.ts';
import { renumerar } from './editar.ts';
import { ESTILOS_LEGENDA, limparPadroesFigura, validarOpcoesFigura } from './figuras.ts';
import { LAYOUTS } from '../data/layouts.ts';
import type {
  Block,
  BlockAppearance,
  BlockId,
  BlockType,
  EstiloLegenda,
  FundoSlide,
  LayoutKey,
  Slide,
  Spacing,
} from '../types.ts';
import {
  DEFAULT_SLIDE_HEIGHT_PX,
  DEFAULT_SLIDE_WIDTH_PX,
  MAX_SLIDE_DIMENSION_PX,
} from '../presentation/slideDimensions.ts';
import {
  normalizeSlideMotionOverride,
  type SlideAnimationSettings,
  type SlideTransitionOverride,
} from '../slides/presentationMotionConfig.ts';
import {
  normalizarEstiloTitulo,
  titleDataFromWire,
  titleDataToWire,
  validarDadosTitulo,
  validarEstiloTitulo,
} from '../blocos/titulo/ndjson.ts';
import {
  canonizarDocumentoAnotacoes,
  LIMITES_ANOTACOES,
  validarDocumentoAnotacoes,
} from '../math/annotations/document.ts';
import { validarFiguraModelo } from '../tikz/proprio/modelo.ts';
import { validarOpcoesLista } from '../blocos/lista/opcoes.ts';
import { migrarConfiguracaoHeatmapLegada } from '../block-studio/equacao/heatmap/tipos.ts';
import {
  CONFIG_DECK_PADRAO,
  configuracoesDoDeckNoArquivo,
  erroDasConfiguracoesDoDeck,
  type ConfiguracoesDoDeck,
} from './configuracoesDeck.ts';

export { CONFIG_DECK_PADRAO, type ConfiguracoesDoDeck };

/** O cabeçalho do formato; o leitor recusa qualquer outro. */
export const FORMATO = 'nuwell/deck/1';
export const VERSAO = 3;
export interface MetadadosDeck {
  autor?: string;
  instituicao?: string;
  data?: string;
  assunto?: string;
  idioma?: string;
  referencias?: Record<string, string>;
}

/** O deck como o editor o mantém: o título da apresentação e os slides. */
export interface Deck {
  titulo: string;
  metadados?: MetadadosDeck;
  slides: Slide[];
  /** Tamanho do quadro inteiro, em pixels CSS. Ausente em arquivos legados. */
  slideSize?: { widthPx: number; heightPx: number };
  /** Aparência dos blocos em todo o deck (em % da largura do slide). Ausente = padrão (cantos retos, espaço de 0,7%). */
  aparencia?: AparenciaDoDeck;
  /** Configurações globais isoladas desta apresentação (tema, transições, entorno, cronômetro, etc.). */
  config?: ConfiguracoesDoDeck;
}

/** Cantos e espaço entre blocos, em `cqw` (1% da largura do slide). */
export interface AparenciaDoDeck {
  raio?: number;
  espaco?: number;
  margem?: number;
}
export const RAIO_PADRAO_DOS_BLOCOS = 0;
export const ESPACO_PADRAO_DOS_BLOCOS = 0.7;
/** Margem entre os blocos e as bordas do slide (nas laterais; o topo acompanha). */
export const MARGEM_PADRAO_DO_SLIDE = 3;
export const MARGEM_MAXIMA_DO_SLIDE = 6;
export const RAIO_MAXIMO_DOS_BLOCOS = 3;
export const ESPACO_MAXIMO_DOS_BLOCOS = 4;

/** A 1ª linha. `sw`/`sh` são opcionais para preservar arquivos legados. */
export interface Cabecalho {
  f: string;
  v: number;
  t: string;
  m?: MetadadosDeck;
  sw?: number;
  sh?: number;
  ap?: AparenciaDoDeck;
  cfg?: ConfiguracoesDoDeck;
}

/** O `d` do slide: só o que é do slide, nunca o que é derivado. */
export interface DadosDoSlide {
  secao?: string;
  subsecao?: string;
  origem?: Slide['origem'];
  categoria?: string;
  rodape?: string;
  referencias?: Slide['referencias'];
  credito?: string;
  espacamento?: Spacing;
  aparencia?: { espaco?: number; margem?: number };
  escalaTexto?: number;
  fragmentacaoAutomatica?: boolean;
  semRotulos?: boolean;
  notes?: string;
  material?: Slide['material'];
  hidden?: boolean;
  marked?: boolean;
  subslide?: boolean;
  cantosRetos?: boolean;
  transicao?: SlideTransitionOverride;
  animacao?: SlideAnimationSettings;
}

export interface ItemDeSlide {
  i: string;
  T: 'slide';
  d: DadosDoSlide;
  g: GradeDoArquivo;
}

/** A grade no arquivo: a grade do slide + `base` (de qual layout pronto ela nasceu). */
export interface GradeDoArquivo extends Grade {
  base?: LayoutKey;
}

export interface ItemDeBloco {
  i: BlockId;
  T: BlockType;
  d: Record<string, unknown>;
  aparencia?: BlockAppearance;
  pos?: [number, number, number, number];
  pinned?: boolean;
  grupo?: number;
  abreEspaco?: boolean;
}

export type ItemDoDeck = Cabecalho | ItemDeSlide | ItemDeBloco;

type FormaDoCampo = 'texto' | 'lista' | 'matriz';

/** O que cada tipo de bloco PRECISA ter em `d`, e de que tipo. */
export const CAMPOS_DO_BLOCO: Readonly<Record<BlockType, Readonly<Record<string, FormaDoCampo>>>> = {
  atividade: {}, // Contrato próprio (blocos/atividade/modelo.ts): padrões omitidos.
  video: {}, // Contrato próprio (blocos/video/modelo.ts).
  relogio: {}, // Contrato próprio (blocos/relogio/modelo.ts).
  timeline: {}, // Contrato próprio: padrões omitidos, estado vazio permitido.
  grafos: {},
  cena3d: {}, // Contrato próprio (blocos/cena3d/modelo.ts).
  artigo: {}, // Contrato próprio (blocos/artigo/modelo.ts).
  formas: {}, // Contrato próprio (blocos/formas/modelo.ts).
  movimento: {}, // Contrato próprio (blocos/movimento/modelo.ts).
  vazado: {}, // Contrato próprio: padrões omitidos.
  objeto3d: {}, // Contrato composto próprio; escolhas persistentes explícitas.
  dispositivo: {}, // Contrato composto próprio: defaults omitidos no arquivo.
  dinamico: {}, // Contrato próprio (blocos/dinamico/modelo.ts): padrões e `cores` derivadas ficam fora do arquivo.
  comparacao: {}, // Contrato composto próprio; a escrita mantém padrões explícitos para não perder campos.
  titulo: { titulo: 'texto', subtitulo: 'texto' },
  texto: { texto: 'texto' },
  indicador: { valor: 'texto', unidade: 'texto', legenda: 'texto' },
  figura: { tipo: 'texto', imagem: 'texto', alt: 'texto', legenda: 'texto' },
  lista: { titulo: 'texto', itens: 'lista' },
  equacao: { numerador: 'texto', denominador: 'texto', resultado: 'texto', legenda: 'texto' },
  citacao: { texto: 'texto', fonte: 'texto' },
  codigo: { codigo: 'texto', linguagem: 'texto' },
  tabela: { cabecalhos: 'lista', linhas: 'matriz' },
  caixa: { titulo: 'texto', texto: 'texto', estilo: 'texto' },
  fonte: { formato: 'texto', codigo: 'texto', motivo: 'texto' },
};

/**
 * Valores padrão que o arquivo NÃO grava: a leitura completa o que falta e a escrita
 * tira o que é igual ao padrão. O modelo do editor continua com todos os campos.
 * Arquivos que gravam o padrão explicitamente seguem válidos.
 */
const PADRAO_POR_FORMA = { texto: '', lista: [], matriz: [] } as const;
const PADROES_PROPRIOS: Partial<Record<BlockType, Record<string, string>>> = {
  figura: { tipo: 'imagem' },
  caixa: { estilo: 'normal' },
  fonte: { formato: 'latex' },
};
/** `latex` vazio ainda distingue a equação nova da legada (numerador/denominador). */
const NUNCA_OMITIR = new Set(['latex']);

const CAMPOS_DA_EQUACAO_LATEX: Readonly<Record<string, FormaDoCampo>> = { latex: 'texto', legenda: 'texto' };

/**
 * Os campos obrigatórios do bloco — a MESMA regra para completar, escrever e
 * validar. `undefined` para um tipo fora do catálogo (arquivo adulterado).
 */
function camposObrigatorios(
  tipo: BlockType,
  dados: Record<string, unknown> | undefined,
): Readonly<Record<string, FormaDoCampo>> | undefined {
  return tipo === 'equacao' && dados?.latex !== undefined ? CAMPOS_DA_EQUACAO_LATEX : CAMPOS_DO_BLOCO[tipo];
}

/** Os campos obrigatórios do bloco com o valor padrão de cada um. */
export function padroesDoBloco(tipo: BlockType, dados: Record<string, unknown>): Record<string, unknown> {
  const campos = camposObrigatorios(tipo, dados) ?? {};
  return Object.fromEntries(
    Object.entries(campos)
      .filter(([campo]) => !NUNCA_OMITIR.has(campo))
      .map(([campo, forma]) => [campo, PADROES_PROPRIOS[tipo]?.[campo] ?? PADRAO_POR_FORMA[forma]]),
  );
}

const igualAoPadrao = (valor: unknown, padrao: unknown) =>
  Array.isArray(padrao) ? Array.isArray(valor) && valor.length === 0 : valor === padrao;

/** Leitura: devolve `d` com os campos obrigatórios que o arquivo omitiu. */
export function completarPadroes(tipo: BlockType, dados: Record<string, unknown>): Record<string, unknown> {
  if (tipo === 'timeline') return completarDadosTimeline(dados);
  if (tipo === 'grafos') return { ...completarDadosGrafos(dados) };
  if (tipo === 'cena3d') return { ...completarDadosCena3d(dados) };
  if (tipo === 'artigo') return { ...completarDadosArtigo(dados) };
  if (tipo === 'formas') return completarDadosFormas(dados) as unknown as Record<string, unknown>;
  if (tipo === 'movimento') return completarDadosMovimento(dados) as unknown as Record<string, unknown>;
  if (tipo === 'video') return completarDadosVideo(dados) as unknown as Record<string, unknown>;
  if (tipo === 'relogio') return completarDadosRelogio(dados) as unknown as Record<string, unknown>;
  if (tipo === 'atividade') return completarDadosAtividade(dados);
  if (tipo === 'objeto3d') return completarDadosObjeto3d(dados);
  if (tipo === 'comparacao') return completarDadosComparacao(dados);
  if (tipo === 'dinamico') return completarDadosDinamico(dados);
  if (tipo === 'vazado') return completarDadosVazado(dados);
  if (tipo === 'dispositivo') return completarDadosDispositivo(dados);
  if (tipo === 'tabela') return completarDadosTabela(dados);
  const completo = { ...dados };
  for (const [campo, padrao] of Object.entries(padroesDoBloco(tipo, dados))) {
    if (completo[campo] === undefined) completo[campo] = Array.isArray(padrao) ? [] : padrao;
  }
  return completo;
}

/** Escrita: tira de `d` os campos obrigatórios que só repetem o padrão. */
export function tirarPadroes(tipo: BlockType, dados: Record<string, unknown>): Record<string, unknown> {
  if (tipo === 'codigo') return tirarPadroesCodigo(dados);
  if (tipo === 'timeline') return tirarPadroesTimeline(dados);
  if (tipo === 'grafos') return tirarPadroesGrafos(dados);
  if (tipo === 'cena3d') return tirarPadroesCena3d(dados);
  if (tipo === 'artigo') return tirarPadroesArtigo(dados);
  if (tipo === 'formas') return tirarPadroesFormas(dados);
  if (tipo === 'movimento') return tirarPadroesMovimento(dados as unknown as DadosMovimento);
  if (tipo === 'video') return tirarPadroesVideo(dados as unknown as import('../blocos/video/modelo.ts').DadosVideo);
  if (tipo === 'relogio')
    return tirarPadroesRelogio(dados as unknown as import('../blocos/relogio/modelo.ts').DadosRelogio);
  if (tipo === 'atividade') return tirarPadroesAtividade(dados);
  if (tipo === 'dinamico') return tirarPadroesDinamico(dados);
  if (tipo === 'vazado') return tirarPadroesVazado(dados);
  if (tipo === 'dispositivo') return tirarPadroesDispositivo(dados);
  if (tipo === 'tabela') return tirarPadroesTabela(dados);
  const enxuto = { ...dados };
  if (tipo === 'caixa' && enxuto.visual === VISUAL_PADRAO_CAIXA) delete enxuto.visual;
  for (const [campo, padrao] of Object.entries(padroesDoBloco(tipo, dados))) {
    if (igualAoPadrao(enxuto[campo], padrao)) delete enxuto[campo];
  }
  return tipo === 'figura' ? limparPadroesFigura(enxuto) : enxuto;
}

const TIPOS_DE_BLOCO = new Set<string>(TIPOS);
const LAYOUTS_VALIDOS = new Set<string>(LAYOUTS.map((layout) => layout.key));
/** Id de bloco do plano: legível e único dentro do slide. */
const ID_DE_BLOCO = /^[a-z][a-z0-9-]*$/;

/** O id do slide no arquivo: `s` + o id interno com zeros à esquerda (`s0000003`). */
export const idDeSlide = (id: number) => `s${String(id).padStart(7, '0')}`;

export type Resultado = { ok: true; deck: Deck } | { ok: false; erro: string };

type ValidadorDeDados = (dados: Record<string, unknown>) => string | null;

/**
 * Os validadores de `d` que rodam sobre o dado CRU, antes de `completarPadroes`.
 * `figura` e `comparacao` ficam de fora porque são conferidos DEPOIS dos padrões:
 * a ordem das mensagens do `parsear` depende disso.
 */
const VALIDADORES_DE_DADOS: Partial<Record<BlockType, ValidadorDeDados>> = {
  codigo: validarDadosCodigo,
  atividade: validarDadosAtividade,
  timeline: validarDadosTimeline,
  grafos: validarDadosGrafos,
  cena3d: validarDadosCena3d,
  artigo: validarDadosArtigo,
  formas: validarDadosFormas,
  movimento: validarDadosMovimento,
  video: validarDadosVideo,
  relogio: validarDadosRelogio,
  vazado: validarDadosVazado,
  objeto3d: validarDadosObjeto3d,
  dispositivo: validarDadosDispositivo,
  dinamico: validarDadosDinamico,
};

/** A mensagem do primeiro problema do `d` de um bloco, ou `null`. */
const erroDosDados = (tipo: BlockType, dados: Record<string, unknown>): string | null =>
  VALIDADORES_DE_DADOS[tipo]?.(dados) ?? null;

/**
 * A tabela CRUA precisa ser retangular; `completarDadosTabela` preencheria as
 * células faltantes e esconderia a irregularidade. Campos ausentes são padrão
 * (tabela vazia), então só a forma presente é conferida.
 */
function erroDaTabela(dados: Record<string, unknown>): string | null {
  const cabecalhos = dados.cabecalhos;
  const linhas = dados.linhas;
  if (cabecalhos === undefined && linhas === undefined) return null;
  if (cabecalhos !== undefined && !Array.isArray(cabecalhos)) return 'tabela.cabecalhos precisa ser lista.';
  if (linhas !== undefined && !Array.isArray(linhas)) return 'tabela.linhas precisa ser lista.';
  return validarDadosTabela({
    cabecalhos: cabecalhos ?? [],
    linhas: linhas ?? [],
  } as DadosTabela);
}

// --- Escrita ---------------------------------------------------------------

/**
 * A grade como ela vai para o arquivo: cópia própria, `base` (o layout de onde ela
 * nasceu — é ele que dá a tipografia do preset e o "Em uso" do seletor) e `rolagem`
 * só quando é true.
 */
const gradeDoArquivo = (slide: Slide): GradeDoArquivo => ({
  base: slide.layout,
  colunas: [...slide.grid.colunas],
  linhas: [...slide.grid.linhas],
  areas: slide.grid.areas.map((linha) => [...linha]),
  ...(slide.grid.rolagem && { rolagem: true }),
  ...(slide.grid.unificacoes?.length && { unificacoes: slide.grid.unificacoes.map((grupo) => [...grupo]) }),
  ...(slide.grid.vagas && { vagas: slide.grid.vagas.map((vaga) => ({ ...vaga })) }),
});

const dadosDoSlide = (slide: Slide): DadosDoSlide => ({
  // Padrões não vão para o arquivo: categoria e rodapé vazios, cantos arredondados.
  ...(slide.category !== '' && { categoria: slide.category }),
  ...(slide.secao !== undefined && { secao: slide.secao }),
  ...(slide.subsecao !== undefined && { subsecao: slide.subsecao }),
  ...(slide.origem !== undefined && { origem: { ...slide.origem } }),
  ...(slide.footer !== '' && { rodape: slide.footer }),
  // A lista pode vir do estado reativo do editor: copia os registros sem clonar proxies.
  ...(slide.referencias !== undefined && { referencias: slide.referencias.map((referencia) => ({ ...referencia })) }),
  ...(slide.credit !== undefined && { credito: slide.credit }),
  ...(slide.spacing && { espacamento: slide.spacing }),
  ...(slide.aparencia && {
    aparencia: {
      ...(slide.aparencia.espaco !== undefined && { espaco: slide.aparencia.espaco }),
      ...(slide.aparencia.margem !== undefined && { margem: slide.aparencia.margem }),
    },
  }),
  ...(slide.contentScale !== undefined && { escalaTexto: slide.contentScale }),
  ...(slide.autoFragment !== undefined && { fragmentacaoAutomatica: slide.autoFragment }),
  ...(slide.semRotulos && { semRotulos: true }),
  ...(slide.notes !== undefined && { notes: slide.notes }),
  ...(slide.material && slide.material.length > 0
    ? {
        material: slide.material.map((item) => ({
          id: item.id,
          ...(item.blockId !== undefined && { blockId: item.blockId }),
          cat: item.cat,
          texto: item.texto,
        })),
      }
    : {}),
  ...(slide.hidden !== undefined && { hidden: slide.hidden }),
  ...(slide.marked !== undefined && { marked: slide.marked }),
  ...(slide.subslide && { subslide: true }),
  ...(slide.square && { cantosRetos: true }),
  ...(slide.motion?.transition && { transicao: { ...slide.motion.transition } }),
  ...(slide.motion?.animation && {
    animacao: { ...slide.motion.animation, granularity: { ...slide.motion.animation.granularity } },
  }),
  ...(slide.fundo && fundoDoArquivo(slide.fundo) ? { fundo: fundoDoArquivo(slide.fundo) } : {}),
});

/** Os blocos na ordem visual de leitura (grade + layout livre), com os ocultos no fim. */
function blocosEmOrdem(slide: Slide): Block[] {
  const { visiveis, ocultos } = ordenarBlocosVisualmente(slide);
  return [...visiveis, ...ocultos];
}

/**
 * O deck como itens: o cabeçalho, e para cada slide a linha dele seguida das linhas
 * dos blocos. É a forma intermediária — `paraNDJSON` é quem vira texto.
 */
export function serializar(deck: Deck): ItemDoDeck[] {
  const tamanhoPadrao =
    deck.slideSize?.widthPx === DEFAULT_SLIDE_WIDTH_PX && deck.slideSize.heightPx === DEFAULT_SLIDE_HEIGHT_PX;
  const cabecalho: Cabecalho = { f: FORMATO, v: VERSAO, t: deck.titulo };
  if (deck.metadados) cabecalho.m = JSON.parse(JSON.stringify(deck.metadados));
  if (deck.slideSize && !tamanhoPadrao) {
    cabecalho.sw = deck.slideSize.widthPx;
    cabecalho.sh = deck.slideSize.heightPx;
  }
  const aparencia = aparenciaDoDeckNoArquivo(deck.aparencia);
  if (aparencia) cabecalho.ap = aparencia;
  const config = configuracoesDoDeckNoArquivo(deck.config);
  if (config) cabecalho.cfg = config;
  const itens: ItemDoDeck[] = [cabecalho];
  for (const slide of deck.slides) {
    itens.push({ i: idDeSlide(slide.id), T: 'slide', d: dadosDoSlide(slide), g: gradeDoArquivo(slide) });
    for (const bloco of blocosEmOrdem(slide)) {
      const erro = erroDosDados(bloco.type, bloco.data as unknown as Record<string, unknown>);
      if (erro) throw new Error(`Bloco "${bloco.id}": ${erro}`);
      if (bloco.type === 'comparacao') {
        // Recusar antes de gravar evita gerar um deck que a leitura estrita não abriria.
        const erroComparacao = validarDadosComparacao(bloco.data);
        if (erroComparacao) throw new Error(`Bloco "${bloco.id}": ${erroComparacao}`);
      }
      if (bloco.type === 'figura') {
        const erroFigura = validarOpcoesFigura(bloco.data);
        if (erroFigura) throw new Error(`Bloco "${bloco.id}": ${erroFigura}`);
      }
      const aparencia = aparenciaDoArquivo(bloco.aparencia);
      const pos = posDoArquivo(bloco.pos);
      const dados: Record<string, unknown> = bloco.type === 'titulo' ? titleDataToWire(bloco.data) : { ...bloco.data };
      if (bloco.type === 'equacao' && bloco.data.anotacoesEquacao) {
        dados.anotacoesEquacao = canonizarDocumentoAnotacoes(bloco.data.anotacoesEquacao);
      }
      itens.push({
        i: bloco.id,
        T: bloco.type,
        d: tirarPadroes(bloco.type, dados),
        ...(aparencia && { aparencia }),
        ...(pos !== undefined && { pos }),
        ...(bloco.pinned === true && { pinned: true }),
        ...(bloco.grupo !== undefined && { grupo: bloco.grupo }),
        ...(bloco.abreEspaco === true && { abreEspaco: true }),
      });
    }
  }
  return itens;
}

/** O texto do `deck.ndjson`: uma linha por item, com `\n` no fim. */
export function paraNDJSON(deck: Deck): string {
  return (
    serializar(deck)
      .map((item) => JSON.stringify(item))
      .join('\n') + '\n'
  );
}

// --- Leitura ---------------------------------------------------------------

const objeto = (valor: unknown): valor is Record<string, unknown> =>
  typeof valor === 'object' && valor !== null && !Array.isArray(valor);
const primeiraChaveExtra = (valor: Record<string, unknown>, permitidas: readonly string[]) =>
  Object.keys(valor).find((chave) => !permitidas.includes(chave));

export const CAMPOS_DE_APARENCIA = [
  'corTexto',
  'corSecundaria',
  'corFundo',
  'borda',
  'alinhamento',
  'alinhamentoVertical',
  'espaco',
  'titulo',
] as const;

const COR_CSS = /^(?:#[0-9a-f]{3}|#[0-9a-f]{4}|#[0-9a-f]{6}|#[0-9a-f]{8}|rgba?\([0-9.,%\s]+\)|hsla?\([0-9.,%\s]+\))$/i;

/** Valida a aparência do bloco; devolve a mensagem do primeiro problema, ou `null`. */
export function validarAparencia(valor: unknown): string | null {
  if (!objeto(valor)) return 'aparencia precisa ser um objeto.';
  const extra = primeiraChaveExtra(valor, CAMPOS_DE_APARENCIA);
  if (extra) return `campo de aparência desconhecido: "${extra}".`;
  for (const campo of ['corTexto', 'corSecundaria', 'corFundo', 'borda'] as const) {
    const cor = valor[campo];
    if (cor !== undefined && (typeof cor !== 'string' || (!COR_CSS.test(cor.trim()) && !lerCorHarmonica(cor))))
      return `${campo} precisa ser uma cor CSS válida.`;
  }
  if (
    valor.alinhamento !== undefined &&
    (typeof valor.alinhamento !== 'string' || !['left', 'center', 'right', 'justify'].includes(valor.alinhamento))
  )
    return 'alinhamento inválido.';
  if (
    valor.alinhamentoVertical !== undefined &&
    (typeof valor.alinhamentoVertical !== 'string' || !['top', 'center', 'bottom'].includes(valor.alinhamentoVertical))
  )
    return 'alinhamentoVertical inválido.';
  if (
    valor.espaco !== undefined &&
    (typeof valor.espaco !== 'number' || !Number.isFinite(valor.espaco) || valor.espaco < 0 || valor.espaco > 2)
  )
    return 'espaco deve estar entre 0 e 2.';
  if (valor.titulo !== undefined) {
    const erro = validarEstiloTitulo(valor.titulo);
    if (erro) return erro;
  }
  return null;
}

const aparenciaDoArquivo = (aparencia?: BlockAppearance): BlockAppearance | undefined => {
  if (!aparencia) return undefined;
  const copia: Record<string, unknown> = {};
  for (const campo of CAMPOS_DE_APARENCIA) {
    const valor = aparencia[campo];
    if (campo === 'titulo' && valor !== undefined) {
      const normalizado = normalizarEstiloTitulo(valor);
      if (normalizado) copia[campo] = normalizado;
    } else if (valor !== undefined && valor !== '') copia[campo] = valor;
  }
  return Object.keys(copia).length ? (copia as BlockAppearance) : undefined;
};

const ehGrade = (valor: unknown): valor is Grade => {
  if (!objeto(valor)) return false;
  if (
    valor.unificacoes !== undefined &&
    !(
      Array.isArray(valor.unificacoes) &&
      valor.unificacoes.every(
        (grupo) =>
          Array.isArray(grupo) &&
          grupo.length >= 2 &&
          grupo.every((id) => typeof id === 'string') &&
          new Set(grupo).size === grupo.length,
      )
    )
  )
    return false;
  if (valor.rolagem !== undefined && typeof valor.rolagem !== 'boolean') return false;
  if (
    valor.vagas !== undefined &&
    !(
      Array.isArray(valor.vagas) &&
      valor.vagas.every(
        (vaga) =>
          objeto(vaga) &&
          Object.keys(vaga).length === 4 &&
          ['c0', 'c1', 'l0', 'l1'].every((campo) => Number.isInteger(vaga[campo])),
      )
    )
  )
    return false;
  return (
    Array.isArray(valor.colunas) &&
    Array.isArray(valor.linhas) &&
    Array.isArray(valor.areas) &&
    valor.colunas.every((peso) => typeof peso === 'number') &&
    valor.linhas.every((peso) => typeof peso === 'number') &&
    valor.areas.every((linha) => Array.isArray(linha) && linha.every((nome) => typeof nome === 'string'))
  );
};

/** Só o que foge do padrão vai ao arquivo; sem nada, o campo `ap` some. */
function aparenciaDoDeckNoArquivo(aparencia: AparenciaDoDeck | undefined): AparenciaDoDeck | null {
  const saida: AparenciaDoDeck = {};
  if (aparencia?.raio !== undefined && aparencia.raio !== RAIO_PADRAO_DOS_BLOCOS) saida.raio = aparencia.raio;
  if (aparencia?.espaco !== undefined && aparencia.espaco !== ESPACO_PADRAO_DOS_BLOCOS) saida.espaco = aparencia.espaco;
  if (aparencia?.margem !== undefined && aparencia.margem !== MARGEM_PADRAO_DO_SLIDE) saida.margem = aparencia.margem;
  return Object.keys(saida).length ? saida : null;
}
const numeroEntre = (valor: unknown, maximo: number) =>
  typeof valor === 'number' && Number.isFinite(valor) && valor >= 0 && valor <= maximo;
function erroDaAparencia(ap: unknown): string | null {
  if (!objeto(ap)) return 'Linha 1: `ap` (aparência dos blocos) precisa ser um objeto.';
  const extra = primeiraChaveExtra(ap, ['raio', 'espaco', 'margem']);
  if (extra) return `Linha 1: campo de aparência não previsto: "${extra}".`;
  if (ap.raio !== undefined && !numeroEntre(ap.raio, RAIO_MAXIMO_DOS_BLOCOS))
    return `Linha 1: o raio dos cantos deve estar entre 0 e ${RAIO_MAXIMO_DOS_BLOCOS}.`;
  if (ap.espaco !== undefined && !numeroEntre(ap.espaco, ESPACO_MAXIMO_DOS_BLOCOS))
    return `Linha 1: o espaço entre blocos deve estar entre 0 e ${ESPACO_MAXIMO_DOS_BLOCOS}.`;
  if (ap.margem !== undefined && !numeroEntre(ap.margem, MARGEM_MAXIMA_DO_SLIDE))
    return `Linha 1: a margem do slide deve estar entre 0 e ${MARGEM_MAXIMA_DO_SLIDE}.`;
  return null;
}

const arredondar2 = (n: number) => Math.round(n * 100) / 100;

/** Valida `pos` (`[x, y, w, h]` em `%` `0..100`, `w > 0`, `h > 0`); devolve a mensagem do primeiro problema, ou `null`. */
export function validarPos(valor: unknown): string | null {
  if (!Array.isArray(valor) || valor.length !== 4) {
    return 'pos precisa ser uma lista de 4 números [x, y, w, h].';
  }
  const [x, y, w, h] = valor;
  if (
    typeof x !== 'number' ||
    typeof y !== 'number' ||
    typeof w !== 'number' ||
    typeof h !== 'number' ||
    !Number.isFinite(x) ||
    !Number.isFinite(y) ||
    !Number.isFinite(w) ||
    !Number.isFinite(h)
  ) {
    return 'pos precisa conter 4 números finitos.';
  }
  if (x < 0 || x > 100 || y < 0 || y > 100) {
    return 'pos: x e y devem estar entre 0 e 100.';
  }
  if (w <= 0 || w > 100 || h <= 0 || h > 100) {
    return 'pos: w e h devem ser maiores que 0 e no máximo 100.';
  }
  return null;
}

const posDoArquivo = (pos?: [number, number, number, number]): [number, number, number, number] | undefined => {
  if (pos === undefined) return undefined;
  if (!Array.isArray(pos) || pos.length !== 4 || !pos.every((n) => typeof n === 'number' && Number.isFinite(n))) {
    return pos;
  }
  return [arredondar2(pos[0]), arredondar2(pos[1]), arredondar2(pos[2]), arredondar2(pos[3])];
};

const CAMPOS_DO_CABECALHO_V3 = ['f', 'v', 't', 'm', 'sw', 'sh', 'ap', 'cfg'];
const CAMPOS_DO_SLIDE_V3 = ['i', 'T', 'd', 'g'];
const ERRO_GRUPO = 'grupo precisa ser um inteiro de 1 a 99.';
const grupoValido = (v: unknown) => Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 99;

const CAMPOS_DO_BLOCO_V3 = ['i', 'T', 'd', 'aparencia', 'pos', 'pinned', 'grupo', 'abreEspaco'];
const CAMPOS_DO_FUNDO_SLIDE = [
  'tipo',
  'cor',
  'imagem',
  'dinamico',
  'areaTexto',
  'ajuste',
  'foco',
  'opacidade',
  'veu',
  'desfoque',
  'texto',
] as const;

function validarFundoSlide(valor: unknown): string | null {
  if (!objeto(valor)) return 'fundo precisa ser um objeto.';
  const extra = primeiraChaveExtra(valor, [...CAMPOS_DO_FUNDO_SLIDE]);
  if (extra) return `campo de fundo não previsto: "${extra}".`;
  if (valor.tipo !== 'cor' && valor.tipo !== 'imagem' && valor.tipo !== 'dinamico')
    return 'fundo.tipo deve ser "cor", "imagem" ou "dinamico".';
  if (valor.dinamico !== undefined) {
    const erroDinamico = validarFundoDinamico(valor.dinamico);
    if (erroDinamico) return erroDinamico;
  }
  if (valor.areaTexto !== undefined && !ALINHAMENTOS_DINAMICO.includes(valor.areaTexto as AlinhamentoDinamico))
    return 'fundo.areaTexto deve ser "esquerda", "centro" ou "direita".';
  if (valor.cor !== undefined && typeof valor.cor !== 'string') return 'fundo.cor precisa ser texto.';
  if (valor.imagem !== undefined && typeof valor.imagem !== 'string') return 'fundo.imagem precisa ser texto.';
  if (valor.ajuste !== undefined && valor.ajuste !== 'cover' && valor.ajuste !== 'contain')
    return 'fundo.ajuste deve ser "cover" ou "contain".';
  if (valor.foco !== undefined) {
    if (
      !objeto(valor.foco) ||
      primeiraChaveExtra(valor.foco, ['x', 'y']) ||
      !numeroEntre(valor.foco.x, 1) ||
      !numeroEntre(valor.foco.y, 1)
    ) {
      return 'fundo.foco precisa de x e y entre 0 e 1.';
    }
  }
  if (valor.opacidade !== undefined && !numeroEntre(valor.opacidade, 1))
    return 'fundo.opacidade deve estar entre 0 e 1.';
  if (valor.veu !== undefined) {
    if (
      !objeto(valor.veu) ||
      primeiraChaveExtra(valor.veu, ['cor', 'intensidade']) ||
      (valor.veu.cor !== 'escuro' && valor.veu.cor !== 'claro') ||
      !numeroEntre(valor.veu.intensidade, 0.9)
    ) {
      return 'fundo.veu inválido.';
    }
  }
  if (valor.desfoque !== undefined && !numeroEntre(valor.desfoque, 16))
    return 'fundo.desfoque deve estar entre 0 e 16.';
  if (valor.texto !== undefined && !['auto', 'claro', 'escuro'].includes(valor.texto as string))
    return 'fundo.texto deve ser "auto", "claro" ou "escuro".';
  return null;
}

function fundoDoArquivo(fundo?: FundoSlide): FundoSlide | undefined {
  if (!fundo) return undefined;
  if (fundo.tipo === 'cor' && !fundo.cor?.trim()) return undefined;
  if (fundo.tipo === 'imagem' && !fundo.imagem?.trim()) return undefined;
  const dinamico =
    fundo.tipo === 'dinamico' ? dadosDeFundoDinamico({ ...fundo.dinamico } as Record<string, unknown>) : {};
  return {
    tipo: fundo.tipo,
    ...(Object.keys(dinamico).length ? { dinamico } : {}),
    ...(fundo.tipo === 'dinamico' && fundo.areaTexto ? { areaTexto: fundo.areaTexto } : {}),
    ...(fundo.tipo === 'cor' && fundo.cor?.trim() ? { cor: fundo.cor.trim() } : {}),
    ...(fundo.tipo === 'imagem' && fundo.imagem?.trim() ? { imagem: fundo.imagem.trim() } : {}),
    ...(fundo.tipo === 'imagem' && fundo.ajuste && fundo.ajuste !== 'cover' ? { ajuste: fundo.ajuste } : {}),
    ...(fundo.tipo === 'imagem' && fundo.foco && (fundo.foco.x !== 0.5 || fundo.foco.y !== 0.5)
      ? { foco: { x: fundo.foco.x, y: fundo.foco.y } }
      : {}),
    ...(fundo.tipo === 'imagem' && fundo.opacidade !== undefined && fundo.opacidade !== 1
      ? { opacidade: fundo.opacidade }
      : {}),
    ...(fundo.tipo !== 'cor' && fundo.veu && fundo.veu.intensidade > 0
      ? { veu: { cor: fundo.veu.cor, intensidade: fundo.veu.intensidade } }
      : {}),
    ...(fundo.tipo === 'imagem' && fundo.desfoque !== undefined && fundo.desfoque > 0
      ? { desfoque: fundo.desfoque }
      : {}),
    ...(fundo.texto && fundo.texto !== 'auto' ? { texto: fundo.texto } : {}),
  };
}

const CAMPOS_DOS_DADOS_DO_SLIDE_V3 = [
  'categoria',
  'rodape',
  'credito',
  'espacamento',
  'aparencia',
  'escalaTexto',
  'fragmentacaoAutomatica',
  'semRotulos',
  'notes',
  'material',
  'hidden',
  'marked',
  'subslide',
  'cantosRetos',
  'secao',
  'subsecao',
  'origem',
  'referencias',
  'transicao',
  'animacao',
  'fundo',
];

function erroDaAparenciaSlide(ap: unknown): string | null {
  if (!objeto(ap)) return 'aparencia precisa ser um objeto.';
  const extra = primeiraChaveExtra(ap, ['espaco', 'margem']);
  if (extra) return `campo de aparência do slide não previsto: "${extra}".`;
  if (ap.espaco !== undefined && !numeroEntre(ap.espaco, ESPACO_MAXIMO_DOS_BLOCOS))
    return `o espaço entre blocos deve estar entre 0 e ${ESPACO_MAXIMO_DOS_BLOCOS}.`;
  if (ap.margem !== undefined && !numeroEntre(ap.margem, MARGEM_MAXIMA_DO_SLIDE))
    return `a margem do slide deve estar entre 0 e ${MARGEM_MAXIMA_DO_SLIDE}.`;
  return null;
}
const CAMPOS_DA_GRADE_V3 = ['base', 'colunas', 'linhas', 'areas', 'rolagem', 'vagas', 'unificacoes'];
const CAMPOS_DA_ORIGEM_V3 = ['arquivo', 'linha'];
const ESPACAMENTOS = ['normal', 'compact', 'airy'];
const ESCALA_TEXTO_MIN = 0.5;
const ESCALA_TEXTO_MAX = 5;
/** Id de slide da v3: `s` + 7 dígitos, e não `s0000000`. */
const ID_DE_SLIDE_V3 = /^s[0-9]{7}$/;

const dimensaoValida = (valor: unknown) =>
  typeof valor === 'number' && Number.isFinite(valor) && valor >= 1 && valor <= MAX_SLIDE_DIMENSION_PX;

/** A mensagem do primeiro problema do cabeçalho (linha 1), ou `null`. */
function erroDoCabecalho(cabecalho: unknown): string | null {
  if (!objeto(cabecalho)) return 'Linha 1: o cabeçalho precisa ser um objeto.';
  if (cabecalho.f !== FORMATO) return `Linha 1: formato "${String(cabecalho.f)}"; esperava "${FORMATO}".`;
  if (typeof cabecalho.v !== 'number') return 'Linha 1: falta a versão (`v`) do formato.';
  if (!Number.isInteger(cabecalho.v) || cabecalho.v < 1) return 'Linha 1: versão inválida.';
  if (cabecalho.v > VERSAO) return `Linha 1: versão ${cabecalho.v} é mais nova que a que este editor lê (${VERSAO}).`;
  if (cabecalho.v < VERSAO)
    return `Linha 1: versão ${cabecalho.v} não é aceita. Exporte novamente como v${VERSAO} ou converta o arquivo offline antes de abrir.`;
  const extraCabecalho = primeiraChaveExtra(cabecalho, CAMPOS_DO_CABECALHO_V3);
  if (extraCabecalho) return `Linha 1: campo não previsto no schema v3: "${extraCabecalho}".`;
  if (typeof cabecalho.t !== 'string') return 'Linha 1: falta o título da apresentação (`t`).';
  const temLargura = Object.hasOwn(cabecalho, 'sw');
  const temAltura = Object.hasOwn(cabecalho, 'sh');
  if (temLargura !== temAltura) return 'Linha 1: informe largura (`sw`) e altura (`sh`) do slide juntas.';
  if (temLargura && !(dimensaoValida(cabecalho.sw) && dimensaoValida(cabecalho.sh))) {
    return `Linha 1: as dimensões do slide devem estar entre 1 e ${MAX_SLIDE_DIMENSION_PX} px.`;
  }
  if (cabecalho.ap !== undefined) {
    const erroAp = erroDaAparencia(cabecalho.ap);
    if (erroAp) return erroAp;
  }
  if (cabecalho.cfg !== undefined) return erroDasConfiguracoesDoDeck(cabecalho.cfg);
  return null;
}

/** Os campos que só o schema v3 confere num slide (`d` e `g`); a mensagem do primeiro problema, ou `null`. */
function erroDoSlideV3(d: Record<string, unknown>, g: Record<string, unknown>, numero: number): string | null {
  const extra = primeiraChaveExtra(d, CAMPOS_DOS_DADOS_DO_SLIDE_V3);
  if (extra) return `Linha ${numero}: campo de slide não previsto no schema v3: "${extra}".`;
  for (const campo of ['categoria', 'rodape'] as const)
    if (d[campo] !== undefined && typeof d[campo] !== 'string') return `Linha ${numero}: ${campo} precisa ser texto.`;
  if (d.cantosRetos !== undefined && typeof d.cantosRetos !== 'boolean')
    return `Linha ${numero}: cantosRetos precisa ser booleano.`;
  for (const campo of ['credito', 'secao', 'subsecao'] as const)
    if (d[campo] !== undefined && typeof d[campo] !== 'string') return `Linha ${numero}: ${campo} precisa ser texto.`;
  if (d.espacamento !== undefined && !ESPACAMENTOS.includes(String(d.espacamento)))
    return `Linha ${numero}: espacamento inválido.`;
  if (d.aparencia !== undefined) {
    const erro = erroDaAparenciaSlide(d.aparencia);
    if (erro) return `Linha ${numero}: ${erro}`;
  }
  if (d.semRotulos !== undefined && typeof d.semRotulos !== 'boolean')
    return `Linha ${numero}: semRotulos precisa ser booleano.`;
  if (d.notes !== undefined && typeof d.notes !== 'string') return `Linha ${numero}: notes precisa ser texto.`;
  if (d.material !== undefined) {
    if (
      !Array.isArray(d.material) ||
      !d.material.every(
        (item) =>
          objeto(item) &&
          typeof item.id === 'string' &&
          (item.blockId === undefined || typeof item.blockId === 'string') &&
          typeof item.cat === 'string' &&
          ['explicacao', 'exemplo', 'erro', 'cabecalho', 'exercicio', 'solucao'].includes(item.cat) &&
          typeof item.texto === 'string',
      )
    )
      return `Linha ${numero}: material inválido.`;
  }
  for (const campo of ['hidden', 'marked', 'subslide'] as const)
    if (d[campo] !== undefined && typeof d[campo] !== 'boolean')
      return `Linha ${numero}: ${campo} precisa ser booleano.`;
  if (d.fragmentacaoAutomatica !== undefined && typeof d.fragmentacaoAutomatica !== 'boolean')
    return `Linha ${numero}: fragmentacaoAutomatica precisa ser booleano.`;
  const extraDaGrade = primeiraChaveExtra(g, CAMPOS_DA_GRADE_V3);
  if (extraDaGrade) return `Linha ${numero}: campo de grade não previsto no schema v3: "${extraDaGrade}".`;
  if (g.base !== undefined && (typeof g.base !== 'string' || !LAYOUTS_VALIDOS.has(g.base)))
    return `Linha ${numero}: base de layout inválida.`;
  if (d.origem !== undefined && objeto(d.origem)) {
    const extraDaOrigem = primeiraChaveExtra(d.origem, CAMPOS_DA_ORIGEM_V3);
    if (extraDaOrigem) return `Linha ${numero}: campo de origem não previsto no schema v3: "${extraDaOrigem}".`;
  }
  if (d.fundo !== undefined) {
    const erroFundo = validarFundoSlide(d.fundo);
    if (erroFundo) return `Linha ${numero}: ${erroFundo}`;
  }
  return null;
}

/**
 * O `Slide` de uma linha de slide já conferida na forma (`d` e `g` são objetos).
 * `g.base` só informa de qual layout pronto a grade nasceu; sem ele, "Uma coluna".
 * Ele NÃO fica dentro da grade: vira `Slide.layout`, que é onde o editor o lê
 * (`data-layout`), e a grade volta normalizada (sem `base` nem campo extra).
 */
function slideDoItem(id: number, d: Record<string, unknown>, bruto: GradeDoArquivo): Slide {
  const base = bruto.base;
  const motion = normalizeSlideMotionOverride({ transition: d.transicao, animation: d.animacao });
  return {
    id,
    ...(d.secao !== undefined && { secao: d.secao as string }),
    ...(d.subsecao !== undefined && { subsecao: d.subsecao as string }),
    ...(d.origem !== undefined && { origem: d.origem as Slide['origem'] }),
    layout: (typeof base === 'string' && LAYOUTS_VALIDOS.has(base) ? base : 'coluna') as LayoutKey,
    square: d.cantosRetos === true,
    ...(d.semRotulos === true && { semRotulos: true }),
    ...(motion && { motion }),
    ...(typeof d.notes === 'string' && { notes: d.notes }),
    ...(Array.isArray(d.material) && d.material.length > 0
      ? { material: structuredClone(d.material) as Slide['material'] }
      : {}),
    ...(typeof d.hidden === 'boolean' && { hidden: d.hidden }),
    ...(typeof d.marked === 'boolean' && { marked: d.marked }),
    ...(d.subslide === true && { subslide: true }),
    ...(typeof d.escalaTexto === 'number' && { contentScale: d.escalaTexto }),
    ...(typeof d.fragmentacaoAutomatica === 'boolean' && { autoFragment: d.fragmentacaoAutomatica }),
    ...(d.espacamento === 'normal' || d.espacamento === 'compact' || d.espacamento === 'airy'
      ? { spacing: d.espacamento }
      : {}),
    ...(d.aparencia !== undefined && { aparencia: structuredClone(d.aparencia) as Slide['aparencia'] }),
    category: typeof d.categoria === 'string' ? d.categoria : '',
    number: '',
    footer: typeof d.rodape === 'string' ? d.rodape : '',
    ...(d.referencias !== undefined && { referencias: structuredClone(d.referencias) as Slide['referencias'] }),
    ...(typeof d.credito === 'string' && { credit: d.credito }),
    ...(d.fundo !== undefined && { fundo: structuredClone(d.fundo) as FundoSlide }),
    blocks: [],
    grid: {
      colunas: [...bruto.colunas],
      linhas: [...bruto.linhas],
      areas: bruto.areas.map((linha) => [...linha]),
      ...(bruto.rolagem && { rolagem: true }),
      ...(bruto.unificacoes && { unificacoes: bruto.unificacoes.map((grupo) => [...grupo]) }),
      ...(bruto.vagas && { vagas: bruto.vagas.map((vaga) => ({ ...vaga })) }),
    },
  };
}

/**
 * O texto do arquivo como `Deck`. Recusa no primeiro problema, com a LINHA do
 * arquivo na mensagem. Aqui é só a forma (JSON, cabeçalho, item, `g`); o que é
 * semântica (grade que desenha, id repetido, campo faltando) é o `validar`.
 */
export function parsear(texto: string): Resultado {
  // Editores do Windows costumam gravar UTF-8 com BOM: sem tirá-lo, a linha 1 não é JSON.
  const linhas = texto.replace(/^\uFEFF/, '').split(/\r?\n/);
  // A última linha em branco é do `\n` final; linha em branco no MEIO é erro.
  while (linhas.length && linhas[linhas.length - 1]!.trim() === '') linhas.pop();
  if (!linhas.length) return { ok: false, erro: 'O arquivo está vazio: falta o cabeçalho.' };

  const itens: unknown[] = [];
  for (const [indice, linha] of linhas.entries()) {
    const numero = indice + 1;
    if (!linha.trim()) return { ok: false, erro: `Linha ${numero}: linha em branco no meio do arquivo.` };
    try {
      itens.push(JSON.parse(linha));
    } catch (erro) {
      return { ok: false, erro: `Linha ${numero}: não é JSON (${(erro as Error).message}).` };
    }
  }

  return parsearItens(itens);
}

function parsearItens(itens: unknown[]): Resultado {
  const erroCabecalho = erroDoCabecalho(itens[0]);
  if (erroCabecalho) return { ok: false, erro: erroCabecalho };
  const cabecalho = itens[0] as Cabecalho & Record<string, unknown>;
  const temLargura = Object.hasOwn(cabecalho, 'sw');

  const slides: Slide[] = [];
  const idsNoArquivo = new Set<string>();

  for (const [posicao, item] of itens.slice(1).entries()) {
    const numero = posicao + 2;
    if (!objeto(item)) return { ok: false, erro: `Linha ${numero}: o item precisa ser um objeto.` };
    const tipo = item.T;
    if (typeof tipo !== 'string') return { ok: false, erro: `Linha ${numero}: falta o tipo do item ("T").` };
    if (typeof item.i !== 'string' || !item.i) return { ok: false, erro: `Linha ${numero}: falta o id ("i").` };
    if (tipo !== 'slide' && !TIPOS_DE_BLOCO.has(tipo))
      return { ok: false, erro: `Linha ${numero}: tipo de bloco desconhecido ("${tipo}").` };
    const extraItem = primeiraChaveExtra(item, tipo === 'slide' ? CAMPOS_DO_SLIDE_V3 : CAMPOS_DO_BLOCO_V3);
    if (extraItem) return { ok: false, erro: `Linha ${numero}: campo não previsto no schema v3: "${extraItem}".` };

    if (tipo === 'slide') {
      if (idsNoArquivo.has(item.i)) return { ok: false, erro: `Linha ${numero}: id de slide repetido.` };
      idsNoArquivo.add(item.i);
      if (!ID_DE_SLIDE_V3.test(item.i) || item.i === 's0000000')
        return { ok: false, erro: `Linha ${numero}: id fora do formato: v3 exige s + 7 dígitos.` };
      const id = Number(item.i.slice(1));
      if (!ehGrade(item.g))
        return { ok: false, erro: `Linha ${numero}: o slide precisa da grade ("g") com colunas, linhas e areas.` };
      if (!objeto(item.d)) return { ok: false, erro: `Linha ${numero}: o slide precisa dos dados ("d").` };
      const erroV3 = erroDoSlideV3(item.d, item.g as unknown as Record<string, unknown>, numero);
      if (erroV3) return { ok: false, erro: erroV3 };
      if (
        item.d.escalaTexto !== undefined &&
        (typeof item.d.escalaTexto !== 'number' ||
          !Number.isFinite(item.d.escalaTexto) ||
          item.d.escalaTexto < ESCALA_TEXTO_MIN ||
          item.d.escalaTexto > ESCALA_TEXTO_MAX)
      ) {
        return {
          ok: false,
          erro: `Linha ${numero}: escalaTexto deve estar entre ${ESCALA_TEXTO_MIN} e ${ESCALA_TEXTO_MAX}.`,
        };
      }
      slides.push(slideDoItem(id, item.d, item.g as GradeDoArquivo));
      continue;
    }

    const slide = slides[slides.length - 1];
    if (!slide) return { ok: false, erro: `Linha ${numero}: bloco antes de qualquer slide.` };
    if (!objeto(item.d)) return { ok: false, erro: `Linha ${numero}: o bloco "${item.i}" precisa dos dados ("d").` };
    if (item.aparencia !== undefined) {
      const erroAparencia = validarAparencia(item.aparencia);
      if (erroAparencia) return { ok: false, erro: `Linha ${numero}: ${erroAparencia}` };
    }
    if (item.pos !== undefined) {
      const erroPos = validarPos(item.pos);
      if (erroPos) return { ok: false, erro: `Linha ${numero}: ${erroPos}` };
    }
    if (item.pinned !== undefined && typeof item.pinned !== 'boolean') {
      return { ok: false, erro: `Linha ${numero}: pinned precisa ser booleano.` };
    }
    if (item.abreEspaco !== undefined && typeof item.abreEspaco !== 'boolean') {
      return { ok: false, erro: `Linha ${numero}: abreEspaco precisa ser booleano.` };
    }
    if (item.grupo !== undefined && !grupoValido(item.grupo)) {
      return { ok: false, erro: `Linha ${numero}: ${ERRO_GRUPO}` };
    }
    // O `d` inteiro vira `data`: campo que o editor ainda não conhece não se perde.
    // `animacao` era um override de revelação por bloco; hoje a revelação é global.
    // O dado CRU é validado antes dos padrões: completar não pode encobrir um valor inválido.
    if (tipo === 'tabela') {
      const erroTabela = erroDaTabela(item.d);
      if (erroTabela) return { ok: false, erro: `Linha ${numero}, bloco "${item.i}": ${erroTabela}` };
    }
    const erroDados = erroDosDados(tipo as BlockType, item.d);
    if (erroDados) return { ok: false, erro: `Linha ${numero}, bloco "${item.i}": ${erroDados}` };
    if (tipo === 'atividade' && Array.isArray(item.d.referencias) && item.d.referencias.includes(item.i)) {
      return {
        ok: false,
        erro: `Linha ${numero}, bloco "${item.i}": atividade.referencias não pode referenciar o próprio bloco.`,
      };
    }
    const dados = completarPadroes(tipo as BlockType, item.d);
    if (tipo === 'figura' && dados.figuraModelo !== undefined) {
      const erroModelo = validarFiguraModelo(dados.figuraModelo);
      if (erroModelo) return { ok: false, erro: `Linha ${numero}, bloco "${item.i}", figuraModelo: ${erroModelo}` };
    }
    if (tipo === 'figura') {
      const erroOpcoes = validarOpcoesFigura(dados);
      if (erroOpcoes) return { ok: false, erro: `Linha ${numero}, bloco "${item.i}": ${erroOpcoes}` };
    }
    if (
      tipo === 'figura' &&
      dados.tikzMotor !== undefined &&
      (typeof dados.tikzMotor !== 'string' || !['auto', 'proprio', 'tex'].includes(dados.tikzMotor))
    ) {
      return {
        ok: false,
        erro: `Linha ${numero}, bloco "${item.i}": tikzMotor inválido ("${String(dados.tikzMotor)}").`,
      };
    }
    if (tipo === 'equacao' && dados.anotacoesEquacao !== undefined) {
      const erroAnotacoes = validarDocumentoAnotacoes(
        dados.anotacoesEquacao,
        typeof dados.latex === 'string' ? dados.latex : '',
      );
      if (erroAnotacoes)
        return { ok: false, erro: `Linha ${numero}, bloco "${item.i}", d.anotacoesEquacao: ${erroAnotacoes}` };
    }
    if (tipo === 'comparacao') {
      const erroComparacao = validarDadosComparacao(dados);
      if (erroComparacao) return { ok: false, erro: `Linha ${numero}, bloco "${item.i}": ${erroComparacao}` };
    }
    // No objeto 3D, animacao descreve um clipe GLB; em dinamico, liga/desliga movimento.
    if (tipo !== 'objeto3d' && tipo !== 'dinamico') delete dados.animacao;
    let dadosInternos: Record<string, unknown>;
    try {
      dadosInternos =
        tipo === 'titulo' ? (titleDataFromWire(dados) as unknown as Record<string, unknown>) : { ...dados };
    } catch (erro) {
      return { ok: false, erro: `Linha ${numero}: ${(erro as Error).message}` };
    }
    if (tipo === 'equacao') dadosInternos = migrarConfiguracaoHeatmapLegada(dadosInternos);
    slide.blocks.push({
      id: item.i,
      type: tipo as BlockType,
      data: dadosInternos,
      ...(item.aparencia !== undefined && { aparencia: structuredClone(item.aparencia) as BlockAppearance }),
      ...(item.pos !== undefined && { pos: [...(item.pos as [number, number, number, number])] }),
      ...(item.pinned === true && { pinned: true }),
      ...(item.grupo !== undefined && { grupo: item.grupo }),
      ...(item.abreEspaco === true && { abreEspaco: true }),
    } as unknown as Block);
  }

  return {
    ok: true,
    deck: {
      titulo: cabecalho.t,
      ...(cabecalho.m !== undefined && { metadados: cabecalho.m as MetadadosDeck }),
      slides: renumerar(slides),
      ...(temLargura ? { slideSize: { widthPx: cabecalho.sw as number, heightPx: cabecalho.sh as number } } : {}),
      ...(cabecalho.ap !== undefined ? { aparencia: cabecalho.ap as AparenciaDoDeck } : {}),
      ...(cabecalho.cfg !== undefined ? { config: cabecalho.cfg as ConfiguracoesDoDeck } : {}),
    },
  };
}

/**
 * O que o arquivo PRECISA ter para o editor abrir sem perder nada: ao menos um
 * slide, ids únicos dentro do slide, grade que desenha, área apontando para bloco
 * do próprio slide, e o `d` de cada bloco com os campos do tipo.
 */
export function validar(deck: Deck): { ok: boolean; erros: string[] } {
  const erros: string[] = [];
  if (typeof deck?.titulo !== 'string') erros.push('O título da apresentação precisa ser texto.');
  if (deck?.slideSize && (!dimensaoValida(deck.slideSize.widthPx) || !dimensaoValida(deck.slideSize.heightPx))) {
    erros.push(`As dimensões do slide devem estar entre 1 e ${MAX_SLIDE_DIMENSION_PX} px.`);
  }
  if (deck?.aparencia) {
    const { raio, espaco, margem } = deck.aparencia;
    if (margem !== undefined && !numeroEntre(margem, MARGEM_MAXIMA_DO_SLIDE))
      erros.push(`A margem do slide deve estar entre 0 e ${MARGEM_MAXIMA_DO_SLIDE}.`);
    if (raio !== undefined && !numeroEntre(raio, RAIO_MAXIMO_DOS_BLOCOS))
      erros.push(`O raio dos cantos deve estar entre 0 e ${RAIO_MAXIMO_DOS_BLOCOS}.`);
    if (espaco !== undefined && !numeroEntre(espaco, ESPACO_MAXIMO_DOS_BLOCOS))
      erros.push(`O espaço entre blocos deve estar entre 0 e ${ESPACO_MAXIMO_DOS_BLOCOS}.`);
  }
  if (deck?.config !== undefined) {
    const erro = erroDasConfiguracoesDoDeck(deck.config);
    if (erro) erros.push(erro);
  }
  if (!Array.isArray(deck?.slides) || deck.slides.length === 0) {
    erros.push('O deck precisa de ao menos um slide.');
    return { ok: erros.length === 0, erros };
  }

  const idsSlides = new Set<number>();
  if (deck.metadados !== undefined) {
    if (!objeto(deck.metadados)) erros.push('Metadados precisam ser um objeto.');
    else
      for (const [campo, valor] of Object.entries(deck.metadados)) {
        if (
          campo === 'referencias'
            ? !objeto(valor) || !Object.values(valor).every((v) => typeof v === 'string')
            : typeof valor !== 'string'
        )
          erros.push(`Metadado inválido: ${campo}.`);
      }
  }
  deck.slides.forEach((slide, indice) => {
    const onde = `Slide ${indice + 1}`;
    if (!Number.isInteger(slide.id) || slide.id < 1 || slide.id > 9999999 || idsSlides.has(slide.id))
      erros.push(`${onde}: id de slide inválido ou repetido.`);
    idsSlides.add(slide.id);
    for (const campo of ['secao', 'subsecao'] as const)
      if (slide[campo] !== undefined && typeof slide[campo] !== 'string')
        erros.push(`${onde}: ${campo} precisa ser texto.`);
    if (
      slide.origem !== undefined &&
      (!objeto(slide.origem) ||
        typeof slide.origem.arquivo !== 'string' ||
        (slide.origem.linha !== undefined && (!Number.isInteger(slide.origem.linha) || slide.origem.linha < 1)))
    )
      erros.push(`${onde}: origem inválida.`);
    if (
      slide.referencias !== undefined &&
      (!Array.isArray(slide.referencias) ||
        !slide.referencias.every(
          (ref) =>
            objeto(ref) &&
            typeof ref.chave === 'string' &&
            typeof ref.rotulo === 'string' &&
            typeof ref.texto === 'string' &&
            (ref.ausente === undefined || typeof ref.ausente === 'boolean'),
        ))
    )
      erros.push(`${onde}: referências inválidas.`);
    if (typeof slide.category !== 'string' || typeof slide.footer !== 'string' || typeof slide.square !== 'boolean')
      erros.push(`${onde}: categoria/rodapé/cantosRetos inválidos.`);
    if (slide.credit !== undefined && typeof slide.credit !== 'string')
      erros.push(`${onde}: crédito precisa ser texto.`);
    if (slide.semRotulos !== undefined && typeof slide.semRotulos !== 'boolean')
      erros.push(`${onde}: semRotulos precisa ser booleano.`);
    if (slide.notes !== undefined && typeof slide.notes !== 'string') erros.push(`${onde}: notes precisa ser texto.`);
    if (
      slide.material !== undefined &&
      (!Array.isArray(slide.material) ||
        !slide.material.every(
          (item) =>
            objeto(item) &&
            typeof item.id === 'string' &&
            (item.blockId === undefined || typeof item.blockId === 'string') &&
            typeof item.cat === 'string' &&
            ['explicacao', 'exemplo', 'erro', 'cabecalho', 'exercicio', 'solucao'].includes(item.cat) &&
            typeof item.texto === 'string',
        ))
    )
      erros.push(`${onde}: material inválido.`);
    for (const campo of ['hidden', 'marked', 'subslide'] as const)
      if (slide[campo] !== undefined && typeof slide[campo] !== 'boolean')
        erros.push(`${onde}: ${campo} precisa ser booleano.`);
    if (slide.autoFragment !== undefined && typeof slide.autoFragment !== 'boolean')
      erros.push(`${onde}: autoFragment precisa ser booleano.`);
    if (slide.spacing !== undefined && !ESPACAMENTOS.includes(slide.spacing))
      erros.push(`${onde}: espaçamento inválido.`);
    if (slide.aparencia !== undefined) {
      const erroAparencia = erroDaAparenciaSlide(slide.aparencia);
      if (erroAparencia) erros.push(`${onde}: ${erroAparencia}`);
    }
    if (slide.fundo !== undefined) {
      const erroFundo = validarFundoSlide(slide.fundo);
      if (erroFundo) erros.push(`${onde}: ${erroFundo}`);
    }
    const ids = new Set<BlockId>();
    for (const bloco of slide.blocks) {
      if (bloco.aparencia !== undefined) {
        const erroAparencia = validarAparencia(bloco.aparencia);
        if (erroAparencia) erros.push(`${onde}, bloco "${bloco.id}": ${erroAparencia}`);
      }
      if (bloco.pos !== undefined) {
        const erroPos = validarPos(bloco.pos);
        if (erroPos) erros.push(`${onde}, bloco "${bloco.id}": ${erroPos}`);
      }
      if (bloco.pinned !== undefined && typeof bloco.pinned !== 'boolean') {
        erros.push(`${onde}, bloco "${bloco.id}": pinned precisa ser booleano.`);
      }
      if (bloco.abreEspaco !== undefined && typeof bloco.abreEspaco !== 'boolean') {
        erros.push(`${onde}, bloco "${bloco.id}": abreEspaco precisa ser booleano.`);
      }
      if (bloco.grupo !== undefined && !grupoValido(bloco.grupo)) {
        erros.push(`${onde}, bloco "${bloco.id}": ${ERRO_GRUPO}`);
      }
      if (ids.has(bloco.id)) erros.push(`${onde}: o id de bloco "${bloco.id}" está repetido.`);
      ids.add(bloco.id);
      if (!ID_DE_BLOCO.test(bloco.id))
        erros.push(`${onde}: id de bloco "${bloco.id}" fora do formato (use [a-z][a-z0-9-]*).`);
      const dados = bloco.data as unknown as Record<string, unknown>;
      const esperados = camposObrigatorios(bloco.type, dados);
      if (!esperados) {
        erros.push(`${onde}: tipo de bloco desconhecido ("${String(bloco.type)}").`);
        continue;
      }
      if (
        bloco.type === 'equacao' &&
        typeof dados?.latex === 'string' &&
        Array.from(dados.latex).length > LIMITES_ANOTACOES.fonte
      ) {
        erros.push(
          `${onde}, bloco "${bloco.id}": latex pode ter no máximo ${LIMITES_ANOTACOES.fonte} pontos de código.`,
        );
      }
      if (bloco.type === 'equacao' && dados?.anotacoesEquacao !== undefined) {
        const erroAnotacoes = validarDocumentoAnotacoes(
          dados.anotacoesEquacao,
          typeof dados.latex === 'string' ? dados.latex : '',
        );
        if (erroAnotacoes) erros.push(`${onde}, bloco "${bloco.id}", anotacoesEquacao: ${erroAnotacoes}`);
      }
      const erroDadosDoBloco = erroDosDados(bloco.type, dados);
      if (erroDadosDoBloco) erros.push(`${onde}, bloco "${bloco.id}": ${erroDadosDoBloco}`);
      if (
        bloco.type === 'atividade' &&
        Array.isArray(bloco.data.referencias) &&
        bloco.data.referencias.includes(bloco.id)
      ) {
        erros.push(`${onde}, bloco "${bloco.id}": atividade.referencias não pode referenciar o próprio bloco.`);
      }
      if (bloco.type === 'comparacao') {
        const erroComparacao = validarDadosComparacao(dados);
        if (erroComparacao) erros.push(`${onde}, bloco "${bloco.id}": ${erroComparacao}`);
      }
      if (bloco.type === 'titulo') {
        const erroTitulo = validarDadosTitulo(dados);
        if (erroTitulo) erros.push(`${onde}, bloco "${bloco.id}": ${erroTitulo}`);
      }
      for (const [campo, tipo] of Object.entries(esperados)) {
        const valor = dados?.[campo];
        const certo =
          tipo === 'texto'
            ? typeof valor === 'string'
            : tipo === 'lista'
              ? Array.isArray(valor) && valor.every((item) => typeof item === 'string')
              : Array.isArray(valor) &&
                valor.every((linha) => Array.isArray(linha) && linha.every((item) => typeof item === 'string'));
        if (!certo)
          erros.push(
            `${onde}, bloco "${bloco.id}": o campo "${campo}" precisa ser ${tipo === 'texto' ? 'texto' : 'uma lista de textos'}.`,
          );
      }
      if (objeto(dados))
        for (const erro of validarEstruturaBeamer(bloco.type, dados))
          erros.push(`${onde}, bloco "${bloco.id}": ${erro}`);
      if (bloco.type === 'lista' && dados?.ordenada !== undefined && typeof dados.ordenada !== 'boolean')
        erros.push(`${onde}: ordenada precisa ser booleano.`);
      if (bloco.type === 'lista' && objeto(dados))
        for (const erro of validarOpcoesLista(dados)) erros.push(`${onde}, bloco "${bloco.id}": ${erro}`);
      if (bloco.type === 'titulo' && dados?.semSubtitulo !== undefined && typeof dados.semSubtitulo !== 'boolean')
        erros.push(`${onde}: semSubtitulo precisa ser booleano.`);
      if (bloco.type === 'fonte' && dados?.formato !== 'latex') erros.push(`${onde}: formato de fonte deve ser latex.`);
      if (bloco.type === 'caixa' && !['normal', 'alerta', 'exemplo'].includes(String(dados?.estilo)))
        erros.push(`${onde}: estilo de caixa inválido.`);
      if (bloco.type === 'caixa' && dados?.visual !== undefined && !ehVisualCaixa(dados.visual))
        erros.push(`${onde}: visual de caixa inválido (use ${VISUAIS_CAIXA.join(', ')}).`);
      if (bloco.type === 'tabela' && Array.isArray(dados?.linhas) && Array.isArray(dados?.cabecalhos)) {
        const largura = dados.cabecalhos.length || (Array.isArray(dados.linhas[0]) ? dados.linhas[0].length : 0);
        if (dados.linhas.some((linha) => Array.isArray(linha) && linha.length !== largura))
          erros.push(`${onde}: tabela precisa ser retangular.`);
      }
      if (
        bloco.type === 'figura' &&
        dados?.estiloLegenda !== undefined &&
        !ESTILOS_LEGENDA.includes(dados.estiloLegenda as EstiloLegenda)
      ) {
        erros.push(`${onde}, bloco "${bloco.id}": estilo de legenda inválido ("${String(dados.estiloLegenda)}").`);
      }
      if (bloco.type === 'figura' && objeto(dados)) {
        const erroOpcoes = validarOpcoesFigura(dados);
        if (erroOpcoes) erros.push(`${onde}, bloco "${bloco.id}": ${erroOpcoes}`);
      }
      if (bloco.type === 'figura' && dados?.fonte !== undefined && typeof dados.fonte !== 'string')
        erros.push(`${onde}, bloco "${bloco.id}": fonte precisa ser texto.`);
      if (bloco.type === 'figura' && dados?.figuraModelo !== undefined) {
        const erroModelo = validarFiguraModelo(dados.figuraModelo);
        if (erroModelo) erros.push(`${onde}, bloco "${bloco.id}", figuraModelo: ${erroModelo}`);
      }
      if (
        bloco.type === 'figura' &&
        dados?.tikzMotor !== undefined &&
        (typeof dados.tikzMotor !== 'string' || !['auto', 'proprio', 'tex'].includes(dados.tikzMotor as string))
      ) {
        erros.push(`${onde}, bloco "${bloco.id}": tikzMotor inválido ("${String(dados.tikzMotor)}").`);
      }
      if (bloco.type === 'figura' && dados?.tipo !== 'imagem') {
        erros.push(
          `${onde}, bloco "${bloco.id}": só a figura do tipo "imagem" existe hoje (veio "${String(dados?.tipo)}").`,
        );
      }
    }

    for (const mensagem of validarGrade(slide.grid)) erros.push(`${onde}: ${mensagem}`);
    for (const linha of slide.grid.areas) {
      for (const nome of linha) {
        if (nome !== VAZIO && !ids.has(nome))
          erros.push(`${onde}: a grade usa "${nome}", que não é bloco deste slide.`);
      }
    }
    if (slide.layout && !LAYOUTS_VALIDOS.has(slide.layout))
      erros.push(`${onde}: layout desconhecido ("${slide.layout}").`);
    if (
      slide.contentScale !== undefined &&
      (!Number.isFinite(slide.contentScale) ||
        slide.contentScale < ESCALA_TEXTO_MIN ||
        slide.contentScale > ESCALA_TEXTO_MAX)
    )
      erros.push(`${onde}: escala de texto deve estar entre ${ESCALA_TEXTO_MIN} e ${ESCALA_TEXTO_MAX}.`);
    // Slides sem categoria nem bloco de título são válidos (ex.: múltiplos códigos ou figuras
    // em um único slide); o painel usa o número do slide quando não há título nem categoria.
  });

  return { ok: erros.length === 0, erros };
}

/**
 * Abre o `deck.ndjson`: lê e valida, recusando o arquivo INTEIRO no primeiro
 * problema (é a leitura estrita do F1). Nada é devolvido pela metade.
 */
export function abrir(texto: string): Resultado {
  return validarLeitura(parsear(texto));
}

/** Usa as mesmas regras do arquivo para normalizar e validar um deck em memória. */
export function abrirDocumento(deck: Deck): Resultado {
  return validarLeitura(parsearItens(clonarJson(serializar(deck))));
}

function validarLeitura(lido: Resultado): Resultado {
  if (!lido.ok) return lido;
  const conferido = validar(lido.deck);
  if (!conferido.ok) return { ok: false, erro: conferido.erros[0]! };
  return lido;
}
