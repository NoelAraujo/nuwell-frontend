import type { Block, BlockId, BlockType, Slide } from '../../types.ts';
import { etapasEquacao } from '../../block-studio/equacao/etapas.ts';

export type ArquetipoSlide = 'capa' | 'foco-unico' | 'conteudo' | 'tecnico' | 'dados';

export type NivelAlertaEntropia = 'simples' | 'ok' | 'atencao' | 'red-flag';

export type DimensaoEntropia = 'texto' | 'imagem' | 'estrutura' | 'conflito';

export interface MetricasImagemEntropia {
  /** Entropia de Shannon do histograma de luminância (0 a log2(32) = 5 bits). */
  entropiaLuminancia: number;
  /** Entropia de Shannon do histograma cromático (0 a log2(24) ≈ 4.58 bits). */
  entropiaCromatica: number;
  /** Entropia de Shannon do histograma de gradientes espaciais (Sobel 3×3). */
  entropiaGradiente: number;
  /** Fração de pixels com borda significativa (0 a 1). */
  densidadeBordas: number;
  /** Carga visual combinada normalizada (0 a 1), imune ao paradoxo do degradê. */
  cargaVisual: number;
  /** Fração efetiva de quadrantes (2×2) com atividade visual/bordas (0 a 1). */
  ocupacaoQuadrantes?: number;
  /** Probabilidade (0 a 1) de a imagem ser fora do tema / detalhe sedutor (ex.: CLIP Só-Visão). */
  probOffTopic?: number;
  /** Categoria visual inferida pelo classificador semântico opcional. */
  categoriaVisual?: string;
  /** Contagem de objetos reais detectados na cena (ex.: YOLO opcional). */
  objetosDetectados?: number;
}

export interface ContribuicaoBloco {
  blockId: BlockId;
  tipo: BlockType | 'estrutura' | 'conflito';
  dimensao: DimensaoEntropia;
  /** Informação efetiva ponderada (em "nuwell-bits"). */
  bits: number;
  /** Participação percentual no total de carga do slide (0 a 100). */
  percentual: number;
  /** Resumo curto legível do motivo (ex.: "142 palavras · 9 itens"). */
  detalhe: string;
  /** Fração de área ocupada na grade do slide (0 a 1), quando aplicável. */
  areaRelativa?: number;
}

export interface SugestaoEntropia {
  codigo:
    | 'dividir-slide'
    | 'resumir-texto'
    | 'revisar-fonte'
    | 'explicitar-conclusao'
    | 'complementar-legenda'
    | 'priorizar-alerta'
    | 'explicar-termos'
    | 'separar-imagem'
    | 'reduzir-blocos'
    | 'simplificar-tabela'
    | 'converter-tabela-grafico'
    | 'simplificar-codigo'
    | 'ativar-fragmentacao'
    | 'ativar-rolagem'
    | 'quebrar-derivacao'
    | 'mover-para-notas'
    | 'separar-protagonistas'
    | 'reequilibrar-grade'
    | 'adicionar-ancora-visual'
    | 'corrigir-contraste';
  titulo: string;
  descricao: string;
  blocoAlvo?: BlockId;
}

export interface ResultadoEntropiaSlide {
  arquetipo: ArquetipoSlide;
  /** Pontuação normalizada em escala aberta (0–100+, sem truncamento rígido). */
  score: number;
  /** Carga informacional total estimada (nuwell-bits). */
  bitsTotais: number;
  /** Carga instantânea de pico modulada por revelação progressiva (quando aplicável). */
  bitsInstantaneos: number;
  /** Número de etapas distintas avaliadas quando há revelação progressiva. */
  etapasFragmentacao?: number;
  /** Carga média entre etapas S_1..S_k (quando há revelação progressiva). */
  bitsMediaEtapas?: number;
  /** Fração estimada de respiro (células livres) na grade do slide (0 a 1). */
  respiroGrade?: number;
  /** Estimativa do Teste do Relance (Glance Test) em segundos. */
  tempoVarreduraSeg?: number;
  /** Contagem de objetos cognitivos simultâneos (regra dos 4–6 objetos de Phillips/Cowan). */
  objetosSimultaneos?: number;
  /** Indica quando o slide virou documento/teleprompter (slidument). */
  ehSlidument?: boolean;
  /** Indica se o slide possui âncora visual (figura, gráfico, indicador, citação, fundo dinâmico/vazado, etc.). */
  temAncoraVisual?: boolean;
  /** Índice de legibilidade sintática+lexical LIX (Björnsson) quando há texto suficiente. */
  lixLegibilidade?: number;
  /** Novidade lexical inter-slide D_JS(P_t || P_{1..t-1}) em bits (0 a 1), quando avaliado em sequência. */
  novidadeInterSlide?: number;
  nivel: NivelAlertaEntropia;
  componentes: Record<DimensaoEntropia, number>;
  contribuintes: ContribuicaoBloco[];
  sugestoes: SugestaoEntropia[];
}

export interface LimiaresArquetipo {
  /** Abaixo deste score sem âncora visual → 'simples' (sub-estimulado / plano). 0 desativa. */
  minimo: number;
  /** Acima deste score → 'atencao'. */
  atencao: number;
  /** Acima deste score → 'red-flag'. */
  redFlag: number;
  /** Bits de referência que correspondem ao score 100 (uniforme para evitar circularidade). */
  bitsReferencia: number;
}

/**
 * Escala de referência unificada (380 nuwell-bits = score 100) com limiares específicos por arquétipo,
 * recalibrados para rigor visual de apresentação (slides limpos <= ~44; slides carregados >= 44..56
 * já sinalizam atenção e >= 60..74 entram em sobrecarga).
 * Manter `bitsReferencia` uniforme garante monotonicidade: adicionar um bloco pesado nunca reduz
 * artificialmente o score ao trocar o arquétipo do slide.
 */
export const LIMIARES_POR_ARQUETIPO: Readonly<Record<ArquetipoSlide, LimiaresArquetipo>> = {
  capa: { minimo: 0, atencao: 18, redFlag: 28, bitsReferencia: 380 },
  'foco-unico': { minimo: 0, atencao: 28, redFlag: 42, bitsReferencia: 380 },
  conteudo: { minimo: 12, atencao: 44, redFlag: 60, bitsReferencia: 380 },
  dados: { minimo: 0, atencao: 50, redFlag: 68, bitsReferencia: 380 },
  tecnico: { minimo: 0, atencao: 56, redFlag: 74, bitsReferencia: 380 },
};

/**
 * Verifica se o slide possui algum elemento de âncora visual ou engajamento estético
 * (fundo dinâmico/animado, texto vazado, figura, gráfico, mapa de calor, indicador, citação,
 * objeto 3D, dispositivo, comparação, linha do tempo ou atividade interativa).
 */
export function slideTemAncoraVisual(slide: Slide): boolean {
  return slide.blocks.some(
    (b) =>
      b.type === 'dinamico' ||
      b.type === 'vazado' ||
      b.type === 'indicador' ||
      b.type === 'citacao' ||
      b.type === 'objeto3d' ||
      b.type === 'dispositivo' ||
      b.type === 'comparacao' ||
      b.type === 'timeline' ||
      b.type === 'atividade' ||
      (b.type === 'figura' &&
        Boolean(
          b.data.imagem?.trim() ||
          b.data.tikz?.trim() ||
          b.data.mermaid?.trim() ||
          b.data.figuraModelo ||
          b.data.sangria,
        )) ||
      (b.type === 'tabela' && Boolean(b.data.grafico?.ativo || b.data.mapaCalor?.ativo)),
  );
}

/** Calcula a Entropia de Shannon clássica H = -Σ p_i log2(p_i) em bits. */
export function entropiaShannon(contagens: Iterable<number>): number {
  let total = 0;
  const valores: number[] = [];
  for (const c of contagens) {
    if (c > 0) {
      total += c;
      valores.push(c);
    }
  }
  if (total <= 0 || valores.length <= 1) return 0;
  let h = 0;
  for (const c of valores) {
    const p = c / total;
    h -= p * Math.log2(p);
  }
  return h;
}

/** Classifica automaticamente o arquétipo do slide a partir dos blocos presentes. */
export function classificarArquetipoSlide(slide: Slide): ArquetipoSlide {
  const blocos = slide.blocks;
  if (blocos.length === 0) return 'capa';

  const tipos = new Set(blocos.map((b) => b.type));

  // Capa / divisor: apenas título + fundo dinâmico / vazado / imagem em sangria / indicador
  const apenasCapa = blocos.every(
    (b) =>
      b.type === 'titulo' ||
      b.type === 'dinamico' ||
      b.type === 'vazado' ||
      (b.type === 'figura' && Boolean(b.data.sangria)),
  );
  if (apenasCapa && blocos.length <= 2) return 'capa';

  // Foco único: 1 bloco principal (+ título opcional) de foto, citação, indicador, objeto3d ou dispositivo
  const naoTitulo = blocos.filter((b) => b.type !== 'titulo');
  if (
    naoTitulo.length === 1 &&
    ['figura', 'citacao', 'indicador', 'objeto3d', 'dispositivo', 'comparacao', 'vazado', 'dinamico'].includes(
      naoTitulo[0]!.type,
    )
  ) {
    return 'foco-unico';
  }

  // Dados: presença dominante de tabela ou timeline
  if (tipos.has('tabela') && !tipos.has('codigo') && !tipos.has('equacao')) return 'dados';

  // Técnico: presença de código ou equação
  if (tipos.has('codigo') || tipos.has('equacao')) return 'tecnico';

  return 'conteudo';
}

/**
 * Retorna o LaTeX efetivamente visível de um bloco `equacao`, respeitando
 * `linhasVisiveis` (revelação por linhas em ambientes `aligned`).
 */
export function latexVisivelEquacao(block: Extract<Block, { type: 'equacao' }>): {
  latex: string;
  linhasVisiveis: number;
  totalLinhas: number;
  truncada: boolean;
} {
  const bruto = block.data.latex ?? '';
  if (block.data.linhasVisiveis !== undefined) {
    const etapas = etapasEquacao(bruto, block.data.linhasVisiveis);
    if (etapas.temAligned && etapas.linhas.length > 1 && etapas.linhasVisiveis < etapas.linhas.length) {
      return {
        latex: etapas.latexVisivel,
        linhasVisiveis: etapas.linhasVisiveis,
        totalLinhas: etapas.linhas.length,
        truncada: true,
      };
    }
  }
  // A quebra no arquivo vale como espaço em matemática. Preserve as quebras
  // explícitas de fileiras, inclusive as internas de matrizes.
  const total = bruto.split(/\\\\/).filter((l) => l.trim()).length;
  return { latex: bruto, linhasVisiveis: total, totalLinhas: total, truncada: false };
}

/** Espaços e recuos do fonte não tornam a equação mais densa. */
export function comprimentoEquacaoVisivel(block: Extract<Block, { type: 'equacao' }>): number {
  return latexVisivelEquacao(block).latex.replace(/\s+/g, '').length;
}

export function blocoEhPesado(block: Block): boolean {
  switch (block.type) {
    case 'tabela': {
      const graf = block.data.grafico;
      const visaoGraf = graf?.ativo ? (graf.visao ?? 'grafico') : 'tabela';
      if (visaoGraf === 'grafico') {
        const series = graf?.series?.length ?? (graf?.serie !== undefined ? 1 : 1);
        return series >= 4 || (block.data.linhas?.length ?? 0) >= 16;
      }
      if (block.data.mapaCalor?.ativo) {
        const celulas = (block.data.linhas?.length ?? 0) * (block.data.cabecalhos?.length ?? 0);
        return block.data.mapaCalor.ocultarValores ? celulas >= 36 : celulas >= 16;
      }
      return (block.data.linhas?.length ?? 0) * (block.data.cabecalhos?.length ?? 0) >= 12;
    }
    case 'codigo':
      if (block.data.compacto) return false;
      return (block.data.codigo?.split('\n').length ?? 0) >= 10;
    case 'texto':
      return (block.data.texto?.trim().split(/\s+/).filter(Boolean).length ?? 0) >= 45;
    case 'lista':
      return (block.data.itens?.length ?? 0) >= 5;
    case 'equacao':
      return comprimentoEquacaoVisivel(block) >= 85;
    case 'timeline':
      return (block.data.eventos?.length ?? 0) >= 5;
    case 'atividade':
      return (block.data.opcoes?.length ?? 0) >= 4;
    default:
      return false;
  }
}
